import type { ExtractedRDF, LinkRelationOption } from '../core/types';
import { addObservedLink, type HarvesterContext } from './types';
import { RDF_ACCEPT, DEFAULT_USER_AGENT, WRX_STRATEGIES } from '../core/constants';
import { logger } from '../core/logger';
import { baseMime, isRDFMime } from '../core/utils';
import { parseRobotsTxtSitemaps } from '../parsers/robots-txt';
import { parseSitemapXml, type SitemapLink } from '../parsers/sitemap-xml';
import { parseLinksetJson, parseLinksetText } from '../parsers/rfc9264-linkset';

const SITEMAP_PLAN_URI = WRX_STRATEGIES.STEP_4_SITEMAP.uri;
const SITEMAP_PLAN_LABEL = WRX_STRATEGIES.STEP_4_SITEMAP.label;

function recordSitemapLinks(
  anchor: string,
  links: SitemapLink[],
  sourceUri: string,
  ctx: HarvesterContext,
  activityId: string
): { apiCatalogUris: string[]; linkIdsByHref: Map<string, string> } {
  const apiCatalogUris: string[] = [];
  const linkIdsByHref = new Map<string, string>();
  for (const link of links) {
    const opts: LinkRelationOption[] = [];
    if (link.type) opts.push({ name: 'type', value: link.type });
    if (link.profile) opts.push({ name: 'profile', value: link.profile });
    for (const relToken of link.rel) {
      const obs = addObservedLink(ctx, {
        anchor,
        rel: relToken,
        href: link.href,
        options: opts.length > 0 ? opts : undefined,
        style: 'declared',
        origin: { type: 'sitemap', sourceUri },
        activityId,
      });
      if (obs?.id && !linkIdsByHref.has(link.href)) {
        linkIdsByHref.set(link.href, obs.id);
      }
      if (relToken === 'api-catalog' && !apiCatalogUris.includes(link.href)) {
        apiCatalogUris.push(link.href);
      }
    }
  }
  return { apiCatalogUris, linkIdsByHref };
}

/**
 * Inspects an RFC 9727 `api-catalog` document discovered during Step 4.
 */
