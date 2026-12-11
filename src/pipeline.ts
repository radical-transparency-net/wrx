import type {
  ExtractedRDF,
  DiscoveryOptions,
  DiscoveryOverview,
  LinkRelationObservation,
  ProfileCompositionResult,
  StrategyTraceStep,
} from './core/types';
import { RDF_ACCEPT, DEFAULT_USER_AGENT, WRX_STRATEGIES } from './core/constants';
import { logger } from './core/logger';
import { deriveConceptualUri } from './core/uri';
import { ProvenanceTracker } from './provenance/tracker';
import {
  harvestConneg,
  harvestLinkHeaders,
  harvestHtmlSignposting,
  harvestDomainSitemap,
  resolveProfileComposition,
  extractSeedProfilesFromRdf,
  type HarvesterContext,
} from './harvesters/index';

const STAGE_CONFIGS = [
  {
    stage: 1,
    source: 'content-negotiation',
    label: WRX_STRATEGIES.STEP_1_CONNEG.label,
    standard: 'Step 1 (Direct Content Negotiation)',
    fn: harvestConneg,
  },
  {
    stage: 2,
    source: 'signposting-link-header',
    label: WRX_STRATEGIES.STEP_2_LINK_HEADER.label,
    standard: 'Step 2 (HTTP Link Header & Linkset)',
    fn: harvestLinkHeaders,
  },
  {
    stage: 3,
    source: 'signposting-html-link',
    label: WRX_STRATEGIES.STEP_3_HTML.label,
    standard: 'Step 3 (HTML Signposting & Embedded RDF)',
    fn: harvestHtmlSignposting,
  },
  {
    stage: 4,
    source: 'sitemap-signposting',
    label: WRX_STRATEGIES.STEP_4_SITEMAP.label,
    standard: 'Step 4 (Domain robots.txt & Sitemap)',
    fn: harvestDomainSitemap,
  },
];

function collectSeedProfiles(
  relations: LinkRelationObservation[],
  rdfDocs: ExtractedRDF[] = [],
  baseUri = ''
): { seeds: string[]; seedLinkIds: Map<string, string> } {
  const profiles = new Set<string>();
  const seedLinkIds = new Map<string, string>();

  for (const rel of relations) {
    if (rel.rel === 'profile' && rel.href) {
      profiles.add(rel.href);
      if (rel.id && !seedLinkIds.has(rel.href)) {
        seedLinkIds.set(rel.href, rel.id);
      }
    }
    for (const opt of rel.options ?? []) {
      if (opt.name.toLowerCase() === 'profile' && opt.value?.trim()) {
        const val = opt.value.trim();
        profiles.add(val);
        if (rel.id && !seedLinkIds.has(val)) {
          seedLinkIds.set(val, rel.id);
        }
      }
    }
  }

  for (const doc of rdfDocs) {
    for (const foundProfile of extractSeedProfilesFromRdf(doc.content, doc.mime, doc.url || baseUri)) {
      profiles.add(foundProfile);
    }
  }

  return { seeds: [...profiles], seedLinkIds };
}

/**
 * First-hit discovery: tries the cascading stages in order and short-circuits
 * as soon as valid RDF metadata is discovered.
 */
export async function extractRDF(
  uri: string,
  options?: DiscoveryOptions
): Promise<ExtractedRDF | null> {
  logger.info({ uri }, 'Starting RDF discovery cascade');
  const tracker = new ProvenanceTracker(uri);
  const conceptualUri = deriveConceptualUri(uri);
  const timeout = options?.timeout ?? 8000;

  const ctx: HarvesterContext = {
    targetUri: uri,
    conceptualUri,
    tracker,
    visitedUrls: new Set<string>(),
    timeout,
    userAgent: options?.userAgent,
    linkRelations: [],
  };

  // HEAD Signposting Preflight (FAIR Signposting recommendation)
  try {
    const headController = new AbortController();
    const headTimer = setTimeout(() => headController.abort(), Math.min(timeout, 3000));
    const headRes = await fetch(uri, {
      method: 'HEAD',
      headers: {
        'Accept': `${RDF_ACCEPT}, text/html;q=0.9, */*;q=0.1`,
        'User-Agent': options?.userAgent || DEFAULT_USER_AGENT,
      },
      signal: headController.signal,
    });
    clearTimeout(headTimer);

    if (headRes.ok) {
      const linkHdr = headRes.headers.get('link');
      if (linkHdr && (linkHdr.includes('describedby') || linkHdr.includes('linkset') || linkHdr.includes('profile'))) {
        ctx.initialResponse = headRes;
        const preflightHits = await harvestLinkHeaders(ctx);
        if (preflightHits.length > 0) {
          const firstHit = preflightHits[0];
          firstHit.provenance = tracker.toTurtle();
          firstHit.linkRelations = ctx.linkRelations;
          return firstHit;
        }
      }
    }
  } catch {
    // Graceful fallback to GET cascade
  }

  for (const stage of STAGE_CONFIGS) {
    try {
      const hits = await stage.fn(ctx);
      if (hits.length > 0) {
        const firstHit = hits[0];
        if (stage.stage === 1) {
          logger.info(
            { uri, source: 'content-negotiation', url: uri, stage: 1 },
            'Initial response is already RDF (MIME: %s) via content-negotiation',
            firstHit.mime
          );
        }
        firstHit.provenance = tracker.toTurtle();
        firstHit.linkRelations = ctx.linkRelations;
        return firstHit;
      }
    } catch {
      // Graceful fallback to next stage
    }
  }

  return null;
}

