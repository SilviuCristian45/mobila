'use client';
// Canvas-ul R3F. Se încarcă exclusiv pe client (lazy, după montare) — vezi Viewer3D.tsx.
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import * as THREE from 'three';
import type { FinishTarget, SceneDescription } from '@/domain';
import {
  type CameraPose,
  EDGE_COLOR,
  GeometryCache,
  WALL_COLOR,
  buildSceneObjects,
  CUTAWAY_SCALE,
  frameCamera,
  surfaceOutline,
  topCamera,
} from './sceneObjects';
import { useResolvedTheme, type ResolvedTheme } from '@/lib/theme';
import { AxisGizmo3D, hasGizmoIntersection, type GizmoDragState } from './AxisGizmo3D';
import { quantizeGizmoDeltaMm, type GizmoHandle } from './gizmoMath';
import { MaterialCache } from './materialCache';

const SELECT_COLOR = '#0f766e';

const FOV = 45;
const EXTERIOR_RECIPES = new Set([
  'foundation',
  'fence',
  'gate',
  'parking',
  'garage',
  'carport',
  'hall',
  'tree',
  'hedge',
  'vehicle',
  'gazebo',
  'street-lamp',
  // construcție (doar elementele de exterior: ușile/ferestrele/scările apar și în interior)
  'roof',
  'roof-multi',
  'roof-cross',
  'roof-cone',
  'dormer',
  'canopy',
  'awning',
  'porch',
  'chimney',
  'facade-wall',
  'house',
  'block',
  'plot',
  'road',
  'curb',
  'paving',
  'ground',
  'pool',
  // instalații exterioare & energie
  'mep-outdoor-unit',
  'mep-solar',
  'mep-ev-charger',
  'mep-meter-box',
]);

export interface SceneStats {
  walls: number;
  floors: number;
  objects: number;
}

interface Props {
  scene: SceneDescription;
  resetNonce: number;
  /** Vederea la care revine camera la fiecare `resetNonce` nou: perspectivă din colț sau de sus. */
  preset?: 'perspective' | 'top';
  /** Pereții se desenează tăiați la o fracțiune din înălțime, ca interiorul să se vadă din față sau de sus. */
  cutaway?: boolean;
  /** La fiecare valoare nouă, camera se mută pe obiectul selectat (distanța și direcția rămân). */
  focusNonce?: number;
  /** Contextul WebGL a fost pierdut / refăcut de browser. */
  onContextLost?: () => void;
  onContextRestored?: () => void;
  onStats?: (s: SceneStats) => void;
  selectedObjectId?: string | null;
  onSelectObject?: (id: string | null) => void;
  /** Suprafața selectată (podea sau față de perete), conturată în scenă; clic pe o suprafață o selectează. */
  selectedSurface?: FinishTarget | null;
  onSelectSurface?: (s: FinishTarget | null) => void;
  /** Pentru teste/măsurători: statistici ale cache-ului de materiale. */
  onCache?: (c: MaterialCache) => void;
  /** Activează gizmo-ul 3D de translație (săgeți stil Unity) pe obiectul selectat. */
  canMoveSelected?: boolean;
  /** Permite mutarea pe verticală (Y) pentru obiectul selectat (ex. obiecte montate pe perete). */
  selectedAllowY?: boolean;
  /** Elevația curentă (mm) a obiectului selectat (împiedică coborârea sub podea). */
  selectedElevationMm?: number;
  /** Pasul implicit de snap la tragere (mm; cu Shift se trece la 1 mm). */
  snapStepMm?: number;
  /** Raportează deplasarea live în mm (pentru badge-ul HUD din Viewer3D). */
  onMovePreview?: (
    delta: { dx: number; dy: number; dz: number; handle: GizmoHandle } | null,
  ) => void;
  /** Confirmă mutarea finală în mm la eliberarea mouse-ului. */
  onMoveCommit?: (objectId: string, delta: { dx: number; dy: number; dz: number }) => void;
}

function applyPose(cam: THREE.PerspectiveCamera, p: CameraPose) {
  cam.position.set(...p.position);
  cam.near = p.near;
  cam.far = p.far;
  cam.lookAt(...p.target);
  cam.updateProjectionMatrix();
}

