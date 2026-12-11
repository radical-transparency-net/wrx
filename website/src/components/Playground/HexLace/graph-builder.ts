import type {
  DiscoveryOverview,
  LinkRelationObservation,
  LinkRelationOption,
  ProfileCompositionResult,
} from '../../../../../src/core/types';
import type { ProvGraphData, ProvNode } from '../../../services/wrx-client';
import {
  HEX_ORIGIN_META,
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
  stepCol?: 1 | 2 | 3 | 4 | 5;
  originLabel?: string;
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
  originLabel?: string;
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

export function formatShortUriLabel(uri: string, maxLen = 26): string {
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

function inferStepNumber(uri: string, label?: string): 1 | 2 | 3 | 4 | 5 | undefined {
  const hay = `${uri} ${label || ''}`.toLowerCase();
  if (hay.includes('#step-1-conneg') || hay.includes('step 1') || hay.includes('rt-p03')) return 1;
  if (
    hay.includes('#step-2-link-header') ||
    hay.includes('step 2') ||
    hay.includes('link header') ||
    hay.includes('linkset') ||
    hay.includes('cite-as') ||
    hay.includes('rt-p01') ||
    hay.includes('rt-p04') ||
    hay.includes('rt-p08')
  ) {
    return 2;
  }
  if (hay.includes('#step-3-html') || hay.includes('step 3') || hay.includes('html')) return 3;
  if (
    hay.includes('#step-4-sitemap') ||
    hay.includes('step 4') ||
    hay.includes('robots') ||
    hay.includes('sitemap') ||
    hay.includes('api catalog') ||
    hay.includes('api-catalog') ||
    hay.includes('rfc9309') ||
    hay.includes('rt-p06') ||
    hay.includes('rt-p07')
  ) {
    return 4;
  }
  if (hay.includes('#step-5-profile') || hay.includes('step 5') || hay.includes('profile') || hay.includes('rt-p02')) {
    return 5;
  }
  return undefined;
}

function formatPlanShortLabel(uri: string, rdfsLabel?: string): string {
  try {
    const u = new URL(uri);
    const hash = u.hash.toLowerCase();
    if (hash === '#step-1-conneg') return 'Step 1: Conneg';
    if (hash === '#step-2-link-header') return 'Step 2: Link Header';
    if (hash === '#step-3-html') return 'Step 3: HTML';
    if (hash === '#step-4-sitemap') return 'Step 4: Sitemap';
    if (hash === '#step-5-profile') return 'Step 5: Profile';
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
  const clean = label.replace(/^Step\s+\d+:\s*/i, '').replace(/\s+/g, ' ').trim();
  return clean.length > 24 ? clean.slice(0, 21) + '...' : clean;
}

function formatEdgeLabel(rel: string, options?: LinkRelationOption[], originLabel?: string): string {
  const shortRel = rel.startsWith('http://schema.org/')
    ? 'schema:' + rel.slice('http://schema.org/'.length)
    : rel.startsWith('https://schema.org/')
    ? 'schema:' + rel.slice('https://schema.org/'.length)
    : rel;
  const typeOpt = options?.find((o) => o.name.toLowerCase() === 'type')?.value;
  if (typeOpt) {
    const compactMime = typeOpt.split(';')[0].replace('application/', '').replace('text/', '');
    return originLabel ? `${originLabel}: ${shortRel} (${compactMime})` : `${shortRel} (${compactMime})`;
  }
  return originLabel ? `${originLabel}: ${shortRel}` : shortRel;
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
 * profile composition, and RDF hits into a de-cluttered Step-Column `HexLaceGraph`.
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
  showUsedEdges?: boolean;
  showWebLinkNodes?: boolean;
  showAgentSpokes?: boolean;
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
    showUsedEdges = false,
    showWebLinkNodes = false,
    showAgentSpokes = false,
  } = input;

  const hubUri = conceptualUri || targetUri;

  const obsById = new Map<string, LinkRelationObservation>();
  const relHintsByUri = new Map<string, string[]>();
  const stepByUri = new Map<string, 1 | 2 | 3 | 4 | 5>();
  const originByUri = new Map<string, { badge: string; label: string }>();

  const addHint = (uri: string, rel: string) => {
    const list = relHintsByUri.get(uri) ?? [];
    if (!list.includes(rel)) list.push(rel);
    relHintsByUri.set(uri, list);
  };

  for (const r of linkRelations) {
    if (r.id) obsById.set(r.id, r);
    addHint(r.href, r.rel);
    if (r.rel === 'self') addHint(r.href, 'self');
    const originType = r.origin?.type;
    if (originType && HEX_ORIGIN_META[originType]) {
      const meta = HEX_ORIGIN_META[originType];
      if (!stepByUri.has(r.href)) stepByUri.set(r.href, meta.step);
      if (!originByUri.has(r.href)) originByUri.set(r.href, { badge: meta.badge, label: meta.label });
    }
  }
  for (const hit of overview.found) {
    if (hit.url) {
      addHint(hit.url, 'describedby');
      if (hit.source && HEX_ORIGIN_META[hit.source]) {
        const meta = HEX_ORIGIN_META[hit.source];
        if (!stepByUri.has(hit.url)) stepByUri.set(hit.url, meta.step);
        if (!originByUri.has(hit.url)) originByUri.set(hit.url, { badge: meta.badge, label: meta.label });
      }
    }
  }

  // Analyze PROV-O edges to map activities -> steps and linksets -> generating steps
  const activityStepById = new Map<string, 1 | 2 | 3 | 4 | 5>();
  const linksetOriginById = new Map<string, { badge: string; label: string; step: 1 | 2 | 3 | 4 | 5 }>();
  const linksetToWebLinks = new Map<string, Set<string>>();
  const webLinkToLinkset = new Map<string, string>();
  const webLinkIds = new Set<string>();
  const informedBySources = new Set<string>();
  let spineAnchorActivityId: string | undefined;

  if (graphData) {
    for (const node of graphData.nodes) {
      if (node.type === 'activity') {
        const s = inferStepNumber(node.id, node.label);
        if (s) activityStepById.set(node.id, s);
      }
      if (node.label?.startsWith('Observed Linkset')) {
        const m = node.label.match(/\(([^)]+)\)/);
        const oType = m?.[1]?.trim().toLowerCase() ?? 'linkset';
        const meta = HEX_ORIGIN_META[oType] ?? { badge: 'LINKSET', label: oType, step: 2 as const };
        linksetOriginById.set(node.id, meta);
      }
    }

    for (const edge of graphData.edges) {
      if (edge.label === 'prov:hadPlan') {
        const step = inferStepNumber(edge.target, graphData.nodes.find((n) => n.id === edge.target)?.label);
        if (step) activityStepById.set(edge.source, step);
      } else if (edge.label === 'prov:wasInformedBy') {
        informedBySources.add(edge.source);
      } else if (edge.label === 'rtwl:link' || edge.label === 'prov:hadMember') {
        webLinkIds.add(edge.target);
        const set = linksetToWebLinks.get(edge.source) ?? new Set<string>();
        set.add(edge.target);
        linksetToWebLinks.set(edge.source, set);
        webLinkToLinkset.set(edge.target, edge.source);
      } else if (edge.label === 'rtwl:anchor' || edge.label === 'rtwl:href') {
        webLinkIds.add(edge.source);
      }
    }

    for (const node of graphData.nodes) {
      if (node.type === 'activity' && !informedBySources.has(node.id)) {
        spineAnchorActivityId = node.id;
        break;
      }
    }
    if (!spineAnchorActivityId) {
      spineAnchorActivityId = graphData.nodes.find((n) => n.type === 'activity')?.id;
    }

    // Propagate activity steps to generated Linksets / Entities
    for (const edge of graphData.edges) {
      if (edge.label === 'prov:wasGeneratedBy') {
        const actStep = activityStepById.get(edge.target);
        if (actStep) {
          stepByUri.set(edge.source, actStep);
          const lsMeta = linksetOriginById.get(edge.source);
          if (lsMeta && !lsMeta.step) {
            linksetOriginById.set(edge.source, { ...lsMeta, step: actStep });
          }
        }
      }
    }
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
    const lsMeta = linksetOriginById.get(uri);
    const uriOrigin = originByUri.get(uri);
    const linkObs = obsById.get(uri);

    let shortLabel = formatShortUriLabel(uri);
    let nodeType = inferred.nodeType;
    let roleGroup = inferred.roleGroup;
    let badge = inferred.badge;
    let stepCol = stepByUri.get(uri) ?? inferStepNumber(uri, provNode?.label);
    let originLabel = uriOrigin?.label;

    if (lsMeta) {
      const count = linksetToWebLinks.get(uri)?.size;
      shortLabel = count ? `${lsMeta.label} (${count})` : lsMeta.label;
      nodeType = 'linkset';
      roleGroup = 'discovery';
      badge = lsMeta.badge;
      stepCol = lsMeta.step;
      originLabel = lsMeta.label;
    } else if (linkObs) {
      shortLabel = `WebLink: ${linkObs.rel}`;
      nodeType = 'linkset';
      roleGroup = 'discovery';
      const meta = linkObs.origin?.type ? HEX_ORIGIN_META[linkObs.origin.type] : undefined;
      if (meta) {
        badge = meta.badge;
        stepCol = meta.step;
        originLabel = meta.label;
      }
    } else if (!isHub && !isTarget) {
      if (inferred.roleGroup === 'profile') stepCol = stepCol ?? 5;
      else if (inferred.roleGroup === 'crawl') stepCol = stepCol ?? 4;
      else if (inferred.roleGroup === 'pid') stepCol = stepCol ?? 2;
      else if (inferred.roleGroup === 'metadata') stepCol = stepCol ?? 2;
      if (!badge && uriOrigin?.badge && uriOrigin.badge !== 'CONNEG') {
        badge = uriOrigin.badge;
      }
    } else {
      stepCol = stepCol ?? 1;
    }

    const station: HexStation = {
      id: uri,
      uri,
      shortLabel,
      fullLabel: provNode?.label ?? (linkObs ? `${linkObs.rel} -> ${linkObs.href}` : undefined),
      nodeType,
      style: isHub ? 'hub' : 'normal',
      roleGroup,
      originHost: getHost(uri),
      badge,
      stepCol,
      originLabel,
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
      if (!showWebLinkNodes && webLinkIds.has(node.id)) {
        return null;
      }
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
        stepCol: 1,
        provType: 'agent',
      };
    } else if (node.type === 'plan') {
      const stepCol = inferStepNumber(node.id, node.label);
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
        stepCol,
        provType: 'plan',
      };
    } else {
      const stepCol = activityStepById.get(node.id) ?? inferStepNumber(node.id, node.label);
      station = {
        id: node.id,
        uri: node.id,
        shortLabel: formatActivityShortLabel(node.label || node.id),
        fullLabel: node.label,
        nodeType: 'api',
        style: 'normal',
        roleGroup: 'activity',
        originHost: 'prov:Activity',
        badge: stepCol ? `STEP ${stepCol}` : 'ACT',
        stepCol,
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
    sourceUri?: string,
    originLabel?: string,
    overrideLabel?: string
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
      label: overrideLabel ?? formatEdgeLabel(rel, options, originLabel),
      family: style === 'transport' ? 'transport' : relToFamily(rel),
      style,
      attributes: options ?? [],
      originType,
      originLabel,
      sourceUri,
    });
  }

  // 1. Ingest PROV-O nodes & de-cluttered edges
  if (graphData) {
    const provNodeById = new Map(graphData.nodes.map((n) => [n.id, n]));
    for (const node of graphData.nodes) {
      ensureProvStation(node);
    }

    // Track paired rtwl:link / prov:hadMember edges to bundle them cleanly when UUID nodes are shown
    const bundledLinksetPairs = new Set<string>();

    for (const edge of graphData.edges) {
      if (!showUsedEdges && edge.label === 'prov:used') {
        continue;
      }

      if (
        edge.label === 'prov:wasAssociatedWith' &&
        !showAgentSpokes &&
        spineAnchorActivityId &&
        edge.source !== spineAnchorActivityId
      ) {
        continue;
      }

      if (!showWebLinkNodes) {
        if (edge.label === 'rtwl:link' || edge.label === 'prov:hadMember' || edge.label === 'rtwl:anchor' || edge.label === 'rtwl:href') {
          continue;
        }
        // Redirect derived-from links pointing at omitted WebLink UUIDs up to their parent Linkset
        if (edge.label === 'prov:wasDerivedFrom' && webLinkIds.has(edge.target)) {
          const parentLinkset = webLinkToLinkset.get(edge.target);
          if (parentLinkset) {
            ensureProvStation(provNodeById.get(edge.source) ?? { id: edge.source, label: edge.source, type: 'entity' });
            ensureProvStation(provNodeById.get(parentLinkset) ?? { id: parentLinkset, label: parentLinkset, type: 'entity' });
            addThread(edge.source, parentLinkset, 'prov:wasDerivedFrom', 'declared', undefined, 'prov-o', parentLinkset);
          }
          continue;
        }
      } else if (edge.label === 'rtwl:link' || edge.label === 'prov:hadMember') {
        const pairKey = `${edge.source}::${edge.target}`;
        if (bundledLinksetPairs.has(pairKey)) continue;
        bundledLinksetPairs.add(pairKey);
        const srcNode = provNodeById.get(edge.source);
        const dstNode = provNodeById.get(edge.target);
        if (srcNode) ensureProvStation(srcNode);
        if (dstNode) ensureProvStation(dstNode);
        addThread(
          edge.source,
          edge.target,
          'rtwl:link',
          'declared',
          undefined,
          'rtwl',
          edge.source,
          undefined,
          'rtwl:link · hadMember'
        );
        continue;
      }

      const srcNode = provNodeById.get(edge.source);
      const dstNode = provNodeById.get(edge.target);
      if (srcNode && !ensureProvStation(srcNode)) continue;
      if (dstNode && !ensureProvStation(dstNode)) continue;

      const style: ThreadStyleKey = edge.label === 'prov:used' ? 'transport' : 'declared';
      addThread(edge.source, edge.target, edge.label, style, undefined, 'prov-o', edge.source);
    }
  }

  // 2. Ingest discovered WebLink relations with clear Origin labels
  if (showWebLinks) {
    for (const obs of linkRelations) {
      const anchor = obs.anchor || targetUri;
      const originMeta = obs.origin?.type ? HEX_ORIGIN_META[obs.origin.type] : undefined;
      const originLbl = originMeta?.badge;
      const style: ThreadStyleKey =
        obs.style === 'inferred'
          ? 'inferred'
          : obs.style === 'transport'
          ? 'transport'
          : 'declared';

      // When WebLink UUIDs are collapsed and this observation came from an origin Linkset container,
      // route Linkset -> href for non-self target links so origin is visually explicit
      const parentLinkset =
        !showWebLinkNodes && obs.id ? webLinkToLinkset.get(obs.id) : undefined;

      ensureResourceStation(anchor);
      ensureResourceStation(obs.href);

      if (parentLinkset && stationMap.has(parentLinkset)) {
        addThread(parentLinkset, obs.href, obs.rel, style, obs.options, obs.origin?.type, obs.origin?.sourceUri, originLbl);
      } else {
        addThread(anchor, obs.href, obs.rel, style, obs.options, obs.origin?.type, obs.origin?.sourceUri, originLbl);
      }
    }

    // 3. Ensure discovered RDF hits appear on the map
    for (const hit of overview.found) {
      const target = hit.url || targetUri;
      const hitOrigin = hit.source ? HEX_ORIGIN_META[hit.source] : undefined;
      const hitBadge = hitOrigin?.badge;
      if (hit.source === 'content-negotiation') {
        const repUri = `${targetUri}#${hit.format || hit.mime}`;
        const st = ensureResourceStation(repUri);
        st.nodeType = 'representation';
        st.roleGroup = 'representation';
        st.stepCol = 1;
        st.originLabel = 'Direct Content Negotiation';
        st.shortLabel = `${hit.format || hit.mime}`;
        addThread(
          targetUri,
          repUri,
          'alternate',
          'declared',
          [{ name: 'type', value: String(hit.format || hit.mime) }],
          'conneg',
          targetUri,
          hitBadge
        );
      } else if (hit.source === 'embedded-script') {
        const embUri = `${targetUri}#embedded-${hit.format || 'jsonld'}`;
        const st = ensureResourceStation(embUri);
        st.nodeType = 'metadata';
        st.roleGroup = 'metadata';
        st.stepCol = 3;
        st.originLabel = 'Embedded RDF Script';
        st.shortLabel = `<script> (${hit.format || 'json-ld'})`;
        addThread(
          targetUri,
          embUri,
          'describedby',
          'declared',
          [{ name: 'type', value: String(hit.format || hit.mime) }],
          'html',
          targetUri,
          hitBadge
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
          targetUri,
          hitBadge
        );
      }
    }
  }

  // 4. Keep graph legible while preserving full step columns
  const MAX_STATIONS = 48;
  const stations = Array.from(stationMap.values()).slice(0, MAX_STATIONS);
  const allowedIds = new Set(stations.map((s) => s.id));
  const filteredThreads = threads.filter((t) => allowedIds.has(t.from) && allowedIds.has(t.to));

  return {
    stations,
    threads: filteredThreads,
    hubId: hubUri,
  };
}
