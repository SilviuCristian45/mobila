// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { useState } from 'react';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AxisGizmo3D,
  hasGizmoIntersection,
  type GizmoDragState,
} from '@/features/viewer-3d/AxisGizmo3D';

const fakeDom = {
  getBoundingClientRect: () => ({
    left: 0,
    top: 0,
    width: 800,
    height: 600,
    right: 800,
    bottom: 600,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  }),
};

const fakeControls = { enabled: true };
const fakeCamera = new THREE.PerspectiveCamera(45, 800 / 600, 0.1, 100);
fakeCamera.position.set(0, 3, 6);
fakeCamera.lookAt(0, 0, 0);
fakeCamera.updateMatrixWorld();
fakeCamera.updateProjectionMatrix();

const invalidateMock = vi.fn();

vi.mock('@react-three/fiber', () => ({
  useThree: () => ({
    camera: fakeCamera,
    gl: { domElement: fakeDom },
    invalidate: invalidateMock,
    get: () => ({ controls: fakeControls }),
  }),
}));

beforeEach(() => {
  fakeControls.enabled = true;
  invalidateMock.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

/** Invocă handler-ul R3F atașat pe `<mesh>` cu un `ThreeEvent` realist (exact cum face reconciliatorul R3F). */
function fireR3FEvent(
  el: Element,
  prop: 'onPointerDown' | 'onPointerOver' | 'onPointerOut' | 'onClick',
  nativeEvent: Partial<PointerEvent>,
) {
  const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
  if (!key) throw new Error('Lipsesc __reactProps$ pe element');
  const props = (el as unknown as Record<string, Record<string, unknown>>)[key];
  const fn = props?.[prop];
  if (typeof fn !== 'function') throw new Error(`Handler lipsă: ${prop}`);
  const stopPropagation = vi.fn();
  act(() => {
    fn({
      stopPropagation,
      nativeEvent: {
        pointerType: 'mouse',
        button: 0,
        buttons: 0,
        shiftKey: false,
        clientX: 0,
        clientY: 0,
        ...nativeEvent,
      },
    });
  });
  return stopPropagation;
}
function findAxisHitMesh(container: HTMLElement, axis: 'x' | 'y' | 'z' | 'xz'): Element {
  const meshes = Array.from(container.querySelectorAll('mesh'));
  const idx = axis === 'x' ? 1 : axis === 'y' ? 4 : axis === 'z' ? 7 : meshes.length - 1;
  const el = meshes[idx];
  if (!el) throw new Error(`Mesh lipsă pentru axa ${axis}`);
  return el;
}

describe('AxisGizmo3D — interacțiune reală (drag, re-render cu callback inline, OrbitControls, Escape)', () => {
  it('supraviețuiește re-renderului părintelui cu callback-uri inline, dezactivează sincron OrbitControls și trimite delta reală la commit', () => {
    const previews: Array<GizmoDragState | null> = [];
    const commits: GizmoDragState[] = [];

    // Părinte care recreează callback-uri inline la fiecare render (ca ViewerCanvas / IsolatedObjectCanvas)
    function Harness() {
      const [tick, setTick] = useState(0);
      return (
        <AxisGizmo3D
          position={[0, 0, 0]}
          size={0.8}
          allowY
          allowXZ
          onDraggingChange={() => setTick((t) => t + 1)}
          onDragPreview={(st) => {
            previews.push(st);
            setTick((t) => t + 1);
          }}
          onDragCommit={(st) => {
            commits.push(st);
            setTick((t) => t + 1);
          }}
          key={tick >= 0 ? 'g' : 'x'}
        />
      );
    }

    const { container } = render(<Harness />);
    const hitX = findAxisHitMesh(container, 'x');

    // Hover dezactivează sincron OrbitControls (împiedică pornirea rotirii la pointerdown)
    fireR3FEvent(hitX, 'onPointerOver', { buttons: 0 });
    expect(fakeControls.enabled).toBe(false);
    fireR3FEvent(hitX, 'onPointerOut', { buttons: 0 });
    expect(fakeControls.enabled).toBe(true);

    // PointerDown pe săgeata X la centrul ecranului (400, 300)
    const stop = fireR3FEvent(hitX, 'onPointerDown', { button: 0, clientX: 400, clientY: 300 });
    expect(stop).toHaveBeenCalledTimes(1);

    // OrbitControls trebuie să fie dezactivat sincron imediat după pointerdown
    expect(fakeControls.enabled).toBe(false);
    expect(previews.length).toBeGreaterThanOrEqual(1);

    // Mișcăm mouse-ul spre dreapta (+X pe ecran) → obiectul trebuie să se deplaseze pozitiv pe X
    act(() => {
      window.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 560, clientY: 300 }),
      );
    });

    const lastPreview = previews[previews.length - 1];
    expect(lastPreview).not.toBeNull();
    expect(lastPreview!.handle).toBe('x');
    expect(lastPreview!.deltaMeters.x).toBeGreaterThan(0.5);
    expect(lastPreview!.deltaMeters.y).toBe(0);
    expect(lastPreview!.deltaMeters.z).toBe(0);

    // Eliberăm mouse-ul → commit cu delta finală și OrbitControls reactivat
    act(() => {
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
    });

    expect(commits).toHaveLength(1);
    expect(commits[0]!.handle).toBe('x');
    expect(commits[0]!.deltaMeters.x).toBeGreaterThan(0.5);
    expect(fakeControls.enabled).toBe(true);
  });

  it('Escape în timpul tragerii anulează mutarea fără commit și reactivează OrbitControls', () => {
    const commits: GizmoDragState[] = [];
    const { container } = render(
      <AxisGizmo3D position={[0, 0, 0]} allowY allowXZ onDragCommit={(st) => commits.push(st)} />,
    );
    const hitX = findAxisHitMesh(container, 'x');

    fireR3FEvent(hitX, 'onPointerDown', { button: 0, clientX: 400, clientY: 300 });
    expect(fakeControls.enabled).toBe(false);

    act(() => {
      window.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 520, clientY: 300 }),
      );
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(commits).toHaveLength(0);
    expect(fakeControls.enabled).toBe(true);
  });

  it('hasGizmoIntersection detectează corect hit-urile de gizmo în lista de intersecții', () => {
    expect(hasGizmoIntersection(undefined)).toBe(false);
    expect(hasGizmoIntersection([{ object: { userData: { objectId: 'o1' } } }])).toBe(false);
    expect(
      hasGizmoIntersection([
        { object: { userData: { objectId: 'o1' } } },
        { object: { userData: { isGizmo: true, gizmoHandle: 'x' } } },
      ]),
    ).toBe(true);
  });

  it('modul scale (stil Unity): randează cuburi pe X/Y/Z + cub central uniform și suportă drag uniform', () => {
    const commits: GizmoDragState[] = [];
    const { container } = render(
      <AxisGizmo3D
        position={[0, 0, 0]}
        mode="scale"
        rotationY={Math.PI / 2}
        allowY={false}
        onDragCommit={(st) => commits.push(st)}
      />,
    );
    // În modul scale există 4 boxGeometry (cub central uniform + 3 vârfuri pe X, Y, Z) și niciun coneGeometry
    expect(container.querySelectorAll('boxGeometry')).toHaveLength(4);
    expect(container.querySelectorAll('coneGeometry')).toHaveLength(0);

    // Primul mesh este cubul central de scalare uniformă
    const uniformCube = container.querySelectorAll('mesh')[0]!;
    fireR3FEvent(uniformCube, 'onPointerDown', { button: 0, clientX: 400, clientY: 300 });
    expect(fakeControls.enabled).toBe(false);

    act(() => {
      window.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 510, clientY: 300 }),
      );
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
    });

    expect(commits).toHaveLength(1);
    expect(commits[0]!.handle).toBe('uniform');
    expect(commits[0]!.deltaMeters.x).toBeCloseTo(0.5, 3);
    expect(fakeControls.enabled).toBe(true);
  });
});
