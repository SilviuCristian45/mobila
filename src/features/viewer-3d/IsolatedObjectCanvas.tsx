'use client';

import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import * as THREE from 'three';
import type { CustomAssembly } from '@/domain';
import {
  assemblyToParts,
  buildMesh,
  buildParts,
  type AssemblyRenderPart,
  type Params,
  type SlotLooks,
} from '@/catalog';
import { useResolvedTheme, type ResolvedTheme } from '@/lib/theme';
import { createAssemblyPartGeometry, resolveAssemblyMaterialLook } from './assemblyGeometry';
import { AxisGizmo3D, hasGizmoIntersection, type GizmoDragState } from './AxisGizmo3D';
import { quantizeGizmoDeltaMm, type GizmoHandle } from './gizmoMath';
import { MaterialCache } from './materialCache';

export type IsolatedViewPreset = 'perspective' | 'front' | 'back' | 'left' | 'right' | 'top';
export type IsolatedDisplayMode = 'solid' | 'wireframe' | 'xray';

export interface IsolatedCanvasProps {
  recipe: { id: string; version: number };
  /** Dimensiuni în mm. */
  sizeMm: { widthMm: number; depthMm: number; heightMm: number };
  params: Params;
  colorHex: string;
  slotLooks: SlotLooks;
  hideFronts: boolean;
  viewPreset: IsolatedViewPreset;
  viewNonce: number;
  /** Ansamblul placă-cu-placă pentru modul Puzzle interactiv. */
  assembly?: CustomAssembly;
  /** ID-ul plăcii selectate în 3D / Outliner. */
  selectedPartId?: string | null;
  onSelectPart?: (partId: string | null) => void;
  hoveredPartId?: string | null;
  onHoverPart?: (partId: string | null) => void;
  /** 0..100 — slider „Vedere explodată (Puzzle)”. */
  explodePct?: number;
  /** 0..100 — slider „Deschide uși & sertare”. */
  openFrontsPct?: number;
  /** Mod afișare: solid, wireframe sau X-Ray. */
  displayMode?: IsolatedDisplayMode;
  /** Afișare linii de cote 3D în jurul piesei. */
  showDimensions?: boolean;
  /** Plăci cu coliziune detectată (conturate cu roșu). */
  collidingPartIds?: readonly string[];
  /** Callback la mutarea unei plăci cu săgețile 3D stil Unity (delta în mm). */
  onMovePart?: (partId: string, delta: { dx: number; dy: number; dz: number }) => void;
  /** Deplasarea live (pentru HUD din IsolatedObjectViewer). */
  onPartDragPreview?: (
    preview: { dx: number; dy: number; dz: number; handle: GizmoHandle } | null,
  ) => void;
}

