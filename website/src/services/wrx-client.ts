import { extractRDF, extractAllRDF, extractProfileRDF } from '../../../src/pipeline';
import { renderLinkRelationsRtwlTurtle } from '../../../src/core/rtwl';
import { addLogListener, removeLogListener, logger, type LogEvent } from '../../../src/core/logger';
import { RTWL_NS } from '../../../src/core/constants';
import type {
  ExtractedRDF,
  DiscoveryOverview,
  StrategyTraceStep,
  LinkRelationObservation,
  ProfileCompositionResult,
} from '../../../src/core/types';

export type {
  ExtractedRDF,
  DiscoveryOverview,
  StrategyTraceStep,
  LinkRelationObservation,
  ProfileCompositionResult,
  LogEvent,
};
import { Parser as N3Parser, Store as N3Store, Writer as N3Writer, type Quad } from 'n3';

export interface PlaygroundCliFlags {
  all: boolean;
  profile: boolean;
  provenance: boolean;
  extendLinks: boolean;
  verbose: boolean;
}

export const DEFAULT_CLI_FLAGS: PlaygroundCliFlags = {
  all: true,
  profile: false,
  provenance: true,
  extendLinks: true,
  verbose: false,
};

export function buildCliCommand(uri: string, flags: PlaygroundCliFlags): string {
  const parts: string[] = [];
  if (flags.all) parts.push('--all');
  if (flags.profile) parts.push('--profile');
  if (flags.extendLinks) parts.push('--extend-links');
  if (flags.provenance) parts.push('-p');
  if (flags.verbose) parts.push('-v');
  const trimmed = uri.trim() || 'https://marineinfo.org/doc/person/38476';
  return `bun run wrx.js ${parts.length > 0 ? parts.join(' ') + ' ' : ''}${trimmed}`;
}

export interface TabularTriple {
  id: string;
  subject: string;
  subjectCompact: string;
  predicate: string;
  predicateCompact: string;
  object: string;
  objectCompact: string;
  isIri: boolean;
  datatype?: string;
  lang?: string;
  graph: string;
}

export interface ProvNode {
  id: string;
  label: string;
  type: 'entity' | 'activity' | 'agent' | 'plan';
  startedAtTime?: string;
  endedAtTime?: string;
  generatedAtTime?: string;
}

export interface ProvEdge {
  source: string;
  target: string;
  label: string;
}

export interface ProvGraphData {
  nodes: ProvNode[];
  edges: ProvEdge[];
}

export interface PlaygroundExecutionResult {
  overview: DiscoveryOverview;
  triples: TabularTriple[];
  coreTriples: TabularTriple[];
  coreTurtle: string;
  provTriples: TabularTriple[];
  rtwlTriples: TabularTriple[];
  turtleProv: string;
  jsonLdProv: string;
  cliStdout: string;
  cliFlags: PlaygroundCliFlags;
  graphData: ProvGraphData;
  trace: StrategyTraceStep[];
  matchedStage: string;
  conceptualUri: string;
  durationMs: number;
  linkRelations: LinkRelationObservation[];
  rtwlTurtle: string;
  profiles: ProfileCompositionResult;
  logs: LogEvent[];
  rawRdfPayloads: ExtractedRDF[];
}

export function compactUri(uri: string): string {
  if (!uri || typeof uri !== 'string') return '';
  const prefixes: [string, string][] = [
    [RTWL_NS, 'rtwl:'],
    ['http://www.w3.org/ns/prov#', 'prov:'],
    ['http://www.w3.org/1999/02/22-rdf-syntax-ns#', 'rdf:'],
    ['http://www.w3.org/2000/01/rdf-schema#', 'rdfs:'],
    ['http://www.w3.org/2001/XMLSchema#', 'xsd:'],
    ['https://schema.org/', 'schema:'],
    ['http://schema.org/', 'schema:'],
    ['http://purl.org/dc/terms/', 'dcterms:'],
    ['http://xmlns.com/foaf/0.1/', 'foaf:'],
    ['http://www.w3.org/ns/dcat#', 'dcat:'],
    ['http://www.w3.org/2004/02/skos/core#', 'skos:'],
  ];

  for (const [prefixUri, alias] of prefixes) {
    if (uri.startsWith(prefixUri)) {
      return uri.replace(prefixUri, alias);
    }
  }
  return uri;
}

