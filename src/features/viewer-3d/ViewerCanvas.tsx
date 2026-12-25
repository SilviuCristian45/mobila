'use client';
// Canvas-ul R3F. Se încarcă exclusiv pe client (lazy, după montare) — vezi Viewer3D.tsx.
import { Canvas, useFrame, useThree } from '@react-three/fiber';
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
import {
  quantizeGizmoDeltaMm,
  quantizeGizmoScaleMm,
  type GizmoHandle,
  type GizmoMode,
  type SizeLimitsMm,
  type SizeMm,
} from './gizmoMath';
import { MaterialCache } from './materialCache';
import { computeSunEnvironment, isLightFixtureRecipe } from './sunMath';
import { ThirdPersonExplorer } from './ThirdPersonExplorer';

const SELECT_COLOR = '#0f766e';

function applyGlobalClipPlanes(renderer: THREE.WebGLRenderer, planes: THREE.Plane[]) {
  renderer.clippingPlanes = planes;
}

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

export type CameraPreset3D = 'perspective' | 'top' | 'front' | 'back' | 'left' | 'right';

export interface CameraBookmarkPose {
  position: [number, number, number];
  target: [number, number, number];
}

export interface CameraControllerHandle {
  getPose: () => CameraBookmarkPose | null;
  setPose: (pose: CameraBookmarkPose) => void;
}

export interface SceneStats {
  walls: number;
  floors: number;
  objects: number;
}

interface Props {
  scene: SceneDescription;
  resetNonce: number;
  /** Vederea la care revine camera la fiecare `resetNonce` nou: perspectivă, de sus sau fețe cardinale (ViewCube). */
  preset?: CameraPreset3D;
  /** Handle opțional pentru salvarea și restaurarea cadrelor favorite (Camera Bookmarks). */
  cameraHandleRef?: React.MutableRefObject<CameraControllerHandle | null>;
  /** Raportează obiectul aflat sub cursor (Hover Tooltip 3D). */
  onHoverObject?: (id: string | null) => void;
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
  /** Filtrare pe un singur nivel în clădirile multi-etaj (`null` = toate nivelurile). */
  levelFilter?: string | null;
  /** Ora simulării solare (0–24, ex. 13 = prânz, 19 = apus, 22 = noapte). */
  sunHour?: number;
  /** Orientarea busolei în grade (0 = Nord sus, 90 = Est, 180 = Sud, 270 = Vest). */
  northDeg?: number;
  /** Activează umbrele dinamice în 3D. */
  shadows?: boolean;
  /** Mod plimbare la nivelul ochilor (1,65 m) cu W/A/S/D. */
  walkthrough?: boolean;
  /** Mod prezentare Third-Person cu omuleț cu șapcă roșie (WASD + mouse). */
  thirdPerson?: boolean;
  /** Secțiune 3D orizontală (Clipping Plane în metri, ex. 1.8 m; null = dezactivat). */
  sectionCutHeightM?: number | null;
  /** Confirmă mutarea finală în mm la eliberarea mouse-ului. */
  onMoveCommit?: (objectId: string, delta: { dx: number; dy: number; dz: number }) => void;
  /** Modul activ al gizmo-ului 3D stil Unity: `move` (W) sau `scale` (R). */
  gizmoMode?: GizmoMode;
  /** Limitele dimensiunilor (mm) pentru obiectul selectat (clamp la scalare). */
  selectedSizeLimits?: SizeLimitsMm;
  /** Raportează dimensiunile live (mm) la tragerea cuburilor de scalare 3D. */
  onScalePreview?: (preview: { size: SizeMm; handle: GizmoHandle } | null) => void;
  /** Confirmă noile dimensiuni finale (mm) la eliberarea mouse-ului. */
  onScaleCommit?: (objectId: string, size: SizeMm) => void;
}

function applyPose(cam: THREE.PerspectiveCamera, p: CameraPose) {
  cam.position.set(...p.position);
  cam.near = p.near;
  cam.far = p.far;
  cam.lookAt(...p.target);
  cam.updateProjectionMatrix();
}

