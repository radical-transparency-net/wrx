import { DEFAULT_USER_AGENT, RT_PATTERNS } from '../core/constants';
import { logger } from '../core/logger';
import type {
  LinkRelationObservation,
  LinkRelationOption,
  ProfileCompositionNode,
  ProfileCompositionResult,
} from '../core/types';
import { baseMime } from '../core/utils';
import { findLinkRelations, parseRfc8288LinkHeader, type ParsedWebLink } from '../parsers/rfc8288-link';
import {
  filterLinksetForTarget,
  parseLinksetJson,
  parseLinksetText,
  type LinksetEntry,
} from '../parsers/rfc9264-linkset';
import { addObservedLink, type HarvesterContext } from './types';

const DX_PROF_PROFILE_URI = 'http://www.w3.org/ns/dx/prof/Profile';
const HAS_PART_REL_URIS = new Set([
  'http://schema.org/haspart',
  'https://schema.org/haspart',
]);

export interface ProfileCompositionOptions {
  /** Maximum BFS traversal depth across `schema:hasPart` chains. Default: 4 */
  maxDepth?: number;
  /** Maximum distinct profile URIs to dereference to prevent unbounded crawls. Default: 20 */
  maxProfiles?: number;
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
  userAgent?: string
): Promise<{ links: ParsedWebLink[]; linksetEntries: LinksetEntry[] }> {
  const headers = {
    Accept: 'application/linkset+json, application/linkset;q=0.9, text/turtle;q=0.8, text/html;q=0.7, */*;q=0.1',
    'User-Agent': userAgent || DEFAULT_USER_AGENT,
  };

  let res: Response | null = null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(timeout, 4000));
    res = await fetch(profileUri, { method: 'HEAD', headers, signal: controller.signal });
    clearTimeout(timer);
  } catch {
    res = null;
  }

  let linkHeader = res?.headers.get('link') || '';

  // Fall back to GET when HEAD fails (405/501/network) or returns no Link header
  if (!res || !res.ok || !linkHeader) {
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

  if (res && res.bodyUsed === false) {
    try {
      const ct = baseMime(res.headers.get('content-type') || '');
      if (ct.includes('linkset') || ct === 'application/json' || ct === 'application/ld+json') {
        const body = await res.text();
        if (ct.includes('application/linkset+json') || (body.trim().startsWith('{') && body.includes('linkset'))) {
          const allEntries = parseLinksetJson(body, profileUri);
          linksetEntries = filterLinksetForTarget(allEntries, profileUri);
          if (linksetEntries.length === 0) linksetEntries = allEntries;
        } else if (ct === 'application/linkset') {
          linksetEntries = parseLinksetText(body, profileUri);
        }
      }
    } catch {
      // Ignore body read failures gracefully
    }
  }

  return { links: parsedHeaderLinks, linksetEntries };
}

/**
 * Resolves recursive profile composition according to **RT-P02 (Profile Composition)**:
 * https://radical-transparency.net/spec-linkset-usage-patterns/#rt-p02
 *
 * Starting from declared `rel="profile"` URIs (or `profile=` target attributes),
 * performs a cycle-safe, depth-bounded BFS across `rel="http://schema.org/hasPart"`
 * links to discover composed member profiles, `rel="type"` (`dx/prof/Profile`) declarations,
 * and `rel="describedby"` profile specifications.
 *
 * Emits both:
 * - explicit `declared` `schema:hasPart` edges between profiles, and
 * - `inferred` `rel="profile"` edges from `targetAnchor` to each inherited member profile.
 */
export async function resolveProfileComposition(
  seedProfiles: string[],
  targetAnchor: string,
  ctx: Pick<HarvesterContext, 'tracker' | 'timeout' | 'userAgent' | 'visitedUrls' | 'linkRelations' | 'recordLinkRelation'>,
  options?: ProfileCompositionOptions
): Promise<ProfileCompositionResult> {
  const uniqueSeeds = Array.from(
    new Set(seedProfiles.map((p) => p.trim()).filter(Boolean))
  );

  if (uniqueSeeds.length === 0) {
    return { declared: [], inferred: [], all: [], nodes: [], relations: [] };
  }

  const maxDepth = options?.maxDepth ?? 4;
  const maxProfiles = options?.maxProfiles ?? 20;

  const declaredSet = new Set<string>(uniqueSeeds);
  const inferredSet = new Set<string>();
  const visitedProfiles = new Set<string>();
  const queue: Array<{ uri: string; depth: number }> = uniqueSeeds.map((uri) => ({
    uri,
    depth: 0,
  }));
  const nodes: ProfileCompositionNode[] = [];
  const localRelations: LinkRelationObservation[] = [];

  const actId = ctx.tracker.startActivity('RT-P02 Profile Composition Resolution', RT_PATTERNS.P02);
  ctx.tracker.recordUsage(actId, targetAnchor);

  function pushObservation(obs: LinkRelationObservation) {
    localRelations.push(obs);
    addObservedLink(ctx, obs);
  }

  try {
    while (queue.length > 0 && visitedProfiles.size < maxProfiles) {
      const current = queue.shift()!;
      if (visitedProfiles.has(current.uri)) continue;
      visitedProfiles.add(current.uri);

      logger.info(
        { uri: current.uri, depth: current.depth, pattern: 'RT-P02' },
        'RT-P02: Inspecting profile composition (depth %d): %s',
        current.depth,
        current.uri
      );

      const { links, linksetEntries } = await fetchProfileLinks(
        current.uri,
        ctx.timeout,
        ctx.userAgent
      );

      let isTypedProfile = false;
      const hasParts: string[] = [];
      const describedBy: string[] = [];

      // Merge HTTP Link headers and Linkset entries uniformly
      const normalizedItems: Array<{
        anchor: string;
        rel: string[];
        href: string;
        options?: LinkRelationOption[];
        originType: 'link-header' | 'linkset';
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

      // Also check linkset links on the profile itself (one hop)
      for (const lsLink of findLinkRelations(links, 'linkset')) {
        const lsKey = `${lsLink.uri}#profile-linkset`;
        if (ctx.visitedUrls.has(lsKey)) continue;
        ctx.visitedUrls.add(lsKey);
        const sub = await fetchProfileLinks(lsLink.uri, ctx.timeout, ctx.userAgent);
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
            pushObservation({
              anchor: current.uri,
              rel: relToken,
              href: item.href,
              options: item.options,
              style: 'declared',
              origin: { type: 'profile-composition', sourceUri: current.uri },
            });

            // RT-P02 inference rule: (A conformsTo P1) && (P1 hasPart P2) => (A conformsTo P2)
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

            ctx.tracker.recordDerivation(item.href, current.uri, actId, RT_PATTERNS.P02);

            if (current.depth < maxDepth && !visitedProfiles.has(item.href)) {
              queue.push({ uri: item.href, depth: current.depth + 1 });
            }
          } else if (relToken === 'describedby') {
            if (!describedBy.includes(item.href)) {
              describedBy.push(item.href);
            }
            pushObservation({
              anchor: current.uri,
              rel: 'describedby',
              href: item.href,
              options: item.options,
              style: 'declared',
              origin: { type: 'profile-composition', sourceUri: current.uri },
            });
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
  };
}