/** O primitivă interactivă dintr-un `CustomAssembly`, cu material PBR, selecție, hover și contur coliziune. */
function AssemblyBoardMesh({
  part,
  dragOffset = [0, 0, 0],
  materialCache,
  selected,
  hovered,
  colliding,
  displayMode,
  theme,
  gizmoDragging = false,
  onSelectPart,
  onHoverPart,
}: {
  part: AssemblyRenderPart;
  dragOffset?: readonly [number, number, number];
  materialCache: MaterialCache;
  selected: boolean;
  hovered: boolean;
  colliding: boolean;
  displayMode: IsolatedDisplayMode;
  theme: ResolvedTheme;
  gizmoDragging?: boolean;
  onSelectPart?: (partId: string | null) => void;
  onHoverPart?: (partId: string | null) => void;
}) {
  const { geometry, edges } = useMemo(() => {
    const g = createAssemblyPartGeometry(part);
    const e = new THREE.EdgesGeometry(g, 26);
    return { geometry: g, edges: e };
  }, [part]);

  useEffect(
    () => () => {
      geometry.dispose();
      edges.dispose();
    },
    [geometry, edges],
  );

  const look = useMemo(
    () => resolveAssemblyMaterialLook(part.materialId, part.grain),
    [part.materialId, part.grain],
  );

  const material = useMemo(() => {
    if (part.subRole === 'led') {
      return new THREE.MeshStandardMaterial({
        color: '#fff7d6',
        emissive: new THREE.Color('#ffda75'),
        emissiveIntensity: 1.5,
        roughness: 0.2,
      });
    }
    const base = materialCache.surface(look, look.baseColorHex, look.roughness);
    if (displayMode === 'solid' && !selected && !hovered && !colliding) return base;
    const cloned = base.clone();
    if (displayMode === 'wireframe') {
      cloned.wireframe = true;
    } else if (displayMode === 'xray') {
      cloned.transparent = true;
      cloned.opacity = Math.min(cloned.opacity, 0.34);
      cloned.depthWrite = false;
    }
    if (selected) {
      cloned.emissive = new THREE.Color('#0f766e');
      cloned.emissiveIntensity = 0.22;
    } else if (colliding) {
      cloned.emissive = new THREE.Color('#dc2626');
      cloned.emissiveIntensity = 0.28;
    } else if (hovered) {
      cloned.emissive = new THREE.Color('#0d9488');
      cloned.emissiveIntensity = 0.14;
    }
    return cloned;
  }, [materialCache, look, part.subRole, displayMode, selected, hovered, colliding]);

  useEffect(() => {
    if (part.subRole === 'led' || displayMode !== 'solid' || selected || hovered || colliding) {
      return () => material.dispose();
    }
    return undefined;
  }, [material, part.subRole, displayMode, selected, hovered, colliding]);

  const edgeColor = colliding
    ? '#dc2626'
    : selected
      ? '#0f766e'
      : hovered
        ? '#14b8a6'
        : theme === 'dark'
          ? '#57534e'
          : '#78716c';
  const edgeOpacity = colliding || selected ? 0.95 : hovered ? 0.78 : 0.32;

  return (
    <group
      position={[
        part.center[0] + dragOffset[0],
        part.center[1] + dragOffset[1],
        part.center[2] + dragOffset[2],
      ]}
    >
      <mesh
        geometry={geometry}
        material={material}
        userData={{ partId: part.partId }}
        onClick={(e) => {
          if (e.delta > 4 || gizmoDragging || hasGizmoIntersection(e.intersections)) return;
          e.stopPropagation();
          onSelectPart?.(part.partId);
        }}
        onPointerOver={(e) => {
          if (gizmoDragging || hasGizmoIntersection(e.intersections)) return;
          e.stopPropagation();
          onHoverPart?.(part.partId);
          if (typeof document !== 'undefined') document.body.style.cursor = 'pointer';
        }}
        onPointerOut={(e) => {
          if (gizmoDragging || hasGizmoIntersection(e.intersections)) return;
          e.stopPropagation();
          onHoverPart?.(null);
          if (typeof document !== 'undefined') document.body.style.cursor = 'auto';
        }}
      />
      <lineSegments geometry={edges}>
        <lineBasicMaterial
          color={edgeColor}
          transparent
          opacity={edgeOpacity}
          depthTest={!(selected || colliding)}
        />
      </lineSegments>
    </group>
  );
}

