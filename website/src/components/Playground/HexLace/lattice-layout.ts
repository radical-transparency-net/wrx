import { HEX_GRID } from './tokens';
import type { HexLaceGraph, HexStation, HexThread } from './graph-builder';

export interface Point {
  x: number;
  y: number;
}

export interface StationLayout {
  station: HexStation;
  col: number;
  row: number;
  cx: number;
  cy: number;
  innerR: number;
  outerR: number;
  labelPos: Point;
  labelAnchor: 'start' | 'middle' | 'end';
  badgeRect?: { x: number; y: number; w: number; h: number };
}

export interface ThreadLayout {
  thread: HexThread;
  pathD: string;
  startTrimmed: Point;
  endTrimmed: Point;
  chevrons: Array<{ x: number; y: number; deg: number }>;
  labelPos: Point;
  labelAngleDeg: number;
}

export interface LaneBand {
  step: number;
  title: string;
  subtitle: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ComputedHexLayout {
  width: number;
  height: number;
  originX: number;
  originY: number;
  gridR: number;
  stations: StationLayout[];
  threads: ThreadLayout[];
  laneBands: LaneBand[];
  zones: Array<{
    id: string;
    label: string;
    points: string;
    labelPos: Point;
    shade: number;
  }>;
}

const STEP_BAND_META: Record<number, { title: string; subtitle: string }> = {
  1: { title: 'STEP 1', subtitle: 'Direct Conneg' },
  2: { title: 'STEP 2', subtitle: 'Link Header & Linkset' },
  3: { title: 'STEP 3', subtitle: 'HTML Signposting' },
  4: { title: 'STEP 4', subtitle: 'Robots & Sitemap' },
  5: { title: 'STEP 5', subtitle: 'Profile Composition' },
};

export function hexToPx(col: number, row: number, r: number = HEX_GRID.r): Point {
  const dx = Math.sqrt(3) * r;
  const dy = 1.5 * r;
  return {
    x: (col + 0.5 * (row & 1)) * dx,
    y: row * dy,
  };
}

export function pointyHexVertices(cx: number, cy: number, r: number): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < 6; i++) {
    const ang = ((60 * i - 30) * Math.PI) / 180;
    pts.push({
      x: cx + r * Math.cos(ang),
      y: cy + r * Math.sin(ang),
    });
  }
  return pts;
}

function intersectHexBoundary(
  cx: number,
  cy: number,
  r: number,
  ux: number,
  uy: number
): Point {
  const verts = pointyHexVertices(cx, cy, r);
  let bestT = r;
  for (let i = 0; i < 6; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % 6];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const denom = ux * ey - uy * ex;
    if (Math.abs(denom) < 1e-9) continue;
    const dx = a.x - cx;
    const dy = a.y - cy;
    const t = (dx * ey - dy * ex) / denom;
    const s = (dx * uy - dy * ux) / denom;
    if (t > 0 && s >= -1e-6 && s <= 1 + 1e-6) {
      bestT = Math.min(bestT, t);
    }
  }
  return { x: cx + ux * bestT, y: cy + uy * bestT };
}

type LabelDir = 'N' | 'S' | 'E' | 'W' | 'NE' | 'SE' | 'NW' | 'SW';

interface StepColumnRange {
  step: number;
  startCol: number;
  endCol: number;
  centerCol: number;
}

