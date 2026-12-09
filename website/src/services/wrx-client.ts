import { extractAllRDF } from '../../../src/pipeline';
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
import { Parser as N3Parser, Store as N3Store, type Quad } from 'n3';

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
  turtleProv: string;
  jsonLdProv: string;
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
      } else if (o === `${PROV}Entity`) {
        ensureNode(s, 'entity');
      }
    }
  }

  // Second pass: direct PROV-O edges and unwrapped qualifiedAssociation/qualifiedDerivation plans
  const directEdgePredicates = new Set([
    `${PROV}wasGeneratedBy`,
    `${PROV}used`,
    `${PROV}wasAssociatedWith`,
    `${PROV}wasDerivedFrom`,
    `${PROV}wasAttributedTo`,
    `${PROV}wasInformedBy`,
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

export async function executeWrxPlayground(
  uri: string,
  options?: { timeout?: number; onLog?: (event: LogEvent) => void }
): Promise<PlaygroundExecutionResult> {
  const start = performance.now();
  const capturedLogs: LogEvent[] = [];

  const logListener = (ev: LogEvent) => {
    capturedLogs.push(ev);
    options?.onLog?.(ev);
  };

  addLogListener(logListener);
  let overview: DiscoveryOverview;
  const allQuads: Quad[] = [];
  try {
    overview = await extractAllRDF(uri, {
      all: true,
      resolveProfiles: true,
      timeout: options?.timeout || 8000,
    });

    if (overview.found.length > 0) {
      logger.info(
        { count: overview.found.length },
        'Parsing %d discovered RDF payload(s) into triples...',
        overview.found.length
      );
    }

    for (const item of overview.found) {
      const quads = await parseRdfPayloadToQuads(item);
      allQuads.push(...quads);
    }
  } finally {
    removeLogListener(logListener);
  }

  const durationMs = Math.round(performance.now() - start);

  const triples: TabularTriple[] = allQuads.map((q, idx) => ({
    id: `triple-${idx}`,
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

  const turtleProv = overview.provenance || '';

  const provStore = new N3Store();
  if (turtleProv) {
    try {
      const provParser = new N3Parser();
      const provQuads = provParser.parse(turtleProv);
      provStore.addQuads(provQuads);
    } catch {
      // If parsing turtle fails, keep store empty
    }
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
  const linkRelations = overview.linkRelations ?? [];
  const selfRel = linkRelations.find((r) => r.rel === 'self');
  const firstHit = overview.found[0];
  const conceptualUri = selfRel?.href || firstHit?.uri || uri;

  const rtwlTurtle = renderLinkRelationsRtwlTurtle(linkRelations);
  const profiles: ProfileCompositionResult = overview.profileComposition ?? {
    declared: [],
    inferred: [],
    all: [],
    nodes: [],
    relations: [],
  };

  return {
    overview,
    triples,
    turtleProv,
    jsonLdProv,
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
