import type {
  DiscoveryOverview,
  LinkRelationObservation,
  LinkRelationOption,
  ProfileCompositionResult,
} from '../../../../../src/core/types';
import type { ProvGraphData, ProvNode } from '../../../services/wrx-client';
import {
  relToFamily,
  type LinkFamilyKey,
  type StationNodeType,
  type StationStyle,
  type ThreadStyleKey,
} from './tokens';

export interface HexStation {
  id: string;
  uri: string;
  shortLabel: string;
  fullLabel?: string;
  nodeType: StationNodeType;
  style: StationStyle;
  roleGroup:
    | 'hub'
    | 'target'
    | 'pid'
    | 'profile'
    | 'discovery'
    | 'metadata'
    | 'representation'
    | 'crawl'
    | 'version'
    | 'agent'
    | 'plan'
    | 'activity';
  originHost: string;
  badge?: string;
  provType?: ProvNode['type'];
  startedAtTime?: string;
  endedAtTime?: string;
  generatedAtTime?: string;
}

export interface HexThread {
  id: string;
  from: string;
  to: string;
  rel: string;
  label: string;
  family: LinkFamilyKey;
  style: ThreadStyleKey;
  attributes: LinkRelationOption[];
  originType?: string;
  sourceUri?: string;
}

export interface HexLaceGraph {
  stations: HexStation[];
  threads: HexThread[];
  hubId: string;
}

function getHost(uri: string): string {
  try {
    return new URL(uri).host || 'prov';
  } catch {
    return 'prov';
  }
}

export function formatShortUriLabel(uri: string, maxLen = 28): string {
  try {
    const u = new URL(uri);
    if (u.protocol === 'urn:') {
      return uri.length > maxLen ? uri.slice(0, maxLen - 3) + '...' : uri;
    }
    const path = u.pathname === '/' ? '' : u.pathname;
    const hash = u.hash || '';
    const combined = `${u.host}${path}${hash}${u.search ? '?...' : ''}`;
    if (combined.length <= maxLen) return combined;
    if (hash && hash.length + 6 < maxLen) {
      return `...${hash}`;
    }
    const tail = path.split('/').filter(Boolean).slice(-2).join('/');
    if (tail && tail.length + 6 < maxLen) {
      return `.../${tail}`;
    }
    return combined.slice(0, maxLen - 3) + '...';
  } catch {
    return uri.length > maxLen ? uri.slice(0, maxLen - 3) + '...' : uri;
  }
}

function formatPlanShortLabel(uri: string, rdfsLabel?: string): string {
  try {
    const u = new URL(uri);
    if (u.hash && u.hash.length > 1) {
      return u.hash.slice(1).toUpperCase();
    }
    if (u.pathname.includes('rfc')) {
      const m = u.pathname.match(/rfc(\d+)/i);
      if (m) return `RFC ${m[1]}`;
    }
  } catch {
    // Fallback
  }
  const base = rdfsLabel || uri;
  return base.length > 22 ? base.slice(0, 19) + '...' : base;
}

function formatActivityShortLabel(label: string): string {
  const clean = label.replace(/\s+/g, ' ').trim();
  return clean.length > 26 ? clean.slice(0, 23) + '...' : clean;
}

function formatEdgeLabel(rel: string, options?: LinkRelationOption[]): string {
  const shortRel = rel.startsWith('http://schema.org/')
    ? 'schema:' + rel.slice('http://schema.org/'.length)
    : rel.startsWith('https://schema.org/')
    ? 'schema:' + rel.slice('https://schema.org/'.length)
    : rel;
  const typeOpt = options?.find((o) => o.name.toLowerCase() === 'type')?.value;
  if (typeOpt) {
    const compactMime = typeOpt.split(';')[0].replace('application/', '').replace('text/', '');
    return `${shortRel} (${compactMime})`;
  }
  return shortRel;
}

