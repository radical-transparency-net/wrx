import { describe, expect, test, afterEach } from 'bun:test';
import { extractRDF, extractAllRDF, extractProfileRDF } from './pipeline';
import { extractComposedProfileUrisFromRdf } from './harvesters/profile-composition';
import { WRX_STRATEGIES } from './core/constants';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('Cascading Discovery Pipeline', () => {
  test('first-hit mode short-circuits at Stage 1 when direct conneg succeeds', async () => {
    let fetchCount = 0;
    const URI = 'https://example.org/conneg-hit';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      fetchCount++;
      const url = String(input);
      if (url === URI) {
        return new Response('@prefix ex: <http://ex.org/> . ex:a ex:b ex:c .', {
          headers: { 'content-type': 'text/turtle' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const hit = await extractRDF(URI);

    expect(hit).not.toBeNull();
    expect(hit?.source).toBe('content-negotiation');
    expect(hit?.provenance).toBeDefined();
    expect(hit?.provenance).toContain('@prefix prov: <http://www.w3.org/ns/prov#>');
    expect(hit?.provenance).not.toContain('@prefix wrx:');
    expect(fetchCount).toBeLessThanOrEqual(2);
  });

  test('first-hit mode falls through to Stage 2 (Link Header) when Stage 1 is HTML', async () => {
    const URI = 'https://example.org/link-hit';
    const META = 'https://example.org/meta.ttl';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === URI) {
        return new Response('<html><body>Landing page</body></html>', {
          headers: {
            'content-type': 'text/html',
            'link': `<${META}>; rel="describedby"; type="text/turtle"`,
          },
        });
      }
      if (url === META) {
        return new Response('@prefix dcat: <http://www.w3.org/ns/dcat#> .', {
          headers: { 'content-type': 'text/turtle' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const hit = await extractRDF(URI);

    expect(hit).not.toBeNull();
    expect(hit?.source).toBe('signposting-link-header');
    expect(hit?.url).toBe(META);
    expect(hit?.provenance).toContain('prov:wasDerivedFrom');
  });

  test('exhaustive mode executes all stages and returns overview', async () => {
    const URI = 'https://example.org/exhaustive-test';
    const SITEMAP = 'https://example.org/sitemap.xml';
    const META = 'https://example.org/meta.ttl';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === URI) {
        return new Response('<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"Dataset"}</script></head></html>', {
          headers: {
            'content-type': 'text/html',
            'link': `<${META}>; rel="describedby"; type="text/turtle"`,
          },
        });
      }
      if (url === META) {
        return new Response('@prefix ex: <http://example.org/> .', {
          headers: { 'content-type': 'text/turtle' },
        });
      }
      if (url === 'https://example.org/robots.txt') {
        return new Response(`Sitemap: ${SITEMAP}`, { status: 200 });
      }
      if (url === SITEMAP) {
        return new Response('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>', { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const overview = await extractAllRDF(URI);

    expect(overview).toBeDefined();
    expect(overview.found.length).toBeGreaterThanOrEqual(2);
    expect(overview.trace).toHaveLength(4);
    expect(overview.provenance).toBeDefined();
    expect(overview.provenance).toContain('@prefix prov: <http://www.w3.org/ns/prov#>');
  });

  test('resolves conceptual URI when starting with .ttl and matches in sitemap', async () => {
    const TARGET = 'https://example.org/data/item.ttl';
    const CONCEPTUAL = 'https://example.org/data/item';
    const ROBOTS = 'https://example.org/robots.txt';
    const SITEMAP = 'https://example.org/sitemap.xml';
    const META_TTL = 'https://example.org/rdf/item.ttl';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === TARGET) {
        return new Response('Not found', { status: 404 });
      }
      if (url === CONCEPTUAL) {
        return new Response('<html><body>No direct RDF</body></html>', {
          headers: { 'content-type': 'text/html' },
        });
      }
      if (url === ROBOTS) {
        return new Response(`Sitemap: ${SITEMAP}`, { status: 200 });
      }
      if (url === SITEMAP) {
        return new Response(`
          <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
                  xmlns:xhtml="http://www.w3.org/1999/xhtml">
            <url>
              <loc>${CONCEPTUAL}</loc>
              <xhtml:link rel="describedby" href="${META_TTL}" />
            </url>
          </urlset>
        `, { status: 200, headers: { 'content-type': 'application/xml' } });
      }
      if (url === META_TTL) {
        return new Response('@prefix ex: <http://example.org/deep/> .', {
          headers: { 'content-type': 'text/turtle' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const hit = await extractRDF(TARGET);

    expect(hit).not.toBeNull();
    expect(hit?.source).toBe('sitemap-signposting');
    expect(hit?.url).toBe(META_TTL);
  });

  test('records cascading WRX_STRATEGIES plans and chains prov:wasInformedBy across steps', async () => {
    const URI = 'https://example.org/steps-chain';
    const META = 'https://example.org/steps-chain.ttl';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === URI) {
        return new Response('<html><body>Landing</body></html>', {
          headers: {
            'content-type': 'text/html',
            'link': `<${META}>; rel="describedby"; type="text/turtle"`,
          },
        });
      }
      if (url === META) {
        return new Response('@prefix ex: <https://example.org/> . ex:a ex:b ex:c .', {
          headers: { 'content-type': 'text/turtle' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const overview = await extractAllRDF(URI);
    expect(overview.provenance).toContain(WRX_STRATEGIES.STEP_1_CONNEG.uri);
    expect(overview.provenance).toContain(WRX_STRATEGIES.STEP_2_LINK_HEADER.uri);
    expect(overview.provenance).toContain(WRX_STRATEGIES.STEP_3_HTML.uri);
    expect(overview.provenance).toContain(WRX_STRATEGIES.STEP_4_SITEMAP.uri);
    expect(overview.provenance).toContain('prov:wasInformedBy');
    expect(overview.provenance).toContain('rtwl:Linkset');
  });

  test('extractComposedProfileUrisFromRdf extracts schema:hasPart and prof:isProfileOf from Turtle and JSON-LD', () => {
    const ttl = `
      @prefix schema: <https://schema.org/> .
      @prefix prof: <http://www.w3.org/ns/dx/prof/> .
      <https://example.org/p/parent>
        schema:hasPart <https://example.org/p/child-a> ;
        prof:isProfileOf <https://example.org/p/base-b> .
    `;
    const fromTtl = extractComposedProfileUrisFromRdf(ttl, 'text/turtle', 'https://example.org/p/parent');
    expect(fromTtl).toEqual([
      'https://example.org/p/child-a',
      'https://example.org/p/base-b',
    ]);

    const jsonld = JSON.stringify({
      '@id': 'https://example.org/p/parent',
      'schema:hasPart': [{ '@id': 'https://example.org/p/child-json' }],
      'prof:isProfileOf': 'https://example.org/p/base-json',
    });
    const fromJson = extractComposedProfileUrisFromRdf(jsonld, 'application/ld+json', 'https://example.org/p/parent');
    expect(fromJson).toEqual([
      'https://example.org/p/child-json',
      'https://example.org/p/base-json',
    ]);
  });

  test('extractProfileRDF recursively harvests RDF from declared and underlying composed profiles (cycle-safe)', async () => {
    const TARGET = 'https://example.org/dataset/obs-1';
    const P1 = 'https://example.org/profiles/marine-parent';
    const P2 = 'https://example.org/profiles/tabular-child';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === TARGET) {
        return new Response('@prefix ex: <https://example.org/data/> . ex:obs ex:value "42" .', {
          headers: {
            'content-type': 'text/turtle',
            'link': `<${P1}>; rel="profile"`,
          },
        });
      }
      if (url === P1) {
        return new Response(
          `
            @prefix prof: <http://www.w3.org/ns/dx/prof/> .
            @prefix schema: <https://schema.org/> .
            <${P1}> a prof:Profile ; schema:hasPart <${P2}> .
          `,
          { headers: { 'content-type': 'text/turtle' } }
        );
      }
      if (url === P2) {
        return new Response(
          `
            @prefix prof: <http://www.w3.org/ns/dx/prof/> .
            @prefix schema: <https://schema.org/> .
            <${P2}> a prof:Profile ; prof:isProfileOf <${P1}> .
          `,
          { headers: { 'content-type': 'text/turtle' } }
        );
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const result = await extractProfileRDF(TARGET);
    const joined = result.found.map((d) => d.content).join('\n');
    expect(result.found).toHaveLength(2);
    expect(joined).toContain(P1);
    expect(joined).toContain(P2);
    expect(joined).not.toContain('ex:value "42"');
    expect(result.profileComposition?.all).toEqual(expect.arrayContaining([P1, P2]));
    expect(result.provenance).toContain(WRX_STRATEGIES.STEP_5_PROFILE.uri);
  });
});
