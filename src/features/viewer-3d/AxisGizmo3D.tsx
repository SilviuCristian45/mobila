'use client';

// Gizmo 3D de translație stil Unity: săgeți Roșu (X), Verde (Y), Albastru (Z) + pătrat plan XZ.
// Strict în `src/features/viewer-3d/` (respectă regula depcruise `three-doar-in-viewer-3d`).
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  axisVector,
  projectRayToAxis,
  projectRayToHorizontalPlane,
  type GizmoHandle,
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
  /** Lungimea brațului săgeții (metri). */
  size?: number;
  /** Permite mutarea pe verticală (Y — verde). Ex. false pentru obiecte de podea, true pentru pereți/plăci puzzle. */
  allowY?: boolean;
  /** Permite pătratul de mutare liberă pe planul orizontal XZ. */
  allowXZ?: boolean;
  /** Apelat când începe/se termină tragerea (dezactivează OrbitControls în timpul tragerii). */
  onDraggingChange?: (dragging: boolean) => void;
  /** Apelat live pe fiecare mișcare a mouse-ului în timpul tragerii. */
  onDragPreview?: (state: GizmoDragState | null) => void;
  /** Apelat la eliberarea mouse-ului cu deplasarea finală (metri). */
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
};

interface ActiveDrag {
  handle: GizmoHandle;
  anchor: Vec3;
  startParam: number;
  startPlane: { x: number; z: number } | null;
  latestDelta: Vec3;
  precise: boolean;
}

const NO_RAYCAST: THREE.Object3D['raycast'] = () => {};

export function AxisGizmo3D({
  position,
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

      if (d.handle === 'xz') {
        const hit = projectRayToHorizontalPlane(ray, d.anchor.y);
        if (hit && d.startPlane) {
          delta = { x: hit.x - d.startPlane.x, y: 0, z: hit.z - d.startPlane.z };
        }
      } else {
        const t = projectRayToAxis(ray, d.anchor, axisVector(d.handle));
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
      callbacksRef.current.onDragPreview?.({ handle: d.handle, deltaMeters: delta, precise });
      invalidate();
    };

    const finish = (cancel: boolean) => {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      setActiveHandle(null);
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
      } else {
        startParam = projectRayToAxis(ray, anchor, axisVector(handle)) ?? 0;
      }

      const zero: Vec3 = { x: 0, y: 0, z: 0 };
      dragRef.current = {
        handle,
        anchor,
        startParam,
        startPlane,
        latestDelta: zero,
        precise: e.nativeEvent.shiftKey,
      };
      setActiveHandle(handle);
      callbacksRef.current.onDraggingChange?.(true);
      callbacksRef.current.onDragPreview?.({
        handle,
        deltaMeters: zero,
        precise: e.nativeEvent.shiftKey,
      });
      invalidate();
    },
    [position, rayFromClient, setControlsEnabled, invalidate],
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

  const arm = Math.max(0.24, Math.min(2.0, size));
  const shaftR = arm * 0.028;
  const hitR = arm * 0.115;
  const headH = arm * 0.25;
  const headR = arm * 0.082;
  const shaftLen = arm - headH * 0.65;
  const planeSize = arm * 0.28;
  const planeOff = arm * 0.3;

  const colorOf = (h: GizmoHandle) =>
    activeHandle === h || hovered === h ? COLORS[h].hover : COLORS[h].base;

  const axes: Array<'x' | 'y' | 'z'> = allowY ? ['x', 'y', 'z'] : ['x', 'z'];

  return (
    <group position={[position[0], position[1], position[2]]} name="UnityAxisGizmo3D">
      {/* Pivot central (doar vizual, nu blochează raycast-ul pe axe) */}
      <mesh renderOrder={1001} raycast={NO_RAYCAST}>
        <sphereGeometry args={[arm * 0.058, 14, 14]} />
        <meshBasicMaterial
          color="#ffffff"
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {axes.map((axis) => {
        const rot: [number, number, number] =
          axis === 'x' ? [0, 0, -Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
        const col = colorOf(axis);
        const active = activeHandle === axis || hovered === axis;
        const meta = { isGizmo: true, gizmoHandle: axis };
        return (
          <group key={axis} rotation={rot} userData={meta}>
            {/* Zonă invizibilă unică de prindere care acoperă complet tija și conul */}
            <mesh
              position={[0, arm * 0.62, 0]}
              renderOrder={998}
              userData={meta}
              onPointerDown={(e) => handlePointerDown(axis, e)}
              onPointerOver={(e) => handlePointerOver(axis, e)}
              onPointerOut={(e) => handlePointerOut(axis, e)}
              onClick={handleClick}
            >
              <cylinderGeometry args={[hitR, hitR, arm * 1.14, 10]} />
              <meshBasicMaterial
                transparent
                opacity={0}
                side={THREE.DoubleSide}
                depthWrite={false}
                depthTest={false}
              />
            </mesh>
            {/* Tijă săgeată (vizuală) */}
            <mesh position={[0, shaftLen / 2, 0]} renderOrder={999} raycast={NO_RAYCAST}>
              <cylinderGeometry args={[shaftR, shaftR, shaftLen, 12]} />
              <meshBasicMaterial
                color={col}
                depthTest={false}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
            {/* Vârf con (vizual) */}
            <mesh
              position={[0, shaftLen + headH * 0.35, 0]}
              scale={active ? 1.16 : 1}
              renderOrder={1000}
              raycast={NO_RAYCAST}
            >
              <coneGeometry args={[headR, headH, 16]} />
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

      {/* Pătrat plan orizontal XZ (ca în Unity) */}
      {allowXZ ? (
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