/** Linii de cote 3D (X lățime, Y înălțime, Z adâncime) în jurul gabaritului piesei. */
function DimensionLines3D({
  dims,
  theme,
}: {
  dims: readonly [number, number, number];
  theme: ResolvedTheme;
}) {
  const [w, h, d] = dims;
  const geometry = useMemo(() => {
    const pad = Math.max(0.08, Math.min(0.22, Math.max(w, h, d) * 0.08));
    const tick = 0.035;
    const pts: number[] = [];
    const seg = (a: [number, number, number], b: [number, number, number]) =>
      pts.push(a[0], a[1], a[2], b[0], b[1], b[2]);

    // Lățime (X) în față jos
    const zW = d / 2 + pad;
    seg([-w / 2, 0.004, zW], [w / 2, 0.004, zW]);
    seg([-w / 2, 0.004, zW - tick], [-w / 2, 0.004, zW + tick]);
    seg([w / 2, 0.004, zW - tick], [w / 2, 0.004, zW + tick]);

    // Înălțime (Y) în dreapta față
    const xH = w / 2 + pad;
    seg([xH, 0, d / 2], [xH, h, d / 2]);
    seg([xH - tick, 0, d / 2], [xH + tick, 0, d / 2]);
    seg([xH - tick, h, d / 2], [xH + tick, h, d / 2]);

    // Adâncime (Z) în stânga jos
    const xD = -w / 2 - pad;
    seg([xD, 0.004, -d / 2], [xD, 0.004, d / 2]);
    seg([xD - tick, 0.004, -d / 2], [xD + tick, 0.004, -d / 2]);
    seg([xD - tick, 0.004, d / 2], [xD + tick, 0.004, d / 2]);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [w, h, d]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial
        color={theme === 'dark' ? '#14b8a6' : '#0f766e'}
        transparent
        opacity={0.75}
      />
    </lineSegments>
  );
}

function LegacyPieceMesh({
  recipe,
  dims,
  params,
  colorHex,
  slotLooks,
  hideFronts,
  displayMode,
  theme,
}: {
  recipe: { id: string; version: number };
  dims: [number, number, number];
  params: Params;
  colorHex: string;
  slotLooks: SlotLooks;
  hideFronts: boolean;
  displayMode: IsolatedDisplayMode;
  theme: ResolvedTheme;
}) {
  const { geometry, materials, edges } = useMemo(() => {
    const effectiveParams: Params = hideFronts ? { ...params, _hideFronts: true } : params;
    const { parts } = buildParts(recipe, dims, effectiveParams);
    const mesh = buildMesh(parts, colorHex, slotLooks);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
    g.setAttribute('color', new THREE.BufferAttribute(mesh.colors, 3));
    mesh.groups.forEach((grp, i) => g.addGroup(grp.start, grp.count, i));
    g.computeBoundingSphere();

    const mats = mesh.groups.map((grp) => {
      const baseOpacity = grp.opacity;
      const xray = displayMode === 'xray';
      const opacity = xray ? Math.min(baseOpacity, 0.35) : baseOpacity;
      const translucent = xray || opacity < 1;
      return new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: grp.roughness,
        metalness: grp.metalness,
        wireframe: displayMode === 'wireframe',
        transparent: translucent,
        opacity,
        depthWrite: !translucent,
        side: translucent ? THREE.DoubleSide : THREE.FrontSide,
      });
    });
    const edgeGeo = new THREE.EdgesGeometry(g, 28);
    return { geometry: g, materials: mats, edges: edgeGeo };
  }, [recipe, dims, params, colorHex, slotLooks, hideFronts, displayMode]);

  useEffect(
    () => () => {
      geometry.dispose();
      edges.dispose();
      for (const m of materials) m.dispose();
    },
    [geometry, edges, materials],
  );

  return (
    <group>
      <mesh geometry={geometry} material={materials} />
      <lineSegments geometry={edges}>
        <lineBasicMaterial
          color={theme === 'dark' ? '#57534e' : '#78716c'}
          transparent
          opacity={0.38}
        />
      </lineSegments>
    </group>
  );
}

