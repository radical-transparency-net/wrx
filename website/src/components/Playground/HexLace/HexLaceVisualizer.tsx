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
  Maximize2,
  Minimize2,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Crosshair,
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
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showLegend, setShowLegend] = useState(false);
  const [showPlans, setShowPlans] = useState(true);
  const [showAgent, setShowAgent] = useState(true);
  const [showWebLinks, setShowWebLinks] = useState(true);
  const [showUsedEdges, setShowUsedEdges] = useState(false);
  const [showWebLinkNodes, setShowWebLinkNodes] = useState(false);
  const [hoveredStationId, setHoveredStationId] = useState<string | null>(null);
  const [selectedStation, setSelectedStation] = useState<HexStation | null>(null);
  const [selectedThread, setSelectedThread] = useState<HexThread | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);

  const PAN_STEP = 70;
  const panBy = (dx: number, dy: number) => {
    setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSelectedStation(null);
    setSelectedThread(null);
    setHoveredStationId(null);
  };

  const fitToView = () => {
    // Measure container & reset cleanly to viewBox fit (100% centered)
    if (canvasContainerRef.current) {
      canvasContainerRef.current.getBoundingClientRect();
    }
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  useEffect(() => {
    if (!isFullscreen || typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsFullscreen(false);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setPan((prev) => ({ x: prev.x, y: prev.y + PAN_STEP }));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setPan((prev) => ({ x: prev.x, y: prev.y - PAN_STEP }));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setPan((prev) => ({ x: prev.x + PAN_STEP, y: prev.y }));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setPan((prev) => ({ x: prev.x - PAN_STEP, y: prev.y }));
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((z) => Math.min(4.0, z * 1.15));
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        setZoom((z) => Math.max(0.25, z / 1.15));
      } else if (e.key === '0') {
        e.preventDefault();
        resetView();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullscreen]);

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
        showUsedEdges,
        showWebLinkNodes,
      }),
    [
      targetUri,
      conceptualUri,
      overview,
      linkRelations,
      profiles,
      graphData,
      showPlans,
      showAgent,
      showWebLinks,
      showUsedEdges,
      showWebLinkNodes,
    ]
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

  // Hover / Selection focus neighborhood calculation
  const focusStationId = hoveredStationId ?? selectedStation?.id ?? null;
  const focusState = useMemo(() => {
    if (!focusStationId && !selectedThread) return null;
    const focusedThreads = new Set<string>();
    const focusedStations = new Set<string>();

    if (selectedThread) {
      focusedThreads.add(selectedThread.id);
      focusedStations.add(selectedThread.from);
      focusedStations.add(selectedThread.to);
    }
    if (focusStationId) {
      focusedStations.add(focusStationId);
      for (const t of graph.threads) {
        if (t.from === focusStationId || t.to === focusStationId) {
          focusedThreads.add(t.id);
          focusedStations.add(t.from);
          focusedStations.add(t.to);
        }
      }
    }
    return { focusedThreads, focusedStations };
  }, [focusStationId, selectedThread, graph.threads]);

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

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.92 : 1.09;
    setZoom((z) => Math.min(4.0, Math.max(0.25, z * factor)));
  };

  return (
    <div
      className={isFullscreen || embedded ? '' : 'glass-panel'}
      style={
        isFullscreen
          ? {
              position: 'fixed',
              inset: 0,
              zIndex: 1000,
              background: surf.bg,
              padding: '16px 20px',
              display: 'flex',
              flexDirection: 'column',
            }
          : embedded
          ? {}
          : { padding: '20px', marginBottom: '28px' }
      }
      role={isFullscreen ? 'dialog' : undefined}
      aria-modal={isFullscreen ? true : undefined}
      aria-label={isFullscreen ? 'Fullscreen PROV-O Map Viewer' : undefined}
    >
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
              PROV-O &amp; Origin Swimlanes
            </span>
            <span className="badge badge-violet tabular-nums" style={{ fontSize: '0.68rem' }}>
              {graph.stations.length} stations · {graph.threads.length} edges
            </span>
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginTop: '2px' }}>
            Grouped by discovery step column (Plans → Activities → Origin Linksets → Entities). Hover or click any station or edge to trace its exact lineage &amp; origin.
          </p>
        </div>

        {/* Controls & De-clutter Layer Filters */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          {[
            { label: 'Plans', active: showPlans, toggle: () => setShowPlans((v) => !v), hint: 'Show Step Plans' },
            { label: 'Agent', active: showAgent, toggle: () => setShowAgent((v) => !v), hint: 'Show SoftwareAgent' },
            { label: 'WebLinks', active: showWebLinks, toggle: () => setShowWebLinks((v) => !v), hint: 'Show discovered target links' },
            { label: 'prov:used', active: showUsedEdges, toggle: () => setShowUsedEdges((v) => !v), hint: 'Show dashed prov:used activity inputs' },
            { label: 'WebLink UUIDs', active: showWebLinkNodes, toggle: () => setShowWebLinkNodes((v) => !v), hint: 'Expand intermediate urn:uuid rtwl:WebLink nodes' },
          ].map((flt) => (
            <button
              key={flt.label}
              type="button"
              onClick={flt.toggle}
              title={flt.hint}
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
            onClick={() => setZoom((z) => Math.min(4.0, z + 0.15))}
            className="btn-secondary"
            style={{ padding: '5px 8px' }}
            aria-label="Zoom in"
          >
            <ZoomIn size={13} aria-hidden="true" />
          </button>
          <span
            className="text-mono tabular-nums"
            style={{ fontSize: '0.71rem', color: 'var(--text-muted)', minWidth: '38px', textAlign: 'center' }}
            title="Current zoom level"
          >
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.25, z - 0.15))}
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
            aria-label="Download PROV-O Map SVG"
          >
            <Download size={12} aria-hidden="true" />
            <span>SVG</span>
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            className="btn-secondary"
            style={{
              padding: '5px 10px',
              fontSize: '0.74rem',
              borderColor: isFullscreen ? 'var(--accent-cyan-border)' : undefined,
              color: isFullscreen ? 'var(--accent-cyan)' : undefined,
            }}
            aria-label={isFullscreen ? 'Exit fullscreen viewer' : 'Open fullscreen viewer'}
          >
            {isFullscreen ? (
              <>
                <Minimize2 size={13} aria-hidden="true" />
                <span>Exit Fullscreen</span>
              </>
            ) : (
              <>
                <Maximize2 size={13} aria-hidden="true" />
                <span>Fullscreen</span>
              </>
            )}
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
          <span>Inferred (Step 5)</span>
          <span style={{ borderBottom: '2px dotted currentColor', width: '16px', display: 'inline-block', marginLeft: '8px' }} />
          <span>Transport / Used</span>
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
              Station Symbology (PROV-O + Origin Stations)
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
              Semantic Families &amp; Origin Badges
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

      {/* Step-Column Swimlane SVG Canvas */}
      <div
        ref={canvasContainerRef}
        style={{
          width: '100%',
          ...(isFullscreen ? { flex: 1, minHeight: 0, height: 'auto' } : { height: '520px' }),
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
        onMouseLeave={() => {
          setIsDragging(false);
          setHoveredStationId(null);
        }}
        onClick={() => {
          setSelectedStation(null);
          setSelectedThread(null);
        }}
        onWheel={handleWheel}
        role="region"
        aria-label="Interactive PROV-O Map"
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
            .lane-band { fill: ${surf.zone_fill}; stroke: ${surf.zone_fill}; stroke-opacity: 0.14; stroke-dasharray: 4 4; stroke-width: 1; }
            .lane-title { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 10px; font-weight: 800; letter-spacing: 0.08em; fill: ${surf.ink}; opacity: 0.72; }
            .lane-sub { font-family: 'Inter', system-ui, sans-serif; font-size: 10px; font-weight: 600; fill: ${surf.muted}; opacity: 0.9; }
            .zone-tag-halo { font-family: 'Inter', system-ui, sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; fill: none; stroke: ${surf.halo}; stroke-width: 3.5px; stroke-opacity: 0.72; stroke-linejoin: round; }
            .zone-tag { font-family: 'Inter', system-ui, sans-serif; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; fill: ${surf.muted}; }
            .node-hex { fill: ${surf.node_fill}; stroke: ${surf.node_rim}; stroke-width: 2.1; stroke-linejoin: round; }
            .hub-ring { fill: none; stroke: ${surf.node_rim}; stroke-width: 1.1; stroke-opacity: 0.65; stroke-linejoin: round; }
            .hub-pin { fill: ${surf.node_rim}; fill-opacity: 0.75; }
            .icon-stroke { fill: none; stroke: ${surf.node_rim}; stroke-linecap: round; stroke-linejoin: round; }
            .icon-fill { fill: ${surf.node_rim}; }
            .uri-label-halo { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 10.5px; font-weight: 600; fill: none; stroke: ${surf.halo}; stroke-width: 4.5px; stroke-linejoin: round; stroke-linecap: round; }
            .uri-label { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 10.5px; font-weight: 600; fill: ${surf.ink}; }
            .rel-label-halo { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 9.5px; font-weight: 700; fill: none; stroke: ${surf.halo}; stroke-width: 4.2px; stroke-linejoin: round; stroke-linecap: round; }
            .rel-label { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 9.5px; font-weight: 700; }
            .node-badge-bg { fill: ${surf.ink}; }
            .node-badge-text { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 8px; font-weight: 700; fill: ${surf.node_fill}; text-anchor: middle; }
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
            {/* L0: Step-Column Swimlane Bands & Zones */}
            <g id="layer-zones">
              {layout.laneBands.map((band, bIdx) => (
                <g key={band.step}>
                  <rect
                    className="lane-band"
                    x={band.x}
                    y={band.y}
                    width={band.width}
                    height={band.height}
                    rx="10"
                    fillOpacity={bIdx % 2 === 0 ? 0.032 : 0.06}
                  />
                  <text className="lane-title" x={band.x + 12} y={band.y + 18}>
                    {band.title}
                  </text>
                  <text className="lane-sub" x={band.x + 62} y={band.y + 18}>
                    {band.subtitle}
                  </text>
                </g>
              ))}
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

            {/* L2: Elbow-Routed Threads, Chevrons & Docking Beads */}
            <g id="layer-threads">
              {layout.threads.map((tl) => {
                const fam = HEX_FAMILIES[tl.thread.family];
                const col = polarity === 'dark' ? fam.dark : fam.light;
                const stCfg = HEX_THREAD_STYLES[tl.thread.style];
                const isSelected = selectedThread?.id === tl.thread.id;
                const isFocused = !focusState || focusState.focusedThreads.has(tl.thread.id);
                const effOpacity = isFocused ? stCfg.opacity : 0.12;

                return (
                  <g
                    key={tl.thread.id}
                    style={{ cursor: 'pointer', transition: 'opacity 140ms ease' }}
                    opacity={effOpacity}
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
                      strokeWidth={isSelected || (focusState && isFocused) ? stCfg.stroke_width + 1.2 : stCfg.stroke_width}
                      strokeDasharray={stCfg.dasharray ?? undefined}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle cx={tl.startTrimmed.x} cy={tl.startTrimmed.y} r="2.2" fill={col} />
                    <circle cx={tl.endTrimmed.x} cy={tl.endTrimmed.y} r="2.5" fill={col} />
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
                const isFocused = !focusState || focusState.focusedStations.has(st.id);
                const innerVerts = pointyHexVertices(sl.cx, sl.cy, sl.innerR);
                const outerVerts = st.style === 'hub' ? pointyHexVertices(sl.cx, sl.cy, sl.outerR) : [];

                return (
                  <g
                    key={st.id}
                    style={{ cursor: 'pointer', transition: 'opacity 140ms ease' }}
                    opacity={isFocused ? 1 : 0.18}
                    onMouseEnter={() => setHoveredStationId(st.id)}
                    onMouseLeave={() => setHoveredStationId((curr) => (curr === st.id ? null : curr))}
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

            {/* L4: Two-Pass Haloed Labels (focused-aware to avoid pileups) */}
            <g id="layer-labels" pointerEvents="none">
              {layout.threads.map((tl) => {
                const fam = HEX_FAMILIES[tl.thread.family];
                const col = polarity === 'dark' ? fam.dark : fam.light;
                const stCfg = HEX_THREAD_STYLES[tl.thread.style];
                const isFocusedEdge = Boolean(focusState?.focusedThreads.has(tl.thread.id));
                const isKeyOriginEdge =
                  tl.thread.rel !== 'prov:used' &&
                  tl.thread.rel !== 'prov:wasAssociatedWith' &&
                  tl.thread.rel !== 'prov:hadPlan';
                if (!focusState && !isKeyOriginEdge) {
                  return null;
                }
                if (focusState && !isFocusedEdge) {
                  return null;
                }

                return (
                  <g
                    key={`lbl-${tl.thread.id}`}
                    transform={`translate(${tl.labelPos.x.toFixed(1)}, ${tl.labelPos.y.toFixed(1)}) rotate(${tl.labelAngleDeg.toFixed(1)})`}
                    opacity={isFocusedEdge ? 1 : stCfg.label_opacity}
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
              {layout.stations.map((sl) => {
                const isFocused = !focusState || focusState.focusedStations.has(sl.station.id);
                return (
                  <g key={`slbl-${sl.station.id}`} opacity={isFocused ? 1 : 0.16}>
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
                );
              })}
            </g>
          </g>
        </svg>

        {/* Station Inspector Drawer */}
        {selectedStation && (
          <div
            onClick={(e) => e.stopPropagation()}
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
                {selectedStation.originLabel && (
                  <span className="badge badge-violet" style={{ fontSize: '0.68rem' }}>
                    Origin: {selectedStation.originLabel}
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
            onClick={(e) => e.stopPropagation()}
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
                {selectedThread.originType && (
                  <span className="badge badge-violet" style={{ fontSize: '0.66rem' }}>
                    Origin: {selectedThread.originType}
                  </span>
                )}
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
        {/* Fullscreen Navigation Pad & Keyboard Hints */}
        {isFullscreen && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              bottom: selectedStation || selectedThread ? '96px' : '16px',
              right: '16px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-sm)',
              padding: '10px 12px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '8px',
              boxShadow: 'var(--shadow-panel)',
              zIndex: 20,
            }}
            role="group"
            aria-label="Fullscreen map navigation controls"
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 28px)',
                gridTemplateRows: 'repeat(3, 28px)',
                gap: '4px',
                alignItems: 'center',
                justifyItems: 'center',
              }}
            >
              <div />
              <button
                type="button"
                onClick={() => panBy(0, PAN_STEP)}
                className="btn-secondary"
                style={{ width: '28px', height: '28px', padding: 0, justifyContent: 'center' }}
                aria-label="Pan up"
                title="Pan up (ArrowUp)"
              >
                <ArrowUp size={13} aria-hidden="true" />
              </button>
              <div />

              <button
                type="button"
                onClick={() => panBy(PAN_STEP, 0)}
                className="btn-secondary"
                style={{ width: '28px', height: '28px', padding: 0, justifyContent: 'center' }}
                aria-label="Pan left"
                title="Pan left (ArrowLeft)"
              >
                <ArrowLeft size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={fitToView}
                className="btn-secondary"
                style={{ width: '28px', height: '28px', padding: 0, justifyContent: 'center' }}
                aria-label="Fit to view"
                title="Fit & center view (0)"
              >
                <Crosshair size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => panBy(-PAN_STEP, 0)}
                className="btn-secondary"
                style={{ width: '28px', height: '28px', padding: 0, justifyContent: 'center' }}
                aria-label="Pan right"
                title="Pan right (ArrowRight)"
              >
                <ArrowRight size={13} aria-hidden="true" />
              </button>

              <div />
              <button
                type="button"
                onClick={() => panBy(0, -PAN_STEP)}
                className="btn-secondary"
                style={{ width: '28px', height: '28px', padding: 0, justifyContent: 'center' }}
                aria-label="Pan down"
                title="Pan down (ArrowDown)"
              >
                <ArrowDown size={13} aria-hidden="true" />
              </button>
              <div />
            </div>

            <div
              className="text-mono"
              style={{ fontSize: '0.66rem', color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.35 }}
            >
              Drag · Scroll zoom · Arrows pan · +/- · Esc
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
