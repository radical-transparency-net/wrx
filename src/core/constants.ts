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
