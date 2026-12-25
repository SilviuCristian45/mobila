'use client';

// Gizmo 3D stil Unity:
// - Modul `move` (W): săgeți Roșu (X), Verde (Y), Albastru (Z) + pătrat plan XZ.
// - Modul `scale` (R): cuburi pe axele locale Roșu (Lățime X), Verde (Înălțime Y), Albastru (Adâncime Z) + cub central alb (scalare uniformă).
// Strict în `src/features/viewer-3d/` (respectă regula depcruise `three-doar-in-viewer-3d`).
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  axisVector,
  projectRayToAxis,
  projectRayToHorizontalPlane,
  rotatedAxisVector,
  type GizmoHandle,
  type GizmoMode,
  type Vec3,
} from './gizmoMath';

export interface GizmoDragState {
  handle: GizmoHandle;
  deltaMeters: Vec3;
  precise: boolean;
}

export interface AxisGizmo3DProps {
  /** Poziția curentă (centrul gizmo-ului) în coordonate lume/scenă (metri). */
  position: readonly [number, number, number];
  /** Modul gizmo-ului stil Unity: translație (`move`) sau scalare (`scale`). Implicit `move`. */
  mode?: GizmoMode;
  /** Rotația obiectului pe Y (radiani), folosită în modul `scale` pentru alinierea axelor locale. */
  rotationY?: number;
  /** Lungimea brațului săgeții/axei (metri). */
  size?: number;
  /** Permite mutarea pe verticală (Y — verde). În modul `scale`, axa Y (înălțime) e întotdeauna disponibilă. */
  allowY?: boolean;
  /** Permite pătratul de mutare liberă pe planul orizontal XZ (doar în modul `move`). */
  allowXZ?: boolean;
  /** Apelat când începe/se termină tragerea (dezactivează OrbitControls în timpul tragerii). */
  onDraggingChange?: (dragging: boolean) => void;
  /** Apelat live pe fiecare mișcare a mouse-ului în timpul tragerii. */
  onDragPreview?: (state: GizmoDragState | null) => void;
  /** Apelat la eliberarea mouse-ului cu deplasarea finală (metri; pentru `uniform`, `deltaMeters.x` = delta relativă). */
  onDragCommit?: (state: GizmoDragState) => void;
}

/**
 * Verifică dacă raza de pointer a lovit și o componentă a gizmo-ului 3D (chiar dacă se află
 * în spatele unei fețe solide — gizmo-ul se randează cu `depthTest={false}` și are prioritate).
 */
export function hasGizmoIntersection(
  intersections: readonly { object: { userData?: Record<string, unknown> } }[] | undefined,
): boolean {
  return Boolean(intersections?.some((hit) => hit.object.userData?.isGizmo === true));
}

const COLORS: Record<GizmoHandle, { base: string; hover: string }> = {
  x: { base: '#ef4444', hover: '#fca5a5' },
  y: { base: '#22c55e', hover: '#86efac' },
  z: { base: '#3b82f6', hover: '#93c5fd' },
  xz: { base: '#f59e0b', hover: '#fde68a' },
  uniform: { base: '#f5f5f4', hover: '#fde047' },
};

interface ActiveDrag {
  handle: GizmoHandle;
  mode: GizmoMode;
  rotationY: number;
  anchor: Vec3;
  startParam: number;
  startPlane: { x: number; z: number } | null;
  startClient: { x: number; y: number };
  latestDelta: Vec3;
  precise: boolean;
}

const NO_RAYCAST: THREE.Object3D['raycast'] = () => {};