async function inspectApiCatalog(
  catalogUrl: string,
  ctx: HarvesterContext,
  parentActId: string
): Promise<void> {
  const visitedKey = `${catalogUrl}#api-catalog`;
  if (ctx.visitedUrls.has(visitedKey)) return;
  ctx.visitedUrls.add(visitedKey);

  const actId = ctx.tracker.startActivity('Step 4: API Catalog Inspection', SITEMAP_PLAN_URI, SITEMAP_PLAN_LABEL);
  ctx.tracker.recordUsage(actId, catalogUrl);
  ctx.tracker.recordInformedBy(actId, parentActId);
  ctx.lastActivityId = actId;

  try {
    logger.info({ url: catalogUrl, stage: 4 }, 'Stage 4: Inspecting api-catalog %s', catalogUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(ctx.timeout, 4000));
    const res = await fetch(catalogUrl, {
      headers: {
        'Accept': 'application/linkset+json, application/linkset;q=0.9, application/json;q=0.5',
        'User-Agent': ctx.userAgent || DEFAULT_USER_AGENT,
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) return;

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const body = await res.text();
    const isLinkset =
      ct.includes('linkset') ||
      (body.trim().startsWith('{') && body.includes('linkset'));
    if (!isLinkset) return;

    ctx.tracker.recordDerivation(catalogUrl, ctx.targetUri, actId, SITEMAP_PLAN_URI);

    const entries =
      ct.includes('application/linkset+json') || body.trim().startsWith('{')
        ? parseLinksetJson(body, catalogUrl)
        : parseLinksetText(body, catalogUrl);

    for (const entry of entries) {
      const opts: LinkRelationOption[] = [];
      if (entry.type) opts.push({ name: 'type', value: entry.type });
      if (entry.profile) opts.push({ name: 'profile', value: entry.profile });
      for (const relToken of entry.rel) {
        addObservedLink(ctx, {
          anchor: entry.anchor || catalogUrl,
          rel: relToken,
          href: entry.href,
          title: entry.title,
          options: opts.length > 0 ? opts : undefined,
          style: 'declared',
          origin: { type: 'api-catalog', sourceUri: catalogUrl },
          activityId: actId,
        });
      }
    }
  } catch {
    // Graceful fallback if /.well-known/api-catalog is unreachable
  } finally {
    ctx.tracker.endActivity(actId);
  }
}

export async function harvestDomainSitemap(ctx: HarvesterContext): Promise<ExtractedRDF[]> {
  const hits: ExtractedRDF[] = [];
  let origin: string;

  try {
    origin = new URL(ctx.conceptualUri || ctx.targetUri).origin;
  } catch {
    return hits;
  }

  const robotsUrl = `${origin}/robots.txt`;
  const sitemapQueue: Array<{ url: string; depth: number }> = [];
  const discoveredApiCatalogs = new Set<string>();

  // 1. Interrogate robots.txt
  const robotsActId = ctx.tracker.startActivity('Step 4: Host robots.txt Interrogation', SITEMAP_PLAN_URI, SITEMAP_PLAN_LABEL);
  if (ctx.lastActivityId) {
    ctx.tracker.recordInformedBy(robotsActId, ctx.lastActivityId);
  }
  ctx.lastActivityId = robotsActId;
  ctx.tracker.recordUsage(robotsActId, ctx.targetUri);

  try {
    logger.info({ url: robotsUrl, stage: 4 }, 'Stage 4: Fetching robots.txt %s', robotsUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ctx.timeout);
    const robotsRes = await fetch(robotsUrl, {
      headers: { 'User-Agent': ctx.userAgent || DEFAULT_USER_AGENT },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (robotsRes.ok) {
      const robotsText = await robotsRes.text();
      ctx.tracker.recordDerivation(robotsUrl, ctx.targetUri, robotsActId, SITEMAP_PLAN_URI);
      addObservedLink(ctx, {
        anchor: ctx.targetUri,
        rel: 'robots',
        href: robotsUrl,
        style: 'transport',
        origin: { type: 'transport', sourceUri: robotsUrl },
        activityId: robotsActId,
      });
      const sitemaps = parseRobotsTxtSitemaps(robotsText, origin);
      for (const s of sitemaps) {
        sitemapQueue.push({ url: s, depth: 1 });
        addObservedLink(ctx, {
          anchor: robotsUrl,
          rel: 'loc',
          href: s,
          style: 'transport',
          origin: { type: 'transport', sourceUri: robotsUrl },
          activityId: robotsActId,
        });
      }
    }
  } catch {
    // robots.txt error handled gracefully
  } finally {
    ctx.tracker.endActivity(robotsActId);
  }

  // Fallback to /sitemap.xml if no sitemaps found in robots.txt
  if (sitemapQueue.length === 0) {
    sitemapQueue.push({ url: `${origin}/sitemap.xml`, depth: 1 });
  }

  // 2. Traverse Sitemaps
  const visitedSitemaps = new Set<string>();
  const sitemapActId = ctx.tracker.startActivity(SITEMAP_PLAN_LABEL, SITEMAP_PLAN_URI, SITEMAP_PLAN_LABEL);
  ctx.tracker.recordUsage(sitemapActId, robotsUrl);
  ctx.tracker.recordInformedBy(sitemapActId, robotsActId);
  ctx.lastActivityId = sitemapActId;

  try {
    while (sitemapQueue.length > 0 && visitedSitemaps.size < 50) {
      const item = sitemapQueue.shift()!;
      if (visitedSitemaps.has(item.url)) continue;
      visitedSitemaps.add(item.url);

      try {
        logger.info({ url: item.url, depth: item.depth, stage: 4 }, 'Stage 4: Fetching sitemap %s', item.url);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), ctx.timeout);
        const res = await fetch(item.url, {
          headers: {
            'Accept': 'application/xml, text/xml;q=0.9, */*;q=0.1',
            'User-Agent': ctx.userAgent || DEFAULT_USER_AGENT,
          },
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (!res.ok) continue;

        const xmlText = await res.text();
        ctx.tracker.recordDerivation(item.url, robotsUrl, sitemapActId, SITEMAP_PLAN_URI);

        const parsed = parseSitemapXml(xmlText, item.url, [ctx.targetUri, ctx.conceptualUri]);

        // Expand sub-sitemaps and capture <rs:ln> links on <sitemapindex>
        if (parsed.isIndex) {
          for (const entry of parsed.sitemapEntries ?? []) {
            const { apiCatalogUris } = recordSitemapLinks(entry.loc, entry.links, item.url, ctx, sitemapActId);
            for (const c of apiCatalogUris) discoveredApiCatalogs.add(c);
          }

          if (item.depth < 2) {
            for (const sub of parsed.sitemapUrls) {
              if (!visitedSitemaps.has(sub)) {
                sitemapQueue.push({ url: sub, depth: item.depth + 1 });
                addObservedLink(ctx, {
                  anchor: item.url,
                  rel: 'loc',
                  href: sub,
                  style: 'transport',
                  origin: { type: 'transport', sourceUri: item.url },
                  activityId: sitemapActId,
                });
              }
            }
          }
          continue;
        }

        // Process matching <url> links
        for (const urlEntry of parsed.matchedUrls) {
          addObservedLink(ctx, {
            anchor: item.url,
            rel: 'loc',
            href: urlEntry.loc,
            style: 'transport',
            origin: { type: 'transport', sourceUri: item.url },
            activityId: sitemapActId,
          });

          const { apiCatalogUris, linkIdsByHref } = recordSitemapLinks(
            urlEntry.loc,
            urlEntry.links,
            item.url,
            ctx,
            sitemapActId
          );
          for (const c of apiCatalogUris) discoveredApiCatalogs.add(c);

          for (const link of urlEntry.links) {
            if (ctx.visitedUrls.has(link.href)) continue;
            ctx.visitedUrls.add(link.href);

            try {
              logger.info({ url: link.href, stage: 4 }, 'Stage 4: Fetching sitemap link target %s', link.href);
              const linkController = new AbortController();
              const linkTimer = setTimeout(() => linkController.abort(), ctx.timeout);
              const metaRes = await fetch(link.href, {
                headers: {
                  'Accept': RDF_ACCEPT,
                  'User-Agent': ctx.userAgent || DEFAULT_USER_AGENT,
                },
                signal: linkController.signal,
              });
              clearTimeout(linkTimer);

              if (metaRes.ok) {
                const mime = baseMime(metaRes.headers.get('content-type') || '');
                const body = await metaRes.text();

                if (isRDFMime(mime) && body.trim().length > 0) {
                  const outputUri = `${ctx.targetUri}#metadata`;
                  const triggerLinkId = linkIdsByHref.get(link.href);

                  ctx.tracker.recordDerivation(link.href, item.url, sitemapActId, SITEMAP_PLAN_URI);
                  if (triggerLinkId) {
                    ctx.tracker.recordDerivation(link.href, triggerLinkId, sitemapActId, SITEMAP_PLAN_URI);
                  }
                  ctx.tracker.recordOutput(
                    outputUri,
                    body,
                    sitemapActId,
                    SITEMAP_PLAN_URI,
                    link.href,
                    triggerLinkId ? [triggerLinkId] : []
                  );

                  hits.push({
                    uri: ctx.targetUri,
                    url: metaRes.url || link.href,
                    content: body,
                    mime,
                    format: mime,
                    source: 'sitemap-signposting',
                  });
                }
              }
            } catch {
              // Ignore single target failure
            }
          }
        }
      } catch {
        // Ignore single sitemap failure
      }
    }

    // 3. RT-P07: Inspect discovered api-catalogs or /.well-known/api-catalog in exhaustive mode
    if (ctx.all) {
      discoveredApiCatalogs.add(`${origin}/.well-known/api-catalog`);
    }
    for (const catalogUrl of discoveredApiCatalogs) {
      await inspectApiCatalog(catalogUrl, ctx, sitemapActId);
    }
  } finally {
    ctx.tracker.endActivity(sitemapActId);
  }

  return hits;
}