export function extractProvGraph(provStore: N3Store): ProvGraphData {
  const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
  const RDFS_LABEL = 'http://www.w3.org/2000/01/rdf-schema#label';
  const PROV = 'http://www.w3.org/ns/prov#';

  const nodeMap = new Map<string, ProvNode>();
  const labels = new Map<string, string>();
  const startTimes = new Map<string, string>();
  const endTimes = new Map<string, string>();
  const genTimes = new Map<string, string>();
  const planByBnode = new Map<string, string>(); // blankNodeId -> planUri

  const edges: ProvEdge[] = [];
  const seenEdges = new Set<string>();

  const ensureNode = (id: string, defaultType: ProvNode['type'] = 'entity'): ProvNode => {
    const existing = nodeMap.get(id);
    if (existing) return existing;
    const node: ProvNode = {
      id,
      label: labels.get(id) ?? compactUri(id),
      type: defaultType,
    };
    nodeMap.set(id, node);
    return node;
  };

  const pushEdge = (source: string, target: string, label: string) => {
    if (!source || !target || source === target) return;
    const key = `${source}::${label}::${target}`;
    if (seenEdges.has(key)) return;
    seenEdges.add(key);
    edges.push({ source, target, label });
  };

  const quads = provStore.getQuads(null, null, null, null);

  // First pass: collect labels, timestamps, types, and blank-node hadPlan links (order-independent)
  for (const q of quads) {
    const s = q.subject.value;
    const p = q.predicate.value;
    const o = q.object.value;

    if (p === RDFS_LABEL) {
      labels.set(s, o);
    } else if (p === `${PROV}startedAtTime`) {
      startTimes.set(s, o);
    } else if (p === `${PROV}endedAtTime`) {
      endTimes.set(s, o);
    } else if (p === `${PROV}generatedAtTime`) {
      genTimes.set(s, o);
    } else if (p === `${PROV}hadPlan`) {
      planByBnode.set(s, o);
    } else if (p === RDF_TYPE) {
      if (o === `${PROV}Activity`) {
        ensureNode(s, 'activity').type = 'activity';
      } else if (o === `${PROV}Agent` || o === `${PROV}SoftwareAgent`) {
        ensureNode(s, 'agent').type = 'agent';
      } else if (o === `${PROV}Plan`) {
        ensureNode(s, 'plan').type = 'plan';
      } else if (
        o === `${PROV}Entity` ||
        o === `${PROV}Collection` ||
        o === `${RTWL_NS}Linkset` ||
        o === `${RTWL_NS}WebLink`
      ) {
        ensureNode(s, 'entity');
      }
    }
  }

  // Second pass: direct PROV-O & rtwl: edges and unwrapped qualifiedAssociation/qualifiedDerivation plans
  const directEdgePredicates = new Set([
    `${PROV}wasGeneratedBy`,
    `${PROV}used`,
    `${PROV}wasAssociatedWith`,
    `${PROV}wasDerivedFrom`,
    `${PROV}wasAttributedTo`,
    `${PROV}wasInformedBy`,
    `${PROV}hadMember`,
    `${RTWL_NS}link`,
    `${RTWL_NS}anchor`,
    `${RTWL_NS}href`,
  ]);

  for (const q of quads) {
    const s = q.subject.value;
    const p = q.predicate.value;
    const o = q.object.value;

    if (directEdgePredicates.has(p)) {
      ensureNode(s, 'entity');
      ensureNode(o, p === `${PROV}wasInformedBy` ? 'activity' : 'entity');
      pushEdge(s, o, compactUri(p));
    } else if (p === `${PROV}qualifiedAssociation`) {
      const planUri = planByBnode.get(o);
      if (planUri) {
        ensureNode(s, 'activity');
        ensureNode(planUri, 'plan').type = 'plan';
        pushEdge(s, planUri, 'prov:hadPlan');
      }
    } else if (p === `${PROV}qualifiedDerivation`) {
      const planUri = planByBnode.get(o);
      if (planUri) {
        ensureNode(s, 'entity');
        ensureNode(planUri, 'plan').type = 'plan';
        pushEdge(s, planUri, 'prov:hadPlan');
      }
    }
  }

  // Attach collected labels and timestamps onto every node
  for (const [id, node] of nodeMap.entries()) {
    const lbl = labels.get(id);
    if (lbl) node.label = lbl;
    const st = startTimes.get(id);
    if (st) node.startedAtTime = st;
    const et = endTimes.get(id);
    if (et) node.endedAtTime = et;
    const gt = genTimes.get(id);
    if (gt) node.generatedAtTime = gt;
  }

  return {
    nodes: Array.from(nodeMap.values()),
    edges,
  };
}

