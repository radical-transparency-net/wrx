import { DEFAULT_USER_AGENT, RDF_ACCEPT, WRX_STRATEGIES } from '../core/constants';
import { logger } from '../core/logger';
import { resolveRdfFormat } from '../core/mime';
import type {
  ExtractedRDF,
  LinkRelationObservation,
  LinkRelationOption,
  ProfileCompositionNode,
  ProfileCompositionResult,
} from '../core/types';
import { baseMime, isRDFMime } from '../core/utils';
import { parseHtmlDiscovery } from '../parsers/html-link';
import { findLinkRelations, parseRfc8288LinkHeader, type ParsedWebLink } from '../parsers/rfc8288-link';
import {
  filterLinksetForTarget,
  parseLinksetJson,
  parseLinksetText,
  type LinksetEntry,
} from '../parsers/rfc9264-linkset';
import { addObservedLink, type HarvesterContext } from './types';

const STEP_5_PLAN_URI = WRX_STRATEGIES.STEP_5_PROFILE.uri;
const STEP_5_PLAN_LABEL = WRX_STRATEGIES.STEP_5_PROFILE.label;

const DX_PROF_PROFILE_URI = 'http://www.w3.org/ns/dx/prof/Profile';
const HAS_PART_REL_URIS = new Set([
  'http://schema.org/haspart',
  'https://schema.org/haspart',
]);

export interface ProfileCompositionOptions {
  /** Maximum BFS traversal depth across `schema:hasPart` / `prof:isProfileOf` chains. Default: 4 */
  maxDepth?: number;
  /** Maximum distinct profile URIs to dereference to prevent unbounded crawls. Default: 20 */
  maxProfiles?: number;
  /** When true, harvests RDF triples for every discovered and composed profile URI. */
  harvestRdf?: boolean;
  /** Optional map of seed profile URI -> triggering `rtwl:WebLink` entity URI. */
  seedLinkIds?: Map<string, string>;
}

function tryResolveUrl(raw: string, baseUri: string): string | null {
  const cleaned = raw.trim();
  if (!cleaned || cleaned.startsWith('_:')) return null;
  try {
    return new URL(cleaned, baseUri).toString();
  } catch {
    return null;
  }
}

/**
 * Extracts composed profile URIs (`schema:hasPart`, `prof:isProfileOf`) from raw RDF
 * payloads (Turtle, N-Triples, N3, JSON-LD, RDF/XML) with zero external parser deps.
 */