function assignGridCoordinates(graph: HexLaceGraph): {
  coords: Map<string, { col: number; row: number; labelDir: LabelDir }>;
  stepRanges: StepColumnRange[];
} {
  const coords = new Map<string, { col: number; row: number; labelDir: LabelDir }>();
  const occupied = new Set<string>();

  const claim = (id: string, col: number, row: number, labelDir: LabelDir) => {
    let c = Math.round(col);
    let r = Math.round(row);
    while (occupied.has(`${c},${r}`)) {
      c += 3;
    }
    occupied.add(`${c},${r}`);
    coords.set(id, { col: c, row: r, labelDir });
  };

  const roleGroups: Record<HexStation['roleGroup'], HexStation[]> = {
    hub: [],
    target: [],
    pid: [],
    profile: [],
    discovery: [],
    metadata: [],
    representation: [],
    crawl: [],
    version: [],
    agent: [],
    plan: [],
    activity: [],
  };

  for (const st of graph.stations) {
    if (st.id === graph.hubId) continue;
    roleGroups[st.roleGroup].push(st);
  }

  const hasProvRails =
    roleGroups.agent.length > 0 ||
    roleGroups.plan.length > 0 ||
    roleGroups.activity.length > 0;

  const stepRanges: StepColumnRange[] = [];

  if (hasProvRails) {
    const presentStepsSet = new Set<number>();
    for (const st of graph.stations) {
      if (st.stepCol) presentStepsSet.add(st.stepCol);
    }
    const activeSteps = [1, 2, 3, 4, 5].filter((s) => presentStepsSet.has(s));
    if (activeSteps.length === 0) activeSteps.push(1);

    // Count items per step to allocate clean horizontal band widths
    let cursorCol = 0;
    const rangeByStep = new Map<number, StepColumnRange>();

    for (const step of activeSteps) {
      const acts = roleGroups.activity.filter((s) => (s.stepCol ?? 2) === step);
      const discoveries = roleGroups.discovery.filter((s) => (s.stepCol ?? 2) === step);
      const lowers = graph.stations.filter(
        (s) =>
          s.id !== graph.hubId &&
          s.roleGroup !== 'agent' &&
          s.roleGroup !== 'plan' &&
          s.roleGroup !== 'activity' &&
          s.roleGroup !== 'discovery' &&
          s.roleGroup !== 'target' &&
          (s.stepCol ?? 2) === step
      );
      const actColsNeeded = Math.max(1, acts.length) * 3;
      const lowerColsNeeded = Math.max(1, Math.min(3, Math.ceil(lowers.length / 2))) * 3;
      const discColsNeeded = Math.max(1, discoveries.length) * 3;
      const widthCols = Math.max(5, actColsNeeded, lowerColsNeeded, discColsNeeded);

      const range: StepColumnRange = {
        step,
        startCol: cursorCol,
        endCol: cursorCol + widthCols - 1,
        centerCol: cursorCol + Math.floor(widthCols / 2),
      };
      stepRanges.push(range);
      rangeByStep.set(step, range);
      cursorCol += widthCols + 2;
    }

    const firstRange = stepRanges[0];

    // Row -5: Docked SoftwareAgent (far left) + Plans directly atop each Step band
    roleGroups.agent.forEach((st, idx) =>
      claim(st.id, firstRange.startCol - 3 - idx * 3, -5, 'N')
    );

    for (const st of roleGroups.plan) {
      const step = st.stepCol ?? 2;
      const rng = rangeByStep.get(step) ?? firstRange;
      claim(st.id, rng.centerCol, -5, 'N');
    }

    // Row -1: Activities aligned cleanly inside each Step column
    for (const step of activeSteps) {
      const rng = rangeByStep.get(step)!;
      const acts = roleGroups.activity.filter((s) => (s.stepCol ?? 2) === step);
      acts.forEach((act, idx) => {
        if (acts.length === 1) {
          claim(act.id, rng.centerCol, -1, 'S');
        } else {
          const span = Math.max(3, Math.floor((rng.endCol - rng.startCol) / Math.max(1, acts.length - 1)));
          const col = rng.startCol + idx * Math.min(4, span);
          claim(act.id, col, -1, idx % 2 === 0 ? 'N' : 'S');
        }
      });
    }

    // Row 3: Target Hub & Transport Redirects in Step 1, plus Origin Linksets centered in each Step
    claim(graph.hubId, firstRange.centerCol, 3, 'S');
    roleGroups.target.forEach((st, idx) =>
      claim(st.id, firstRange.startCol - 3 - idx * 3, 3, 'W')
    );

    for (const step of activeSteps) {
      const rng = rangeByStep.get(step)!;
      const discoveries = roleGroups.discovery.filter((s) => (s.stepCol ?? 2) === step);
      discoveries.forEach((disc, idx) => {
        const offset = discoveries.length === 1 ? 0 : (idx - (discoveries.length - 1) / 2) * 3;
        claim(disc.id, rng.centerCol + offset, 3, 'S');
      });
    }

    // Row 7+: Discovered Entities stacked neatly under their discovering Step column
    for (const step of activeSteps) {
      const rng = rangeByStep.get(step)!;
      const stepEntities = graph.stations.filter(
        (s) =>
          s.id !== graph.hubId &&
          s.roleGroup !== 'agent' &&
          s.roleGroup !== 'plan' &&
          s.roleGroup !== 'activity' &&
          s.roleGroup !== 'discovery' &&
          s.roleGroup !== 'target' &&
          (s.stepCol ?? 2) === step
      );
      stepEntities.forEach((ent, idx) => {
        const perRow = Math.max(2, Math.floor((rng.endCol - rng.startCol + 2) / 3));
        const rIdx = Math.floor(idx / perRow);
        const cIdx = idx % perRow;
        const rowOffset = rIdx * 3;
        const colPos = rng.startCol + cIdx * 3;
        claim(ent.id, colPos, 7 + rowOffset, rIdx % 2 === 0 ? 'S' : 'E');
      });
    }
  } else {
    // Pure WebLink radial layout centered around hub [0, 0]
    claim(graph.hubId, 0, 0, 'S');
    roleGroups.target.forEach((st, idx) => claim(st.id, -4, idx * 2, 'W'));
    roleGroups.pid.forEach((st, idx) => claim(st.id, -3 - idx * 2, -2 - idx * 2, 'NW'));
    roleGroups.profile.forEach((st, idx) => claim(st.id, 1 + idx * 3, -3 - (idx % 2), 'N'));
    roleGroups.discovery.forEach((st, idx) => claim(st.id, 4 + idx * 3, -1 + idx * 2, 'NE'));
    roleGroups.metadata.forEach((st, idx) => claim(st.id, 4 + idx * 2, 1 + idx * 2, 'E'));
    roleGroups.representation.forEach((st, idx) => claim(st.id, 2 + idx * 3, 3 + (idx % 2), 'SE'));
    roleGroups.crawl.forEach((st, idx) => claim(st.id, -3 - idx * 2, 2 + idx * 2, 'SW'));
    roleGroups.version.forEach((st, idx) => claim(st.id, 0 + idx * 3, 4, 'S'));
  }

  return { coords, stepRanges };
}

