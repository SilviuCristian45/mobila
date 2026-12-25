'use client';

import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import {
  classifyInteriorWalls,
  getFurnitureMaterialSpec,
  partBounds,
  rectInteriorSize,
  resolveLook,
  resolvePartMaterialId,
  roomEdges,
  type ClearanceZone,
  type GeometryModel,
  type Opening,
  type Pt,
  type ProjectDocument,
} from '@/domain';
import type { WallRenderOptions } from './exportSheet';
import { formatAreaM2, formatLength } from '@/lib/format';
import type {
  Drag,
  MarqueeRect,
  PlacementGhost,
  RoomSide,
  Selection,
  SelectionKind,
  SmartGuide,
  Tool,
  WallDraft,
} from './types';
import { polygonCentroid, readableAngleDeg, type Size, type View } from './view';

export interface CanvasHandlers {
  onBackgroundDown: (e: ReactPointerEvent<SVGSVGElement>) => void;
  onMove: (e: ReactPointerEvent<SVGSVGElement>) => void;
  onUp: (e: ReactPointerEvent<SVGSVGElement>) => void;
  onCancel: () => void;
  onSideDown: (roomId: string, side: RoomSide, e: ReactPointerEvent<SVGElement>) => void;
  onEdgeDown: (roomId: string, index: number, e: ReactPointerEvent<SVGElement>) => void;
  onElementDown: (
    kind: SelectionKind | 'object',
    id: string,
    e: ReactPointerEvent<SVGElement>,
  ) => void;
}

/** Poziția mânerului pe latură (fracțiune din lungime): departe de cota din mijloc, ca să nu se acopere. */
const HANDLE_AT = 0.3;

export interface CanvasMepRoute {
  id: string;
  kind: 'electrical' | 'thermal' | 'hvac' | 'plumbing';
  points: readonly Pt[];
}

export interface PlanUnderlay {
  url: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  opacity: number;
}

const MEP_ROUTE_STROKE: Record<CanvasMepRoute['kind'], string> = {
  electrical: '#d97706',
  thermal: '#dc2626',
  hvac: '#0284c7',
  plumbing: '#2563eb',
};

interface Props {
  svgRef: RefObject<SVGSVGElement | null>;
  doc: ProjectDocument;
  geometry: GeometryModel;
  view: View;
  size: Size;
  selection: Selection;
  selectedObjectIds: ReadonlySet<string>;
  tool: Tool;
  editable: boolean;
  drag: Drag | null;
  draft: WallDraft | null;
  ghost?: PlacementGhost | null;
  activeLevelId?: string;
  ghostLevelId?: string | null;
  visibleObjectIds?: ReadonlySet<string> | null;
  mepRoutes?: readonly CanvasMepRoute[];
  clearanceZones?: readonly ClearanceZone[];
  underlay?: PlanUnderlay | null;
  measureLine?: { a: Pt; b: Pt } | null;
  smartGuides?: readonly SmartGuide[];
  marquee?: MarqueeRect | null;
  wallRender?: WallRenderOptions;
  onEditDimension?: (target: {
    wallId: string;
    roomId?: string;
    lengthMm: number;
    atWorld: Pt;
  }) => void;
  handlers: CanvasHandlers;
}

/** Culoarea de bază a finisajului aplicat (sau `null`): doar o reprezentare simplă, fără texturi, ca planul să rămână curat. */
function finishColor(doc: ProjectDocument, assignmentId: string | undefined): string | null {
  const a = assignmentId ? doc.finishAssignments[assignmentId] : undefined;
  const f = a ? doc.catalogSnapshot.finishes[a.finishId] : undefined;
  return f && a ? resolveLook(f, a.look).baseColorHex : null;
}

