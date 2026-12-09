import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Download,
  BookOpen,
  X,
  ExternalLink,
  Hexagon,
} from 'lucide-react';
import type {
  DiscoveryOverview,
  LinkRelationObservation,
  ProfileCompositionResult,
} from '../../../../../src/core/types';
import type { ProvGraphData } from '../../../services/wrx-client';
import {
  HEX_FAMILIES,
  HEX_NODE_TYPES,
  HEX_SURFACES,
  HEX_THREAD_STYLES,
  type LinkFamilyKey,
  type Polarity,
} from './tokens';
import { HEX_ICONS } from './icons';
import { buildHexLaceGraph, type HexStation, type HexThread } from './graph-builder';
import { computeHexLaceLayout, hexToPx, pointyHexVertices } from './lattice-layout';

interface HexLaceVisualizerProps {
  targetUri: string;
  conceptualUri: string;
  overview: DiscoveryOverview;
  linkRelations: LinkRelationObservation[];
  profiles?: ProfileCompositionResult;
  graphData?: ProvGraphData;
  embedded?: boolean;
}

function useActivePolarity(): Polarity {
  const readPolarity = (): Polarity => {
    if (typeof document === 'undefined') return 'dark';
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  };

  const [polarity, setPolarity] = useState<Polarity>(readPolarity);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setPolarity(readPolarity());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  return polarity;
}

function buildBackdropMesh(
  width: number,
  height: number,
  originX: number,
  originY: number,
  gridR: number
): { pathD: string; pins: Array<{ x: number; y: number }> } {
  const dx = Math.sqrt(3) * gridR;
  const dy = 1.5 * gridR;
  const cMin = Math.floor((-originX - dx) / dx) - 1;
  const cMax = Math.ceil((width - originX + dx) / dx) + 1;
  const rMin = Math.floor((-originY - dy) / dy) - 1;
  const rMax = Math.ceil((height - originY + dy) / dy) + 1;

  const edgeSeen = new Set<string>();
  const edgeCmds: string[] = [];
  const pinCoords = new Map<string, { x: number; y: number }>();

  const vKey = (x: number, y: number) => `${Math.round(x * 10)}_${Math.round(y * 10)}`;

  for (let r = rMin; r <= rMax; r++) {
    for (let c = cMin; c <= cMax; c++) {
      const center = hexToPx(c, r, gridR);
      const cx = originX + center.x;
      const cy = originY + center.y;
      const verts = pointyHexVertices(cx, cy, gridR);

      for (let k = 0; k < 6; k++) {
        const p1 = verts[k];
        const p2 = verts[(k + 1) % 6];
        if (
          Math.max(p1.x, p2.x) < -10 ||
          Math.min(p1.x, p2.x) > width + 10 ||
          Math.max(p1.y, p2.y) < -10 ||
          Math.min(p1.y, p2.y) > height + 10
        ) {
          continue;
        }
        const k1 = vKey(p1.x, p1.y);
        const k2 = vKey(p2.x, p2.y);
        const eKey = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
        if (!edgeSeen.has(eKey)) {
          edgeSeen.add(eKey);
          edgeCmds.push(`M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`);
          pinCoords.set(k1, p1);
          pinCoords.set(k2, p2);
        }
      }
    }
  }

  return {
    pathD: edgeCmds.join(' '),
    pins: Array.from(pinCoords.values()),
  };
}