export async function parseRdfPayloadToQuads(item: ExtractedRDF): Promise<Quad[]> {
  const quads: Quad[] = [];
  const content = item.content.trim();
  if (!content) return quads;

  if (
    item.format === 'jsonld' ||
    item.mime?.includes('json') ||
    content.startsWith('{') ||
    content.startsWith('[')
  ) {
    try {
      const jsonld = (await import('jsonld')).default || (await import('jsonld'));
      const parsed = JSON.parse(content);
      const nquadsString = (await (jsonld as any).toRDF(parsed, { format: 'application/n-quads' })) as string;
      const parser = new N3Parser({ format: 'N-Quads' });
      return parser.parse(nquadsString);
    } catch {
      return quads;
    }
  }

  try {
    const parser = new N3Parser({ baseIRI: item.url || item.uri });
    return parser.parse(content);
  } catch {
    return quads;
  }
}

export function quadsToTabularTriples(quads: Quad[], idPrefix: string): TabularTriple[] {
  return quads.map((q, idx) => ({
    id: `${idPrefix}-${idx}`,
    subject: q.subject.value,
    subjectCompact: compactUri(q.subject.value),
    predicate: q.predicate.value,
    predicateCompact: compactUri(q.predicate.value),
    object: q.object.value,
    objectCompact: q.object.termType === 'NamedNode' ? compactUri(q.object.value) : q.object.value,
    isIri: q.object.termType === 'NamedNode',
    datatype: q.object.termType === 'Literal' ? compactUri(q.object.datatype?.value || '') : undefined,
    lang: q.object.termType === 'Literal' && q.object.language ? q.object.language : undefined,
    graph: q.graph.value || 'default',
  }));
}

export async function serializeQuadsToTurtle(quads: Quad[]): Promise<string> {
  if (quads.length === 0) return '';
  const dedupeStore = new N3Store();
  dedupeStore.addQuads(quads);
  const deduped = dedupeStore.getQuads(null, null, null, null);
  const writer = new N3Writer({
    format: 'Turtle',
    prefixes: {
      prov: 'http://www.w3.org/ns/prov#',
      rtwl: RTWL_NS,
      rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
      xsd: 'http://www.w3.org/2001/XMLSchema#',
    },
  });
  writer.addQuads(deduped);
  return await new Promise<string>((resolve, reject) => {
    writer.end((err, result) => {
      if (err) {
        reject(err);
        return;
      }
      resolve((result ?? '').trimEnd());
    });
  });
}

