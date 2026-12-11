import type { ExtractedRDF, LinkRelationOption } from '../core/types';
import { addObservedLink, type HarvesterContext } from './types';
import { RDF_ACCEPT, DEFAULT_USER_AGENT, WRX_STRATEGIES } from '../core/constants';
import { logger } from '../core/logger';
import { baseMime, isRDFMime, isLinksetMime } from '../core/utils';
import { resolveRdfFormat } from '../core/mime';
import {
  parseRfc8288LinkHeader,
  findLinkRelations,
  getSelfConceptualUri,
  type ParsedWebLink,
} from '../parsers/rfc8288-link';
import {
  parseLinksetJson,
  parseLinksetText,
  filterLinksetForTarget,
  type LinksetEntry,
} from '../parsers/rfc9264-linkset';

const STEP_2_PLAN_URI = WRX_STRATEGIES.STEP_2_LINK_HEADER.uri;
const STEP_2_PLAN_LABEL = WRX_STRATEGIES.STEP_2_LINK_HEADER.label;

const DEFAULT_MAX_LINKSET_DEPTH = 3;
const DEFAULT_MAX_LINKSETS = 15;

function buildLinkOptions(item: Record<string, unknown>): LinkRelationOption[] | undefined {
  const skip = new Set(['uri', 'href', 'rel', 'anchor', 'title', 'hreflang', 'media']);
  const opts: LinkRelationOption[] = [];
  for (const [k, v] of Object.entries(item)) {
    if (skip.has(k) || v === undefined || v === null) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      const val = String(v).trim();
      if (val) opts.push({ name: k, value: val });
    }
  }
  return opts.length > 0 ? opts : undefined;
}

function recordParsedWebLinks(
  links: ParsedWebLink[],
  defaultAnchor: string,
  originType: 'link-header' | 'linkset',
  sourceUri: string,
  ctx: HarvesterContext,
  activityId: string
): Map<string, string> {
  const idsByHref = new Map<string, string>();
  for (const link of links) {
    const opts = buildLinkOptions(link);
    for (const relToken of link.rel) {
      const obs = addObservedLink(ctx, {
        anchor: link.anchor || defaultAnchor,
        rel: relToken,
        href: link.uri,
        title: link.title,
        hreflang: typeof link.hreflang === 'string' ? link.hreflang : undefined,
        media: typeof link.media === 'string' ? link.media : undefined,
        options: opts,
        style: 'declared',
        origin: { type: originType, sourceUri },
        activityId,
      });
      if (obs?.id) {
        if (!idsByHref.has(link.uri)) {
          idsByHref.set(link.uri, obs.id);
        }
        idsByHref.set(`${relToken}::${link.uri}`, obs.id);
      }
    }
  }
  return idsByHref;
}

function recordLinksetEntries(
  entries: LinksetEntry[],
  sourceUri: string,
  ctx: HarvesterContext,
  activityId: string
): Map<string, string> {
  const idsByHref = new Map<string, string>();
  for (const entry of entries) {
    const opts = buildLinkOptions(entry);
    for (const relToken of entry.rel) {
      const obs = addObservedLink(ctx, {
        anchor: entry.anchor || sourceUri,
        rel: relToken,
        href: entry.href,
        title: entry.title,
        hreflang: typeof entry.hreflang === 'string' ? entry.hreflang : undefined,
        media: typeof entry.media === 'string' ? entry.media : undefined,
        options: opts,
        style: 'declared',
        origin: { type: 'linkset', sourceUri },
        activityId,
      });
      if (obs?.id) {
        if (!idsByHref.has(entry.href)) {
          idsByHref.set(entry.href, obs.id);
        }
        idsByHref.set(`${relToken}::${entry.href}`, obs.id);
      }
    }
  }
  return idsByHref;
}