function inferStationRole(
  uri: string,
  relHints: string[],
  isHub: boolean,
  isTarget: boolean
): { nodeType: StationNodeType; roleGroup: HexStation['roleGroup']; badge?: string } {
  if (isHub) {
    return { nodeType: 'concept', roleGroup: 'hub' };
  }

  const lower = uri.toLowerCase();

  if (relHints.some((r) => r === 'cite-as')) {
    return { nodeType: 'pid', roleGroup: 'pid', badge: 'PID' };
  }
  if (relHints.some((r) => r === 'profile' || r.toLowerCase().includes('haspart'))) {
    return { nodeType: 'profile', roleGroup: 'profile' };
  }
  if (relHints.some((r) => r === 'api-catalog') || lower.includes('/.well-known/api-catalog')) {
    return { nodeType: 'catalog', roleGroup: 'crawl', badge: 'CATALOG' };
  }
  if (relHints.some((r) => r === 'robots') || lower.endsWith('/robots.txt')) {
    return { nodeType: 'robots', roleGroup: 'crawl' };
  }
  if (lower.includes('sitemap') && lower.endsWith('.xml')) {
    return { nodeType: 'sitemap', roleGroup: 'crawl' };
  }
  if (relHints.some((r) => r === 'linkset') || lower.includes('linkset') || lower.endsWith('.ls.json')) {
    return { nodeType: 'linkset', roleGroup: 'discovery' };
  }
  if (relHints.some((r) => r === 'service-desc' || r === 'service-doc')) {
    return { nodeType: 'api', roleGroup: 'crawl' };
  }
  if (relHints.some((r) => r === 'collection')) {
    return { nodeType: 'subset', roleGroup: 'crawl' };
  }
  if (relHints.some((r) => r === 'latest-version' || r === 'predecessor-version' || r === 'version-history')) {
    return { nodeType: 'version', roleGroup: 'version' };
  }
  if (relHints.some((r) => r === 'describedby')) {
    return { nodeType: 'metadata', roleGroup: 'metadata' };
  }
  if (relHints.some((r) => r === 'alternate') || /\.(ttl|jsonld|rdf|nt|nq|trig|html|csv)(\?|$)/i.test(lower)) {
    return { nodeType: 'representation', roleGroup: isTarget ? 'target' : 'representation' };
  }

  return { nodeType: 'resource', roleGroup: isTarget ? 'target' : 'metadata' };
}

/**
 * Transforms PROV-O lineage (`ProvGraphData`), discovered wrx link observations,
 * profile composition, and RDF hits into a 60° Hex-Lace `HexLaceGraph`.
 */
