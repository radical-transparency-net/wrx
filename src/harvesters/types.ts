import type { ExtractedRDF, LinkRelationObservation, LinkRelationOption } from '../core/types';
import type { ProvenanceTracker } from '../provenance/tracker';

export interface HarvesterContext {
  targetUri: string;
  conceptualUri: string;
  tracker: ProvenanceTracker;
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
 * Merges options/attributes if the same `(anchor, rel, href, style)` tuple is observed again.
 */
export function addObservedLink(
  ctx: Pick<HarvesterContext, 'linkRelations' | 'recordLinkRelation'>,
  obs: LinkRelationObservation
): void {
  if (ctx.recordLinkRelation) {
    ctx.recordLinkRelation(obs);
    return;
  }

  if (!ctx.linkRelations) {
    ctx.linkRelations = [];
  }

  const anchor = (obs.anchor ?? obs.href).trim();
  const rel = obs.rel.trim();
  const href = obs.href.trim();
  const style = obs.style ?? 'declared';
  if (!href || !rel) return;

  const existing = ctx.linkRelations.find(
    (item) =>
      (item.anchor ?? item.href).trim() === anchor &&
      item.rel.trim() === rel &&
      item.href.trim() === href &&
      (item.style ?? 'declared') === style
  );

  if (existing) {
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
    return;
  }

  ctx.linkRelations.push({
    ...obs,
    anchor,
    rel,
    href,
    style,
  });
}