export function extractComposedProfileUrisFromRdf(
  content: string,
  mime: string,
  baseUri: string
): string[] {
  const results = new Set<string>();
  const trimmed = content.trim();
  if (!trimmed) return [];

  const lowerMime = (mime || '').toLowerCase();

  // 1. JSON-LD path
  if (lowerMime.includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const json = JSON.parse(trimmed);
      const targetKeys = new Set([
        'hasPart',
        'schema:hasPart',
        'http://schema.org/hasPart',
        'https://schema.org/hasPart',
        'isProfileOf',
        'prof:isProfileOf',
        'http://www.w3.org/ns/dx/prof/isProfileOf',
      ]);
      const visit = (node: unknown) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          for (const item of node) visit(item);
          return;
        }
        const rec = node as Record<string, unknown>;
        for (const [key, val] of Object.entries(rec)) {
          if (targetKeys.has(key)) {
            const items = Array.isArray(val) ? val : [val];
            for (const entry of items) {
              if (typeof entry === 'string') {
                const resolved = tryResolveUrl(entry, baseUri);
                if (resolved) results.add(resolved);
              } else if (entry && typeof entry === 'object') {
                const idVal = (entry as Record<string, unknown>)['@id'] ?? (entry as Record<string, unknown>).id;
                if (typeof idVal === 'string') {
                  const resolved = tryResolveUrl(idVal, baseUri);
                  if (resolved) results.add(resolved);
                }
              }
            }
          }
          visit(val);
        }
      };
      visit(json);
      return [...results];
    } catch {
      // Fall through to text scanners
    }
  }

  // 2. RDF/XML path
  if (lowerMime.includes('rdf+xml') || (trimmed.startsWith('<') && trimmed.includes('rdf:RDF'))) {
    const xmlRegex = /<(?:[\w-]+:)?(?:hasPart|isProfileOf)\b[^>]*rdf:resource=["']([^"']+)["']/gi;
    let m: RegExpExecArray | null;
    while ((m = xmlRegex.exec(trimmed)) !== null) {
      const resolved = tryResolveUrl(m[1], baseUri);
      if (resolved) results.add(resolved);
    }
    return [...results];
  }

  // 3. Turtle / N-Triples / N3 path
  const schemaPrefixes = new Set<string>(['schema']);
  const profPrefixes = new Set<string>(['prof']);
  const prefixRegex = /(?:@prefix|PREFIX)\s+([a-zA-Z0-9_-]*):\s*<([^>]+)>/gi;
  let pm: RegExpExecArray | null;
  while ((pm = prefixRegex.exec(trimmed)) !== null) {
    const pfx = pm[1];
    const ns = pm[2].toLowerCase();
    if (ns === 'http://schema.org/' || ns === 'https://schema.org/') {
      schemaPrefixes.add(pfx);
    } else if (ns === 'http://www.w3.org/ns/dx/prof/' || ns === 'http://www.w3.org/ns/dx/prof#') {
      profPrefixes.add(pfx);
    }
  }

  const predVariants: string[] = [
    '<https?://schema\\.org/hasPart>',
    '<http://www\\.w3\\.org/ns/dx/prof/isProfileOf>',
  ];
  for (const p of schemaPrefixes) {
    predVariants.push(`${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:hasPart`);
  }
  for (const p of profPrefixes) {
    predVariants.push(`${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:isProfileOf`);
  }

  const stmtRegex = new RegExp(
    `(?:${predVariants.join('|')})\\s+((?:<[^>]+>|[a-zA-Z0-9_-]+:[^\\s,;.]+|\\s|,)+)`,
    'g'
  );
  let sm: RegExpExecArray | null;
  while ((sm = stmtRegex.exec(trimmed)) !== null) {
    const objectSegment = sm[1];
    const uriRegex = /<([^>\s]+)>/g;
    let um: RegExpExecArray | null;
    while ((um = uriRegex.exec(objectSegment)) !== null) {
      const resolved = tryResolveUrl(um[1], baseUri);
      if (resolved) results.add(resolved);
    }
  }

  return [...results];
}

/**
 * Extracts seed profile URIs declared inside harvested RDF metadata via
 * `dct:conformsTo`, `dcat:conformsTo`, `prof:hasProfile`, or `sh:shapesGraph`.
 */
export function extractSeedProfilesFromRdf(
  content: string,
  mime: string,
  baseUri: string
): string[] {
  const results = new Set<string>();
  const trimmed = content.trim();
  if (!trimmed) return [];
  const lowerMime = (mime || '').toLowerCase();

  if (lowerMime.includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const json = JSON.parse(trimmed);
      const keys = new Set([
        'conformsTo',
        'dct:conformsTo',
        'dcterms:conformsTo',
        'dcat:conformsTo',
        'http://purl.org/dc/terms/conformsTo',
        'http://www.w3.org/ns/dx/prof/hasProfile',
        'prof:hasProfile',
        'hasProfile',
      ]);
      const visit = (node: unknown) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          for (const item of node) visit(item);
          return;
        }
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
          if (keys.has(k)) {
            const items = Array.isArray(v) ? v : [v];
            for (const entry of items) {
              if (typeof entry === 'string') {
                const resolved = tryResolveUrl(entry, baseUri);
                if (resolved) results.add(resolved);
              } else if (entry && typeof entry === 'object') {
                const idVal = (entry as Record<string, unknown>)['@id'] ?? (entry as Record<string, unknown>).id;
                if (typeof idVal === 'string') {
                  const resolved = tryResolveUrl(idVal, baseUri);
                  if (resolved) results.add(resolved);
                }
              }
            }
          }
          visit(v);
        }
      };
      visit(json);
      return [...results];
    } catch {
      // Fall through
    }
  }

  const predRegex =
    /(?:(?:dct|dcterms|dcat):conformsTo|prof:hasProfile|<http:\/\/purl\.org\/dc\/terms\/conformsTo>|<http:\/\/www\.w3\.org\/ns\/dx\/prof\/hasProfile>)\s+((?:<[^>]+>|[a-zA-Z0-9_-]+:[^\s,;.]+|\s|,)+)/g;
  let m: RegExpExecArray | null;
  while ((m = predRegex.exec(trimmed)) !== null) {
    const uriRegex = /<([^>\s]+)>/g;
    let um: RegExpExecArray | null;
    while ((um = uriRegex.exec(m[1])) !== null) {
      const resolved = tryResolveUrl(um[1], baseUri);
      if (resolved) results.add(resolved);
    }
  }

  return [...results];
}