export function buildHexLaceGraph(input: {
  targetUri: string;
  conceptualUri: string;
  overview: DiscoveryOverview;
  linkRelations: LinkRelationObservation[];
  profiles?: ProfileCompositionResult;
  graphData?: ProvGraphData;
  showPlans?: boolean;
  showAgent?: boolean;
  showWebLinks?: boolean;
}): HexLaceGraph {
  const {
    targetUri,
    conceptualUri,
    overview,
    linkRelations,
    graphData,
    showPlans = true,
    showAgent = true,
    showWebLinks = true,
  } = input;

  const hubUri = conceptualUri || targetUri;

  const relHintsByUri = new Map<string, string[]>();
  const addHint = (uri: string, rel: string) => {
    const list = relHintsByUri.get(uri) ?? [];
    if (!list.includes(rel)) list.push(rel);
    relHintsByUri.set(uri, list);
  };

  for (const r of linkRelations) {
    addHint(r.href, r.rel);
    if (r.rel === 'self') addHint(r.href, 'self');
  }
  for (const hit of overview.found) {
    if (hit.url) addHint(hit.url, 'describedby');
  }

  const stationMap = new Map<string, HexStation>();

  function ensureResourceStation(uri: string, provNode?: ProvNode): HexStation {
    const existing = stationMap.get(uri);
    if (existing) {
      if (provNode && !existing.provType) {
        existing.provType = provNode.type;
        existing.fullLabel = existing.fullLabel || provNode.label;
        existing.startedAtTime = existing.startedAtTime || provNode.startedAtTime;
        existing.endedAtTime = existing.endedAtTime || provNode.endedAtTime;
        existing.generatedAtTime = existing.generatedAtTime || provNode.generatedAtTime;
      }
      return existing;
    }

    const isHub = uri === hubUri;
    const isTarget = uri === targetUri;
    const hints = relHintsByUri.get(uri) ?? [];
    const inferred = inferStationRole(uri, hints, isHub, isTarget);

    const station: HexStation = {
      id: uri,
      uri,
      shortLabel: formatShortUriLabel(uri),
      fullLabel: provNode?.label,
      nodeType: inferred.nodeType,
      style: isHub ? 'hub' : 'normal',
      roleGroup: inferred.roleGroup,
      originHost: getHost(uri),
      badge: inferred.badge,
      provType: provNode?.type ?? 'entity',
      startedAtTime: provNode?.startedAtTime,
      endedAtTime: provNode?.endedAtTime,
      generatedAtTime: provNode?.generatedAtTime,
    };

    stationMap.set(uri, station);
    return station;
  }

  function ensureProvStation(node: ProvNode): HexStation | null {
    if (node.type === 'plan' && !showPlans) return null;
    if (node.type === 'agent' && !showAgent) return null;

    if (node.type === 'entity') {
      return ensureResourceStation(node.id, node);
    }

    const existing = stationMap.get(node.id);
    if (existing) return existing;

    let station: HexStation;
    if (node.type === 'agent') {
      station = {
        id: node.id,
        uri: node.id,
        shortLabel: node.label || 'wrx agent',
        fullLabel: node.label,
        nodeType: 'resource',
        style: 'hub',
        roleGroup: 'agent',
        originHost: 'prov:Agent',
        badge: 'AGENT',
        provType: 'agent',
      };
    } else if (node.type === 'plan') {
      station = {
        id: node.id,
        uri: node.id,
        shortLabel: formatPlanShortLabel(node.id, node.label),
        fullLabel: node.label,
        nodeType: 'profile',
        style: 'normal',
        roleGroup: 'plan',
        originHost: getHost(node.id),
        badge: 'PLAN',
        provType: 'plan',
      };
    } else {
      station = {
        id: node.id,
        uri: node.id,
        shortLabel: formatActivityShortLabel(node.label || node.id),
        fullLabel: node.label,
        nodeType: 'api',
        style: 'normal',
        roleGroup: 'activity',
        originHost: 'prov:Activity',
        badge: 'ACT',
        provType: 'activity',
        startedAtTime: node.startedAtTime,
        endedAtTime: node.endedAtTime,
      };
    }

    stationMap.set(node.id, station);
    return station;
  }

  ensureResourceStation(hubUri);
  if (targetUri !== hubUri) {
    ensureResourceStation(targetUri);
  }

  const threads: HexThread[] = [];
  const seenThreads = new Set<string>();

  function addThread(
    from: string,
    to: string,
    rel: string,
    style: ThreadStyleKey,
    options?: LinkRelationOption[],
    originType?: string,
    sourceUri?: string
  ) {
    if (!from || !to || from === to) return;
    if (!stationMap.has(from) || !stationMap.has(to)) return;

    const dedupeKey = `${from}::${rel}::${to}::${style}`;
    if (seenThreads.has(dedupeKey)) return;
    seenThreads.add(dedupeKey);

    threads.push({
      id: `edge-${threads.length}`,
      from,
      to,
      rel,
      label: formatEdgeLabel(rel, options),
      family: style === 'transport' ? 'transport' : relToFamily(rel),
      style,
      attributes: options ?? [],
      originType,
      sourceUri,
    });
  }

  // 1. Ingest full PROV-O nodes & edges first so Activity/Agent/Plan stations exist
  if (graphData) {
    const provNodeById = new Map(graphData.nodes.map((n) => [n.id, n]));
    for (const node of graphData.nodes) {
      ensureProvStation(node);
    }

    for (const edge of graphData.edges) {
      const srcNode = provNodeById.get(edge.source);
      const dstNode = provNodeById.get(edge.target);
      if (srcNode) ensureProvStation(srcNode);
      if (dstNode) ensureProvStation(dstNode);

      const style: ThreadStyleKey = edge.label === 'prov:used' ? 'transport' : 'declared';
      addThread(edge.source, edge.target, edge.label, style, undefined, 'prov-o', edge.source);
    }
  }

  // 2. Ingest discovered WebLink relations (RT-P01 to RT-P08)
  if (showWebLinks) {
    for (const obs of linkRelations) {
      const anchor = obs.anchor || targetUri;
      ensureResourceStation(anchor);
      ensureResourceStation(obs.href);
      const style: ThreadStyleKey =
        obs.style === 'inferred'
          ? 'inferred'
          : obs.style === 'transport'
          ? 'transport'
          : 'declared';
      addThread(anchor, obs.href, obs.rel, style, obs.options, obs.origin?.type, obs.origin?.sourceUri);
    }

    // 3. Ensure discovered RDF hits appear on the map
    for (const hit of overview.found) {
      const target = hit.url || targetUri;
      if (hit.source === 'content-negotiation') {
        const repUri = `${targetUri}#${hit.format || hit.mime}`;
        const st = ensureResourceStation(repUri);
        st.nodeType = 'representation';
        st.roleGroup = 'representation';
        st.shortLabel = `${hit.format || hit.mime}`;
        addThread(
          targetUri,
          repUri,
          'alternate',
          'declared',
          [{ name: 'type', value: String(hit.format || hit.mime) }],
          'conneg',
          targetUri
        );
      } else if (hit.source === 'embedded-script') {
        const embUri = `${targetUri}#embedded-${hit.format || 'jsonld'}`;
        const st = ensureResourceStation(embUri);
        st.nodeType = 'metadata';
        st.roleGroup = 'metadata';
        st.shortLabel = `<script> (${hit.format || 'json-ld'})`;
        addThread(
          targetUri,
          embUri,
          'describedby',
          'declared',
          [{ name: 'type', value: String(hit.format || hit.mime) }],
          'html',
          targetUri
        );
      } else if (target !== targetUri) {
        ensureResourceStation(target);
        addThread(
          targetUri,
          target,
          'describedby',
          'declared',
          hit.format ? [{ name: 'type', value: String(hit.format) }] : undefined,
          hit.source,
          targetUri
        );
      }
    }
  }

  // 4. Cap graph size cleanly to keep lattice legible
  const MAX_STATIONS = 36;
  const stations = Array.from(stationMap.values()).slice(0, MAX_STATIONS);
  const allowedIds = new Set(stations.map((s) => s.id));
  const filteredThreads = threads.filter((t) => allowedIds.has(t.from) && allowedIds.has(t.to));

  return {
    stations,
    threads: filteredThreads,
    hubId: hubUri,
  };
}