function buildFilletedPolyline(pts: Point[], filletR: number): string {
  if (pts.length < 2) return '';
  if (pts.length === 2) {
    return `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)} L ${pts[1].x.toFixed(2)} ${pts[1].y.toFixed(2)}`;
  }

  const cmds: string[] = [`M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);

    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len2 = Math.hypot(v2x, v2y);

    if (len1 < 1e-3 || len2 < 1e-3) {
      cmds.push(`L ${curr.x.toFixed(2)} ${curr.y.toFixed(2)}`);
      continue;
    }

    const trim = Math.min(filletR, len1 * 0.42, len2 * 0.42);
    const pA = { x: curr.x + (v1x / len1) * trim, y: curr.y + (v1y / len1) * trim };
    const pB = { x: curr.x + (v2x / len2) * trim, y: curr.y + (v2y / len2) * trim };

    cmds.push(`L ${pA.x.toFixed(2)} ${pA.y.toFixed(2)}`);
    cmds.push(`Q ${curr.x.toFixed(2)} ${curr.y.toFixed(2)} ${pB.x.toFixed(2)} ${pB.y.toFixed(2)}`);
  }
  const last = pts[pts.length - 1];
  cmds.push(`L ${last.x.toFixed(2)} ${last.y.toFixed(2)}`);
  return cmds.join(' ');
}

function computeChevronsAlongPolyline(
  pts: Point[],
  step: number
): Array<{ x: number; y: number; deg: number }> {
  if (pts.length < 2) return [];
  const chevrons: Array<{ x: number; y: number; deg: number }> = [];
  // Pick the longest segment so chevron sits cleanly on a straight run
  let bestIdx = 0;
  let bestLen = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    if (len > bestLen) {
      bestLen = len;
      bestIdx = i;
    }
  }
  if (bestLen < 28) return [];
  const a = pts[bestIdx];
  const b = pts[bestIdx + 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const count = Math.min(2, Math.max(1, Math.floor((bestLen - 20) / (step * 1.4))));
  for (let i = 1; i <= count; i++) {
    const t = i / (count + 1);
    chevrons.push({
      x: a.x + dx * t,
      y: a.y + dy * t,
      deg,
    });
  }
  return chevrons;
}

/**
 * Computes full geometry for the Step-Column Swimlane PROV-O Map SVG visualizer.
 */
export function computeHexLaceLayout(graph: HexLaceGraph): ComputedHexLayout {
  const gridR = HEX_GRID.r;
  const { coords: coordMap, stepRanges } = assignGridCoordinates(graph);

  const rawPositions = new Map<string, Point>();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const st of graph.stations) {
    const c = coordMap.get(st.id) ?? { col: 0, row: 0, labelDir: 'S' as const };
    const p = hexToPx(c.col, c.row, gridR);
    rawPositions.set(st.id, p);
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }

  for (const rng of stepRanges) {
    const pLeft = hexToPx(rng.startCol - 1, 0, gridR);
    const pRight = hexToPx(rng.endCol + 1, 0, gridR);
    minX = Math.min(minX, pLeft.x);
    maxX = Math.max(maxX, pRight.x);
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = 0;
    minY = 0;
    maxY = 0;
  }

  const padX = 160;
  const padY = 120;
  const originX = padX - minX;
  const originY = padY - minY;
  const width = Math.max(820, Math.ceil(maxX - minX + padX * 2));
  const height = Math.max(500, Math.ceil(maxY - minY + padY * 2));

  const stations: StationLayout[] = [];
  const stationById = new Map<string, StationLayout>();

  for (const st of graph.stations) {
    const c = coordMap.get(st.id) ?? { col: 0, row: 0, labelDir: 'S' as const };
    const raw = rawPositions.get(st.id) ?? { x: 0, y: 0 };
    const cx = originX + raw.x;
    const cy = originY + raw.y;
    const innerR = st.style === 'hub' ? HEX_GRID.hub_r : HEX_GRID.node_r;
    const outerR = st.style === 'hub' ? HEX_GRID.hub_outer_r : HEX_GRID.node_r;

    const rimOffset = outerR + 10;
    let labelPos: Point = { x: cx, y: cy + rimOffset + 10 };
    let labelAnchor: 'start' | 'middle' | 'end' = 'middle';

    switch (c.labelDir) {
      case 'N':
        labelPos = { x: cx, y: cy - rimOffset - (st.badge ? 10 : 4) };
        labelAnchor = 'middle';
        break;
      case 'S':
        labelPos = { x: cx, y: cy + rimOffset + 11 };
        labelAnchor = 'middle';
        break;
      case 'E':
        labelPos = { x: cx + rimOffset + 2, y: cy + 4 };
        labelAnchor = 'start';
        break;
      case 'W':
        labelPos = { x: cx - rimOffset - 2, y: cy + 4 };
        labelAnchor = 'end';
        break;
      case 'NE':
        labelPos = { x: cx + rimOffset * 0.8, y: cy - rimOffset * 0.65 };
        labelAnchor = 'start';
        break;
      case 'SE':
        labelPos = { x: cx + rimOffset * 0.8, y: cy + rimOffset * 0.85 };
        labelAnchor = 'start';
        break;
      case 'NW':
        labelPos = { x: cx - rimOffset * 0.8, y: cy - rimOffset * 0.65 };
        labelAnchor = 'end';
        break;
      case 'SW':
        labelPos = { x: cx - rimOffset * 0.8, y: cy + rimOffset * 0.85 };
        labelAnchor = 'end';
        break;
    }

    const badgeRect = st.badge
      ? {
          x: cx - Math.max(30, st.badge.length * 6.5) / 2,
          y: cy - outerR - 8,
          w: Math.max(30, st.badge.length * 6.5),
          h: 14,
        }
      : undefined;

    const sl: StationLayout = {
      station: st,
      col: c.col,
      row: c.row,
      cx,
      cy,
      innerR,
      outerR,
      labelPos,
      labelAnchor,
      badgeRect,
    };

    stations.push(sl);
    stationById.set(st.id, sl);
  }

  // Group parallel edges between same unordered station pair for clean lane offsets
  const pairGroups = new Map<string, HexThread[]>();
  for (const t of graph.threads) {
    const pairKey = [t.from, t.to].sort().join('<=>');
    const list = pairGroups.get(pairKey) ?? [];
    list.push(t);
    pairGroups.set(pairKey, list);
  }

  const threads: ThreadLayout[] = [];
  const stepUnitPx = Math.sqrt(3) * gridR;
  let busChannelCounter = 0;

  for (const t of graph.threads) {
    const src = stationById.get(t.from);
    const dst = stationById.get(t.to);
    if (!src || !dst) continue;

    const pairKey = [t.from, t.to].sort().join('<=>');
    const siblings = pairGroups.get(pairKey) ?? [t];
    const idx = siblings.indexOf(t);
    const laneOffset = (idx - (siblings.length - 1) / 2) * HEX_GRID.lane_step;

    const dx = dst.cx - src.cx;
    const dy = dst.cy - src.cy;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const nx = -uy;
    const ny = ux;

    const startTrimmed = intersectHexBoundary(src.cx, src.cy, src.outerR, ux, uy);
    const endTrimmed = intersectHexBoundary(dst.cx, dst.cy, dst.outerR, -ux, -uy);

    const pStart = { x: startTrimmed.x + nx * laneOffset, y: startTrimmed.y + ny * laneOffset };
    const pEnd = { x: endTrimmed.x + nx * laneOffset, y: endTrimmed.y + ny * laneOffset };

    let waypoints: Point[];
    const sameRow = Math.abs(dy) < 12;
    const sameCol = Math.abs(dx) < 18;

    if (sameCol && Math.abs(laneOffset) < 1) {
      waypoints = [pStart, pEnd];
    } else if (sameRow && Math.abs(dx) > stepUnitPx * 6) {
      // Bypass arch beneath/above same-row stations to avoid slicing through neighbors
      const archDir = (busChannelCounter % 2 === 0 ? 1 : -1) * (24 + (busChannelCounter % 3) * 8);
      busChannelCounter++;
      waypoints = [
        pStart,
        { x: pStart.x, y: pStart.y + archDir },
        { x: pEnd.x, y: pEnd.y + archDir },
        pEnd,
      ];
    } else if (!sameRow && !sameCol && Math.abs(dx) > 48 && Math.abs(dy) > 36) {
      // Orthogonal bus elbow routing eliminates diagonal spaghetti across columns
      const busSlot = ((busChannelCounter % 5) - 2) * 7;
      busChannelCounter++;
      const midY = (pStart.y + pEnd.y) / 2 + busSlot;
      waypoints = [
        pStart,
        { x: pStart.x, y: midY },
        { x: pEnd.x, y: midY },
        pEnd,
      ];
    } else if (Math.abs(laneOffset) > 1) {
      waypoints = [
        pStart,
        {
          x: (pStart.x + pEnd.x) / 2 + nx * laneOffset * 0.85,
          y: (pStart.y + pEnd.y) / 2 + ny * laneOffset * 0.85,
        },
        pEnd,
      ];
    } else {
      waypoints = [pStart, pEnd];
    }

    const pathD = buildFilletedPolyline(waypoints, HEX_GRID.fillet_r);
    const chevrons = computeChevronsAlongPolyline(waypoints, HEX_GRID.chevron_step);

    const mid =
      waypoints.length === 4
        ? { x: (waypoints[1].x + waypoints[2].x) / 2, y: (waypoints[1].y + waypoints[2].y) / 2 - 6 }
        : waypoints.length === 3
        ? waypoints[1]
        : { x: (pStart.x + pEnd.x) / 2, y: (pStart.y + pEnd.y) / 2 - 4 };

    let angleDeg = waypoints.length === 4 ? 0 : (Math.atan2(dy, dx) * 180) / Math.PI;
    if (angleDeg > 90) angleDeg -= 180;
    if (angleDeg < -90) angleDeg += 180;

    threads.push({
      thread: t,
      pathD,
      startTrimmed: pStart,
      endTrimmed: pEnd,
      chevrons,
      labelPos: mid,
      labelAngleDeg: angleDeg,
    });
  }

  // Build vertical Step Swimlane bands
  const laneTop = Math.max(24, originY + minY - 66);
  const laneHeight = Math.max(260, height - laneTop - 32);
  const laneBands: LaneBand[] = stepRanges.map((rng) => {
    const leftX = originX + hexToPx(rng.startCol - 1, 0, gridR).x - gridR * 0.7;
    const rightX = originX + hexToPx(rng.endCol + 1, 0, gridR).x + gridR * 0.7;
    const meta = STEP_BAND_META[rng.step] ?? { title: `STEP ${rng.step}`, subtitle: 'Discovery' };
    return {
      step: rng.step,
      title: meta.title,
      subtitle: meta.subtitle,
      x: leftX,
      y: laneTop,
      width: Math.max(150, rightX - leftX),
      height: laneHeight,
    };
  });

  // L0 monochrome honeycomb zone around target hub when no swimlanes exist
  const zones: ComputedHexLayout['zones'] = [];
  const hubStation = stationById.get(graph.hubId);
  if (hubStation && stations.length >= 2 && laneBands.length === 0) {
    const cx = hubStation.cx;
    const cy = hubStation.cy;
    const zR = Math.max(105, Math.min(width, height) * 0.25);
    const verts = pointyHexVertices(cx, cy, zR);
    zones.push({
      id: 'primary-domain',
      label: hubStation.station.originHost.toUpperCase(),
      points: verts.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(' '),
      labelPos: { x: verts[4].x + 14, y: verts[4].y + 18 },
      shade: 0,
    });
  }

  return {
    width,
    height,
    originX,
    originY,
    gridR,
    stations,
    threads,
    laneBands,
    zones,
  };
}