const P = (fp: { frame: { start: Pt; d: Pt; nL: Pt } }, s: number, k: number): Pt => ({
  x: fp.frame.start.x + fp.frame.d.x * s + fp.frame.nL.x * k,
  y: fp.frame.start.y + fp.frame.d.y * s + fp.frame.nL.y * k,
});
const pts = (list: readonly Pt[]): string => list.map((p) => `${p.x},${p.y}`).join(' ');
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Textul unei cote: halo alb, mărime constantă pe ecran, rotit de-a lungul laturii. */
function Label({
  at,
  text,
  zoom,
  angle = 0,
  testId,
  tone = 'dim',
  onClick,
  title,
}: {
  at: Pt;
  text: string;
  zoom: number;
  angle?: number;
  testId?: string;
  tone?: 'dim' | 'strong';
  onClick?: () => void;
  title?: string;
}) {
  const fs = (tone === 'strong' ? 13 : 11) / zoom;
  return (
    <text
      x={at.x}
      y={at.y}
      fontSize={fs}
      textAnchor="middle"
      dominantBaseline="middle"
      transform={`rotate(${angle} ${at.x} ${at.y})`}
      className={
        onClick
          ? tone === 'strong'
            ? 'fill-teal-900 hover:fill-teal-700'
            : 'fill-stone-700 hover:fill-teal-800'
          : tone === 'strong'
            ? 'fill-stone-900'
            : 'fill-stone-600'
      }
      stroke="var(--color-surface)"
      strokeWidth={3 / zoom}
      strokeLinejoin="round"
      style={{
        paintOrder: 'stroke',
        pointerEvents: onClick ? 'auto' : 'none',
        cursor: onClick ? 'pointer' : 'default',
        userSelect: 'none',
      }}
      onPointerDown={onClick ? (e) => e.stopPropagation() : undefined}
      onClick={
        onClick
          ? (e) => {
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
      aria-label={title}
      data-testid={testId}
    >
      {text}
    </text>
  );
}

function OpeningShape({
  o,
  fp,
  selected,
  bad,
  zoom,
  down,
}: {
  o: Opening;
  fp: NonNullable<ReturnType<GeometryModel['footprints']['get']>>;
  selected: boolean;
  bad: boolean;
  zoom: number;
  down: (e: ReactPointerEvent<SVGElement>) => void;
}) {
  const t = fp.frame.wall.thicknessMm / 2;
  const a = o.offsetMm - o.widthMm / 2;
  const b = o.offsetMm + o.widthMm / 2;
  const gap = [P(fp, a, -t), P(fp, b, -t), P(fp, b, t), P(fp, a, t)];
  const stroke = bad ? 'stroke-red-600' : selected ? 'stroke-teal-700' : 'stroke-stone-500';
  let detail: React.ReactNode = null;
  if (o.type === 'door') {
    const hingeAtStart = (o.swing?.hinge ?? 'start') === 'start';
    const hinge = P(fp, hingeAtStart ? a : b, 0);
    const jamb = P(fp, hingeAtStart ? b : a, 0);
    const side = (o.swing?.side ?? 'left') === 'left' ? 1 : -1;
    const tip = {
      x: hinge.x + fp.frame.nL.x * side * o.widthMm,
      y: hinge.y + fp.frame.nL.y * side * o.widthMm,
    };
    const cross = (tip.x - hinge.x) * (jamb.y - hinge.y) - (tip.y - hinge.y) * (jamb.x - hinge.x);
    detail = (
      <g fill="none" className={stroke} vectorEffect="non-scaling-stroke">
        <line
          x1={hinge.x}
          y1={hinge.y}
          x2={tip.x}
          y2={tip.y}
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={`M ${tip.x} ${tip.y} A ${o.widthMm} ${o.widthMm} 0 0 ${cross > 0 ? 1 : 0} ${jamb.x} ${jamb.y}`}
          strokeWidth={1}
          strokeDasharray="4 3"
          vectorEffect="non-scaling-stroke"
        />
      </g>
    );
  } else {
    const l1 = [P(fp, a, -t / 3), P(fp, b, -t / 3)] as const;
    const l2 = [P(fp, a, t / 3), P(fp, b, t / 3)] as const;
    detail = (
      <g className={stroke}>
        {[l1, l2].map(([p, q], i) => (
          <line
            key={i}
            x1={p.x}
            y1={p.y}
            x2={q.x}
            y2={q.y}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </g>
    );
  }
  return (
    <g
      data-testid={`opening-${o.id}`}
      data-type={o.type}
      data-selected={selected}
      data-invalid={bad}
      onPointerDown={down}
      style={{ cursor: 'ew-resize' }}
    >
      <polygon
        points={pts(gap)}
        className={`fill-surface ${stroke}`}
        strokeWidth={selected ? 3 : 1.5}
        vectorEffect="non-scaling-stroke"
      />
      {detail}
      {selected ? (
        <circle
          cx={P(fp, o.offsetMm, 0).x}
          cy={P(fp, o.offsetMm, 0).y}
          r={5 / zoom}
          className="fill-teal-700"
          pointerEvents="none"
        />
      ) : null}
    </g>
  );
}

/** Amprenta unui obiect: dreptunghi rotit (rotația e orară pe ecran), cu o linie pe latura din față și eticheta. */
function ObjectShape({
  doc,
  o,
  zoom,
  selected,
  editable,
  down,
}: {
  doc: ProjectDocument;
  o: ProjectDocument['objects'][string];
  zoom: number;
  selected: boolean;
  editable: boolean;
  down: (e: ReactPointerEvent<SVGElement>) => void;
}) {
  const item = doc.catalogSnapshot.items[o.catalogItemId];
  const label = o.name ?? item?.name.ro ?? 'Obiect';
  const w = o.size.widthMm;
  const d = o.size.depthMm;
  const suspended = item ? item.mounting !== 'floor' : false;
  const showLabel = Math.min(w, d) * zoom >= 34;
  return (
    <g
      transform={`translate(${o.position.x} ${o.position.y}) rotate(${o.rotationDeg})`}
      data-testid={`object-${o.id}`}
      data-selected={selected}
      data-item={o.catalogItemId}
      onPointerDown={down}
      style={{ cursor: editable ? 'grab' : 'pointer' }}
    >
      <rect
        x={-w / 2}
        y={-d / 2}
        width={w}
        height={d}
        className={selected ? 'fill-teal-100 stroke-teal-700' : 'fill-amber-50 stroke-stone-600'}
        strokeWidth={selected ? 2.5 : 1.5}
        strokeDasharray={suspended ? `${6 / zoom} ${4 / zoom}` : undefined}
        vectorEffect="non-scaling-stroke"
      />
      {o.customAssembly && o.customAssembly.parts.length > 0
        ? o.customAssembly.parts.slice(0, 60).map((part) => {
            const b = partBounds(part);
            const mat = getFurnitureMaterialSpec(resolvePartMaterialId(o.customAssembly!, part));
            return (
              <rect
                key={part.id}
                x={b.minX - w / 2}
                y={b.minZ - d / 2}
                width={Math.max(4, b.maxX - b.minX)}
                height={Math.max(4, b.maxZ - b.minZ)}
                fill={mat.appearance.baseColorHex}
                fillOpacity={0.5}
                stroke={selected ? '#0f766e' : '#78716c'}
                strokeWidth={0.75}
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            );
          })
        : null}
      <line
        x1={-w / 2}
        y1={d / 2}
        x2={w / 2}
        y2={d / 2}
        className={selected ? 'stroke-teal-700' : 'stroke-stone-800'}
        strokeWidth={4}
        vectorEffect="non-scaling-stroke"
      />
      {showLabel ? (
        <text
          x={0}
          y={0}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={11 / zoom}
          className="fill-stone-800"
          style={{ paintOrder: 'stroke', stroke: 'var(--color-surface)', strokeWidth: 3 / zoom }}
          pointerEvents="none"
          transform={`rotate(${-o.rotationDeg})`}
        >
          {label}
        </text>
      ) : null}
    </g>
  );
}

/** Suprafața SVG a planului. Doar desenează: starea și gesturile vin de sus. Toate coordonatele sunt în mm (spațiul lume). */
export function PlanCanvas({
  svgRef,
  doc,
  geometry,
  view,
  size,
  selection,
  selectedObjectIds,
  tool,
  editable,
  drag,
  draft,
  ghost = null,
  activeLevelId,
  ghostLevelId = null,
  visibleObjectIds = null,
  mepRoutes = [],
  clearanceZones = [],
  underlay = null,
  measureLine = null,
  smartGuides = [],
  marquee = null,
  wallRender,
  onEditDimension,
  handlers,
}: Props) {
  const { zoom } = view;
  const interiorWallIds = classifyInteriorWalls(doc, geometry);
  const hatchPattern = wallRender?.hatchPattern ?? 'none';
  const hollowInteriorWalls = wallRender?.hollowInteriorWalls ?? false;
  const hatchStep = Math.max(24, Math.round(9 / Math.max(0.02, zoom)));
  const unit = doc.settings.displayUnit;
  const valid = geometry.issues.length === 0;
  /** Amprentele pereților există (chiar dacă un gol sau o cameră are probleme): se poate desena planul complet. */
  const drawable = geometry.footprints.size === Object.keys(doc.walls).length;
  // mânerele apar doar la camerele dreptunghiulare (4 noduri, laturi aliniate cu axele)
  const sideHandles = (() => {
    if (selection?.kind !== 'room') return null;
    if (!rectInteriorSize(doc, selection.id).ok) return null;
    const poly = geometry.rooms.get(selection.id)?.polygon;
    if (!poly || poly.length < 4) return null;
    const xs = poly.map((p) => p.x);
    const ys = poly.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // puțin în interior, ca mânerul să nu acopere peretele (clicul pe perete trebuie să-l selecteze)
    const inset = 12 / zoom;
    return [
      { side: 'n' as const, at: { x: x0 + (x1 - x0) * HANDLE_AT, y: y0 + inset } },
      { side: 'e' as const, at: { x: x1 - inset, y: y0 + (y1 - y0) * HANDLE_AT } },
      { side: 's' as const, at: { x: x0 + (x1 - x0) * HANDLE_AT, y: y1 - inset } },
      { side: 'w' as const, at: { x: x0 + inset, y: y0 + (y1 - y0) * HANDLE_AT } },
    ];
  })();
  // camerele cu forme oarecare (L, T…), cu laturi paralele cu axele: un mâner la mijlocul fiecărei laturi
  const edgeHandles = (() => {
    if (selection?.kind !== 'room' || sideHandles) return null;
    const edges = roomEdges(doc, selection.id);
    if (!edges.ok) return null;
    const inset = 12 / zoom;
    return edges.value.map((e) => ({
      index: e.index,
      vertical: e.normal.x !== 0,
      at: {
        x: e.a.x + (e.b.x - e.a.x) * HANDLE_AT - e.normal.x * (e.thicknessMm / 2 + inset),
        y: e.a.y + (e.b.y - e.a.y) * HANDLE_AT - e.normal.y * (e.thicknessMm / 2 + inset),
      },
    }));
  })();
  const isSel = (kind: SelectionKind, id: string) =>
    selection?.kind === kind && selection.id === id;
  const badOpenings = new Set(
    geometry.issues
      .filter((i) => i.code.startsWith('opening-'))
      .map((i) => i.path.replace('openings.', '')),
  );
  const gridMm = doc.settings.gridMm;
  const showGrid = gridMm * zoom >= 8;
  const world = {
    x: -view.panX / zoom,
    y: -view.panY / zoom,
    w: size.w / zoom,
    h: size.h / zoom,
  };
  const nodes = Object.values(doc.nodes).filter(
    (n) => !activeLevelId || n.levelId === activeLevelId,
  );
  const activeRooms = [...geometry.rooms.values()].filter(
    (r) => !activeLevelId || doc.rooms[r.roomId]?.levelId === activeLevelId,
  );
  const activeWalls = Object.values(doc.walls).filter(
    (w) => !activeLevelId || w.levelId === activeLevelId,
  );
  const activeWallSet = new Set(activeWalls.map((w) => w.id));
  const activeOpenings = Object.values(doc.openings).filter((o) => activeWallSet.has(o.wallId));
  const activeObjects = Object.values(doc.objects).filter(
    (o) =>
      (!activeLevelId || o.levelId === activeLevelId) &&
      (!visibleObjectIds || visibleObjectIds.has(o.id)),
  );
  const ghostWalls = ghostLevelId
    ? Object.values(doc.walls).filter((w) => w.levelId === ghostLevelId)
    : [];
  const ghostRooms = ghostLevelId
    ? [...geometry.rooms.values()].filter((r) => doc.rooms[r.roomId]?.levelId === ghostLevelId)
    : [];
  // finisaje: podeaua colorează camera; fața peretelui cu material primește o bandă colorată pe latura ei
  const floorFinish = new Map<string, string>();
  const faceFinish: Array<{ key: string; wallId: string; side: 'left' | 'right'; color: string }> =
    [];
  for (const a of Object.values(doc.finishAssignments)) {
    const c = finishColor(doc, a.id);
    if (!c) continue;
    if (a.target.kind === 'roomFloor') floorFinish.set(a.target.roomId, c);
    else if (a.target.kind === 'wallSide')
      faceFinish.push({ key: a.id, wallId: a.target.wallId, side: a.target.side, color: c });
  }
  const showEdgeDims = zoom >= 0.04;

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label="Planul camerelor și al pereților"
      width="100%"
      height="100%"
      viewBox={`0 0 ${size.w} ${size.h}`}
      className="block h-full w-full touch-none select-none bg-stone-50"
      style={{ cursor: tool === 'wall' ? 'crosshair' : 'default' }}
      data-testid="plan-svg"
      data-zoom={zoom}
      data-pan-x={view.panX}
      data-pan-y={view.panY}
      data-valid={valid}
      onPointerDown={handlers.onBackgroundDown}
      onPointerMove={handlers.onMove}
      onPointerUp={handlers.onUp}
      onPointerCancel={handlers.onCancel}
    >
      <defs>
        <pattern id="plan-grid" width={gridMm} height={gridMm} patternUnits="userSpaceOnUse">
          <path
            d={`M ${gridMm} 0 L 0 0 0 ${gridMm}`}
            fill="none"
            className="stroke-stone-200"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        </pattern>
        <pattern
          id="wall-hatch-diagonal"
          width={hatchStep}
          height={hatchStep}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width={hatchStep} height={hatchStep} fill="#f5f5f4" />
          <line
            x1={0}
            y1={0}
            x2={0}
            y2={hatchStep}
            stroke="#44403c"
            strokeWidth={1.2}
            vectorEffect="non-scaling-stroke"
          />
        </pattern>
        <pattern
          id="wall-hatch-cross"
          width={hatchStep}
          height={hatchStep}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width={hatchStep} height={hatchStep} fill="#f5f5f4" />
          <line
            x1={0}
            y1={0}
            x2={0}
            y2={hatchStep}
            stroke="#44403c"
            strokeWidth={1.1}
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1={0}
            y1={0}
            x2={hatchStep}
            y2={0}
            stroke="#57534e"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        </pattern>
        <pattern
          id="wall-hatch-masonry"
          width={hatchStep * 1.8}
          height={hatchStep}
          patternUnits="userSpaceOnUse"
        >
          <rect width={hatchStep * 1.8} height={hatchStep} fill="#f5f5f4" />
          <path
            d={`M 0 0 L ${hatchStep * 1.8} 0 M 0 ${hatchStep / 2} L ${hatchStep * 1.8} ${hatchStep / 2} M ${hatchStep * 0.9} 0 L ${hatchStep * 0.9} ${hatchStep / 2} M 0 ${hatchStep / 2} L 0 ${hatchStep}`}
            fill="none"
            stroke="#44403c"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        </pattern>
      </defs>
      <g transform={`translate(${view.panX} ${view.panY}) scale(${zoom})`}>
        {showGrid ? (
          <rect
            x={world.x}
            y={world.y}
            width={world.w}
            height={world.h}
            fill="url(#plan-grid)"
            pointerEvents="none"
          />
        ) : null}

        {/* imagine schiță / plan de fundal calibrată */}
        {underlay ? (
          <image
            href={underlay.url}
            x={underlay.xMm}
            y={underlay.yMm}
            width={underlay.widthMm}
            height={underlay.heightMm}
            opacity={underlay.opacity}
            preserveAspectRatio="none"
            pointerEvents="none"
            data-testid="plan-underlay"
          />
        ) : null}

        {/* fantomă semi-transparentă a nivelului inferior (onion-skinning multi-etaj) */}
        {drawable && ghostLevelId ? (
          <g opacity={0.28} pointerEvents="none" data-testid="level-onion-skin">
            {ghostRooms.map((r) => (
              <polygon
                key={`g-r-${r.roomId}`}
                points={pts(r.polygon)}
                className="fill-stone-300/60 stroke-stone-500"
                strokeWidth={1}
                strokeDasharray="6 4"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {ghostWalls.map((w) => {
              const fp = geometry.footprints.get(w.id);
              if (!fp) return null;
              return (
                <polygon
                  key={`g-w-${w.id}`}
                  points={pts(fp.polygon)}
                  className="fill-stone-500/70 stroke-stone-700"
                  strokeWidth={1}
                  strokeDasharray="4 3"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </g>
        ) : null}

        {/* camere */}
        {drawable
          ? activeRooms.map((r) => {
              const room = doc.rooms[r.roomId]!;
              const c = polygonCentroid(r.polygon);
              const sel = isSel('room', r.roomId);
              return (
                <g
                  key={r.roomId}
                  data-testid={`room-${r.roomId}`}
                  data-selected={sel}
                  data-floor={floorFinish.get(r.roomId) ?? ''}
                >
                  <polygon
                    points={pts(r.polygon)}
                    className={sel ? 'fill-teal-200/70' : 'fill-teal-50'}
                    onPointerDown={(e) => handlers.onElementDown('room', r.roomId, e)}
                    style={{
                      cursor: 'pointer',
                      ...(floorFinish.has(r.roomId)
                        ? { fill: floorFinish.get(r.roomId), fillOpacity: sel ? 0.8 : 0.6 }
                        : {}),
                    }}
                  />
                  <Label
                    at={{ x: c.x, y: c.y - 10 / zoom }}
                    text={room.name}
                    zoom={zoom}
                    tone="strong"
                    testId={`room-name-${r.roomId}`}
                  />
                  <Label
                    at={{ x: c.x, y: c.y + 10 / zoom }}
                    text={formatAreaM2(r.areaMm2)}
                    zoom={zoom}
                    testId={`room-area-${r.roomId}`}
                  />
                </g>
              );
            })
          : null}

        {/* pereți */}
        {drawable
          ? activeWalls.map((w) => {
              const fp = geometry.footprints.get(w.id);
              if (!fp) return null;
              const sel = isSel('wall', w.id);
              const isInterior = interiorWallIds.has(w.id);
              const isHollow = isInterior && hollowInteriorWalls;
              const customFill = sel
                ? undefined
                : isHollow
                  ? '#ffffff'
                  : hatchPattern !== 'none'
                    ? `url(#wall-hatch-${hatchPattern})`
                    : undefined;
              return (
                <polygon
                  key={w.id}
                  points={pts(fp.polygon)}
                  data-testid={`wall-${w.id}`}
                  data-selected={sel}
                  data-wall-kind={isInterior ? 'interior' : 'exterior'}
                  data-wall-hollow={isHollow ? 'true' : 'false'}
                  className={
                    sel
                      ? 'fill-teal-700 stroke-teal-900'
                      : customFill
                        ? 'stroke-stone-800'
                        : 'fill-stone-600 stroke-stone-800'
                  }
                  strokeWidth={isHollow ? 1.8 : 1.1}
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                  onPointerDown={(e) => handlers.onElementDown('wall', w.id, e)}
                  style={{ cursor: 'pointer', ...(customFill ? { fill: customFill } : {}) }}
                />
              );
            })
          : activeWalls.map((w) => {
              // plan invalid: doar axele, în roșu, ca să se vadă UNDE e problema
              const a = doc.nodes[w.startNodeId];
              const b = doc.nodes[w.endNodeId];
              if (!a || !b) return null;
              return (
                <line
                  key={w.id}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  data-testid={`wall-${w.id}`}
                  data-selected={isSel('wall', w.id)}
                  className="stroke-red-600"
                  strokeWidth={isSel('wall', w.id) ? 5 : 3}
                  vectorEffect="non-scaling-stroke"
                  onPointerDown={(e) => handlers.onElementDown('wall', w.id, e)}
                  style={{ cursor: 'pointer' }}
                />
              );
            })}

        {/* finisaje pe fețele pereților (bandă subțire pe fața interioară) */}
        {drawable
          ? faceFinish
              .filter((f) => activeWallSet.has(f.wallId))
              .map((f) => {
                const fp = geometry.footprints.get(f.wallId);
                if (!fp) return null;
                const side = f.side === 'left' ? fp.left : fp.right;
                const t = fp.frame.wall.thicknessMm / 2;
                const k = f.side === 'left' ? t : -t;
                const band = Math.min(40, t * 0.7) * (f.side === 'left' ? 1 : -1);
                return (
                  <polygon
                    key={f.key}
                    points={pts([
                      P(fp, side.s0, k),
                      P(fp, side.s1, k),
                      P(fp, side.s1, k - band),
                      P(fp, side.s0, k - band),
                    ])}
                    fill={f.color}
                    stroke="#57534e"
                    strokeWidth={0.5}
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                    data-testid={`finish-face-${f.key}`}
                    data-color={f.color}
                  />
                );
              })
          : null}

        {/* goluri */}
        {drawable
          ? activeOpenings.map((o) => {
              const fp = geometry.footprints.get(o.wallId);
              if (!fp) return null;
              return (
                <OpeningShape
                  key={o.id}
                  o={o}
                  fp={fp}
                  zoom={zoom}
                  selected={isSel('opening', o.id)}
                  bad={badOpenings.has(o.id)}
                  down={(e) => handlers.onElementDown('opening', o.id, e)}
                />
              );
            })
          : null}

        {/* obiecte (mobilier etc.): amprenta în plan, cu indicator de orientare (fața) */}
        {activeObjects.map((o) => (
          <ObjectShape
            key={o.id}
            doc={doc}
            o={o}
            zoom={zoom}
            selected={selectedObjectIds.has(o.id)}
            editable={editable && tool === 'select'}
            down={(e) => handlers.onElementDown('object', o.id, e)}
          />
        ))}

        {/* trasee automate de instalații (electric, termic, HVAC, sanitar) */}
        {mepRoutes.length > 0 ? (
          <g pointerEvents="none" data-testid="mep-routes-layer">
            {mepRoutes.map((route) => (
              <polyline
                key={route.id}
                points={pts(route.points)}
                fill="none"
                stroke={MEP_ROUTE_STROKE[route.kind]}
                strokeWidth={2}
                strokeDasharray={route.kind === 'electrical' ? '6 4' : undefined}
                strokeOpacity={0.85}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        ) : null}

        {/* riglă liberă de măsurare punct-la-punct */}
        {measureLine ? (
          <g pointerEvents="none" data-testid="plan-measure-line">
            <line
              x1={measureLine.a.x}
              y1={measureLine.a.y}
              x2={measureLine.b.x}
              y2={measureLine.b.y}
              stroke="#0f766e"
              strokeWidth={2}
              strokeDasharray="6 3"
              vectorEffect="non-scaling-stroke"
            />
            <circle cx={measureLine.a.x} cy={measureLine.a.y} r={4 / zoom} fill="#0f766e" />
            <circle cx={measureLine.b.x} cy={measureLine.b.y} r={4 / zoom} fill="#0f766e" />
            <Label
              at={mid(measureLine.a, measureLine.b)}
              text={`${formatLength(Math.hypot(measureLine.b.x - measureLine.a.x, measureLine.b.y - measureLine.a.y), unit)}`}
              zoom={zoom}
              angle={readableAngleDeg(measureLine.a, measureLine.b)}
              tone="strong"
              testId="measure-distance-label"
            />
          </g>
        ) : null}

        {/* cote: laturile interioare ale camerelor */}
        {drawable && showEdgeDims
          ? activeRooms.flatMap((r) => {
              const c = polygonCentroid(r.polygon);
              return r.edges.map((e) => {
                const m = mid(e.start, e.end);
                const toC = { x: c.x - m.x, y: c.y - m.y };
                const l = Math.hypot(toC.x, toC.y) || 1;
                const off = 12 / zoom;
                const at = { x: m.x + (toC.x / l) * off, y: m.y + (toC.y / l) * off };
                return (
                  <Label
                    key={`${r.roomId}-${e.wallId}`}
                    at={at}
                    text={formatLength(e.lengthMm, unit)}
                    zoom={zoom}
                    angle={readableAngleDeg(e.start, e.end)}
                    testId={`dim-${r.roomId}-${e.wallId}`}
                    onClick={
                      editable && onEditDimension
                        ? () =>
                            onEditDimension({
                              wallId: e.wallId,
                              roomId: r.roomId,
                              lengthMm: Math.round(e.lengthMm),
                              atWorld: at,
                            })
                        : undefined
                    }
                    title={editable ? 'Click pentru editare rapidă a dimensiunii' : undefined}
                  />
                );
              });
            })
          : null}

        {/* cota axei peretelui selectat */}
        {drawable && selection?.kind === 'wall'
          ? (() => {
              const fp = geometry.footprints.get(selection.id);
              if (!fp) return null;
              const a = fp.frame.start;
              const b = fp.frame.end;
              const off = 22 / zoom + fp.frame.wall.thicknessMm / 2;
              const m = mid(a, b);
              const at = { x: m.x + fp.frame.nL.x * off, y: m.y + fp.frame.nL.y * off };
              return (
                <Label
                  at={at}
                  text={`${formatLength(fp.frame.length, unit)} · ${formatLength(fp.frame.wall.thicknessMm, unit)}`}
                  zoom={zoom}
                  angle={readableAngleDeg(a, b)}
                  tone="strong"
                  testId="dim-selected-wall"
                  onClick={
                    editable && onEditDimension
                      ? () =>
                          onEditDimension({
                            wallId: selection.id,
                            lengthMm: Math.round(fp.frame.length),
                            atWorld: at,
                          })
                      : undefined
                  }
                  title={editable ? 'Click pentru editare rapidă a lungimii peretelui' : undefined}
                />
              );
            })()
          : null}

        {/* cotele pereților incidenți nodului tras */}
        {drag?.kind === 'node'
          ? Object.values(doc.walls)
              .filter((w) => w.startNodeId === drag.nodeId || w.endNodeId === drag.nodeId)
              .map((w) => {
                const a = doc.nodes[w.startNodeId];
                const b = doc.nodes[w.endNodeId];
                if (!a || !b) return null;
                return (
                  <Label
                    key={w.id}
                    at={mid(a, b)}
                    text={formatLength(Math.hypot(b.x - a.x, b.y - a.y), unit)}
                    zoom={zoom}
                    angle={readableAngleDeg(a, b)}
                    tone="strong"
                    testId={`dim-drag-${w.id}`}
                  />
                );
              })
          : null}

        {/* zone de degajare ergonomice & arcuri uși (overlay DIY) */}
        {clearanceZones.length > 0 ? (
          <g pointerEvents="none" data-testid="diy-clearance-overlay">
            {clearanceZones.map((z) => (
              <polygon
                key={z.id}
                points={pts(z.polygon)}
                fill={z.blocked ? '#ef4444' : '#10b981'}
                fillOpacity={z.blocked ? 0.22 : 0.14}
                stroke={z.blocked ? '#dc2626' : '#059669'}
                strokeWidth={1.4}
                strokeDasharray="6 4"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        ) : null}

        {/* previzualizarea camerei care se plasează (trage din paletă) */}
        {ghost ? (
          <g data-testid="room-ghost" data-valid={ghost.valid} pointerEvents="none">
            {/* banda pereților (axele, cu grosimea peretelui) și interiorul camerei */}
            <polygon
              points={pts(ghost.axes)}
              fill="none"
              strokeWidth={ghost.thicknessMm}
              strokeLinejoin="miter"
              className={ghost.valid ? 'stroke-teal-700/40' : 'stroke-red-600/40'}
            />
            <polygon
              points={pts(ghost.interior)}
              className={
                ghost.valid ? 'fill-surface/70 stroke-teal-700' : 'fill-surface/60 stroke-red-600'
              }
              strokeWidth={1}
              strokeDasharray={`${8 / zoom} ${5 / zoom}`}
              vectorEffect="non-scaling-stroke"
            />
            <Label
              at={polygonCentroid(ghost.interior)}
              text={`${ghost.preset.label} · ${formatLength(ghost.preset.widthMm, unit)} × ${formatLength(ghost.preset.depthMm, unit)}`}
              zoom={zoom}
              tone="strong"
              testId="room-ghost-label"
            />
          </g>
        ) : null}

        {/* Smart Guides (linii de aliniere la mutarea obiectelor) */}
        {smartGuides.length > 0 ? (
          <g pointerEvents="none" data-testid="smart-guides-layer">
            {smartGuides.map((g, i) => (
              <line
                key={i}
                x1={g.from.x}
                y1={g.from.y}
                x2={g.to.x}
                y2={g.to.y}
                stroke={g.kind === 'wall' ? '#0f766e' : '#d946ef'}
                strokeWidth={1.3}
                strokeDasharray="5 4"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        ) : null}

        {/* Chenar selecție multiplă (Shift + Drag pe fundal) */}
        {marquee ? (
          <rect
            x={Math.min(marquee.a.x, marquee.b.x)}
            y={Math.min(marquee.a.y, marquee.b.y)}
            width={Math.abs(marquee.b.x - marquee.a.x)}
            height={Math.abs(marquee.b.y - marquee.a.y)}
            fill="#0f766e"
            fillOpacity={0.12}
            stroke="#0f766e"
            strokeWidth={1.5}
            strokeDasharray="6 3"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
            data-testid="marquee-rect"
          />
        ) : null}

        {/* previzualizarea peretelui nou */}
        {draft
          ? (() => {
              const dx = draft.to.x - draft.from.x;
              const dy = draft.to.y - draft.from.y;
              const len = Math.hypot(dx, dy);
              const isOrthoH = len > 0 && dy === 0;
              const isOrthoV = len > 0 && dx === 0;
              const guideExt = 140 / zoom;
              return (
                <g data-testid="wall-preview" pointerEvents="none">
                  {isOrthoH || isOrthoV ? (
                    <line
                      x1={isOrthoH ? Math.min(draft.from.x, draft.to.x) - guideExt : draft.from.x}
                      y1={isOrthoV ? Math.min(draft.from.y, draft.to.y) - guideExt : draft.from.y}
                      x2={isOrthoH ? Math.max(draft.from.x, draft.to.x) + guideExt : draft.from.x}
                      y2={isOrthoV ? Math.max(draft.from.y, draft.to.y) + guideExt : draft.from.y}
                      className="stroke-teal-600/55"
                      strokeWidth={1.2}
                      strokeDasharray="6 4"
                      vectorEffect="non-scaling-stroke"
                      data-testid="wall-ortho-guide"
                    />
                  ) : null}
                  <line
                    x1={draft.from.x}
                    y1={draft.from.y}
                    x2={draft.to.x}
                    y2={draft.to.y}
                    className="stroke-teal-700"
                    strokeWidth={
                      doc.settings.defaultWallThicknessMm * zoom < 2
                        ? 2
                        : doc.settings.defaultWallThicknessMm
                    }
                    strokeOpacity={0.5}
                    vectorEffect={
                      doc.settings.defaultWallThicknessMm * zoom < 2
                        ? 'non-scaling-stroke'
                        : undefined
                    }
                  />
                  <Label
                    at={{
                      x: (draft.from.x + draft.to.x) / 2,
                      y: (draft.from.y + draft.to.y) / 2 - 14 / zoom,
                    }}
                    text={formatLength(len, unit)}
                    zoom={zoom}
                    tone="strong"
                    testId="dim-preview"
                  />
                  {isOrthoH || isOrthoV ? (
                    <Label
                      at={{
                        x: (draft.from.x + draft.to.x) / 2,
                        y: (draft.from.y + draft.to.y) / 2 + 14 / zoom,
                      }}
                      text={isOrthoH ? 'ORTO 0°' : 'ORTO 90°'}
                      zoom={zoom}
                      testId="wall-ortho-badge"
                    />
                  ) : null}
                </g>
              );
            })()
          : null}

        {/* mânere de redimensionare ale camerei dreptunghiulare selectate (câte unul la mijlocul fiecărei laturi) */}
        {drawable && editable && tool === 'select' && selection?.kind === 'room' && sideHandles
          ? sideHandles.map((h) => (
              <rect
                key={h.side}
                x={h.at.x - 7 / zoom}
                y={h.at.y - 7 / zoom}
                width={14 / zoom}
                height={14 / zoom}
                rx={3 / zoom}
                data-testid={`room-handle-${selection.id}-${h.side}`}
                className="fill-surface stroke-teal-700"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                style={{ cursor: h.side === 'n' || h.side === 's' ? 'ns-resize' : 'ew-resize' }}
                onPointerDown={(e) => handlers.onSideDown(selection.id, h.side, e)}
              />
            ))
          : null}

        {drawable && editable && tool === 'select' && selection?.kind === 'room' && edgeHandles
          ? edgeHandles.map((h) => (
              <rect
                key={h.index}
                x={h.at.x - 7 / zoom}
                y={h.at.y - 7 / zoom}
                width={14 / zoom}
                height={14 / zoom}
                rx={3 / zoom}
                data-testid={`room-edge-handle-${selection.id}-${h.index}`}
                className="fill-surface stroke-teal-700"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                style={{ cursor: h.vertical ? 'ew-resize' : 'ns-resize' }}
                onPointerDown={(e) => handlers.onEdgeDown(selection.id, h.index, e)}
              />
            ))
          : null}

        {/* noduri */}
        {nodes.map((n) => {
          const sel = isSel('node', n.id);
          const at = drag?.kind === 'node' && drag.nodeId === n.id ? drag.to : n;
          const snap = draft?.snapNodeId === n.id;
          return (
            <circle
              key={n.id}
              cx={at.x}
              cy={at.y}
              r={(sel || snap ? 8 : 6) / zoom}
              data-testid={`node-${n.id}`}
              data-selected={sel}
              data-editable={editable}
              className={
                sel || snap
                  ? 'fill-teal-700 stroke-surface'
                  : valid
                    ? 'fill-surface stroke-teal-800'
                    : 'fill-surface stroke-red-600'
              }
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
              onPointerDown={(e) => handlers.onElementDown('node', n.id, e)}
              style={{ cursor: tool === 'select' && editable ? 'grab' : 'pointer' }}
            />
          );
        })}
      </g>
    </svg>
  );
}
