export type Polarity = 'light' | 'dark';

export type StationNodeType =
  | 'resource'
  | 'concept'
  | 'representation'
  | 'pid'
  | 'profile'
  | 'metadata'
  | 'linkset'
  | 'api'
  | 'subset'
  | 'catalog'
  | 'sitemap'
  | 'robots'
  | 'version';

export type StationStyle = 'normal' | 'hub' | 'deprecated';

export type LinkFamilyKey =
  | 'conformity'
  | 'conneg'
  | 'identity'
  | 'description'
  | 'structure'
  | 'lifecycle'
  | 'discovery'
  | 'transport'
  | 'deprecated';

export type ThreadStyleKey = 'declared' | 'inferred' | 'transport' | 'deprecated';

export const HEX_GRID = {
  r: 28.0,
  node_r: 18.5,
  hub_r: 21.5,
  hub_outer_r: 26.0,
  lane_step: 9.5,
  fillet_r: 14.0,
  chevron_step: 45.0,
} as const;

export const HEX_SURFACES = {
  light: {
    bg: '#ffffff',
    card_bg: '#f8f9ff',
    ink: '#0b1c30',
    muted: '#455264',
    mesh_stroke: '#0b1c30',
    mesh_opacity: 0.085,
    mesh_pin_opacity: 0.135,
    node_fill: '#ffffff',
    node_rim: '#0b1c30',
    zone_fill: '#0b1c30',
    zone_opacities: [0.032, 0.062, 0.095],
    zone_border_opacity: 0.16,
    halo: '#ffffff',
  },
  dark: {
    bg: '#0b1c30',
    card_bg: '#0b1c30',
    ink: '#eef4ff',
    muted: '#9db0ca',
    mesh_stroke: '#dbe8ff',
    mesh_opacity: 0.1,
    mesh_pin_opacity: 0.155,
    node_fill: '#0b1c30',
    node_rim: '#eaf1ff',
    zone_fill: '#dbe8ff',
    zone_opacities: [0.045, 0.082, 0.125],
    zone_border_opacity: 0.24,
    halo: '#0b1c30',
  },
} as const;

export const HEX_ORIGIN_META: Record<
  string,
  { badge: string; label: string; step: 1 | 2 | 3 | 4 | 5 }
> = {
  conneg: { badge: 'CONNEG', label: 'Direct Content Negotiation', step: 1 },
  'content-negotiation': { badge: 'CONNEG', label: 'Direct Content Negotiation', step: 1 },
  'link-header': { badge: 'HEADER', label: 'HTTP Link Header', step: 2 },
  'signposting-link-header': { badge: 'HEADER', label: 'HTTP Link Header', step: 2 },
  linkset: { badge: 'LINKSET', label: 'RFC 9264 Linkset', step: 2 },
  'cite-as-pid': { badge: 'PID', label: 'Cite-As PID Fallback', step: 2 },
  html: { badge: 'HTML', label: 'HTML <link> / Embedded RDF', step: 3 },
  'signposting-html-link': { badge: 'HTML', label: 'HTML Signposting', step: 3 },
  'embedded-script': { badge: 'HTML', label: 'Embedded RDF Script', step: 3 },
  sitemap: { badge: 'SITEMAP', label: 'XML Sitemap / ResourceSync', step: 4 },
  'sitemap-signposting': { badge: 'SITEMAP', label: 'Sitemap Signposting', step: 4 },
  'api-catalog': { badge: 'CATALOG', label: 'API Catalog (RFC 9727)', step: 4 },
  'profile-composition': { badge: 'PROFILE', label: 'Profile Composition', step: 5 },
  transport: { badge: 'REDIRECT', label: 'HTTP Redirect / Crawl', step: 1 },
};

export const HEX_THREAD_STYLES: Record<
  ThreadStyleKey,
  {
    label: string;
    stroke_width: number;
    dasharray: string | null;
    chevron_scale: number;
    opacity: number;
    label_opacity: number;
  }
> = {
  declared: {
    label: 'Declared link (explicit)',
    stroke_width: 2.9,
    dasharray: null,
    chevron_scale: 1.0,
    opacity: 1.0,
    label_opacity: 1.0,
  },
  inferred: {
    label: 'Inferred / composed link',
    stroke_width: 2.5,
    dasharray: '7 5',
    chevron_scale: 0.92,
    opacity: 0.58,
    label_opacity: 0.78,
  },
  transport: {
    label: 'HTTP / crawl mechanics',
    stroke_width: 1.85,
    dasharray: '2.5 4.5',
    chevron_scale: 0.85,
    opacity: 1.0,
    label_opacity: 1.0,
  },
  deprecated: {
    label: 'Deprecated anti-pattern',
    stroke_width: 2.1,
    dasharray: '3 4',
    chevron_scale: 0.9,
    opacity: 0.78,
    label_opacity: 0.85,
  },
};

export const HEX_FAMILIES: Record<
  LinkFamilyKey,
  {
    label: string;
    relations: string[];
    light: string;
    dark: string;
  }
