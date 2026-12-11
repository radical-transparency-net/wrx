// wrx.ts
// TypeScript module for Bun to extract web resources and RDF metadata from a URI using cascading discovery
// aligned with the Radical Transparency Linkset Usage Patterns (RT-P01 to RT-P10).
// Run with: bun run wrx.js (or import the function in your Bun project)

import type {
  ExtractedRDF,
  DiscoveryOptions,
  DiscoveryOverview,
  RDFOverview,
  StrategyTraceStep,
  RDFFormat,
  LinkRelationObservation,
  LinkRelationOption,
  LinkRelationOrigin,
  ProfileCompositionNode,
  ProfileCompositionResult,
} from './src/core/types';

export type {
  ExtractedRDF,
  DiscoveryOptions,
  DiscoveryOverview,
  RDFOverview,
  StrategyTraceStep,
  RDFFormat,
  LinkRelationObservation,
  LinkRelationOption,
  LinkRelationOrigin,
  ProfileCompositionNode,
  ProfileCompositionResult,
};

export {
  RT_SITE_URL,
  RT_SPEC_URL,
  RTWL_NS,
  RTWL_CONTEXT_URL,
  RT_PATTERNS,
  WRX_REPO_URL,
  WRX_STRATEGIES,
} from './src/core/constants';
export {
  renderLinkRelationsRtwlTurtle,
  collectTargetAttributes,
} from './src/core/rtwl';
export {
  relationToRtwlQuads,
  relationsToProvLinksetQuads,
} from './src/core/rtwl-quads';
export {
  extractRDF,
  extractAllRDF,
  extractProfileRDF,
  extractRDF as default,
  extractRDF as wrx,
} from './src/pipeline';
export { collectLinkRelationsForUri, collectLinkRelationsForUri as extractLinkRelations } from './src/cli/link-relations';
export { resolveProfileComposition } from './src/harvesters/profile-composition';
export { deriveConceptualUri, parseUriInfo, resolveRelativeUrl } from './src/core/uri';
export { ProvenanceTracker } from './src/provenance/tracker';
export { parseRfc8288LinkHeader, findLinkRelations } from './src/parsers/rfc8288-link';
export { parseLinksetJson, parseLinksetText, filterLinksetForTarget } from './src/parsers/rfc9264-linkset';
export { parseHtmlDiscovery } from './src/parsers/html-link';
export { parseRobotsTxtSitemaps } from './src/parsers/robots-txt';
export { parseSitemapXml } from './src/parsers/sitemap-xml';

export { setLogLevel, addLogListener, removeLogListener } from './src/core/logger';
export type { LogEvent, LogListener } from './src/core/logger';
export { runWrxCli } from './src/cli/run';

if (import.meta.main) {
  (async () => {
    const cliPath = './src/cli/run.ts';
    const { runWrxCli } = await import(/* @vite-ignore */ cliPath);
    await runWrxCli();
  })();
}