function isHasPartRel(rel: string): boolean {
  return HAS_PART_REL_URIS.has(rel.trim().toLowerCase());
}

function buildOptionsFromParams(item: {
  type?: string;
  profile?: string;
  hreflang?: string;
  media?: string;
  title?: string;
}): LinkRelationOption[] | undefined {
  const opts: LinkRelationOption[] = [];
  if (item.type) opts.push({ name: 'type', value: item.type });
  if (item.profile) opts.push({ name: 'profile', value: item.profile });
  if (item.hreflang) opts.push({ name: 'hreflang', value: item.hreflang });
  if (item.media) opts.push({ name: 'media', value: item.media });
  if (item.title) opts.push({ name: 'title', value: item.title });
  return opts.length > 0 ? opts : undefined;
}

async function fetchProfileLinks(
  profileUri: string,
  timeout: number,
  userAgent?: string,
  preferRdf = false
): Promise<{
  links: ParsedWebLink[];
  linksetEntries: LinksetEntry[];
  directRdf?: ExtractedRDF;
  htmlBody?: string;
}> {
  const headers = {
    Accept: preferRdf
      ? `${RDF_ACCEPT}, application/linkset+json;q=0.8, application/linkset;q=0.7, text/html;q=0.5, */*;q=0.1`
      : 'application/linkset+json, application/linkset;q=0.9, text/turtle;q=0.8, text/html;q=0.7, */*;q=0.1',
    'User-Agent': userAgent || DEFAULT_USER_AGENT,
  };

  let res: Response | null = null;
  if (!preferRdf) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(timeout, 4000));
      res = await fetch(profileUri, { method: 'HEAD', headers, signal: controller.signal });
      clearTimeout(timer);
    } catch {
      res = null;
    }
  }

  let linkHeader = res?.headers.get('link') || '';

  // Fall back to GET when HEAD fails (405/501/network), returns no Link header, or RDF body is needed
  if (preferRdf || !res || !res.ok || !linkHeader) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      const getRes = await fetch(profileUri, { method: 'GET', headers, signal: controller.signal });
      clearTimeout(timer);
      if (getRes.ok) {
        res = getRes;
        const getLinkHdr = getRes.headers.get('link');
        if (getLinkHdr) {
          linkHeader = getLinkHdr;
        }
      }
    } catch {
      return { links: [], linksetEntries: [] };
    }
  }

  const parsedHeaderLinks = linkHeader ? parseRfc8288LinkHeader(linkHeader, profileUri) : [];
  let linksetEntries: LinksetEntry[] = [];
  let directRdf: ExtractedRDF | undefined;
  let htmlBody: string | undefined;

  if (res && res.bodyUsed === false) {
    try {
      const ct = baseMime(res.headers.get('content-type') || '');
      const body = await res.text();
      if (ct.includes('linkset')) {
        if (ct.includes('application/linkset+json') || (body.trim().startsWith('{') && body.includes('linkset'))) {
          const allEntries = parseLinksetJson(body, profileUri);
          linksetEntries = filterLinksetForTarget(allEntries, profileUri);
          if (linksetEntries.length === 0) linksetEntries = allEntries;
        } else if (ct === 'application/linkset') {
          linksetEntries = parseLinksetText(body, profileUri);
        }
      } else if (ct === 'application/json' && body.trim().startsWith('{') && body.includes('"linkset"')) {
        const allEntries = parseLinksetJson(body, profileUri);
        linksetEntries = filterLinksetForTarget(allEntries, profileUri);
        if (linksetEntries.length === 0) linksetEntries = allEntries;
      } else if (ct === 'text/html' || ct === 'application/xhtml+xml') {
        htmlBody = body;
      } else if (body.trim().length > 0) {
        const format = resolveRdfFormat(ct, undefined, body);
        if (isRDFMime(ct) || format) {
          const finalFormat = format || ct;
          directRdf = {
            uri: profileUri,
            url: res.url || profileUri,
            content: body,
            mime: finalFormat,
            format: finalFormat,
            source: 'profile-composition',
          };
        }
      }
    } catch {
      // Ignore body read failures gracefully
    }
  }

  return { links: parsedHeaderLinks, linksetEntries, directRdf, htmlBody };
}