function looksLikeChildLinkset(entry: LinksetEntry): boolean {
  if (!entry.rel.includes('item')) return false;
  if (entry.type && (isLinksetMime(entry.type) || entry.type.includes('linkset'))) {
    return true;
  }
  const lowerHref = entry.href.toLowerCase();
  return (
    lowerHref.endsWith('.ls.json') ||
    lowerHref.endsWith('.linkset.json') ||
    lowerHref.includes('linkset')
  );
}

async function fetchMetadataTarget(
  targetUrl: string,
  ctx: HarvesterContext,
  actId: string,
  planUri: string,
  derivedFromUri: string,
  sourceLabel: string,
  declaredType?: string,
  triggerLinkId?: string
): Promise<ExtractedRDF | null> {
  const visitedKey = `${targetUrl}#rdf:${declaredType || ''}`;
  if (ctx.visitedUrls.has(visitedKey)) return null;
  ctx.visitedUrls.add(visitedKey);

  try {
    logger.info({ url: targetUrl, source: sourceLabel, stage: 2 }, 'Stage 2: Fetching metadata target %s', targetUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ctx.timeout);
    const acceptHeader = declaredType
      ? `${declaredType}, ${RDF_ACCEPT}`
      : RDF_ACCEPT;

    const res = await fetch(targetUrl, {
      headers: {
        'Accept': acceptHeader,
        'User-Agent': ctx.userAgent || DEFAULT_USER_AGENT,
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) return null;

    const rawCt = res.headers.get('content-type') || '';
    const mime = baseMime(rawCt);
    const body = await res.text();

    const format = resolveRdfFormat(mime, declaredType, body);

    if ((isRDFMime(mime) || format) && body.trim().length > 0) {
      const finalFormat = format || mime;
      const outputUri = `${ctx.targetUri}#metadata`;

      ctx.tracker.recordDerivation(targetUrl, derivedFromUri, actId, planUri);
      if (triggerLinkId) {
        ctx.tracker.recordDerivation(targetUrl, triggerLinkId, actId, planUri);
      }
      ctx.tracker.recordOutput(
        outputUri,
        body,
        actId,
        planUri,
        targetUrl,
        triggerLinkId ? [triggerLinkId] : []
      );

      return {
        uri: ctx.targetUri,
        url: res.url || targetUrl,
        content: body,
        mime: finalFormat,
        format: finalFormat,
        source: sourceLabel,
      };
    }
  } catch {
    // Graceful error fallback
  }

  return null;
}

/**
 * Recursively harvests an RFC 9264 Linkset and any split child linksets
 * linked via `rel="item"` according to **RT-P08 (Large Linkset Split-up)**:
 * https://radical-transparency.net/spec-linkset-usage-patterns/#rt-p08
 *
 * Guarded by a shared `visitedUrls` set, `maxDepth` (default 3), and
 * `maxLinksets` (default 15) to guarantee termination on cyclic linksets.
 */
export async function harvestLinksetRecursive(
  linksetUrl: string,
  ctx: HarvesterContext,
  parentActId: string,
  depth = 0,
  state: { count: number; maxDepth: number; maxLinksets: number } = {
    count: 0,
    maxDepth: DEFAULT_MAX_LINKSET_DEPTH,
    maxLinksets: DEFAULT_MAX_LINKSETS,
  }
): Promise<{ hits: ExtractedRDF[]; citeAsUris: string[] }> {
  const hits: ExtractedRDF[] = [];
  const citeAsUris: string[] = [];

  if (depth > state.maxDepth || state.count >= state.maxLinksets) {
    return { hits, citeAsUris };
  }

  const visitedKey = `${linksetUrl}#linkset`;
  if (ctx.visitedUrls.has(visitedKey)) {
    return { hits, citeAsUris };
  }
  ctx.visitedUrls.add(visitedKey);
  state.count += 1;

  const planUri = STEP_2_PLAN_URI;
  const actLabel =
    depth > 0
      ? `Step 2: Split Linkset Fragment (depth ${depth})`
      : 'Step 2: RFC 9264 Linkset Resolution';
  const linksetActId = ctx.tracker.startActivity(actLabel, planUri, STEP_2_PLAN_LABEL);
  ctx.tracker.recordUsage(linksetActId, linksetUrl);
  ctx.tracker.recordInformedBy(linksetActId, parentActId);
  ctx.lastActivityId = linksetActId;
  if (linksetUrl !== ctx.targetUri) {
    ctx.tracker.recordDerivation(linksetUrl, ctx.targetUri, linksetActId, planUri);
  }

  try {
    logger.info({ url: linksetUrl, depth, stage: 2 }, 'Stage 2: Resolving RFC 9264 linkset %s', linksetUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ctx.timeout);
    const res = await fetch(linksetUrl, {
      headers: {
        'Accept': 'application/linkset+json, application/linkset;q=0.9, text/plain;q=0.5',
        'User-Agent': ctx.userAgent || DEFAULT_USER_AGENT,
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return { hits, citeAsUris };
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const bodyText = await res.text();
    const isLinkset =
      contentType.includes('application/linkset') ||
      contentType.includes('application/ld+json') ||
      (bodyText.trim().startsWith('{') && bodyText.includes('linkset'));

    if (!isLinkset) {
      return { hits, citeAsUris };
    }

    const entries =
      contentType.includes('application/linkset+json') ||
      contentType.includes('application/ld+json') ||
      bodyText.trim().startsWith('{')
        ? parseLinksetJson(bodyText, linksetUrl)
        : parseLinksetText(bodyText, linksetUrl);

    const matched = filterLinksetForTarget(entries, ctx.targetUri, ctx.conceptualUri);
    const activeEntries = matched.length > 0 ? matched : entries;

    // Record all entries in exhaustive mode (to capture webmap topology),
    // or matched + structural entries in single-hit mode.
    let linksetLinkIds: Map<string, string>;
    if (ctx.all) {
      linksetLinkIds = recordLinksetEntries(entries, linksetUrl, ctx, linksetActId);
    } else {
      linksetLinkIds = recordLinksetEntries(activeEntries, linksetUrl, ctx, linksetActId);
      const structuralEntries = entries.filter(
        (e) =>
          (e.rel.includes('item') || e.rel.includes('collection')) &&
          !activeEntries.includes(e)
      );
      if (structuralEntries.length > 0) {
        const extraIds = recordLinksetEntries(structuralEntries, linksetUrl, ctx, linksetActId);
        for (const [k, v] of extraIds) {
          if (!linksetLinkIds.has(k)) linksetLinkIds.set(k, v);
        }
      }
    }

    for (const item of activeEntries) {
      if (item.rel.includes('cite-as') && !citeAsUris.includes(item.href)) {
        citeAsUris.push(item.href);
      }

      if (looksLikeChildLinkset(item)) {
        const childRes = await harvestLinksetRecursive(
          item.href,
          ctx,
          linksetActId,
          depth + 1,
          state
        );
        hits.push(...childRes.hits);
        for (const c of childRes.citeAsUris) {
          if (!citeAsUris.includes(c)) citeAsUris.push(c);
        }
        continue;
      }

      if (
        item.rel.includes('describedby') ||
        item.rel.includes('alternate') ||
        item.rel.includes('item')
      ) {
        const hit = await fetchMetadataTarget(
          item.href,
          ctx,
          linksetActId,
          planUri,
          linksetUrl,
          'linkset',
          item.type,
          linksetLinkIds.get(item.href)
        );
        if (hit) hits.push(hit);
      }
    }
  } catch {
    // Linkset resolution failure handled gracefully
  } finally {
    ctx.tracker.endActivity(linksetActId);
  }

  return { hits, citeAsUris };
}

/**
 * Dereferences `rel="cite-as"` persistent identifier URIs as a fallback
 * according to **RT-P04 (No Landing Page Solution)**:
 * https://radical-transparency.net/spec-linkset-usage-patterns/#rt-p04
 *
 * Negotiates RDF directly from the PID URI or inspects any `Link` headers
 * (`describedby` / `linkset`) exposed by the PID resolver.
 */
export async function tryCiteAsFallback(
  citeAsUris: string[],
  ctx: HarvesterContext,
  parentActId: string,
  citeAsLinkIds?: Map<string, string>
): Promise<ExtractedRDF[]> {
  const hits: ExtractedRDF[] = [];
  const uniquePids = Array.from(new Set(citeAsUris.map((u) => u.trim()).filter(Boolean)));
  if (uniquePids.length === 0) return hits;

  const citeActId = ctx.tracker.startActivity('Step 2: Cite-As PID Fallback', STEP_2_PLAN_URI, STEP_2_PLAN_LABEL);
  ctx.tracker.recordInformedBy(citeActId, parentActId);
  ctx.lastActivityId = citeActId;

  try {
    for (const pidUri of uniquePids) {
      const visitedKey = `${pidUri}#citeas`;
      if (ctx.visitedUrls.has(visitedKey)) continue;
      ctx.visitedUrls.add(visitedKey);

      const citeLinkId = citeAsLinkIds?.get(`cite-as::${pidUri}`) ?? citeAsLinkIds?.get(pidUri);
      ctx.tracker.recordUsage(citeActId, pidUri);
      ctx.tracker.recordDerivation(pidUri, ctx.targetUri, citeActId, STEP_2_PLAN_URI);
      if (citeLinkId) {
        ctx.tracker.recordDerivation(pidUri, citeLinkId, citeActId, STEP_2_PLAN_URI);
      }

      try {
        logger.info({ url: pidUri, stage: 2 }, 'Stage 2: Dereferencing cite-as PID %s', pidUri);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), ctx.timeout);
        const res = await fetch(pidUri, {
          headers: {
            'Accept': `${RDF_ACCEPT}, text/html;q=0.8, */*;q=0.1`,
            'User-Agent': ctx.userAgent || DEFAULT_USER_AGENT,
          },
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (res.url && res.url !== pidUri) {
          addObservedLink(ctx, {
            anchor: pidUri,
            rel: 'redirect',
            href: res.url,
            style: 'transport',
            origin: { type: 'transport', sourceUri: pidUri },
            activityId: citeActId,
          });
        }

        if (!res.ok) continue;

        const mime = baseMime(res.headers.get('content-type') || '');
        const linkHdr = res.headers.get('link');
        const body = await res.text();
        const format = resolveRdfFormat(mime, undefined, body);

        if ((isRDFMime(mime) || format) && body.trim().length > 0) {
          const finalFormat = format || mime;
          ctx.tracker.recordOutput(
            `${ctx.targetUri}#metadata-citeas`,
            body,
            citeActId,
            STEP_2_PLAN_URI,
            pidUri,
            citeLinkId ? [citeLinkId] : []
          );
          hits.push({
            uri: ctx.targetUri,
            url: res.url || pidUri,
            content: body,
            mime: finalFormat,
            format: finalFormat,
            source: 'cite-as-pid',
          });
          if (!ctx.all) return hits;
        }

        if (linkHdr) {
          const pidLinks = parseRfc8288LinkHeader(linkHdr, res.url || pidUri);
          const pidLinkIds = recordParsedWebLinks(
            pidLinks,
            res.url || pidUri,
            'link-header',
            pidUri,
            ctx,
            citeActId
          );
          for (const d of findLinkRelations(pidLinks, 'describedby')) {
            const metaHit = await fetchMetadataTarget(
              d.uri,
              ctx,
              citeActId,
              STEP_2_PLAN_URI,
              pidUri,
              'cite-as-pid',
              d.type,
              pidLinkIds.get(`describedby::${d.uri}`) ?? pidLinkIds.get(d.uri)
            );
            if (metaHit) {
              hits.push(metaHit);
              if (!ctx.all) return hits;
            }
          }
        }
      } catch {
        // Ignore single PID fetch error
      }
    }
  } finally {
    ctx.tracker.endActivity(citeActId);
  }

  return hits;
}

export async function harvestLinkHeaders(ctx: HarvesterContext): Promise<ExtractedRDF[]> {
  const hits: ExtractedRDF[] = [];
  const linkHeader = ctx.initialResponse?.headers.get('link');

  const actId = ctx.tracker.startActivity(STEP_2_PLAN_LABEL, STEP_2_PLAN_URI, STEP_2_PLAN_LABEL);
  if (ctx.lastActivityId) {
    ctx.tracker.recordInformedBy(actId, ctx.lastActivityId);
  }
  ctx.lastActivityId = actId;
  ctx.tracker.recordUsage(actId, ctx.targetUri);

  try {
    const parsedLinks = linkHeader ? parseRfc8288LinkHeader(linkHeader, ctx.targetUri) : [];
    const headerLinkIds = recordParsedWebLinks(parsedLinks, ctx.targetUri, 'link-header', ctx.targetUri, ctx, actId);

    // 1. Check for rel="self" to update conceptual URI
    const selfUri = getSelfConceptualUri(parsedLinks, ctx.targetUri);
    if (selfUri) {
      ctx.conceptualUri = selfUri;
    }

    const citeAsUris: string[] = findLinkRelations(parsedLinks, 'cite-as').map((l) => l.uri);

    // 2. Process rel="describedby" links and rel="profile" with RDF mime
    const describedByLinks = findLinkRelations(parsedLinks, 'describedby');
    for (const p of findLinkRelations(parsedLinks, 'profile')) {
      if (p.type && isRDFMime(p.type)) {
        describedByLinks.push(p);
      }
    }

    for (const link of describedByLinks) {
      const hit = await fetchMetadataTarget(
        link.uri,
        ctx,
        actId,
        STEP_2_PLAN_URI,
        ctx.targetUri,
        'signposting-link-header',
        link.type,
        headerLinkIds.get(link.uri)
      );
      if (hit) {
        hits.push(hit);
        if (!ctx.all) {
          return hits;
        }
      }
    }

    // 3. Process linkset candidates (including RT-P08 recursive split linksets)
    const linksetCandidates = new Set<string>();
    const linksetLinks = findLinkRelations(parsedLinks, 'linkset');
    for (const link of linksetLinks) {
      linksetCandidates.add(link.uri);
    }
    for (const link of findLinkRelations(parsedLinks, 'profile')) {
      if (link.type && (isLinksetMime(link.type) || link.type.includes('linkset'))) {
        linksetCandidates.add(link.uri);
      }
    }

    // Probing targetUri itself for linkset content negotiation (RFC 9264 §4.2 / §5)
    if (linksetCandidates.size === 0 || ctx.all) {
      linksetCandidates.add(ctx.targetUri);
    }

    const linksetState = {
      count: 0,
      maxDepth: ctx.all ? DEFAULT_MAX_LINKSET_DEPTH : 2,
      maxLinksets: DEFAULT_MAX_LINKSETS,
    };

    for (const linksetUrl of linksetCandidates) {
      const res = await harvestLinksetRecursive(linksetUrl, ctx, actId, 0, linksetState);
      hits.push(...res.hits);
      for (const c of res.citeAsUris) {
        if (!citeAsUris.includes(c)) citeAsUris.push(c);
      }
      if (hits.length > 0 && !ctx.all) {
        return hits;
      }
    }

    // 4. cite-as PID fallback when no RDF was resolved yet (or in exhaustive mode)
    if ((hits.length === 0 || ctx.all) && citeAsUris.length > 0) {
      const citeHits = await tryCiteAsFallback(citeAsUris, ctx, actId, headerLinkIds);
      hits.push(...citeHits);
    }
  } finally {
    ctx.tracker.endActivity(actId);
  }

  return hits;
}