export function AxisGizmo3D({
  position,
  mode = 'move',
  rotationY = 0,
  size = 0.55,
  allowY = true,
  allowXZ = true,
  onDraggingChange,
  onDragPreview,
  onDragCommit,
}: AxisGizmo3DProps) {
  const { camera, gl, invalidate, get } = useThree();
  const [hovered, setHovered] = useState<GizmoHandle | null>(null);
  const [activeHandle, setActiveHandle] = useState<GizmoHandle | null>(null);
  const [liveStretch, setLiveStretch] = useState<Vec3>({ x: 0, y: 0, z: 0 });
  const dragRef = useRef<ActiveDrag | null>(null);
  const hoveredRef = useRef<GizmoHandle | null>(null);

  // Păstrăm callback-urile și `get` în ref ca re-renderul să NU anuleze niciodată tragerea activă.
  const callbacksRef = useRef({ onDraggingChange, onDragPreview, onDragCommit });
  const getRef = useRef(get);
  useEffect(() => {
    callbacksRef.current = { onDraggingChange, onDragPreview, onDragCommit };
    getRef.current = get;
  }, [onDraggingChange, onDragPreview, onDragCommit, get]);

  // Controlează sincron OrbitControls (astfel încât pointerdown pe săgeată să nu pornească rotirea camerei).
  const setControlsEnabled = useCallback((enabled: boolean) => {
    const ctrl = getRef.current().controls as { enabled?: boolean } | null | undefined;
    if (ctrl && typeof ctrl.enabled === 'boolean') {
      ctrl.enabled = enabled;
    }
  }, []);

  const rayFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const rect = gl.domElement.getBoundingClientRect();
      const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      const rc = new THREE.Raycaster();
      rc.setFromCamera(new THREE.Vector2(nx, ny), camera);
      return {
        origin: { x: rc.ray.origin.x, y: rc.ray.origin.y, z: rc.ray.origin.z },
        direction: { x: rc.ray.direction.x, y: rc.ray.direction.y, z: rc.ray.direction.z },
      };
    },
    [camera, gl],
  );

  // Cursor sincronizat cu starea de hover / drag (strict în efect, curățat la demontare)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.style.cursor = activeHandle ? 'grabbing' : hovered ? 'grab' : 'auto';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [activeHandle, hovered]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const ray = rayFromClient(e.clientX, e.clientY);
      const precise = e.shiftKey;
      let delta: Vec3 = d.latestDelta;

      if (d.handle === 'uniform') {
        // Tragere spre dreapta/sus mărește uniform, spre stânga/jos micșorează (180 px ≈ +100%)
        const dxPx = e.clientX - d.startClient.x;
        const dyPx = d.startClient.y - e.clientY;
        const rel = (dxPx + dyPx) / 220;
        delta = { x: rel, y: rel, z: rel };
      } else if (d.handle === 'xz') {
        const hit = projectRayToHorizontalPlane(ray, d.anchor.y);
        if (hit && d.startPlane) {
          delta = { x: hit.x - d.startPlane.x, y: 0, z: hit.z - d.startPlane.z };
        }
      } else {
        const dir =
          d.mode === 'scale' ? rotatedAxisVector(d.handle, d.rotationY) : axisVector(d.handle);
        const t = projectRayToAxis(ray, d.anchor, dir);
        if (t !== null) {
          const dt = t - d.startParam;
          delta = {
            x: d.handle === 'x' ? dt : 0,
            y: d.handle === 'y' ? dt : 0,
            z: d.handle === 'z' ? dt : 0,
          };
        }
      }

      d.latestDelta = delta;
      d.precise = precise;
      if (d.mode === 'scale') setLiveStretch(delta);
      callbacksRef.current.onDragPreview?.({ handle: d.handle, deltaMeters: delta, precise });
      invalidate();
    };

    const finish = (cancel: boolean) => {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      setActiveHandle(null);
      setLiveStretch({ x: 0, y: 0, z: 0 });
      if (!hoveredRef.current) {
        setControlsEnabled(true);
      }
      callbacksRef.current.onDraggingChange?.(false);
      callbacksRef.current.onDragPreview?.(null);
      if (!cancel) {
        callbacksRef.current.onDragCommit?.({
          handle: d.handle,
          deltaMeters: d.latestDelta,
          precise: d.precise,
        });
      }
      invalidate();
    };

    const onUp = () => finish(false);
    const onBlur = () => finish(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragRef.current) {
        e.preventDefault();
        finish(true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKey);
    };
  }, [rayFromClient, setControlsEnabled, invalidate]);

  // Curățare strict la demontarea gizmo-ului (ex. obiectul a fost deselectat sau șters)
  useEffect(() => {
    return () => {
      const wasDragging = dragRef.current !== null;
      dragRef.current = null;
      hoveredRef.current = null;
      setControlsEnabled(true);
      if (wasDragging) {
        callbacksRef.current.onDraggingChange?.(false);
        callbacksRef.current.onDragPreview?.(null);
      }
    };
  }, [setControlsEnabled]);

  const handlePointerDown = useCallback(
    (handle: GizmoHandle, e: ThreeEvent<PointerEvent>) => {
      if (e.nativeEvent.pointerType === 'mouse' && e.nativeEvent.button !== 0) return;
      e.stopPropagation();
      setControlsEnabled(false);

      const anchor: Vec3 = { x: position[0], y: position[1], z: position[2] };
      const ray = rayFromClient(e.nativeEvent.clientX, e.nativeEvent.clientY);

      let startParam = 0;
      let startPlane: { x: number; z: number } | null = null;
      if (handle === 'xz') {
        startPlane = projectRayToHorizontalPlane(ray, anchor.y) ?? { x: anchor.x, z: anchor.z };
      } else if (handle !== 'uniform') {
        const dir = mode === 'scale' ? rotatedAxisVector(handle, rotationY) : axisVector(handle);
        startParam = projectRayToAxis(ray, anchor, dir) ?? 0;
      }

      const zero: Vec3 = { x: 0, y: 0, z: 0 };
      dragRef.current = {
        handle,
        mode,
        rotationY,
        anchor,
        startParam,
        startPlane,
        startClient: { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY },
        latestDelta: zero,
        precise: e.nativeEvent.shiftKey,
      };
      setActiveHandle(handle);
      setLiveStretch(zero);
      callbacksRef.current.onDraggingChange?.(true);
      callbacksRef.current.onDragPreview?.({
        handle,
        deltaMeters: zero,
        precise: e.nativeEvent.shiftKey,
      });
      invalidate();
    },
    [position, mode, rotationY, rayFromClient, setControlsEnabled, invalidate],
  );

  const handlePointerOver = useCallback(
    (handle: GizmoHandle, e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      // Dacă utilizatorul deja rotește camera cu butonul apăsat, nu întrerupem OrbitControls.
      if (!dragRef.current && e.nativeEvent.buttons !== 0) return;
      hoveredRef.current = handle;
      setHovered(handle);
      setControlsEnabled(false);
      invalidate();
    },
    [setControlsEnabled, invalidate],
  );

  const handlePointerOut = useCallback(
    (handle: GizmoHandle, e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      if (hoveredRef.current === handle) {
        hoveredRef.current = null;
        if (!dragRef.current) {
          setControlsEnabled(true);
        }
      }
      setHovered((cur) => (cur === handle ? null : cur));
      invalidate();
    },
    [setControlsEnabled, invalidate],
  );

  const handleClick = useCallback((e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
  }, []);

  const isScale = mode === 'scale';
  const arm = Math.max(0.24, Math.min(2.0, size));
  const shaftR = arm * 0.028;
  const hitR = arm * 0.115;
  const headH = arm * 0.25;
  const headR = arm * 0.082;
  const cubeSize = arm * 0.16;
  const shaftLen = arm - headH * 0.65;
  const planeSize = arm * 0.28;
  const planeOff = arm * 0.3;

  const colorOf = (h: GizmoHandle) =>
    activeHandle === h || hovered === h ? COLORS[h].hover : COLORS[h].base;

  const axes: Array<'x' | 'y' | 'z'> = isScale || allowY ? ['x', 'y', 'z'] : ['x', 'z'];

  return (
    <group
      position={[position[0], position[1], position[2]]}
      rotation={[0, isScale ? rotationY : 0, 0]}
      name={isScale ? 'UnityScaleGizmo3D' : 'UnityAxisGizmo3D'}
    >
      {/* Pivot central: în `move` e sferă vizuală; în `scale` e cub interactiv pentru scalare uniformă (ca în Unity) */}
      {isScale ? (
        <mesh
          renderOrder={1002}
          scale={activeHandle === 'uniform' || hovered === 'uniform' ? 1.22 : 1}
          userData={{ isGizmo: true, gizmoHandle: 'uniform' }}
          onPointerDown={(e) => handlePointerDown('uniform', e)}
          onPointerOver={(e) => handlePointerOver('uniform', e)}
          onPointerOut={(e) => handlePointerOut('uniform', e)}
          onClick={handleClick}
        >
          <boxGeometry args={[cubeSize * 1.12, cubeSize * 1.12, cubeSize * 1.12]} />
          <meshBasicMaterial
            color={colorOf('uniform')}
            depthTest={false}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ) : (
        <mesh renderOrder={1001} raycast={NO_RAYCAST}>
          <sphereGeometry args={[arm * 0.058, 14, 14]} />
          <meshBasicMaterial
            color="#ffffff"
            depthTest={false}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}

      {axes.map((axis) => {
        const rot: [number, number, number] =
          axis === 'x' ? [0, 0, -Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
        const col = colorOf(axis);
        const active = activeHandle === axis || hovered === axis;
        const meta = { isGizmo: true, gizmoHandle: axis };
        const extraLen = isScale
          ? Math.max(
              -shaftLen * 0.55,
              Math.min(
                arm * 0.85,
                activeHandle === 'uniform'
                  ? liveStretch.x * arm * 0.5
                  : activeHandle === axis
                    ? liveStretch[axis] * 0.65
                    : 0,
              ),
            )
          : 0;
        const curShaftLen = Math.max(0.08, shaftLen + extraLen);
        return (
          <group key={axis} rotation={rot} userData={meta}>
            {/* Zonă invizibilă unică de prindere care acoperă complet tija și vârful */}
            <mesh
              position={[0, (curShaftLen + headH * 0.5) * 0.56, 0]}
              renderOrder={998}
              userData={meta}
              onPointerDown={(e) => handlePointerDown(axis, e)}
              onPointerOver={(e) => handlePointerOver(axis, e)}
              onPointerOut={(e) => handlePointerOut(axis, e)}
              onClick={handleClick}
            >
              <cylinderGeometry args={[hitR, hitR, curShaftLen + headH * 0.6, 10]} />
              <meshBasicMaterial
                transparent
                opacity={0}
                side={THREE.DoubleSide}
                depthWrite={false}
                depthTest={false}
              />
            </mesh>
            {/* Tijă axă (vizuală) */}
            <mesh position={[0, curShaftLen / 2, 0]} renderOrder={999} raycast={NO_RAYCAST}>
              <cylinderGeometry args={[shaftR, shaftR, curShaftLen, 12]} />
              <meshBasicMaterial
                color={col}
                depthTest={false}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
            {/* Vârf: con în modul `move`, cub solid în modul `scale` (identic cu Unity) */}
            <mesh
              position={[
                0,
                isScale ? curShaftLen + cubeSize * 0.35 : curShaftLen + headH * 0.35,
                0,
              ]}
              scale={active ? 1.18 : 1}
              renderOrder={1000}
              raycast={NO_RAYCAST}
            >
              {isScale ? (
                <boxGeometry args={[cubeSize, cubeSize, cubeSize]} />
              ) : (
                <coneGeometry args={[headR, headH, 16]} />
              )}
              <meshBasicMaterial
                color={col}
                depthTest={false}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          </group>
        );
      })}

      {/* Pătrat plan orizontal XZ (doar în modul `move`, ca în Unity) */}
      {!isScale && allowXZ ? (
        <mesh
          position={[planeOff, 0.004, planeOff]}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={999}
          userData={{ isGizmo: true, gizmoHandle: 'xz' }}
          onPointerDown={(e) => handlePointerDown('xz', e)}
          onPointerOver={(e) => handlePointerOver('xz', e)}
          onPointerOut={(e) => handlePointerOut('xz', e)}
          onClick={handleClick}
        >
          <planeGeometry args={[planeSize, planeSize]} />
          <meshBasicMaterial
            color={colorOf('xz')}
            transparent
            opacity={activeHandle === 'xz' || hovered === 'xz' ? 0.68 : 0.36}
            side={THREE.DoubleSide}
            depthTest={false}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ) : null}
    </group>
  );
}
