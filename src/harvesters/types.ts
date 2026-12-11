import { createDeterministicUuidUrn } from '../core/rtwl';
import type { ExtractedRDF, LinkRelationObservation, LinkRelationOption } from '../core/types';
import type { ProvenanceTracker } from '../provenance/tracker';

export interface HarvesterContext {
  targetUri: string;
  conceptualUri: string;
  tracker: ProvenanceTracker;
  lastActivityId?: string;
  visitedUrls: Set<string>;
  timeout: number;
  all?: boolean;
  userAgent?: string;
  initialResponse?: Response;
  initialBody?: string;
  initialMime?: string;
  linkRelations?: LinkRelationObservation[];
  recordLinkRelation?: (obs: LinkRelationObservation) => void;
}

export type HarvesterFn = (ctx: HarvesterContext) => Promise<ExtractedRDF[]>;

/**
 * Records a deduplicated LinkRelationObservation on the harvester context.
 * Merges options/attributes if the same `(anchor, rel, href, style)` tuple is observed again,
 * assigns a stable `urn:uuid:...` link id, and records it in PROV-O `rtwl:Linkset` containers
 * when `tracker` and `activityId` are present.
 */
export function addObservedLink(
  ctx: Pick<HarvesterContext, 'linkRelations' | 'recordLinkRelation'> & {
    tracker?: ProvenanceTracker;
  },
  obs: LinkRelationObservation
): LinkRelationObservation | undefined {
  const anchor = (obs.anchor ?? obs.href).trim();
  const rel = obs.rel.trim();
  const href = obs.href.trim();
  const style = obs.style ?? 'declared';
  if (!href || !rel) return undefined;

  const sourceUri = obs.origin?.sourceUri ?? anchor;
  const originType = obs.origin?.type ?? 'link-header';
  const id =
    obs.id ??
    createDeterministicUuidUrn(`weblink::${anchor}::${rel}::${href}::${style}`);
  const observedAt = obs.observedAt ?? new Date().toISOString();

  const normalized: LinkRelationObservation = {
    ...obs,
    id,
    anchor,
    rel,
    href,
    style,
    observedAt,
    origin: obs.origin ?? { type: originType, sourceUri },
  };

  if (ctx.tracker && obs.activityId && style !== 'transport') {
    ctx.tracker.recordWebLinkObservation({
      linkId: id,
      sourceUri,
      activityId: obs.activityId,
      originType,
    });
  }

  if (ctx.recordLinkRelation) {
    ctx.recordLinkRelation(normalized);
    return normalized;
  }

  if (!ctx.linkRelations) {
    ctx.linkRelations = [];
  }

  const existing = ctx.linkRelations.find(
    (item) =>
      (item.anchor ?? item.href).trim() === anchor &&
      item.rel.trim() === rel &&
      item.href.trim() === href &&
      (item.style ?? 'declared') === style
  );

  if (existing) {
    if (!existing.id) existing.id = id;
    if (!existing.activityId && obs.activityId) existing.activityId = obs.activityId;
    if (!existing.observedAt) existing.observedAt = observedAt;
    if (!existing.title && obs.title) existing.title = obs.title;
    if (!existing.hreflang && obs.hreflang) existing.hreflang = obs.hreflang;
    if (!existing.media && obs.media) existing.media = obs.media;
    if (obs.options && obs.options.length > 0) {
      const mergedOpts: LinkRelationOption[] = [...(existing.options ?? [])];
      const seenOpts = new Set(
        mergedOpts.map((o) => `${o.name.toLowerCase()}::${o.value ?? ''}`)
      );
      for (const opt of obs.options) {
        const key = `${opt.name.toLowerCase()}::${opt.value ?? ''}`;
        if (!seenOpts.has(key)) {
          seenOpts.add(key);
          mergedOpts.push(opt);
        }
      }
      existing.options = mergedOpts;
    }
    return existing;
  }

  ctx.linkRelations.push(normalized);
  return normalized;
}