function WalkthroughMover({
  active,
  controls,
}: {
  active: boolean;
  controls: React.RefObject<ComponentRef<typeof OrbitControls> | null>;
}) {
  const { invalidate } = useThree();
  const keys = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!active) {
      keys.current.clear();
      return;
    }
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (
        ['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(
          k,
        )
      ) {
        keys.current.add(k);
        invalidate();
      }
    };
    const up = (e: KeyboardEvent) => {
      keys.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [active, invalidate]);

  useFrame((state, delta) => {
    if (!active || keys.current.size === 0) return;
    const speed = Math.min(delta, 0.08) * 3.4;
    const forward = new THREE.Vector3();
    state.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const move = new THREE.Vector3();
    if (keys.current.has('w') || keys.current.has('arrowup')) move.addScaledVector(forward, speed);
    if (keys.current.has('s') || keys.current.has('arrowdown'))
      move.addScaledVector(forward, -speed);
    if (keys.current.has('d') || keys.current.has('arrowright')) move.addScaledVector(right, speed);
    if (keys.current.has('a') || keys.current.has('arrowleft')) move.addScaledVector(right, -speed);
    if (keys.current.has('e')) move.y += speed * 0.7;
    if (keys.current.has('q')) move.y -= speed * 0.7;
    if (move.lengthSq() > 0) {
      state.camera.position.add(move);
      state.camera.position.setY(Math.max(0.4, state.camera.position.y));
      if (controls.current) {
        controls.current.target.add(move);
        controls.current.update();
      }
      invalidate();
    }
  });
  return null;
}