async function fetchProfileTargetRdf(
  targetUrl: string,
  profileUri: string,
  timeout: number,
  userAgent?: string,
  declaredType?: string
): Promise<ExtractedRDF | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const accept = declaredType ? `${declaredType}, ${RDF_ACCEPT}` : RDF_ACCEPT;
    const res = await fetch(targetUrl, {
      headers: {
        Accept: accept,
        'User-Agent': userAgent || DEFAULT_USER_AGENT,
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;

    const ct = baseMime(res.headers.get('content-type') || '');
    const body = await res.text();
    const format = resolveRdfFormat(ct, declaredType, body);
    if ((isRDFMime(ct) || format) && body.trim().length > 0) {
      const finalFormat = format || ct;
      return {
        uri: profileUri,
        url: res.url || targetUrl,
        content: body,
        mime: finalFormat,
        format: finalFormat,
        source: 'profile-composition',
      };
    }
  } catch {
    // Graceful fallback
  }
  return null;
}

/**
 * Resolves recursive profile composition according to Step 5 (Recursive Profile Harvesting):
 * traverses `schema:hasPart` and `prof:isProfileOf` edges across HTTP Link headers,
 * linksets, and (when `harvestRdf` is enabled) harvested profile RDF graphs.
 */
export async function resolveProfileComposition(
  seedProfiles: string[],
  targetAnchor: string,
  ctx: Pick<HarvesterContext, 'tracker' | 'timeout' | 'userAgent' | 'visitedUrls' | 'linkRelations' | 'recordLinkRelation' | 'lastActivityId'>,
  options?: ProfileCompositionOptions
): Promise<ProfileCompositionResult> {
  const uniqueSeeds = Array.from(
    new Set(seedProfiles.map((p) => p.trim()).filter(Boolean))
  );

  if (uniqueSeeds.length === 0) {
    return { declared: [], inferred: [], all: [], nodes: [], relations: [], profileRdf: [] };
  }

  const maxDepth = options?.maxDepth ?? 4;
  const maxProfiles = options?.maxProfiles ?? 20;
  const harvestRdf = options?.harvestRdf === true;

  const declaredSet = new Set<string>(uniqueSeeds);
  const inferredSet = new Set<string>();
  const visitedProfiles = new Set<string>();
  const queue: Array<{ uri: string; depth: number; parentUri?: string; viaLinkId?: string }> =
    uniqueSeeds.map((uri) => ({
      uri,
      depth: 0,
      parentUri: targetAnchor,
      viaLinkId: options?.seedLinkIds?.get(uri),
    }));
  const nodes: ProfileCompositionNode[] = [];
  const localRelations: LinkRelationObservation[] = [];
  const profileRdf: ExtractedRDF[] = [];
  const seenPayloads = new Set<string>();

  const actId = ctx.tracker.startActivity(STEP_5_PLAN_LABEL, STEP_5_PLAN_URI, STEP_5_PLAN_LABEL);
  if (ctx.lastActivityId) {
    ctx.tracker.recordInformedBy(actId, ctx.lastActivityId);
  }
  ctx.lastActivityId = actId;
  ctx.tracker.recordUsage(actId, targetAnchor);

  function pushObservation(obs: LinkRelationObservation): LinkRelationObservation | undefined {
    const recorded = addObservedLink(ctx, { ...obs, activityId: actId });
    if (recorded) {
      localRelations.push(recorded);
    }
    return recorded;
  }

  function recordProfileRdfHit(
    doc: ExtractedRDF,
    currentUri: string,
    hasParts: string[],
    viaLinkId?: string
  ) {
    const hashKey = `${doc.format || ''}::${doc.content.trim()}`;
    if (seenPayloads.has(hashKey)) return;
    seenPayloads.add(hashKey);
    profileRdf.push(doc);

    const outputUri = `${currentUri}#profile-metadata-${profileRdf.length}`;
    ctx.tracker.recordOutput(
      outputUri,
      doc.content,
      actId,
      STEP_5_PLAN_URI,
      doc.url || currentUri,
      viaLinkId ? [viaLinkId] : []
    );

    // Inspect harvested RDF for schema:hasPart / prof:isProfileOf links
    const rdfParts = extractComposedProfileUrisFromRdf(doc.content, doc.mime, doc.url || currentUri);
    for (const partUri of rdfParts) {
      if (!hasParts.includes(partUri)) {
        hasParts.push(partUri);
      }
      const partObs = pushObservation({
        anchor: currentUri,
        rel: 'http://schema.org/hasPart',
        href: partUri,
        style: 'declared',
        origin: { type: 'profile-composition', sourceUri: doc.url || currentUri },
      });

      if (!declaredSet.has(partUri)) {
        inferredSet.add(partUri);
        pushObservation({
          anchor: targetAnchor,
          rel: 'profile',
          href: partUri,
          style: 'inferred',
          origin: { type: 'profile-composition', sourceUri: currentUri },
        });
      }

      ctx.tracker.recordDerivation(partUri, currentUri, actId, STEP_5_PLAN_URI);
      if (partObs?.id) {
        ctx.tracker.recordDerivation(partUri, partObs.id, actId, STEP_5_PLAN_URI);
      }
      if (!visitedProfiles.has(partUri)) {
        const currentDepth = nodes.find((n) => n.uri === currentUri)?.depth ?? 0;
        queue.push({
          uri: partUri,
          depth: currentDepth + 1,
          parentUri: currentUri,
          viaLinkId: partObs?.id,
        });
      }
    }
  }

  try {
    while (queue.length > 0 && visitedProfiles.size < maxProfiles) {
      const current = queue.shift()!;
      if (visitedProfiles.has(current.uri)) continue;
      if (current.depth > maxDepth) continue;
      visitedProfiles.add(current.uri);

      ctx.tracker.recordUsage(actId, current.uri);
      if (current.parentUri) {
        ctx.tracker.recordDerivation(current.uri, current.parentUri, actId, STEP_5_PLAN_URI);
      }
      if (current.viaLinkId) {
        ctx.tracker.recordDerivation(current.uri, current.viaLinkId, actId, STEP_5_PLAN_URI);
      }

      logger.info(
        { uri: current.uri, depth: current.depth, stage: 5 },
        'Step 5: Inspecting profile composition (depth %d): %s',
        current.depth,
        current.uri
      );

      const { links, linksetEntries, directRdf, htmlBody } = await fetchProfileLinks(
        current.uri,
        ctx.timeout,
        ctx.userAgent,
        harvestRdf
      );

      let isTypedProfile = false;
      const hasParts: string[] = [];
      const describedBy: string[] = [];
      const rdfTargets: Array<{ href: string; type?: string; linkId?: string }> = [];

      // Merge HTTP Link headers and Linkset entries uniformly
      const normalizedItems: Array<{
        anchor: string;
        rel: string[];
        href: string;
        options?: LinkRelationOption[];
        originType: 'link-header' | 'linkset' | 'html';
      }> = [];

      for (const l of links) {
        normalizedItems.push({
          anchor: l.anchor || current.uri,
          rel: l.rel,
          href: l.uri,
          options: buildOptionsFromParams(l),
          originType: 'link-header',
        });
      }
      for (const e of linksetEntries) {
        normalizedItems.push({
          anchor: e.anchor || current.uri,
          rel: e.rel,
          href: e.href,
          options: buildOptionsFromParams(e),
          originType: 'linkset',
        });
      }

      if (htmlBody) {
        const htmlDiscovery = parseHtmlDiscovery(htmlBody, current.uri);
        if (harvestRdf) {
          for (const emb of htmlDiscovery.embeddedRdf) {
            recordProfileRdfHit(
              {
                uri: current.uri,
                url: current.uri,
                content: emb.content,
                mime: emb.mime,
                format: emb.mime,
                source: 'profile-composition',
              },
              current.uri,
              hasParts,
              current.viaLinkId
            );
          }
        }
        for (const hl of htmlDiscovery.links) {
          const opts: LinkRelationOption[] = [];
          if (hl.type) opts.push({ name: 'type', value: hl.type });
          if (hl.profile) opts.push({ name: 'profile', value: hl.profile });
          normalizedItems.push({
            anchor: current.uri,
            rel: hl.rel,
            href: hl.href,
            options: opts.length > 0 ? opts : undefined,
            originType: 'html',
          });
        }
      }

      // Also check linkset links on the profile itself (one hop)
      for (const lsLink of findLinkRelations(links, 'linkset')) {
        const lsKey = `${lsLink.uri}#profile-linkset`;
        if (ctx.visitedUrls.has(lsKey)) continue;
        ctx.visitedUrls.add(lsKey);
        const sub = await fetchProfileLinks(lsLink.uri, ctx.timeout, ctx.userAgent, false);
        for (const e of sub.linksetEntries) {
          normalizedItems.push({
            anchor: e.anchor || current.uri,
            rel: e.rel,
            href: e.href,
            options: buildOptionsFromParams(e),
            originType: 'linkset',
          });
        }
      }

      for (const item of normalizedItems) {
        const declaredType = item.options?.find((o) => o.name.toLowerCase() === 'type')?.value;
        for (const relToken of item.rel) {
          if (relToken === 'type' && item.href === DX_PROF_PROFILE_URI) {
            isTypedProfile = true;
            pushObservation({
              anchor: item.anchor,
              rel: 'type',
              href: item.href,
              options: item.options,
              style: 'declared',
              origin: { type: 'profile-composition', sourceUri: current.uri },
            });
          } else if (isHasPartRel(relToken)) {
            if (!hasParts.includes(item.href)) {
              hasParts.push(item.href);
            }
            const partObs = pushObservation({
              anchor: current.uri,
              rel: relToken,
              href: item.href,
              options: item.options,
              style: 'declared',
              origin: { type: 'profile-composition', sourceUri: current.uri },
            });

            // Inference rule: (A conformsTo P1) && (P1 hasPart P2) => (A conformsTo P2)
            if (!declaredSet.has(item.href)) {
              inferredSet.add(item.href);
              pushObservation({
                anchor: targetAnchor,
                rel: 'profile',
                href: item.href,
                style: 'inferred',
                origin: { type: 'profile-composition', sourceUri: current.uri },
              });
            }

            ctx.tracker.recordDerivation(item.href, current.uri, actId, STEP_5_PLAN_URI);
            if (partObs?.id) {
              ctx.tracker.recordDerivation(item.href, partObs.id, actId, STEP_5_PLAN_URI);
            }

            if (current.depth < maxDepth && !visitedProfiles.has(item.href)) {
              queue.push({
                uri: item.href,
                depth: current.depth + 1,
                parentUri: current.uri,
                viaLinkId: partObs?.id,
              });
            }
          } else if (relToken === 'describedby' || (relToken === 'alternate' && declaredType && isRDFMime(declaredType))) {
            if (relToken === 'describedby' && !describedBy.includes(item.href)) {
              describedBy.push(item.href);
            }
            const descObs = pushObservation({
              anchor: current.uri,
              rel: relToken,
              href: item.href,
              options: item.options,
              style: 'declared',
              origin: { type: 'profile-composition', sourceUri: current.uri },
            });
            if (harvestRdf) {
              rdfTargets.push({ href: item.href, type: declaredType, linkId: descObs?.id });
            }
          }
        }
      }

      nodes.push({
        uri: current.uri,
        depth: current.depth,
        declaredDirectly: declaredSet.has(current.uri),
        isTypedProfile,
        hasParts,
        describedBy,
      });

      if (harvestRdf) {
        if (directRdf) {
          recordProfileRdfHit(directRdf, current.uri, hasParts, current.viaLinkId);
        }
        for (const target of rdfTargets) {
          const targetVisitedKey = `${target.href}#profile-rdf`;
          if (ctx.visitedUrls.has(targetVisitedKey)) continue;
          ctx.visitedUrls.add(targetVisitedKey);
          const fetched = await fetchProfileTargetRdf(
            target.href,
            current.uri,
            ctx.timeout,
            ctx.userAgent,
            target.type
          );
          if (fetched) {
            ctx.tracker.recordDerivation(target.href, current.uri, actId, STEP_5_PLAN_URI);
            if (target.linkId) {
              ctx.tracker.recordDerivation(target.href, target.linkId, actId, STEP_5_PLAN_URI);
            }
            recordProfileRdfHit(fetched, current.uri, hasParts, target.linkId);
          }
        }
      }
    }
  } finally {
    ctx.tracker.endActivity(actId);
  }

  const declared = Array.from(declaredSet);
  const inferred = Array.from(inferredSet);
  const all = Array.from(new Set([...declared, ...inferred]));

  return {
    declared,
    inferred,
    all,
    nodes,
    relations: localRelations,
    profileRdf: harvestRdf ? profileRdf : undefined,
  };
}