function buildSingleHitOverview(uri: string, hit: ExtractedRDF | null): DiscoveryOverview {
  const sourceOrder = [
    { stage: 1, source: 'content-negotiation', label: 'Step 1: Direct Content Negotiation', standard: 'Step 1 (Direct Content Negotiation)' },
    { stage: 2, source: 'signposting-link-header', label: 'Step 2: HTTP Link Header & Linkset Discovery', standard: 'Step 2 (HTTP Link Header & Linkset)' },
    { stage: 3, source: 'signposting-html-link', label: 'Step 3: HTML Signposting & Embedded RDF', standard: 'Step 3 (HTML Signposting & Embedded RDF)' },
    { stage: 4, source: 'sitemap-signposting', label: 'Step 4: Domain robots.txt & Sitemap Discovery', standard: 'Step 4 (Domain robots.txt & Sitemap)' },
  ];

  const matchedStageNum = !hit
    ? -1
    : hit.source === 'content-negotiation'
    ? 1
    : hit.source === 'signposting-link-header' || hit.source === 'linkset' || hit.source === 'cite-as-pid'
    ? 2
    : hit.source === 'embedded-script' || hit.source === 'signposting-html-link'
    ? 3
    : 4;

  const trace: StrategyTraceStep[] = sourceOrder.map((s) => {
    const isHit = s.stage === matchedStageNum;
    return {
      stage: s.stage,
      strategy: s.stage,
      source: s.source,
      label: s.label,
      standard: s.standard,
      found: isHit,
      hits: isHit && hit ? [{ format: hit.format || hit.mime || 'unknown', url: hit.url || uri, chars: hit.content.length }] : [],
    };
  });

  return {
    found: hit ? [hit] : [],
    notFound: trace.filter((t) => !t.found).map((t) => t.source),
    trace,
    provenance: hit?.provenance,
    linkRelations: hit?.linkRelations ?? [],
  };
}