export default function HexLaceVisualizer({
  targetUri,
  conceptualUri,
  overview,
  linkRelations,
  profiles,
  graphData,
  embedded = false,
}: HexLaceVisualizerProps) {
  const polarity = useActivePolarity();
  const surf = HEX_SURFACES[polarity];

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [showLegend, setShowLegend] = useState(false);
  const [showPlans, setShowPlans] = useState(true);
  const [showAgent, setShowAgent] = useState(true);
  const [showWebLinks, setShowWebLinks] = useState(true);
  const [selectedStation, setSelectedStation] = useState<HexStation | null>(null);
  const [selectedThread, setSelectedThread] = useState<HexThread | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const graph = useMemo(
    () =>
      buildHexLaceGraph({
        targetUri,
        conceptualUri,
        overview,
        linkRelations,
        profiles,
        graphData,
        showPlans,
        showAgent,
        showWebLinks,
      }),
    [targetUri, conceptualUri, overview, linkRelations, profiles, graphData, showPlans, showAgent, showWebLinks]
  );

  const layout = useMemo(() => computeHexLaceLayout(graph), [graph]);

  const backdrop = useMemo(
    () => buildBackdropMesh(layout.width, layout.height, layout.originX, layout.originY, layout.gridR),
    [layout]
  );

  const activeFamilies = useMemo(() => {
    const fams = new Set<LinkFamilyKey>();
    for (const t of graph.threads) fams.add(t.family);
    return Array.from(fams);
  }, [graph]);

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const raw = serializer.serializeToString(svgRef.current);
    const blob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wrx-prov-o-map.svg';
    a.click();
    URL.revokeObjectURL(url);
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSelectedStation(null);
    setSelectedThread(null);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.92 : 1.09;
    setZoom((z) => Math.min(2.6, Math.max(0.45, z * factor)));
  };

  return (
    <div className={embedded ? '' : 'glass-panel'} style={embedded ? {} : { padding: '20px', marginBottom: '28px' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '14px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
            <Hexagon size={15} color="var(--accent-cyan)" aria-hidden="true" />
            <span className="badge badge-cyan" style={{ fontSize: '0.68rem' }}>
              60° Hex-Lace Cartography (PROV-O &amp; WebLinks)
            </span>
            <span className="badge badge-violet tabular-nums" style={{ fontSize: '0.68rem' }}>
              {graph.stations.length} stations · {graph.threads.length} edges
            </span>
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginTop: '2px' }}>
            Visualizing the produced W3C PROV-O lineage (Agent, Plans, Activities, Entities) alongside discovered RFC 8288/9264 web links. Click any station or edge to inspect details.
          </p>
        </div>

        {/* Controls & Layer Filters */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          {[
            { label: 'Plans', active: showPlans, toggle: () => setShowPlans((v) => !v) },
            { label: 'Agent', active: showAgent, toggle: () => setShowAgent((v) => !v) },
            { label: 'WebLinks', active: showWebLinks, toggle: () => setShowWebLinks((v) => !v) },
          ].map((flt) => (
            <button
              key={flt.label}
              type="button"
              onClick={flt.toggle}
              className="btn-ghost"
              style={{
                padding: '4px 8px',
                fontSize: '0.72rem',
                borderRadius: 'var(--radius-xs)',
                background: flt.active ? 'var(--accent-cyan-dim)' : 'transparent',
                color: flt.active ? 'var(--accent-cyan)' : 'var(--text-muted)',
                border: '1px solid ' + (flt.active ? 'var(--accent-cyan-border)' : 'var(--border-subtle)'),
              }}
              aria-pressed={flt.active}
            >
              {flt.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowLegend((v) => !v)}
            className="btn-secondary"
            style={{ padding: '5px 10px', fontSize: '0.75rem' }}
            aria-expanded={showLegend}
          >
            <BookOpen size={13} aria-hidden="true" />
            <span>{showLegend ? 'Hide Legend' : 'Legend'}</span>
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.6, z + 0.15))}
            className="btn-secondary"
            style={{ padding: '5px 8px' }}
            aria-label="Zoom in"
          >
            <ZoomIn size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, z - 0.15))}
            className="btn-secondary"
            style={{ padding: '5px 8px' }}
            aria-label="Zoom out"
          >
            <ZoomOut size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={resetView}
            className="btn-secondary"
            style={{ padding: '5px 10px', fontSize: '0.74rem' }}
            aria-label="Reset zoom and pan"
          >
            <RotateCcw size={12} aria-hidden="true" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="btn-secondary"
            style={{ padding: '5px 10px', fontSize: '0.74rem' }}
            aria-label="Download Hex-Lace SVG"
          >
            <Download size={12} aria-hidden="true" />
            <span>SVG</span>
          </button>
        </div>
      </div>

      {/* Active link families summary strip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '14px',
          flexWrap: 'wrap',
          marginBottom: '12px',
          fontSize: '0.74rem',
        }}
      >
        {activeFamilies.map((fk) => {
          const fam = HEX_FAMILIES[fk];
          const color = polarity === 'dark' ? fam.dark : fam.light;
          return (
            <div key={fk} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <span
                style={{
                  width: '14px',
                  height: '3px',
                  borderRadius: '2px',
                  background: color,
                  display: 'inline-block',
                }}
              />
              <span style={{ color: 'var(--text-secondary)' }}>{fam.label}</span>
            </div>
          );
        })}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginLeft: 'auto', color: 'var(--text-muted)' }}>
          <span style={{ borderBottom: '2px dashed currentColor', width: '16px', display: 'inline-block' }} />
          <span>Inferred (RT-P02)</span>
          <span style={{ borderBottom: '2px dotted currentColor', width: '16px', display: 'inline-block', marginLeft: '8px' }} />
          <span>prov:used / Crawl</span>
        </div>
      </div>

      {/* Collapsible Master Legend */}
      {showLegend && (
        <div
          className="glass-card"
          style={{
            padding: '14px 16px',
            marginBottom: '12px',
            background: 'var(--bg-canvas)',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '12px',
            fontSize: '0.75rem',
          }}
        >
          <div>
            <div style={{ fontWeight: 700, marginBottom: '6px', color: 'var(--text-primary)' }}>
              Station Symbology (PROV-O + Web Resources)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
              {(Object.entries(HEX_NODE_TYPES) as Array<[keyof typeof HEX_NODE_TYPES, { label: string }]>).map(
                ([typeKey, meta]) => (
                  <div key={typeKey} style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-secondary)' }}>
                    <svg width="20" height="20" viewBox="-12 -12 24 24" aria-hidden="true">
                      <style>{`.icon-stroke{fill:none;stroke:${surf.node_rim};stroke-linecap:round;stroke-linejoin:round;}.icon-fill{fill:${surf.node_rim};}`}</style>
                      <g dangerouslySetInnerHTML={{ __html: HEX_ICONS[typeKey] }} />
                    </svg>
                    <span>{meta.label}</span>
                  </div>
                )
              )}
            </div>
          </div>
          <div>
            <div style={{ fontWeight: 700, marginBottom: '6px', color: 'var(--text-primary)' }}>
              Semantic Families &amp; PROV-O Relations
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              {(Object.entries(HEX_FAMILIES) as Array<[LinkFamilyKey, (typeof HEX_FAMILIES)[LinkFamilyKey]]>).map(
                ([fk, fam]) => (
                  <div key={fk} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        width: '16px',
                        height: '3px',
                        background: polarity === 'dark' ? fam.dark : fam.light,
                        display: 'inline-block',
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{fam.label}:</span>
                    <span className="text-mono" style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>
                      {fam.relations.slice(0, 3).join(', ')}
                    </span>
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5-Layer Hex-Lace SVG Canvas */}
      <div
        style={{
          width: '100%',
          height: '500px',
          background: surf.bg,
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-sm)',
          overflow: 'hidden',
          position: 'relative',
          cursor: isDragging ? 'grabbing' : 'grab',
        }}
        onMouseDown={(e) => {
          setIsDragging(true);
          setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
        }}
        onMouseMove={(e) => {
          if (!isDragging) return;
          setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
        }}
        onMouseUp={() => setIsDragging(false)}
        onMouseLeave={() => setIsDragging(false)}
        onWheel={handleWheel}
        role="region"
        aria-label="Interactive 60-degree Hex-Lace PROV-O Map"
      >
        <svg
          ref={svgRef}
          width="100%"
          height="100%"
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          xmlns="http://www.w3.org/2000/svg"
        >
          <style>{`
            .canvas-bg { fill: ${surf.bg}; }
            .mesh-line { fill: none; stroke: ${surf.mesh_stroke}; stroke-opacity: ${surf.mesh_opacity}; stroke-linecap: round; stroke-linejoin: round; }
            .mesh-pin { fill: ${surf.mesh_stroke}; fill-opacity: ${surf.mesh_pin_opacity}; }
            .zone-box { fill: ${surf.zone_fill}; stroke: ${surf.zone_fill}; stroke-opacity: ${surf.zone_border_opacity}; stroke-dasharray: 5 4; stroke-width: 1.15; stroke-linejoin: round; }
            .zone-tag-halo { font-family: 'Inter', system-ui, sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; fill: none; stroke: ${surf.halo}; stroke-width: 3.5px; stroke-opacity: 0.72; stroke-linejoin: round; }
            .zone-tag { font-family: 'Inter', system-ui, sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; fill: ${surf.muted}; }
            .node-hex { fill: ${surf.node_fill}; stroke: ${surf.node_rim}; stroke-width: 2.1; stroke-linejoin: round; }
            .hub-ring { fill: none; stroke: ${surf.node_rim}; stroke-width: 1.1; stroke-opacity: 0.65; stroke-linejoin: round; }
            .hub-pin { fill: ${surf.node_rim}; fill-opacity: 0.75; }
            .icon-stroke { fill: none; stroke: ${surf.node_rim}; stroke-linecap: round; stroke-linejoin: round; }
            .icon-fill { fill: ${surf.node_rim}; }
            .uri-label-halo { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; font-weight: 600; fill: none; stroke: ${surf.halo}; stroke-width: 5px; stroke-linejoin: round; stroke-linecap: round; }
            .uri-label { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; font-weight: 600; fill: ${surf.ink}; }
            .rel-label-halo { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 10px; font-weight: 700; fill: none; stroke: ${surf.halo}; stroke-width: 4.5px; stroke-linejoin: round; stroke-linecap: round; }
            .rel-label { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 10px; font-weight: 700; }
            .node-badge-bg { fill: ${surf.ink}; }
            .node-badge-text { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 8.5px; font-weight: 700; fill: ${surf.node_fill}; text-anchor: middle; }
          `}</style>

          <defs>
            <radialGradient id="wrx-mesh-vignette" cx="50%" cy="50%" r="65%">
              <stop offset="55%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#282828" />
            </radialGradient>
            <mask
              id="wrx-mesh-fade-mask"
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width={layout.width}
              height={layout.height}
            >
              <rect x="0" y="0" width={layout.width} height={layout.height} fill="url(#wrx-mesh-vignette)" />
            </mask>
          </defs>

          <rect className="canvas-bg" x="0" y="0" width={layout.width} height={layout.height} rx="8" />

          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {/* L0: Monochrome Honeycomb Zones */}
            <g id="layer-zones">
              {layout.zones.map((z) => (
                <g key={z.id}>
                  <polygon
                    className="zone-box"
                    points={z.points}
                    fillOpacity={surf.zone_opacities[z.shade] ?? 0.032}
                  />
                  <text className="zone-tag-halo" x={z.labelPos.x} y={z.labelPos.y}>
                    {z.label}
                  </text>
                  <text className="zone-tag" x={z.labelPos.x} y={z.labelPos.y}>
                    {z.label}
                  </text>
                </g>
              ))}
            </g>

            {/* L1: Ghosted 60-deg Tullegrond Backdrop */}
            <g id="layer-tullegrond" mask="url(#wrx-mesh-fade-mask)">
              <path className="mesh-line" strokeWidth="0.7" d={backdrop.pathD} />
              <g>
                {backdrop.pins.map((p, i) => (
                  <circle key={i} className="mesh-pin" cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r="1.05" />
                ))}
              </g>
            </g>

            {/* L2: Transit Threads, Chevrons & Docking Beads */}
            <g id="layer-threads">
              {layout.threads.map((tl) => {
                const fam = HEX_FAMILIES[tl.thread.family];
                const col = polarity === 'dark' ? fam.dark : fam.light;
                const stCfg = HEX_THREAD_STYLES[tl.thread.style];
                const isSelected = selectedThread?.id === tl.thread.id;

                return (
                  <g
                    key={tl.thread.id}
                    style={{ cursor: 'pointer' }}
                    opacity={stCfg.opacity}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedStation(null);
                      setSelectedThread(tl.thread);
                    }}
                  >
                    <path d={tl.pathD} fill="none" stroke="transparent" strokeWidth={12} />
                    <path
                      d={tl.pathD}
                      fill="none"
                      stroke={col}
                      strokeWidth={isSelected ? stCfg.stroke_width + 1.4 : stCfg.stroke_width}
                      strokeDasharray={stCfg.dasharray ?? undefined}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle cx={tl.startTrimmed.x} cy={tl.startTrimmed.y} r="2.3" fill={col} />
                    <circle cx={tl.endTrimmed.x} cy={tl.endTrimmed.y} r="2.6" fill={col} />
                    {tl.chevrons.map((ch, cIdx) => (
                      <g
                        key={cIdx}
                        transform={`translate(${ch.x.toFixed(1)}, ${ch.y.toFixed(1)}) rotate(${ch.deg.toFixed(1)}) scale(${stCfg.chevron_scale})`}
                      >
                        <path
                          d="M -3.5 -3.5 L 2.2 0 L -3.5 3.5"
                          fill="none"
                          stroke={surf.halo}
                          strokeWidth="3.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M -3.5 -3.5 L 2.2 0 L -3.5 3.5"
                          fill="none"
                          stroke={col}
                          strokeWidth="2.0"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </g>
                    ))}
                  </g>
                );
              })}
            </g>

            {/* L3: Hexagonal Station Nodes */}
            <g id="layer-stations">
              {layout.stations.map((sl) => {
                const st = sl.station;
                const isSelected = selectedStation?.id === st.id;
                const innerVerts = pointyHexVertices(sl.cx, sl.cy, sl.innerR);
                const outerVerts = st.style === 'hub' ? pointyHexVertices(sl.cx, sl.cy, sl.outerR) : [];

                return (
                  <g
                    key={st.id}
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedThread(null);
                      setSelectedStation(st);
                    }}
                  >
                    {st.style === 'hub' && (
                      <>
                        <polygon
                          className="hub-ring"
                          points={outerVerts.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(' ')}
                        />
                        {outerVerts.map((v, i) => (
                          <circle key={i} className="hub-pin" cx={v.x.toFixed(1)} cy={v.y.toFixed(1)} r="1.45" />
                        ))}
                      </>
                    )}
                    <polygon
                      className="node-hex"
                      style={isSelected ? { strokeWidth: 3.1, stroke: '#38bdf8' } : undefined}
                      points={innerVerts.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(' ')}
                    />
                    <g
                      transform={`translate(${sl.cx.toFixed(1)}, ${sl.cy.toFixed(1)})`}
                      dangerouslySetInnerHTML={{ __html: HEX_ICONS[st.nodeType] }}
                    />
                    {st.badge && sl.badgeRect && (
                      <>
                        <rect
                          className="node-badge-bg"
                          x={sl.badgeRect.x}
                          y={sl.badgeRect.y}
                          width={sl.badgeRect.w}
                          height={sl.badgeRect.h}
                          rx="7"
                        />
                        <text
                          className="node-badge-text"
                          x={sl.badgeRect.x + sl.badgeRect.w / 2}
                          y={sl.badgeRect.y + sl.badgeRect.h / 2}
                          dominantBaseline="central"
                        >
                          {st.badge}
                        </text>
                      </>
                    )}
                  </g>
                );
              })}
            </g>

            {/* L4: Two-Pass Haloed Labels */}
            <g id="layer-labels" pointerEvents="none">
              {layout.threads.map((tl) => {
                const fam = HEX_FAMILIES[tl.thread.family];
                const col = polarity === 'dark' ? fam.dark : fam.light;
                const stCfg = HEX_THREAD_STYLES[tl.thread.style];
                return (
                  <g
                    key={`lbl-${tl.thread.id}`}
                    transform={`translate(${tl.labelPos.x.toFixed(1)}, ${tl.labelPos.y.toFixed(1)}) rotate(${tl.labelAngleDeg.toFixed(1)})`}
                    opacity={stCfg.label_opacity}
                  >
                    <text className="rel-label-halo" textAnchor="middle">
                      {tl.thread.label}
                    </text>
                    <text className="rel-label" fill={col} textAnchor="middle">
                      {tl.thread.label}
                    </text>
                  </g>
                );
              })}
              {layout.stations.map((sl) => (
                <g key={`slbl-${sl.station.id}`}>
                  <text
                    className="uri-label-halo"
                    x={sl.labelPos.x.toFixed(1)}
                    y={sl.labelPos.y.toFixed(1)}
                    textAnchor={sl.labelAnchor}
                  >
                    {sl.station.shortLabel}
                  </text>
                  <text
                    className="uri-label"
                    x={sl.labelPos.x.toFixed(1)}
                    y={sl.labelPos.y.toFixed(1)}
                    textAnchor={sl.labelAnchor}
                  >
                    {sl.station.shortLabel}
                  </text>
                </g>
              ))}
            </g>
          </g>
        </svg>

        {/* Station Inspector Drawer */}
        {selectedStation && (
          <div
            style={{
              position: 'absolute',
              bottom: '12px',
              left: '12px',
              right: '12px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-xs)',
              padding: '10px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              fontSize: '0.8rem',
              boxShadow: 'var(--shadow-panel)',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {selectedStation.provType && (
                  <span className="badge badge-emerald" style={{ fontSize: '0.68rem' }}>
                    prov:{selectedStation.provType}
                  </span>
                )}
                <span className="badge badge-cyan" style={{ fontSize: '0.68rem' }}>
                  {HEX_NODE_TYPES[selectedStation.nodeType].label}
                </span>
                {selectedStation.fullLabel && (
                  <strong style={{ color: 'var(--text-primary)', fontSize: '0.8rem' }}>
                    {selectedStation.fullLabel}
                  </strong>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                <code className="text-mono" style={{ color: 'var(--text-secondary)', fontSize: '0.73rem', wordBreak: 'break-all' }}>
                  {selectedStation.uri}
                </code>
                {selectedStation.uri.startsWith('http') && (
                  <a
                    href={selectedStation.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: 'var(--accent-cyan)', flexShrink: 0 }}
                    aria-label="Open station URI"
                  >
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                )}
              </div>
              {(selectedStation.startedAtTime || selectedStation.endedAtTime || selectedStation.generatedAtTime) && (
                <div className="text-mono" style={{ color: 'var(--text-muted)', fontSize: '0.7rem', marginTop: '4px' }}>
                  {selectedStation.startedAtTime && `started: ${selectedStation.startedAtTime} `}
                  {selectedStation.endedAtTime && `| ended: ${selectedStation.endedAtTime}`}
                  {selectedStation.generatedAtTime && `generated: ${selectedStation.generatedAtTime}`}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedStation(null)}
              className="btn-ghost"
              style={{ padding: '4px', color: 'var(--text-muted)' }}
              aria-label="Close station details"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Thread / Link Inspector Drawer */}
        {selectedThread && (
          <div
            style={{
              position: 'absolute',
              bottom: '12px',
              left: '12px',
              right: '12px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-xs)',
              padding: '10px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              fontSize: '0.8rem',
              boxShadow: 'var(--shadow-panel)',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span className="badge badge-emerald" style={{ fontSize: '0.68rem' }}>
                  {selectedThread.rel}
                </span>
                <span className="badge badge-amber" style={{ fontSize: '0.66rem' }}>
                  {HEX_FAMILIES[selectedThread.family].label}
                </span>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>
                  {HEX_THREAD_STYLES[selectedThread.style].label}
                </span>
              </div>
              <div className="text-mono" style={{ color: 'var(--text-secondary)', fontSize: '0.72rem', marginTop: '4px', wordBreak: 'break-all' }}>
                {selectedThread.from} → {selectedThread.to}
              </div>
              {selectedThread.attributes.length > 0 && (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '4px' }}>
                  {selectedThread.attributes.map((attr, idx) => (
                    <span
                      key={idx}
                      className="text-mono"
                      style={{
                        fontSize: '0.68rem',
                        padding: '1px 6px',
                        borderRadius: '3px',
                        background: 'var(--bg-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {attr.name}={attr.value}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedThread(null)}
              className="btn-ghost"
              style={{ padding: '4px', color: 'var(--text-muted)' }}
              aria-label="Close link details"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
