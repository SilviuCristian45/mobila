'use client';

// Mod de prezentare Third-Person (stil joc video):
// Un omuleț prietenos cu șapcă roșie (înălțime reală ~1,75 m) care se plimbă prin proiect cu WASD / săgeți,
// Shift (alergare), Space (săritură) și cameră controlată din mouse (tragere + scroll).
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export interface ThirdPersonSpawn {
  x: number;
  y: number;
  z: number;
}

/** Calculează diferența minimă de unghi (radiani, [-π, π]) pentru rotație lină a personajului. */
export function shortestAngleDelta(current: number, target: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/** Limitează pitch-ul camerei third-person ca să nu intre sub podea sau peste cap. */
export function clampPitch(pitch: number): number {
  return Math.max(0.08, Math.min(1.25, pitch));
}

/** Limitează distanța camerei față de personaj (metri). */
export function clampDistance(dist: number): number {
  return Math.max(1.5, Math.min(6.0, dist));
}

const WALK_SPEED = 2.4; // m/s
const RUN_SPEED = 4.6; // m/s
const GRAVITY = 14; // m/s^2
const JUMP_SPEED = 4.4; // m/s

export function ThirdPersonExplorer({
  active,
  spawn,
}: {
  active: boolean;
  spawn: ThirdPersonSpawn;
}) {
  const { camera, gl } = useThree();

  const rootRef = useRef<THREE.Group | null>(null);
  const bodyRef = useRef<THREE.Group | null>(null);
  const leftLegRef = useRef<THREE.Group | null>(null);
  const rightLegRef = useRef<THREE.Group | null>(null);
  const leftArmRef = useRef<THREE.Group | null>(null);
  const rightArmRef = useRef<THREE.Group | null>(null);

  const posRef = useRef(new THREE.Vector3(spawn.x, spawn.y, spawn.z));
  const velYRef = useRef(0);
  const facingRef = useRef(0);
  const walkPhaseRef = useRef(0);

  // Cameră sferică în jurul personajului
  const yawRef = useRef(0);
  const pitchRef = useRef(0.32);
  const distRef = useRef(3.1);
  const draggingRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const keysRef = useRef<Set<string>>(new Set());

  // Reset poziție când intrăm în modul Third-Person
  useEffect(() => {
    if (!active) {
      keysRef.current.clear();
      draggingRef.current = false;
      return;
    }
    posRef.current.set(spawn.x, spawn.y, spawn.z);
    velYRef.current = 0;
    facingRef.current = 0;
    yawRef.current = 0;
    pitchRef.current = 0.32;
    distRef.current = 3.1;
  }, [active, spawn.x, spawn.y, spawn.z]);

  // Tastatură (WASD / Săgeți / Shift / Space)
  useEffect(() => {
    if (!active) return;
    const isTyping = (t: EventTarget | null) =>
      t instanceof HTMLElement &&
      (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const k = e.key.toLowerCase();
      if (
        ['w', 'a', 's', 'd', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)
      ) {
        keysRef.current.add(k);
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (posRef.current.y <= spawn.y + 0.01) {
          velYRef.current = JUMP_SPEED;
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    const onBlur = () => {
      keysRef.current.clear();
      draggingRef.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [active, spawn.y]);

  // Mouse: tragere pentru rotirea camerei + scroll pentru zoom (plus suport Pointer Lock opțional)
  useEffect(() => {
    if (!active) return;
    const dom = gl.domElement;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.button !== 2) return;
      draggingRef.current = true;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
    };
    const onPointerMove = (e: PointerEvent) => {
      if (document.pointerLockElement === dom) {
        yawRef.current -= e.movementX * 0.0055;
        pitchRef.current = clampPitch(pitchRef.current + e.movementY * 0.0045);
        return;
      }
      if (!draggingRef.current) return;
      const dx = e.clientX - lastPointerRef.current.x;
      const dy = e.clientY - lastPointerRef.current.y;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      yawRef.current -= dx * 0.007;
      pitchRef.current = clampPitch(pitchRef.current + dy * 0.0055);
    };
    const onPointerUp = () => {
      draggingRef.current = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      distRef.current = clampDistance(distRef.current + e.deltaY * 0.0025);
    };
    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    dom.addEventListener('contextmenu', onContextMenu);
    return () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      dom.removeEventListener('contextmenu', onContextMenu);
    };
  }, [active, gl.domElement]);

  useFrame((_, rawDelta) => {
    if (!active) return;
    const dt = Math.min(rawDelta, 0.05);
    const keys = keysRef.current;

    // Direcția înainte în planul XZ dată de yaw-ul camerei (camera privește spre -sin(yaw), -cos(yaw))
    const yaw = yawRef.current;
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    let moveX = 0;
    let moveZ = 0;
    if (keys.has('w') || keys.has('arrowup')) {
      moveX += fwdX;
      moveZ += fwdZ;
    }
    if (keys.has('s') || keys.has('arrowdown')) {
      moveX -= fwdX;
      moveZ -= fwdZ;
    }
    if (keys.has('d') || keys.has('arrowright')) {
      moveX += rightX;
      moveZ += rightZ;
    }
    if (keys.has('a') || keys.has('arrowleft')) {
      moveX -= rightX;
      moveZ -= rightZ;
    }

    const len = Math.hypot(moveX, moveZ);
    const running = keys.has('shift');
    const speed = running ? RUN_SPEED : WALK_SPEED;

    if (len > 1e-4) {
      moveX /= len;
      moveZ /= len;
      posRef.current.x += moveX * speed * dt;
      posRef.current.z += moveZ * speed * dt;

      // Rotim lin personajul spre direcția de mers (+Z este fața omulețului)
      const targetYaw = Math.atan2(moveX, moveZ);
      facingRef.current += shortestAngleDelta(facingRef.current, targetYaw) * Math.min(1, dt * 12);
      walkPhaseRef.current += dt * (running ? 13 : 8.5);
    } else {
      // Revenim ușor în poziția de repaus
      walkPhaseRef.current = 0;
    }

    // Gravitație & săritură
    velYRef.current -= GRAVITY * dt;
    posRef.current.y += velYRef.current * dt;
    if (posRef.current.y < spawn.y) {
      posRef.current.y = spawn.y;
      velYRef.current = 0;
    }

    // Aplicăm transformările pe mesh-ul omulețului
    if (rootRef.current) {
      rootRef.current.position.copy(posRef.current);
      rootRef.current.rotation.y = facingRef.current;
    }

    const swing = len > 1e-4 ? Math.sin(walkPhaseRef.current) * (running ? 0.72 : 0.52) : 0;
    const bounce = len > 1e-4 ? Math.abs(Math.sin(walkPhaseRef.current)) * 0.035 : 0;
    if (bodyRef.current) bodyRef.current.position.y = bounce;
    if (leftLegRef.current) leftLegRef.current.rotation.x = swing;
    if (rightLegRef.current) rightLegRef.current.rotation.x = -swing;
    if (leftArmRef.current) leftArmRef.current.rotation.x = -swing * 0.85;
    if (rightArmRef.current) rightArmRef.current.rotation.x = swing * 0.85;

    // Actualizăm camera third-person în spatele personajului
    const lookX = posRef.current.x;
    const lookY = posRef.current.y + 1.42;
    const lookZ = posRef.current.z;

    const pitch = pitchRef.current;
    const dist = distRef.current;
    const horiz = Math.cos(pitch) * dist;
    const camX = lookX + Math.sin(yaw) * horiz;
    const camY = Math.max(spawn.y + 0.35, lookY + Math.sin(pitch) * dist);
    const camZ = lookZ + Math.cos(yaw) * horiz;

    camera.position.set(camX, camY, camZ);
    camera.lookAt(lookX, lookY, lookZ);
  });

  if (!active) return null;

  return (
    <group ref={rootRef} name="roomcraft-third-person-avatar">
      <group ref={bodyRef}>
        {/* Picior stâng (șold la y=0.76 m) */}
        <group ref={leftLegRef} position={[-0.1, 0.76, 0]}>
          <mesh position={[0, -0.34, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.14, 0.68, 0.16]} />
            <meshStandardMaterial color="#1e3a8a" roughness={0.85} />
          </mesh>
          {/* Bocanc de lucru */}
          <mesh position={[0, -0.71, 0.03]} castShadow receiveShadow>
            <boxGeometry args={[0.15, 0.1, 0.24]} />
            <meshStandardMaterial color="#451a03" roughness={0.9} />
          </mesh>
        </group>

        {/* Picior drept */}
        <group ref={rightLegRef} position={[0.1, 0.76, 0]}>
          <mesh position={[0, -0.34, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.14, 0.68, 0.16]} />
            <meshStandardMaterial color="#1e3a8a" roughness={0.85} />
          </mesh>
          <mesh position={[0, -0.71, 0.03]} castShadow receiveShadow>
            <boxGeometry args={[0.15, 0.1, 0.24]} />
            <meshStandardMaterial color="#451a03" roughness={0.9} />
          </mesh>
        </group>

        {/* Trunchi — tricou meșter RoomCraft + curea cu scule */}
        <mesh position={[0, 1.08, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.38, 0.58, 0.22]} />
          <meshStandardMaterial color="#0f766e" roughness={0.75} />
        </mesh>
        {/* Pieptar salopetă */}
        <mesh position={[0, 0.96, 0.115]} castShadow>
          <boxGeometry args={[0.24, 0.3, 0.02]} />
          <meshStandardMaterial color="#1e3a8a" roughness={0.85} />
        </mesh>
        {/* Curea maro + cataramă */}
        <mesh position={[0, 0.8, 0]} castShadow>
          <boxGeometry args={[0.4, 0.06, 0.24]} />
          <meshStandardMaterial color="#78350f" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.8, 0.125]}>
          <boxGeometry args={[0.07, 0.05, 0.02]} />
          <meshStandardMaterial color="#f59e0b" metalness={0.5} roughness={0.4} />
        </mesh>

        {/* Braț stâng (umăr la y=1.32 m) */}
        <group ref={leftArmRef} position={[-0.25, 1.32, 0]}>
          <mesh position={[0, -0.22, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.11, 0.46, 0.12]} />
            <meshStandardMaterial color="#0f766e" roughness={0.75} />
          </mesh>
          <mesh position={[0, -0.49, 0]} castShadow>
            <sphereGeometry args={[0.055, 12, 12]} />
            <meshStandardMaterial color="#f4c7a1" roughness={0.8} />
          </mesh>
        </group>

        {/* Braț drept */}
        <group ref={rightArmRef} position={[0.25, 1.32, 0]}>
          <mesh position={[0, -0.22, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.11, 0.46, 0.12]} />
            <meshStandardMaterial color="#0f766e" roughness={0.75} />
          </mesh>
          <mesh position={[0, -0.49, 0]} castShadow>
            <sphereGeometry args={[0.055, 12, 12]} />
            <meshStandardMaterial color="#f4c7a1" roughness={0.8} />
          </mesh>
        </group>

        {/* Gât & Cap */}
        <mesh position={[0, 1.41, 0]} castShadow>
          <cylinderGeometry args={[0.055, 0.06, 0.08, 12]} />
          <meshStandardMaterial color="#f4c7a1" roughness={0.8} />
        </mesh>
        <mesh position={[0, 1.56, 0]} castShadow receiveShadow>
          <sphereGeometry args={[0.145, 20, 16]} />
          <meshStandardMaterial color="#f4c7a1" roughness={0.75} />
        </mesh>
        {/* Ochi (fața este pe +Z) */}
        <mesh position={[-0.048, 1.57, 0.13]}>
          <sphereGeometry args={[0.017, 10, 10]} />
          <meshStandardMaterial color="#1c1917" roughness={0.4} />
        </mesh>
        <mesh position={[0.048, 1.57, 0.13]}>
          <sphereGeometry args={[0.017, 10, 10]} />
          <meshStandardMaterial color="#1c1917" roughness={0.4} />
        </mesh>

        {/* ȘAPCĂ ROȘIE (calotă + cozoroc orientat pe +Z + emblemă albă) */}
        <mesh position={[0, 1.615, -0.005]} castShadow>
          <sphereGeometry args={[0.155, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
          <meshStandardMaterial color="#dc2626" roughness={0.55} />
        </mesh>
        {/* Cozoroc șapcă roșie */}
        <mesh position={[0, 1.62, 0.145]} rotation={[0.16, 0, 0]} castShadow>
          <boxGeometry args={[0.22, 0.022, 0.14]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.55} />
        </mesh>
        {/* Buton sus șapcă + emblemă mică albă în față */}
        <mesh position={[0, 1.77, -0.005]}>
          <sphereGeometry args={[0.02, 10, 10]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.55} />
        </mesh>
        <mesh position={[0, 1.67, 0.148]}>
          <boxGeometry args={[0.05, 0.032, 0.012]} />
          <meshStandardMaterial color="#ffffff" roughness={0.5} />
        </mesh>
      </group>
    </group>
  );
}
