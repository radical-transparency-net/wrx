export const RDF_MIMES = [
  'text/turtle',
  'application/ld+json',
  'application/rdf+xml',
  'application/n-triples',
  'application/n-quads',
  'application/trig',
  'text/n3',
];

export const RDF_ACCEPT = RDF_MIMES.join(', ');

export const RDF_MIME_SET = new Set(RDF_MIMES.map((m) => m.toLowerCase()));

export const DEFAULT_USER_AGENT = 'wrx/0.1';

export const RT_SITE_URL = 'https://radical-transparency.net/#/';
export const RT_SPEC_URL = 'https://radical-transparency.net/spec-linkset-usage-patterns/';
export const RTWL_NS = 'https://w3id.org/rt/ns/weblink#';
export const RTWL_CONTEXT_URL = 'https://w3id.org/rt/ns/weblink.context.jsonld';

export const RT_PATTERNS = {
  P01: `${RT_SPEC_URL}#rt-p01`,
  P02: `${RT_SPEC_URL}#rt-p02`,
  P03: `${RT_SPEC_URL}#rt-p03`,
  P04: `${RT_SPEC_URL}#rt-p04`,
  P05: `${RT_SPEC_URL}#rt-p05`,
  P06: `${RT_SPEC_URL}#rt-p06`,
  P07: `${RT_SPEC_URL}#rt-p07`,
  P08: `${RT_SPEC_URL}#rt-p08`,
  P09: `${RT_SPEC_URL}#rt-p09`,
  P10: `${RT_SPEC_URL}#rt-p10`,
  MAPPING_RDF: `${RT_SPEC_URL}#mapping-linksets-to-rdf-triples`,
} as const;

export const WRX_REPO_URL = 'https://github.com/radical-transparency-net/wrx';

export const WRX_STRATEGIES = {
  STEP_1_CONNEG: {
    uri: `${WRX_REPO_URL}#step-1-conneg`,
    label: 'Step 1: Direct Content Negotiation',
  },
  STEP_2_LINK_HEADER: {
    uri: `${WRX_REPO_URL}#step-2-link-header`,
    label: 'Step 2: HTTP Link Header & Linkset Discovery',
  },
  STEP_3_HTML: {
    uri: `${WRX_REPO_URL}#step-3-html`,
    label: 'Step 3: HTML Signposting & Embedded RDF',
  },
  STEP_4_SITEMAP: {
    uri: `${WRX_REPO_URL}#step-4-sitemap`,
    label: 'Step 4: Domain robots.txt & Sitemap Discovery',
  },
  STEP_5_PROFILE: {
    uri: `${WRX_REPO_URL}#step-5-profile`,
    label: 'Step 5: Recursive Profile Harvesting',
  },
} as const;