export async function executeWrxPlayground(
  uri: string,
  options?: { timeout?: number; flags?: Partial<PlaygroundCliFlags>; onLog?: (event: LogEvent) => void }
): Promise<PlaygroundExecutionResult> {
  const start = performance.now();
  const capturedLogs: LogEvent[] = [];
  const flags: PlaygroundCliFlags = {
    ...DEFAULT_CLI_FLAGS,
    ...(options?.flags ?? {}),
  };

  const logListener = (ev: LogEvent) => {
    capturedLogs.push(ev);
    options?.onLog?.(ev);
  };

  addLogListener(logListener);
  let overview: DiscoveryOverview;
  const coreQuads: Quad[] = [];
  try {
    const timeout = options?.timeout || 8000;
    if (flags.profile) {
      overview = await extractProfileRDF(uri, { timeout });
      const comp = overview.profileComposition;
      logger.info(
        {
          declared: comp?.declared ?? [],
          inferred: comp?.inferred ?? [],
          count: comp?.all.length ?? 0,
          profileRdfDocs: overview.profileRdf?.length ?? 0,
        },
        'Profiles discovered: %d (%d declared, %d inferred via Step 5, %d profile RDF payloads)',
        comp?.all.length ?? 0,
        comp?.declared.length ?? 0,
        comp?.inferred.length ?? 0,
        overview.profileRdf?.length ?? 0
      );
    } else if (flags.all) {
      overview = await extractAllRDF(uri, {
        all: true,
        resolveProfiles: true,
        timeout,
      });
    } else {
      const hit = await extractRDF(uri, { timeout });
      overview = buildSingleHitOverview(uri, hit);
    }

    if (overview.found.length > 0) {
      logger.info(
        { count: overview.found.length },
        'Parsing %d discovered RDF payload(s) into triples...',
        overview.found.length
      );
    }

    for (const item of overview.found) {
      const quads = await parseRdfPayloadToQuads(item);
      coreQuads.push(...quads);
    }
  } finally {
    removeLogListener(logListener);
  }

  const durationMs = Math.round(performance.now() - start);

  const coreTriples = quadsToTabularTriples(coreQuads, 'core');

  const turtleProv = overview.provenance || '';
  const linkRelations = overview.linkRelations ?? [];
  const rtwlTurtle = renderLinkRelationsRtwlTurtle(linkRelations, {
    includeProvenance: flags.provenance,
  });

  const provQuads: Quad[] = [];
  const provStore = new N3Store();
  if (turtleProv) {
    try {
      const parsedProv = new N3Parser().parse(turtleProv);
      provQuads.push(...parsedProv);
      provStore.addQuads(parsedProv);
    } catch {
      // If parsing turtle fails, keep empty
    }
  }

  const rtwlQuads: Quad[] = [];
  if (rtwlTurtle) {
    try {
      const parsedRtwl = new N3Parser().parse(rtwlTurtle);
      rtwlQuads.push(...parsedRtwl);
      provStore.addQuads(parsedRtwl);
    } catch {
      // Ignore parse failures on rtwl turtle
    }
  }

  const provTriples = quadsToTabularTriples(provQuads, 'prov');
  const rtwlTriples = quadsToTabularTriples(rtwlQuads, 'rtwl');

  const coreTurtle =
    overview.found.length === 1 && overview.found[0].mime?.includes('turtle')
      ? overview.found[0].content.trim()
      : await serializeQuadsToTurtle(coreQuads);

  // Mirror src/cli/run.ts stdout behavior
  let cliStdout = '';
  const needsMergedSerialization =
    flags.provenance ||
    flags.extendLinks ||
    ((flags.all || flags.profile) && overview.found.length > 1);

  if (needsMergedSerialization) {
    const mergedQuads: Quad[] = [...coreQuads];
    if (flags.extendLinks) mergedQuads.push(...rtwlQuads);
    if (flags.provenance) mergedQuads.push(...provQuads);
    if (mergedQuads.length > 0) {
      cliStdout = await serializeQuadsToTurtle(mergedQuads);
    }
  } else if (overview.found.length > 0) {
    cliStdout = overview.found[0].content.trim();
  }

  if (!cliStdout) {
    logger.warn({ uri }, 'No RDF was discovered for %s', uri);
    capturedLogs.push({
      level: 'warn',
      time: Date.now(),
      msg: `No RDF was discovered for ${uri}`,
      uri,
    });
  }

  const jsonLdProv = JSON.stringify(
    {
      '@context': {
        prov: 'http://www.w3.org/ns/prov#',
        xsd: 'http://www.w3.org/2001/XMLSchema#',
      },
      '@graph': provStore.getQuads(null, null, null, null).map((q) => ({
        '@id': q.subject.value,
        [compactUri(q.predicate.value)]:
          q.object.termType === 'NamedNode' ? { '@id': q.object.value } : q.object.value,
      })),
    },
    null,
    2
  );

  const graphData = extractProvGraph(provStore);

  const firstFoundStep = overview.trace.find((t) => t.found);
  const matchedStage = firstFoundStep ? `Stage ${firstFoundStep.stage}: ${firstFoundStep.label}` : 'None';
  const selfRel = linkRelations.find((r) => r.rel === 'self');
  const firstHit = overview.found[0];
  const conceptualUri = selfRel?.href || firstHit?.uri || uri;

  const profiles: ProfileCompositionResult = overview.profileComposition ?? {
    declared: [],
    inferred: [],
    all: [],
    nodes: [],
    relations: [],
  };

  return {
    overview,
    triples: coreTriples,
    coreTriples,
    coreTurtle,
    provTriples,
    rtwlTriples,
    turtleProv,
    jsonLdProv,
    cliStdout,
    cliFlags: flags,
    graphData,
    trace: overview.trace,
    matchedStage,
    conceptualUri,
    durationMs,
    linkRelations,
    rtwlTurtle,
    profiles,
    logs: capturedLogs,
    rawRdfPayloads: overview.found,
  };
}