async function runExhaustiveStages(
  uri: string,
  options?: DiscoveryOptions
): Promise<{
  ctx: HarvesterContext;
  tracker: ProvenanceTracker;
  found: ExtractedRDF[];
  notFound: string[];
  trace: StrategyTraceStep[];
}> {
  const tracker = new ProvenanceTracker(uri);
  const conceptualUri = deriveConceptualUri(uri);
  const timeout = options?.timeout ?? 8000;

  const ctx: HarvesterContext = {
    targetUri: uri,
    conceptualUri,
    tracker,
    visitedUrls: new Set<string>(),
    timeout,
    all: true,
    userAgent: options?.userAgent,
    linkRelations: [],
  };

  const found: ExtractedRDF[] = [];
  const notFound: string[] = [];
  const trace: StrategyTraceStep[] = [];
  const seenPayloads = new Set<string>();

  for (const stage of STAGE_CONFIGS) {
    let stageHits: ExtractedRDF[] = [];
    try {
      stageHits = await stage.fn(ctx);
    } catch {
      // Handled gracefully
    }

    const uniqueStageHits: ExtractedRDF[] = [];
    for (const h of stageHits) {
      const hashKey = `${h.format || ''}::${h.content.trim()}`;
      if (!seenPayloads.has(hashKey)) {
        seenPayloads.add(hashKey);
        uniqueStageHits.push(h);
        found.push(h);
      }
    }

    const isFound = uniqueStageHits.length > 0;
    if (!isFound) {
      notFound.push(stage.source);
    }

    trace.push({
      stage: stage.stage,
      strategy: stage.stage,
      source: stage.source,
      label: stage.label,
      standard: stage.standard,
      found: isFound,
      hits: uniqueStageHits.map((h) => ({
        format: h.format || h.mime || 'unknown',
        url: h.url || uri,
        chars: h.content.length,
      })),
    });
  }

  return { ctx, tracker, found, notFound, trace };
}

/**
 * Exhaustive discovery: executes all 4 stages across the target URI and its domain,
 * collecting all available RDF payloads, link relations, Step 5 profile composition,
 * trace steps, and full W3C PROV-O provenance.
 */
export async function extractAllRDF(
  uri: string,
  options?: DiscoveryOptions
): Promise<DiscoveryOverview> {
  logger.info({ uri }, 'Starting RDF discovery cascade (exhaustive mode) for URI: %s', uri);
  const { ctx, tracker, found, notFound, trace } = await runExhaustiveStages(uri, options);

  // Step 5: Resolve recursive profile composition if any profile URIs were declared
  let profileComposition: ProfileCompositionResult | undefined;
  const { seeds, seedLinkIds } = collectSeedProfiles(ctx.linkRelations ?? [], found, uri);
  if (options?.resolveProfiles !== false && seeds.length > 0) {
    try {
      profileComposition = await resolveProfileComposition(
        seeds,
        ctx.conceptualUri || uri,
        ctx,
        { maxDepth: options?.maxRecursionDepth, seedLinkIds }
      );
    } catch {
      // Graceful fallback
    }
  }

  const provenance = tracker.toTurtle();

  return {
    found,
    notFound,
    trace,
    provenance,
    linkRelations: ctx.linkRelations,
    profileComposition,
  };
}

/**
 * Recursive profile discovery: harvests the target URI's cascading links/RDF
 * to discover declared `rel="profile"` / `conformsTo` URIs, recursively follows
 * `schema:hasPart` / `prof:isProfileOf` composition across headers, linksets, and RDF,
 * and returns the gathered profile RDF payloads in `overview.found` (and `profileRdf`).
 */
export async function extractProfileRDF(
  uri: string,
  options?: DiscoveryOptions
): Promise<DiscoveryOverview> {
  logger.info({ uri }, 'Starting recursive profile RDF discovery for URI: %s', uri);
  const { ctx, tracker, found, notFound, trace } = await runExhaustiveStages(uri, options);

  let profileComposition: ProfileCompositionResult | undefined;
  const { seeds, seedLinkIds } = collectSeedProfiles(ctx.linkRelations ?? [], found, uri);
  if (seeds.length > 0) {
    try {
      profileComposition = await resolveProfileComposition(
        seeds,
        ctx.conceptualUri || uri,
        ctx,
        {
          maxDepth: options?.maxRecursionDepth,
          harvestRdf: true,
          seedLinkIds,
        }
      );
    } catch {
      // Graceful fallback
    }
  }

  const profileRdf = profileComposition?.profileRdf ?? [];
  const provenance = tracker.toTurtle();

  return {
    found: profileRdf,
    notFound,
    trace,
    provenance,
    linkRelations: ctx.linkRelations,
    profileComposition,
    profileRdf,
  };
}
