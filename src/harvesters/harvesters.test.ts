import { describe, expect, test, afterEach } from 'bun:test';
import {
  harvestConneg,
  harvestLinkHeaders,
  harvestHtmlSignposting,
  harvestDomainSitemap,
  resolveProfileComposition,
} from './index';
import { ProvenanceTracker } from '../provenance/tracker';
import type { HarvesterContext } from './types';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function createMockContext(targetUri: string, conceptualUri?: string): HarvesterContext {
  const conc = conceptualUri || targetUri;
  return {
    targetUri,
    conceptualUri: conc,
    tracker: new ProvenanceTracker(targetUri),
    visitedUrls: new Set<string>(),
    timeout: 5000,
  };
}

describe('Discovery Harvesters', () => {
  test('harvestConneg extracts direct RDF payload', async () => {
    const URI = 'https://example.org/dataset/direct';
    const BODY = '@prefix ex: <http://example.org/> . ex:s ex:p ex:o .';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === URI) {
        return new Response(BODY, {
          status: 200,
          headers: { 'content-type': 'text/turtle' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const ctx = createMockContext(URI);
    const hits = await harvestConneg(ctx);

    expect(hits).toHaveLength(1);
    expect(hits[0].format).toBe('text/turtle');
    expect(hits[0].content).toBe(BODY);
    expect(hits[0].source).toBe('content-negotiation');
    expect(ctx.initialBody).toBe(BODY);
  });

  test('harvestLinkHeaders resolves rel="describedby" and rel="linkset"', async () => {
    const TARGET = 'https://example.org/dataset/link-test';
    const LINKSET = 'https://example.org/linkset.json';
    const META = 'https://example.org/meta.ttl';
    const RDF_BODY = '@prefix dcat: <http://www.w3.org/ns/dcat#> .';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === TARGET) {
        return new Response('Landing page', {
          status: 200,
          headers: {
            'content-type': 'text/html',
            'link': `<${LINKSET}>; rel="linkset"; type="application/linkset+json"`
          }
        });
      }
      if (url === LINKSET) {
        return new Response(JSON.stringify({
          linkset: [
            {
              anchor: TARGET,
              describedby: [{ href: META, type: 'text/turtle' }]
            }
          ]
        }), {
          status: 200,
          headers: { 'content-type': 'application/linkset+json' }
        });
      }
      if (url === META) {
        return new Response(RDF_BODY, {
          status: 200,
          headers: { 'content-type': 'text/turtle' }
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const ctx = createMockContext(TARGET);
    // Pretend Stage 1 ran and stored initial response
    ctx.initialResponse = await fetch(TARGET);
    const hits = await harvestLinkHeaders(ctx);

    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0].content).toBe(RDF_BODY);
    expect(hits[0].url).toBe(META);
  });

  test('harvestHtmlSignposting extracts embedded JSON-LD from HTML body', async () => {
    const TARGET = 'https://example.org/dataset/html-test';
    const JSONLD = '{"@context":"https://schema.org","@type":"Dataset","name":"Test"}';
    const HTML = `
      <!DOCTYPE html>
      <html>
        <head>
          <script type="application/ld+json">${JSONLD}</script>
        </head>
      </html>
    `;

    const ctx = createMockContext(TARGET);
    ctx.initialBody = HTML;
    ctx.initialMime = 'text/html';

    const hits = await harvestHtmlSignposting(ctx);
    expect(hits).toHaveLength(1);
    expect(hits[0].format).toBe('application/ld+json');
    expect(hits[0].content).toBe(JSONLD);
    expect(hits[0].source).toBe('embedded-script');
  });

  test('harvestDomainSitemap discovers metadata via robots.txt and sitemap.xml', async () => {
    const TARGET = 'https://example.org/data/deep-item.ttl';
    const CONCEPTUAL = 'https://example.org/data/deep-item';
    const ROBOTS = 'https://example.org/robots.txt';
    const SITEMAP = 'https://example.org/sitemap.xml';
    const RDF_URL = 'https://example.org/meta/deep.ttl';
    const RDF_CONTENT = '@prefix skos: <http://www.w3.org/2004/02/skos/core#> .';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === ROBOTS) {
        return new Response(`User-agent: *\nSitemap: ${SITEMAP}`, { status: 200 });
      }
      if (url === SITEMAP) {
        return new Response(`
          <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
                  xmlns:rs="http://www.openarchives.org/rs/terms/">
            <url>
              <loc>${CONCEPTUAL}</loc>
              <rs:ln rel="describedby" href="${RDF_URL}" type="text/turtle" />
            </url>
          </urlset>
        `, { status: 200, headers: { 'content-type': 'application/xml' } });
      }
      if (url === RDF_URL) {
        return new Response(RDF_CONTENT, {
          status: 200,
          headers: { 'content-type': 'text/turtle' }
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const ctx = createMockContext(TARGET, CONCEPTUAL);
    const hits = await harvestDomainSitemap(ctx);

    expect(hits).toHaveLength(1);
    expect(hits[0].content).toBe(RDF_CONTENT);
    expect(hits[0].url).toBe(RDF_URL);
    expect(hits[0].source).toBe('sitemap-signposting');
  });

  test('RT-P02 resolveProfileComposition traverses schema:hasPart recursively and guards against cycles', async () => {
    const RESOURCE = 'https://example.org/dataset/90';
    const P1 = 'https://example.org/profiles/marine-ctd';
    const P2 = 'https://example.org/profiles/dcat-ap';
    const P3 = 'https://example.org/profiles/base-tabular';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === P1) {
        return new Response('', {
          status: 200,
          headers: {
            link: `<http://www.w3.org/ns/dx/prof/Profile>; rel="type", <${P2}>; rel="http://schema.org/hasPart"`,
          },
        });
      }
      if (url === P2) {
        return new Response('', {
          status: 200,
          headers: {
            // Intentional cycle back to P1 + new hop P3
            link: `<${P3}>; rel="http://schema.org/hasPart", <${P1}>; rel="http://schema.org/hasPart"`,
          },
        });
      }
      if (url === P3) {
        return new Response('', { status: 200, headers: {} });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const ctx = createMockContext(RESOURCE);
    ctx.linkRelations = [];
    const res = await resolveProfileComposition([P1], RESOURCE, ctx);

    expect(res.declared).toEqual([P1]);
    expect(res.inferred).toEqual(expect.arrayContaining([P2, P3]));
    expect(res.all).toEqual(expect.arrayContaining([P1, P2, P3]));
    expect(res.nodes.find((n) => n.uri === P1)?.isTypedProfile).toBe(true);
    expect(res.relations.some((r) => r.rel === 'http://schema.org/hasPart' && r.href === P2)).toBe(true);
    expect(res.relations.some((r) => r.rel === 'profile' && r.style === 'inferred' && r.href === P3)).toBe(true);
  });

  test('RT-P04 tryCiteAsFallback resolves RDF from rel="cite-as" PID when direct describedby is absent', async () => {
    const CONTENT = 'https://archive.example.org/data/123.csv';
    const PID = 'https://doi.org/10.5072/rt-p04-test';
    const RDF = '@prefix dct: <http://purl.org/dc/terms/> . <> dct:title "Archive Dataset" .';

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const accept = (init?.headers as Record<string, string> | undefined)?.['Accept'] ?? '';
      if (url === CONTENT) {
        return new Response('col1,col2\n1,2\n', {
          status: 200,
          headers: {
            'content-type': 'text/csv',
            link: `<${PID}>; rel="cite-as"`,
          },
        });
      }
      if (url === PID && accept.includes('text/turtle')) {
        return new Response(RDF, {
          status: 200,
          headers: { 'content-type': 'text/turtle' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const ctx = createMockContext(CONTENT);
    ctx.linkRelations = [];
    ctx.initialResponse = await fetch(CONTENT);
    const hits = await harvestLinkHeaders(ctx);

    expect(hits).toHaveLength(1);
    expect(hits[0].source).toBe('cite-as-pid');
    expect(hits[0].content).toBe(RDF);
  });

  test('RT-P08 harvestLinkHeaders recursively harvests split child linksets via rel="item"', async () => {
    const TARGET = 'https://example.org/institute/36';
    const MASTER_LS = 'https://example.org/institute/36.ls.json';
    const CHILD_LS = 'https://example.org/institute/36/variants.ls.json';
    const META_TTL = 'https://example.org/institute/36.ttl';
    const RDF = '@prefix org: <http://www.w3.org/ns/org#> .';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === TARGET) {
        return new Response('<html></html>', {
          status: 200,
          headers: {
            'content-type': 'text/html',
            link: `<${MASTER_LS}>; rel="linkset"; type="application/linkset+json"`,
          },
        });
      }
      if (url === MASTER_LS) {
        return new Response(
          JSON.stringify({
            linkset: [
              {
                anchor: TARGET,
                item: [{ href: CHILD_LS, type: 'application/linkset+json' }],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/linkset+json' } }
        );
      }
      if (url === CHILD_LS) {
        return new Response(
          JSON.stringify({
            linkset: [
              {
                anchor: TARGET,
                collection: [{ href: MASTER_LS, type: 'application/linkset+json' }],
                alternate: [{ href: META_TTL, type: 'text/turtle' }],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/linkset+json' } }
        );
      }
      if (url === META_TTL) {
        return new Response(RDF, { status: 200, headers: { 'content-type': 'text/turtle' } });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const ctx = createMockContext(TARGET);
    ctx.linkRelations = [];
    ctx.initialResponse = await fetch(TARGET);
    const hits = await harvestLinkHeaders(ctx);

    expect(hits).toHaveLength(1);
    expect(hits[0].url).toBe(META_TTL);
    expect(hits[0].source).toBe('linkset');
    expect(ctx.linkRelations.some((l) => l.rel === 'item' && l.href === CHILD_LS)).toBe(true);
    expect(ctx.linkRelations.some((l) => l.rel === 'collection' && l.href === MASTER_LS)).toBe(true);
  });

  test('RT-P07 harvestDomainSitemap captures api-catalog from sitemapindex and inspects it', async () => {
    const TARGET = 'https://cat.example.org/dataset/1';
    const ROBOTS = 'https://cat.example.org/robots.txt';
    const SITEMAP_INDEX = 'https://cat.example.org/sitemap.xml';
    const SUB_SITEMAP = 'https://cat.example.org/sitemaps/datasets.xml';
    const API_CATALOG = 'https://cat.example.org/.well-known/api-catalog';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === ROBOTS) {
        return new Response(`Sitemap: ${SITEMAP_INDEX}`, { status: 200 });
      }
      if (url === SITEMAP_INDEX) {
        return new Response(
          `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:rs="http://www.openarchives.org/rs/terms/">
            <sitemap>
              <loc>${SUB_SITEMAP}</loc>
              <rs:ln rel="api-catalog" href="${API_CATALOG}" />
            </sitemap>
          </sitemapindex>`,
          { status: 200, headers: { 'content-type': 'application/xml' } }
        );
      }
      if (url === SUB_SITEMAP) {
        return new Response('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>', {
          status: 200,
          headers: { 'content-type': 'application/xml' },
        });
      }
      if (url === API_CATALOG) {
        return new Response(
          JSON.stringify({
            linkset: [
              {
                anchor: API_CATALOG,
                item: [{ href: 'https://cat.example.org/feed/dataset' }],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/linkset+json' } }
        );
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const ctx = createMockContext(TARGET);
    ctx.linkRelations = [];
    await harvestDomainSitemap(ctx);

    expect(ctx.linkRelations.some((r) => r.rel === 'api-catalog' && r.href === API_CATALOG)).toBe(true);
    expect(ctx.linkRelations.some((r) => r.origin?.type === 'api-catalog' && r.href === 'https://cat.example.org/feed/dataset')).toBe(true);
  });
});