> = {
  conformity: {
    label: 'Conformity & Typing',
    relations: ['profile', 'http://schema.org/hasPart', 'https://schema.org/hasPart', 'schema:hasPart', 'type'],
    light: '#1c4ed8',
    dark: '#729eff',
  },
  conneg: {
    label: 'Content Negotiation',
    relations: ['alternate'],
    light: '#037599',
    dark: '#4cc9f0',
  },
  identity: {
    label: 'Identity & Citation',
    relations: ['cite-as', 'self', 'canonical'],
    light: '#0e7c61',
    dark: '#43d1a8',
  },
  description: {
    label: 'Description & Service',
    relations: ['describedby', 'describes', 'service-desc', 'service-doc', 'service-meta', 'status'],
    light: '#527a26',
    dark: '#97c95c',
  },
  structure: {
    label: 'Structure & Membership',
    relations: ['collection', 'item'],
    light: '#b85d19',
    dark: '#f09a4e',
  },
  lifecycle: {
    label: 'Lifecycle & Versioning',
    relations: ['latest-version', 'predecessor-version', 'version-history'],
    light: '#a62c4b',
    dark: '#f07896',
  },
  discovery: {
    label: 'Linksets & Discovery',
    relations: ['linkset', 'api-catalog', 'rs:ln'],
    light: '#7a3b8c',
    dark: '#c98bdb',
  },
  transport: {
    label: 'HTTP & Crawl Mechanics',
    relations: ['redirect', 'robots', 'loc'],
    light: '#5c6778',
    dark: '#9aa6ba',
  },
  deprecated: {
    label: 'Deprecated Anti-pattern',
    relations: ['deprecated'],
    light: '#b4232c',
    dark: '#f2747c',
  },
};

export const HEX_NODE_TYPES: Record<
  StationNodeType,
  { label: string; description: string }
> = {
  resource: {
    label: 'Web Resource',
    description: 'Generic addressable web resource or core data payload',
  },
  concept: {
    label: 'Conceptual Hub',
    description: 'Abstract resource identity or conceptual entity (interchange)',
  },
  representation: {
    label: 'Representation',
    description: 'Concrete format/schema variant (HTML, JSON-LD, Turtle, CSV)',
  },
  pid: {
    label: 'Persistent Identifier',
    description: 'Long-lived citation anchor (DOI, Handle, URN, w3id)',
  },
  profile: {
    label: 'Profile',
    description: 'Machine-verifiable specification, schema, or conformance contract',
  },
  metadata: {
    label: 'Metadata / Description',
    description: 'Descriptive metadata record or extracted RDF payload',
  },
  linkset: {
    label: 'Linkset (RFC 9264)',
    description: 'Standalone collection of typed web links',
  },
  api: {
    label: 'API Endpoint',
    description: 'Base service endpoint or queryable interface',
  },
  subset: {
    label: 'Query / Subset',
    description: 'Filtered slice, bounding-box query, or sub-resource view',
  },
  catalog: {
    label: 'Catalog / Registry',
    description: 'RFC 9727 api-catalog, DCAT, OGC Records, or STAC entry point',
  },
  sitemap: {
    label: 'Sitemap / Index',
    description: 'XML sitemap or sitemapindex feed (optionally ResourceSync)',
  },
  robots: {
    label: 'Host / Robots Gate',
    description: 'Origin root or /robots.txt crawl entry directive',
  },
  version: {
    label: 'Version / History',
    description: 'Snapshot release, current state, or version-history resource',
  },
};

/**
 * Resolves a link relation token, extension URI, or PROV-O predicate into its canonical RT Cartography color family.
 */
export function relToFamily(rel: string): LinkFamilyKey {
  const normalized = rel.trim().toLowerCase();

  // PROV-O lineage predicates
  if (normalized === 'prov:hadplan' || normalized.endsWith('#hadplan')) {
    return 'conformity';
  }
  if (normalized === 'prov:wasinformedby' || normalized.endsWith('#wasinformedby')) {
    return 'lifecycle';
  }
  if (
    normalized === 'prov:wasderivedfrom' ||
    normalized.endsWith('#wasderivedfrom') ||
    normalized === 'prov:wasgeneratedby' ||
    normalized.endsWith('#wasgeneratedby')
  ) {
    return 'description';
  }
  if (
    normalized === 'prov:wasassociatedwith' ||
    normalized.endsWith('#wasassociatedwith') ||
    normalized === 'prov:wasattributedto' ||
    normalized.endsWith('#wasattributedto')
  ) {
    return 'identity';
  }
  if (
    normalized === 'prov:hadmember' ||
    normalized.endsWith('#hadmember') ||
    normalized === 'rtwl:link' ||
    normalized.endsWith('#link')
  ) {
    return 'discovery';
  }
  if (
    normalized === 'rtwl:anchor' ||
    normalized.endsWith('#anchor') ||
    normalized === 'rtwl:href' ||
    normalized.endsWith('#href')
  ) {
    return 'description';
  }
  if (normalized === 'prov:used' || normalized.endsWith('#used')) {
    return 'transport';
  }

  for (const [familyKey, cfg] of Object.entries(HEX_FAMILIES) as Array<
    [LinkFamilyKey, (typeof HEX_FAMILIES)[LinkFamilyKey]]
  >) {
    if (cfg.relations.some((r) => r.toLowerCase() === normalized)) {
      return familyKey;
    }
  }
  if (normalized.includes('haspart') || normalized.includes('profile')) {
    return 'conformity';
  }
  if (normalized.includes('linkset') || normalized.includes('catalog')) {
    return 'discovery';
  }
  return 'description';
}