function Scene({
  scene,
  resetNonce,
  preset = 'perspective',
  cutaway = false,
  focusNonce = 0,
  onStats,
  selectedObjectId = null,
  onSelectObject,
  selectedSurface = null,
  onSelectSurface,
  onCache,
  canMoveSelected = false,
  selectedAllowY = false,
  selectedElevationMm = 0,
  snapStepMm = 10,
  onMovePreview,
  onMoveCommit,
  onGizmoDraggingChange,
  theme,
}: Props & {
  onGizmoDraggingChange: (dragging: boolean) => void;
  theme: ResolvedTheme;
}) {
  const { camera, size, invalidate } = useThree();
  useEffect(() => invalidate(), [theme, invalidate]); // randare la cerere: fundalul se schimbă odată cu tema
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const [gizmoDragging, setGizmoDragging] = useState(false);
  const [liveDeltaMm, setLiveDeltaMm] = useState<{
    objectId: string;
    dx: number;
    dy: number;
    dz: number;
  } | null>(null);
  const [cache] = useState(() => new GeometryCache());
  const objects = useMemo(() => buildSceneObjects(scene, cache), [scene, cache]);
  useEffect(() => () => objects.dispose(), [objects]);
  useEffect(() => () => cache.clear(), [cache]);
  // materiale Three partajate; ce nu mai e folosit după reconstruire se eliberează (fără scurgeri la înlocuirea materialelor)
  const [materials] = useState(() => new MaterialCache());
  useEffect(() => () => materials.clear(), [materials]);
  useEffect(() => onCache?.(materials), [materials, onCache]);
  const mats = useMemo(
    () => ({
      walls: new Map(
        objects.walls.map((w) => [
          w.id,
          [
            materials.surface(w.left ? (scene.looks[w.left] ?? null) : null, WALL_COLOR),
            materials.surface(w.right ? (scene.looks[w.right] ?? null) : null, WALL_COLOR),
            materials.surface(null, WALL_COLOR),
          ],
        ]),
      ),
      floors: new Map(
        objects.floors.map((f) => [
          f.id,
          materials.surface(f.look ? (scene.looks[f.look] ?? null) : null, f.colorHex, 0.85),
        ]),
      ),
      objects: new Map(
        objects.objects.map((o) => [
          o.id,
          o.materials.map((m) =>
            m.surfaceLook
              ? materials.surface(m.surfaceLook, m.surfaceLook.baseColorHex, m.roughness)
              : materials.object(m.roughness, m.metalness, m.opacity),
          ),
        ]),
      ),
    }),
    [objects, materials, scene.looks],
  );
  useEffect(() => {
    materials.prune();
    invalidate();
  }, [mats, materials, invalidate]);
  const outline = useMemo(() => {
    const seg = surfaceOutline(scene, selectedSurface);
    if (!seg) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(seg, 3));
    return g;
  }, [scene, selectedSurface]);
  useEffect(() => () => outline?.dispose(), [outline]);
  const selected = objects.objects.find((o) => o.id === selectedObjectId) ?? null;
  const selectionEdges = useMemo(() => {
    if (!selected) return null;
    const box = new THREE.BoxGeometry(...selected.size);
    const edges = new THREE.EdgesGeometry(box);
    box.dispose();
    return edges;
  }, [selected]);
  useEffect(() => () => selectionEdges?.dispose(), [selectionEdges]);

  // încadrare la prima scenă nevidă și la fiecare „Resetează vederea”; editările ulterioare NU mută camera
  const framed = useRef<{ nonce: number; hadBounds: boolean } | null>(null);
  // canvas-ul se măsoară asincron: încadrarea cu o dimensiune încă 0×0 ar da un aspect greșit
  const measured = size.width > 0 && size.height > 0;
  useEffect(() => {
    if (!measured) return;
    const has = objects.bounds !== null;
    const prev = framed.current;
    if (!prev || prev.nonce !== resetNonce || (has && !prev.hadBounds)) {
      const aspect = size.width / size.height;
      const p =
        preset === 'top'
          ? topCamera(objects.bounds, FOV, aspect)
          : frameCamera(objects.bounds, FOV, aspect);
      applyPose(camera as THREE.PerspectiveCamera, p);
      const c = controls.current;
      if (c) {
        c.target.set(...p.target);
        c.maxDistance = p.maxDistance;
        c.update();
      }
      framed.current = { nonce: resetNonce, hadBounds: has };
    }
    invalidate();
    // size: citit doar la momentul încadrării; redimensionarea nu trebuie să mute camera
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [objects, resetNonce, measured]);

  // „Centrează pe selecție”: ținta camerei trece pe obiect, camera se mută cu aceeași deplasare (distanța rămâne)
  const focused = useRef(focusNonce);
  useEffect(() => {
    if (focused.current === focusNonce) return;
    focused.current = focusNonce;
    const c = controls.current;
    if (!selected || !c) return;
    const to = new THREE.Vector3(
      selected.position[0],
      selected.position[1] + selected.size[1] / 2,
      selected.position[2],
    );
    const delta = to.clone().sub(c.target);
    (camera as THREE.PerspectiveCamera).position.add(delta);
    c.target.copy(to);
    c.update();
    invalidate();
    // `selected` e citit doar la apăsare; schimbarea selecției nu mută camera
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusNonce]);

  useEffect(() => {
    onStats?.({
      walls: objects.walls.length,
      floors: objects.floors.length,
      objects: objects.objects.length,
    });
  }, [objects, onStats]);

  const hasExterior = useMemo(
    () => scene.boxes.some((b) => b.recipe !== null && EXTERIOR_RECIPES.has(b.recipe.id)),
    [scene.boxes],
  );
  const groundPlane = useMemo(() => {
    if (!hasExterior || !objects.bounds) return null;
    const b = objects.bounds;
    const cx = (b.min[0] + b.max[0]) / 2;
    const cz = (b.min[2] + b.max[2]) / 2;
    const w = Math.max(24, b.max[0] - b.min[0] + 16);
    const d = Math.max(24, b.max[2] - b.min[2] + 16);
    return { cx, cz, w, d };
  }, [hasExterior, objects.bounds]);

  const activeDelta =
    selected && liveDeltaMm && liveDeltaMm.objectId === selected.id ? liveDeltaMm : null;

  const handleGizmoDragging = useCallback(
    (dragging: boolean) => {
      setGizmoDragging(dragging);
      onGizmoDraggingChange(dragging);
    },
    [onGizmoDraggingChange],
  );

  const handleGizmoPreview = useCallback(
    (drag: GizmoDragState | null) => {
      if (!drag || !selected) {
        setLiveDeltaMm(null);
        onMovePreview?.(null);
        return;
      }
      const q = quantizeGizmoDeltaMm(drag.deltaMeters, {
        snapStepMm: drag.precise ? 1 : snapStepMm,
        allowY: selectedAllowY,
        minYDeltaMm: -selectedElevationMm,
      });
      setLiveDeltaMm({ objectId: selected.id, ...q });
      onMovePreview?.({ ...q, handle: drag.handle });
    },
    [selected, snapStepMm, selectedAllowY, selectedElevationMm, onMovePreview],
  );

  const handleGizmoCommit = useCallback(
    (drag: GizmoDragState) => {
      setLiveDeltaMm(null);
      onMovePreview?.(null);
      if (!selected) return;
      const q = quantizeGizmoDeltaMm(drag.deltaMeters, {
        snapStepMm: drag.precise ? 1 : snapStepMm,
        allowY: selectedAllowY,
        minYDeltaMm: -selectedElevationMm,
      });
      if (q.dx !== 0 || q.dy !== 0 || q.dz !== 0) {
        onMoveCommit?.(selected.id, q);
      }
    },
    [selected, snapStepMm, selectedAllowY, selectedElevationMm, onMovePreview, onMoveCommit],
  );

  const gizmoSize = selected
    ? Math.max(
        0.55,
        Math.min(1.8, Math.max(selected.size[0], selected.size[1], selected.size[2]) * 0.72),
      )
    : 0.6;

  return (
    <>
      <color
        attach="background"
        args={[
          hasExterior
            ? theme === 'dark'
              ? '#17202a'
              : '#dcebf7'
            : theme === 'dark'
              ? '#1c1917'
              : '#f5f5f4',
        ]}
      />
      <hemisphereLight
        args={[
          hasExterior ? '#f0f7ff' : '#ffffff',
          hasExterior ? '#5d7a4f' : '#a8a29e',
          theme === 'dark' ? 0.9 : 1.1,
        ]}
      />
      <directionalLight position={[6, 10, 4]} intensity={1.6} />
      <directionalLight position={[-5, 6, -6]} intensity={0.6} />
      {groundPlane ? (
        <mesh position={[groundPlane.cx, -0.015, groundPlane.cz]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[groundPlane.w, groundPlane.d]} />
          <meshStandardMaterial color={theme === 'dark' ? '#2c3e2a' : '#7ba45b'} roughness={0.95} />
        </mesh>
      ) : null}
      {objects.floors.map((f) => (
        <mesh
          key={f.id}
          geometry={f.geometry}
          material={mats.floors.get(f.id)}
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={(e) => {
            if (e.delta > 4 || gizmoDragging || hasGizmoIntersection(e.intersections)) return;
            e.stopPropagation();
            onSelectSurface?.({ kind: 'roomFloor', roomId: f.roomId });
          }}
        />
      ))}
      {objects.walls.map((w) => (
        <group
          key={w.id}
          position={[0, w.y, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[1, 1, cutaway ? CUTAWAY_SCALE : 1]}
        >
          <mesh
            geometry={w.geometry}
            material={mats.walls.get(w.id)}
            onClick={(e) => {
              if (e.delta > 4 || gizmoDragging || hasGizmoIntersection(e.intersections)) return;
              // grupele geometriei: 0 = fața stângă, 1 = dreapta; capetele/sus/jos nu sunt suprafețe finisabile
              const g = e.face?.materialIndex;
              if (g !== 0 && g !== 1) return;
              e.stopPropagation();
              onSelectSurface?.({
                kind: 'wallSide',
                wallId: w.wallId,
                side: g === 0 ? 'left' : 'right',
              });
            }}
          />
          <lineSegments geometry={w.edges}>
            <lineBasicMaterial color={EDGE_COLOR} />
          </lineSegments>
        </group>
      ))}
      {objects.objects.map((o) => {
        const off = activeDelta && activeDelta.objectId === o.id ? activeDelta : null;
        const pos: [number, number, number] = off
          ? [
              o.position[0] + off.dx / 1000,
              o.position[1] + off.dy / 1000,
              o.position[2] + off.dz / 1000,
            ]
          : o.position;
        return (
          <mesh
            key={o.id}
            geometry={o.geometry}
            position={pos}
            rotation={[0, o.rotationY, 0]}
            material={mats.objects.get(o.id)}
            userData={{ objectId: o.id }}
            onClick={(e) => {
              if (e.delta > 4 || gizmoDragging || hasGizmoIntersection(e.intersections)) return; // tragere de cameră/gizmo, nu clic
              e.stopPropagation();
              onSelectObject?.(o.id);
            }}
          />
        );
      })}
      {outline ? (
        <lineSegments geometry={outline}>
          <lineBasicMaterial color={SELECT_COLOR} depthTest={false} />
        </lineSegments>
      ) : null}
      {selected && selectionEdges ? (
        <lineSegments
          geometry={selectionEdges}
          position={[
            selected.position[0] + (activeDelta ? activeDelta.dx / 1000 : 0),
            selected.position[1] + selected.size[1] / 2 + (activeDelta ? activeDelta.dy / 1000 : 0),
            selected.position[2] + (activeDelta ? activeDelta.dz / 1000 : 0),
          ]}
          rotation={[0, selected.rotationY, 0]}
        >
          <lineBasicMaterial color={SELECT_COLOR} depthTest={false} />
        </lineSegments>
      ) : null}
      {selected && canMoveSelected ? (
        <AxisGizmo3D
          position={[
            selected.position[0] + (activeDelta ? activeDelta.dx / 1000 : 0),
            selected.position[1] + selected.size[1] / 2 + (activeDelta ? activeDelta.dy / 1000 : 0),
            selected.position[2] + (activeDelta ? activeDelta.dz / 1000 : 0),
          ]}
          size={gizmoSize}
          allowY={selectedAllowY}
          allowXZ
          onDraggingChange={handleGizmoDragging}
          onDragPreview={handleGizmoPreview}
          onDragCommit={handleGizmoCommit}
        />
      ) : null}
      <OrbitControls
        ref={controls}
        makeDefault
        enabled={!gizmoDragging}
        enableDamping={false}
        maxPolarAngle={Math.PI / 2 - 0.02}
        minDistance={0.5}
        mouseButtons={{
          LEFT: THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.PAN,
        }}
      />
    </>
  );
}

export default function ViewerCanvas(props: Props) {
  const { onContextLost, onContextRestored } = props;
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
      camera={{ position: [6, 6, 8], fov: FOV }}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      onCreated={({ gl, invalidate }) => {
        // pierderea contextului (memorie video eliberată, driver resetat): `preventDefault` permite refacerea de către browser
        const el = gl.domElement;
        el.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          onContextLost?.();
        });
        el.addEventListener('webglcontextrestored', () => {
          onContextRestored?.();
          invalidate();
        });
      }}
      onPointerMissed={() => {
        if (gizmoActiveRef.current || Date.now() < suppressMissedUntilRef.current) return;
        props.onSelectObject?.(null);
        props.onSelectSurface?.(null);
      }}
    >
      <Scene {...props} onGizmoDraggingChange={handleGizmoDraggingChange} theme={theme} />
    </Canvas>
  );
}
