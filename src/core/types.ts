export type RDFFormat =
  | 'turtle'
  | 'jsonld'
  | 'ntriples'
  | 'nquads'
  | 'rdfxml'
  | 'trig'
  | 'n3'
  | 'text/turtle'
  | 'application/ld+json'
  | 'application/rdf+xml'
  | 'application/n-triples'
  | 'application/n-quads'
  | 'application/trig'
  | 'text/n3'
  | string;

export interface ExtractedRDF {
  uri: string
  content: string
  mime: string
  format?: RDFFormat
  source?: string
  url?: string
  provenance?: string
  linkRelations?: LinkRelationObservation[]
  profileComposition?: ProfileCompositionResult
}

export interface DiscoveryOptions {
  /** If true, executes all stages without short-circuiting. Default: false */
  all?: boolean;
  /** Request timeout in milliseconds per stage. Default: 8000 */
  timeout?: number;
  /** Custom user agent */
  userAgent?: string;
  /** Whether to resolve RT-P02 recursive profile composition in extractAllRDF. Default: true */
  resolveProfiles?: boolean;
  /** Max recursion depth for RT-P02 / RT-P08 traversal. */
  maxRecursionDepth?: number;
}

export interface StrategyTraceStep {
  stage: number;
  strategy?: number;
  source: string;
  label: string;
  found: boolean;
  standard?: string;
  extraInfo?: string;
  hits: Array<{
    format: string;
    url: string;
    chars: number;
  }>;
}

export interface DiscoveryOverview {
  found: ExtractedRDF[];
  notFound: string[];
  trace: StrategyTraceStep[];
  provenance?: string;
  linkRelations?: LinkRelationObservation[];
  profileComposition?: ProfileCompositionResult;
  profileRdf?: ExtractedRDF[];
}

export type RDFOverview = DiscoveryOverview;

export interface ContentNegotiationResult {
  uri: string
  mime: string
  status: number
  body?: string
}

export interface LinkRelationOption {
  name: string
  value?: string
}

export interface LinkRelationOrigin {
  type:
    | 'linkset'
    | 'html'
    | 'link-header'
    | 'sitemap'
    | 'api-catalog'
    | 'profile-composition'
    | 'transport'
    | 'other'
  sourceUri: string
}

export interface LinkRelationObservation {
  id?: string
  anchor?: string
  rel: string
  href: string
  title?: string
  hreflang?: string
  media?: string
  options?: LinkRelationOption[]
  origin?: LinkRelationOrigin
  style?: 'declared' | 'inferred' | 'transport'
  activityId?: string
  observedAt?: string
}

export interface ProfileCompositionNode {
  uri: string
  depth: number
  declaredDirectly: boolean
  isTypedProfile: boolean
  hasParts: string[]
  describedBy: string[]
}

export interface ProfileCompositionResult {
  declared: string[]
  inferred: string[]
  all: string[]
  nodes: ProfileCompositionNode[]
  relations: LinkRelationObservation[]
  profileRdf?: ExtractedRDF[]
}

export interface ParsedCliArgs {
  all?: boolean
  extendLinks?: boolean
  help?: boolean
  input?: string
  output?: string
  profile?: boolean
  provenance?: boolean
  report?: boolean
  verbose?: boolean
}