function Scene({
  scene,
  resetNonce,
  preset = 'perspective',
  cameraHandleRef,
  onHoverObject,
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
  gizmoMode = 'move',
  selectedSizeLimits,
  onScalePreview,
  onScaleCommit,
  levelFilter = null,
  sunHour = 13,
  northDeg = 0,
  shadows = true,
  walkthrough = false,
  thirdPerson = false,
  sectionCutHeightM = null,
  onGizmoDraggingChange,
  theme,
}: Props & {
  onGizmoDraggingChange: (dragging: boolean) => void;
  theme: ResolvedTheme;
}) {
  const { camera, gl, size, invalidate } = useThree();
  useEffect(() => {
    if (sectionCutHeightM != null && Number.isFinite(sectionCutHeightM)) {
      applyGlobalClipPlanes(gl, [new THREE.Plane(new THREE.Vector3(0, -1, 0), sectionCutHeightM)]);
    } else {
      applyGlobalClipPlanes(gl, []);
    }
    invalidate();
    return () => {
      applyGlobalClipPlanes(gl, []);
    };
  }, [gl, sectionCutHeightM, invalidate]);
  useEffect(() => invalidate(), [theme, invalidate]); // randare la cerere: fundalul se schimbă odată cu tema
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const [gizmoDragging, setGizmoDragging] = useState(false);
  const [liveDeltaMm, setLiveDeltaMm] = useState<{
    objectId: string;
    dx: number;
    dy: number;
    dz: number;
  } | null>(null);
  const [liveScale, setLiveScale] = useState<{
    objectId: string;
    scaleX: number;
    scaleY: number;
    scaleZ: number;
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
      const base =
        preset === 'top'
          ? topCamera(objects.bounds, FOV, aspect)
          : frameCamera(objects.bounds, FOV, aspect);
      let p = base;
      if (preset === 'front' || preset === 'back' || preset === 'left' || preset === 'right') {
        const [tx, ty, tz] = base.target;
        const dist = Math.max(
          4,
          Math.hypot(base.position[0] - tx, base.position[1] - ty, base.position[2] - tz),
        );
        const h = ty + dist * 0.28;
        const pos: [number, number, number] =
          preset === 'front'
            ? [tx, h, tz + dist]
            : preset === 'back'
              ? [tx, h, tz - dist]
              : preset === 'right'
                ? [tx + dist, h, tz]
                : [tx - dist, h, tz];
        p = { ...base, position: pos };
      }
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

  // Expune getPose / setPose pentru Camera Bookmarks
  useEffect(() => {
    if (!cameraHandleRef) return;
    cameraHandleRef.current = {
      getPose: () => {
        const c = controls.current;
        if (!c) return null;
        const cam = camera as THREE.PerspectiveCamera;
        return {
          position: [cam.position.x, cam.position.y, cam.position.z],
          target: [c.target.x, c.target.y, c.target.z],
        };
      },
      setPose: (pose) => {
        const cam = camera as THREE.PerspectiveCamera;
        cam.position.set(...pose.position);
        cam.lookAt(...pose.target);
        cam.updateProjectionMatrix();
        const c = controls.current;
        if (c) {
          c.target.set(...pose.target);
          c.update();
        }
        invalidate();
      },
    };
    return () => {
      cameraHandleRef.current = null;
    };
  }, [cameraHandleRef, camera, invalidate]);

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
  const sun = useMemo(
    () => computeSunEnvironment(sunHour, northDeg, hasExterior),
    [sunHour, northDeg, hasExterior],
  );
  useEffect(
    () => invalidate(),
    [sunHour, northDeg, shadows, walkthrough, thirdPerson, levelFilter, invalidate],
  );

  // Intrare în modul Walk-through: plasează camera la 1,65 m înălțimea ochilor în centrul scenei
  useEffect(() => {
    if (!walkthrough || !objects.bounds) return;
    const b = objects.bounds;
    const cx = (b.min[0] + b.max[0]) / 2;
    const cz = (b.min[2] + b.max[2]) / 2;
    const eyeY = Math.max(b.min[1] + 1.65, 1.65);
    const cam = camera as THREE.PerspectiveCamera;
    cam.position.set(cx, eyeY, cz + 0.5);
    cam.updateProjectionMatrix();
    if (controls.current) {
      controls.current.target.set(cx, eyeY, cz);
      controls.current.update();
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkthrough]);

  const fixtureLights = useMemo(() => {
    if (!sun.isNight) return [];
    return scene.boxes
      .filter(
        (b) =>
          (!levelFilter || b.levelId === levelFilter) && isLightFixtureRecipe(b.recipe?.id ?? null),
      )
      .slice(0, 12)
      .map((b) => ({
        id: b.id,
        pos: [b.center[0], Math.max(0.25, b.center[1] - b.size[1] * 0.35), b.center[2]] as [
          number,
          number,
          number,
        ],
      }));
  }, [sun.isNight, scene.boxes, levelFilter]);

  const sunTarget = useMemo<[number, number, number]>(() => {
    if (!objects.bounds) return [2, 0, 2];
    const b = objects.bounds;
    return [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  }, [objects.bounds]);
  const sunExtent = useMemo(() => {
    if (!objects.bounds) return 12;
    const b = objects.bounds;
    return Math.max(10, Math.hypot(b.max[0] - b.min[0], b.max[2] - b.min[2]) * 0.85);
  }, [objects.bounds]);
  const sunPos: [number, number, number] = [
    sunTarget[0] + sun.direction[0] * sunExtent * 1.4,
    sunTarget[1] + Math.max(2, sun.direction[1] * sunExtent * 1.4),
    sunTarget[2] + sun.direction[2] * sunExtent * 1.4,
  ];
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
  const activeScale =
    selected && liveScale && liveScale.objectId === selected.id ? liveScale : null;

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
        setLiveScale(null);
        onMovePreview?.(null);
        onScalePreview?.(null);
        return;
      }
      if (gizmoMode === 'scale') {
        const startSize: SizeMm = {
          widthMm: Math.round(selected.size[0] * 1000),
          heightMm: Math.round(selected.size[1] * 1000),
          depthMm: Math.round(selected.size[2] * 1000),
        };
        const q = quantizeGizmoScaleMm(startSize, drag.deltaMeters, drag.handle, {
          snapStepMm: drag.precise ? 1 : snapStepMm,
          limits: selectedSizeLimits,
        });
        setLiveScale({
          objectId: selected.id,
          scaleX: q.scaleX,
          scaleY: q.scaleY,
          scaleZ: q.scaleZ,
        });
        onScalePreview?.({ size: q.size, handle: drag.handle });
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
    [
      selected,
      gizmoMode,
      snapStepMm,
      selectedAllowY,
      selectedElevationMm,
      selectedSizeLimits,
      onMovePreview,
      onScalePreview,
    ],
  );

  const handleGizmoCommit = useCallback(
    (drag: GizmoDragState) => {
      setLiveDeltaMm(null);
      setLiveScale(null);
      onMovePreview?.(null);
      onScalePreview?.(null);
      if (!selected) return;
      if (gizmoMode === 'scale') {
        const startSize: SizeMm = {
          widthMm: Math.round(selected.size[0] * 1000),
          heightMm: Math.round(selected.size[1] * 1000),
          depthMm: Math.round(selected.size[2] * 1000),
        };
        const q = quantizeGizmoScaleMm(startSize, drag.deltaMeters, drag.handle, {
          snapStepMm: drag.precise ? 1 : snapStepMm,
          limits: selectedSizeLimits,
        });
        if (
          q.size.widthMm !== startSize.widthMm ||
          q.size.depthMm !== startSize.depthMm ||
          q.size.heightMm !== startSize.heightMm
        ) {
          onScaleCommit?.(selected.id, q.size);
        }
        return;
      }
      const q = quantizeGizmoDeltaMm(drag.deltaMeters, {
        snapStepMm: drag.precise ? 1 : snapStepMm,
        allowY: selectedAllowY,
        minYDeltaMm: -selectedElevationMm,
      });
      if (q.dx !== 0 || q.dy !== 0 || q.dz !== 0) {
        onMoveCommit?.(selected.id, q);
      }
    },
    [
      selected,
      gizmoMode,
      snapStepMm,
      selectedAllowY,
      selectedElevationMm,
      selectedSizeLimits,
      onMovePreview,
      onMoveCommit,
      onScalePreview,
      onScaleCommit,
    ],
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
        args={[theme === 'dark' ? sun.backgroundDark : sun.backgroundLight]}
      />
      <hemisphereLight
        args={[
          sun.skyColor,
          sun.groundColor,
          theme === 'dark' ? sun.hemiIntensity * 0.85 : sun.hemiIntensity,
        ]}
      />
      <directionalLight
        position={sunPos}
        intensity={sun.sunIntensity}
        color={sun.sunColor}
        castShadow={shadows}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={0.5}
        shadow-camera-far={sunExtent * 4}
        shadow-camera-left={-sunExtent}
        shadow-camera-right={sunExtent}
        shadow-camera-top={sunExtent}
        shadow-camera-bottom={-sunExtent}
        shadow-bias={-0.0005}
      />
      <directionalLight
        position={[-sunPos[0] * 0.6, Math.max(4, sunPos[1] * 0.5), -sunPos[2] * 0.6]}
        intensity={sun.isNight ? 0.15 : 0.45}
      />
      {fixtureLights.map((fl) => (
        <pointLight
          key={`light-${fl.id}`}
          position={fl.pos}
          color="#ffe1a8"
          intensity={2.4}
          distance={7}
          decay={2}
        />
      ))}
      <WalkthroughMover active={walkthrough && !thirdPerson} controls={controls} />
      <ThirdPersonExplorer
        active={thirdPerson}
        spawn={{
          x: objects.bounds ? (objects.bounds.min[0] + objects.bounds.max[0]) / 2 : 0,
          y: objects.bounds ? Math.max(0, objects.bounds.min[1]) : 0,
          z: objects.bounds ? (objects.bounds.min[2] + objects.bounds.max[2]) / 2 : 0,
        }}
      />
      {groundPlane ? (
        <mesh
          position={[groundPlane.cx, -0.015, groundPlane.cz]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow={shadows}
        >
          <planeGeometry args={[groundPlane.w, groundPlane.d]} />
          <meshStandardMaterial
            color={sun.isNight ? '#1b281c' : theme === 'dark' ? '#2c3e2a' : '#7ba45b'}
            roughness={0.95}
          />
        </mesh>
      ) : null}
      {objects.floors
        .filter((f) => !levelFilter || f.levelId === levelFilter)
        .map((f) => (
          <mesh
            key={f.id}
            geometry={f.geometry}
            material={mats.floors.get(f.id)}
            position={[0, f.y, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow={shadows}
            onClick={(e) => {
              if (e.delta > 4 || gizmoDragging || hasGizmoIntersection(e.intersections)) return;
              e.stopPropagation();
              onSelectSurface?.({ kind: 'roomFloor', roomId: f.roomId });
            }}
          />
        ))}
      {objects.walls
        .filter((w) => !levelFilter || w.levelId === levelFilter)
        .map((w) => (
          <group
            key={w.id}
            position={[0, w.y, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[1, 1, cutaway ? CUTAWAY_SCALE : 1]}
          >
            <mesh
              geometry={w.geometry}
              material={mats.walls.get(w.id)}
              castShadow={shadows}
              receiveShadow={shadows}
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
      {objects.objects
        .filter((o) => !levelFilter || o.levelId === levelFilter)
        .map((o) => {
          const off = activeDelta && activeDelta.objectId === o.id ? activeDelta : null;
          const sc = activeScale && activeScale.objectId === o.id ? activeScale : null;
          const pos: [number, number, number] = off
            ? [
                o.position[0] + off.dx / 1000,
                o.position[1] + off.dy / 1000,
                o.position[2] + off.dz / 1000,
              ]
            : o.position;
          const meshScale: [number, number, number] = sc
            ? [sc.scaleX, sc.scaleY, sc.scaleZ]
            : [1, 1, 1];
          return (
            <mesh
              key={o.id}
              geometry={o.geometry}
              position={pos}
              rotation={[0, o.rotationY, 0]}
              scale={meshScale}
              material={mats.objects.get(o.id)}
              castShadow={shadows}
              receiveShadow={shadows}
              userData={{ objectId: o.id }}
              onClick={(e) => {
                if (e.delta > 4 || gizmoDragging || hasGizmoIntersection(e.intersections)) return; // tragere de cameră/gizmo, nu clic
                e.stopPropagation();
                onSelectObject?.(o.id);
              }}
              onPointerOver={(e) => {
                if (gizmoDragging) return;
                e.stopPropagation();
                onHoverObject?.(o.id);
              }}
              onPointerOut={(e) => {
                e.stopPropagation();
                onHoverObject?.(null);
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
            selected.position[1] +
              (selected.size[1] * (activeScale ? activeScale.scaleY : 1)) / 2 +
              (activeDelta ? activeDelta.dy / 1000 : 0),
            selected.position[2] + (activeDelta ? activeDelta.dz / 1000 : 0),
          ]}
          rotation={[0, selected.rotationY, 0]}
          scale={
            activeScale ? [activeScale.scaleX, activeScale.scaleY, activeScale.scaleZ] : [1, 1, 1]
          }
        >
          <lineBasicMaterial color={SELECT_COLOR} depthTest={false} />
        </lineSegments>
      ) : null}
      {selected && canMoveSelected ? (
        <AxisGizmo3D
          position={[
            selected.position[0] + (activeDelta ? activeDelta.dx / 1000 : 0),
            selected.position[1] +
              (selected.size[1] * (activeScale ? activeScale.scaleY : 1)) / 2 +
              (activeDelta ? activeDelta.dy / 1000 : 0),
            selected.position[2] + (activeDelta ? activeDelta.dz / 1000 : 0),
          ]}
          mode={gizmoMode}
          rotationY={selected.rotationY}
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
        enabled={!gizmoDragging && !thirdPerson}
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
      shadows={props.shadows !== false}
      frameloop={props.thirdPerson ? 'always' : 'demand'}
      dpr={[1, 1.5]}
      camera={{ position: [6, 6, 8], fov: FOV, near: 0.05 }}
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