function PieceScene(
  props: IsolatedCanvasProps & {
    onGizmoDraggingChange: (dragging: boolean) => void;
    theme: ResolvedTheme;
  },
) {
  const {
    recipe,
    sizeMm,
    params,
    colorHex,
    slotLooks,
    hideFronts,
    viewPreset,
    viewNonce,
    assembly,
    selectedPartId = null,
    onSelectPart,
    hoveredPartId = null,
    onHoverPart,
    explodePct = 0,
    openFrontsPct = 0,
    displayMode = 'solid',
    showDimensions = true,
    collidingPartIds = [],
    onMovePart,
    onPartDragPreview,
    onGizmoDraggingChange,
    theme,
  } = props;

  const { camera, invalidate } = useThree();
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const [materialCache] = useState(() => new MaterialCache());
  const [gizmoDragging, setGizmoDragging] = useState(false);
  const [livePartDelta, setLivePartDelta] = useState<{
    partId: string;
    dx: number;
    dy: number;
    dz: number;
  } | null>(null);
  useEffect(() => () => materialCache.clear(), [materialCache]);

  const effectiveSize = assembly ? assembly.size : sizeMm;
  const dims = useMemo<[number, number, number]>(
    () => [
      effectiveSize.widthMm / 1000,
      effectiveSize.heightMm / 1000,
      effectiveSize.depthMm / 1000,
    ],
    [effectiveSize.widthMm, effectiveSize.heightMm, effectiveSize.depthMm],
  );

  const renderParts = useMemo(
    () => (assembly ? assemblyToParts(assembly, { hideFronts, explodePct, openFrontsPct }) : null),
    [assembly, hideFronts, explodePct, openFrontsPct],
  );

  const collidingSet = useMemo(() => new Set(collidingPartIds), [collidingPartIds]);

  useEffect(() => {
    invalidate();
  }, [renderParts, selectedPartId, hoveredPartId, displayMode, showDimensions, theme, invalidate]);

  // Poziționare cameră la schimbarea presetului de vedere sau reset (6 vederi rapide)
  useEffect(() => {
    const [w, h, d] = dims;
    const radius = Math.max(0.55, Math.hypot(w, h, d) / 2);
    const dist = radius * 2.55;
    const cy = h / 2;
    const cam = camera as THREE.PerspectiveCamera;
    if (viewPreset === 'front') {
      cam.position.set(0, cy, dist);
    } else if (viewPreset === 'back') {
      cam.position.set(0, cy, -dist);
    } else if (viewPreset === 'left') {
      cam.position.set(-dist, cy, 0);
    } else if (viewPreset === 'right') {
      cam.position.set(dist, cy, 0);
    } else if (viewPreset === 'top') {
      cam.position.set(0, cy + dist, dist * 0.01);
    } else {
      cam.position.set(dist * 0.65, cy + dist * 0.42, dist * 0.82);
    }
    cam.lookAt(0, cy, 0);
    cam.updateProjectionMatrix();
    if (controls.current) {
      controls.current.target.set(0, cy, 0);
      controls.current.update();
    }
    invalidate();
  }, [viewPreset, viewNonce, dims, camera, invalidate]);

  const floorSize = Math.max(4, Math.max(dims[0], dims[2]) * 2.6);

  // Centrul piesei selectate pentru gizmo-ul 3D stil Unity (doar când nu suntem în mod explodat)
  const selectedPartObj = useMemo(
    () =>
      assembly && selectedPartId
        ? (assembly.parts.find((p) => p.id === selectedPartId) ?? null)
        : null,
    [assembly, selectedPartId],
  );
  const selectedPartCenter = useMemo<readonly [number, number, number] | null>(() => {
    if (!renderParts || !selectedPartId) return null;
    const matched = renderParts.filter((rp) => rp.partId === selectedPartId);
    if (matched.length === 0) return null;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const m of matched) {
      sx += m.center[0];
      sy += m.center[1];
      sz += m.center[2];
    }
    return [sx / matched.length, sy / matched.length, sz / matched.length] as const;
  }, [renderParts, selectedPartId]);

  const activePartDelta =
    selectedPartId && livePartDelta && livePartDelta.partId === selectedPartId
      ? livePartDelta
      : null;

  const handlePartGizmoDragging = useCallback(
    (dragging: boolean) => {
      setGizmoDragging(dragging);
      onGizmoDraggingChange(dragging);
    },
    [onGizmoDraggingChange],
  );

  const handlePartGizmoPreview = useCallback(
    (drag: GizmoDragState | null) => {
      if (!drag || !selectedPartObj) {
        setLivePartDelta(null);
        onPartDragPreview?.(null);
        return;
      }
      const q = quantizeGizmoDeltaMm(drag.deltaMeters, {
        snapStepMm: drag.precise ? 1 : 5,
        allowY: true,
        minYDeltaMm: -selectedPartObj.y,
      });
      setLivePartDelta({ partId: selectedPartObj.id, ...q });
      onPartDragPreview?.({ ...q, handle: drag.handle });
    },
    [selectedPartObj, onPartDragPreview],
  );

  const handlePartGizmoCommit = useCallback(
    (drag: GizmoDragState) => {
      setLivePartDelta(null);
      onPartDragPreview?.(null);
      if (!selectedPartObj) return;
      const q = quantizeGizmoDeltaMm(drag.deltaMeters, {
        snapStepMm: drag.precise ? 1 : 5,
        allowY: true,
        minYDeltaMm: -selectedPartObj.y,
      });
      if (q.dx !== 0 || q.dy !== 0 || q.dz !== 0) {
        onMovePart?.(selectedPartObj.id, q);
      }
    },
    [selectedPartObj, onPartDragPreview, onMovePart],
  );

  const partGizmoSize = Math.max(0.32, Math.min(0.85, Math.max(dims[0], dims[1], dims[2]) * 0.34));

  return (
    <>
      <color attach="background" args={[theme === 'dark' ? '#171614' : '#f4f3ef']} />
      <hemisphereLight args={['#ffffff', theme === 'dark' ? '#3a3734' : '#c9c4bc', 1.15]} />
      <directionalLight position={[4, 7, 5]} intensity={1.55} />
      <directionalLight position={[-4, 4, -3]} intensity={0.65} />

      {/* Placă de studio subtilă cu grilă */}
      <mesh position={[0, -0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[floorSize, floorSize]} />
        <meshStandardMaterial color={theme === 'dark' ? '#1e1c1a' : '#eae7e1'} roughness={0.95} />
      </mesh>
      <gridHelper
        args={[
          floorSize,
          Math.round(floorSize * 2),
          theme === 'dark' ? '#3a3733' : '#d6d2c9',
          theme === 'dark' ? '#2a2724' : '#e2dfd7',
        ]}
      />

      {renderParts ? (
        <group>
          {renderParts.map((part, idx) => (
            <AssemblyBoardMesh
              key={`${part.partId}-${idx}`}
              part={part}
              dragOffset={
                activePartDelta && activePartDelta.partId === part.partId
                  ? [
                      activePartDelta.dx / 1000,
                      activePartDelta.dy / 1000,
                      activePartDelta.dz / 1000,
                    ]
                  : [0, 0, 0]
              }
              materialCache={materialCache}
              selected={selectedPartId === part.partId}
              hovered={hoveredPartId === part.partId}
              colliding={collidingSet.has(part.partId)}
              displayMode={displayMode}
              theme={theme}
              gizmoDragging={gizmoDragging}
              onSelectPart={onSelectPart}
              onHoverPart={onHoverPart}
            />
          ))}
          {selectedPartCenter && selectedPartObj && onMovePart && explodePct === 0 ? (
            <AxisGizmo3D
              position={[
                selectedPartCenter[0] + (activePartDelta ? activePartDelta.dx / 1000 : 0),
                selectedPartCenter[1] + (activePartDelta ? activePartDelta.dy / 1000 : 0),
                selectedPartCenter[2] + (activePartDelta ? activePartDelta.dz / 1000 : 0),
              ]}
              size={partGizmoSize}
              allowY
              allowXZ
              onDraggingChange={handlePartGizmoDragging}
              onDragPreview={handlePartGizmoPreview}
              onDragCommit={handlePartGizmoCommit}
            />
          ) : null}
        </group>
      ) : (
        <LegacyPieceMesh
          recipe={recipe}
          dims={dims}
          params={params}
          colorHex={colorHex}
          slotLooks={slotLooks}
          hideFronts={hideFronts}
          displayMode={displayMode}
          theme={theme}
        />
      )}

      {showDimensions ? <DimensionLines3D dims={dims} theme={theme} /> : null}

      <OrbitControls
        ref={controls}
        makeDefault
        enabled={!gizmoDragging}
        enableDamping={false}
        maxPolarAngle={Math.PI / 2 - 0.02}
        minDistance={0.35}
        maxDistance={16}
      />
    </>
  );
}

export default function IsolatedObjectCanvas(props: IsolatedCanvasProps) {
  const theme = useResolvedTheme();
  const gizmoActiveRef = useRef(false);
  const suppressMissedUntilRef = useRef(0);

  const handleGizmoDraggingChange = useCallback((dragging: boolean) => {
    gizmoActiveRef.current = dragging;
    suppressMissedUntilRef.current = Date.now() + 250;
  }, []);

  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.5]}
      camera={{ position: [2.2, 1.8, 2.8], fov: 42 }}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      onPointerMissed={() => {
        if (gizmoActiveRef.current || Date.now() < suppressMissedUntilRef.current) return;
        props.onSelectPart?.(null);
      }}
    >
      <PieceScene {...props} onGizmoDraggingChange={handleGizmoDraggingChange} theme={theme} />
    </Canvas>
  );
}
