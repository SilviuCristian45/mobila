// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exportProject } from '@/domain';
import { EditorClient } from '@/app/editor/EditorClient';
import {
  axisVector,
  projectRayToAxis,
  projectRayToHorizontalPlane,
  quantizeGizmoDeltaMm,
  quantizeGizmoScaleMm,
  rotatedAxisVector,
  snapDeltaMm,
  type GizmoHandle,
  type GizmoMode,
  type SizeMm,
} from '@/features/viewer-3d/gizmoMath';
import type { ProjectSession } from '@/state/session';
import { renderWithRuntime, uiEnv } from '../helpers/ui';
import { studioProject } from '../reference/projects';

let query = '';
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(query) }));
vi.mock('@/features/viewer-3d/webgl', () => ({ webglAvailable: () => true }));

vi.mock('@/features/viewer-3d/ViewerCanvas', () => ({
  default: function GizmoCanvasStub({
    selectedObjectId,
    canMoveSelected,
    selectedAllowY,
    gizmoMode,
    onSelectObject,
    onMovePreview,
    onMoveCommit,
    onScalePreview,
    onScaleCommit,
  }: {
    selectedObjectId?: string | null;
    canMoveSelected?: boolean;
    selectedAllowY?: boolean;
    gizmoMode?: GizmoMode;
    onSelectObject?: (id: string | null) => void;
    onMovePreview?: (d: { dx: number; dy: number; dz: number; handle: GizmoHandle } | null) => void;
    onMoveCommit?: (objectId: string, d: { dx: number; dy: number; dz: number }) => void;
    onScalePreview?: (p: { size: SizeMm; handle: GizmoHandle } | null) => void;
    onScaleCommit?: (objectId: string, s: SizeMm) => void;
  }) {
    return (
      <div
        data-testid="gizmo-canvas-stub"
        data-selected={selectedObjectId ?? ''}
        data-can-move={String(Boolean(canMoveSelected))}
        data-allow-y={String(Boolean(selectedAllowY))}
        data-gizmo-mode={gizmoMode ?? 'move'}
      >
        <button type="button" data-testid="select-sofa" onClick={() => onSelectObject?.('oSofa')}>
          Selectează canapea
        </button>
        <button
          type="button"
          data-testid="gizmo-preview-x"
          onClick={() => onMovePreview?.({ dx: 250, dy: 0, dz: 0, handle: 'x' })}
        >
          Preview X
        </button>
        <button
          type="button"
          data-testid="gizmo-commit-xz"
          onClick={() => {
            onMovePreview?.(null);
            if (selectedObjectId) onMoveCommit?.(selectedObjectId, { dx: 250, dy: 0, dz: -150 });
          }}
        >
          Commit XZ
        </button>
        <button
          type="button"
          data-testid="gizmo-scale-preview"
          onClick={() =>
            onScalePreview?.({
              size: { widthMm: 2400, depthMm: 950, heightMm: 850 },
              handle: 'x',
            })
          }
        >
          Preview Scale X
        </button>
        <button
          type="button"
          data-testid="gizmo-scale-commit"
          onClick={() => {
            onScalePreview?.(null);
            if (selectedObjectId)
              onScaleCommit?.(selectedObjectId, { widthMm: 2400, depthMm: 950, heightMm: 850 });
          }}
        >
          Commit Scale
        </button>
      </div>
    );
  },
}));

beforeEach(() => {
  query = '';
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const META = { exportedAt: '2026-10-27T12:00:00.000Z', appVersion: 'test' };

describe('Gizmo 3D de translație (stil Unity) — matematică pură', () => {
  it('proiectează exact raza camerei pe axele X, Y și Z și ignoră razele paralele cu axa', () => {
    const anchor = { x: 2, y: 1, z: 3 };
    // Rază care țintește punctul (3.5, 1, 3) dintr-o cameră la (3.5, 4, 6)
    const rayX = { origin: { x: 3.5, y: 4, z: 6 }, direction: { x: 0, y: -3, z: -3 } };
    expect(projectRayToAxis(rayX, anchor, axisVector('x'))).toBeCloseTo(1.5, 5);

    // Rază spre (2, 2.2, 3) pentru axa Y
    const rayY = { origin: { x: 5, y: 2.2, z: 6 }, direction: { x: -3, y: 0, z: -3 } };
    expect(projectRayToAxis(rayY, anchor, axisVector('y'))).toBeCloseTo(1.2, 5);

    // Rază paralelă cu axa X ⇒ null (nu sare la infinit)
    const parallel = { origin: { x: 0, y: 1, z: 3 }, direction: { x: 1, y: 0, z: 0 } };
    expect(projectRayToAxis(parallel, anchor, axisVector('x'))).toBeNull();
  });

  it('intersectează raza cu planul orizontal XZ la înălțimea gizmo-ului', () => {
    const ray = { origin: { x: 1, y: 4, z: 2 }, direction: { x: 1, y: -2, z: 0.5 } };
    // La y = 1: s = (1 - 4) / -2 = 1.5 ⇒ x = 2.5, z = 2.75
    const hit = projectRayToHorizontalPlane(ray, 1);
    expect(hit).not.toBeNull();
    expect(hit!.x).toBeCloseTo(2.5, 5);
    expect(hit!.z).toBeCloseTo(2.75, 5);
  });

  it('cuantizează delta în mm cu pas de snap, blochează Y pe podea și limitează coborârea sub 0', () => {
    expect(snapDeltaMm(147, 50)).toBe(150);
    expect(snapDeltaMm(147, 1)).toBe(147);

    // Obiect de podea: allowY = false ⇒ dy rămâne 0
    expect(
      quantizeGizmoDeltaMm({ x: 0.243, y: 0.5, z: -0.118 }, { snapStepMm: 10, allowY: false }),
    ).toEqual({ dx: 240, dy: 0, dz: -120 });

    // Obiect de perete la elevație 300 mm: coborârea cu -500 mm este limitată la -300 mm
    expect(
      quantizeGizmoDeltaMm(
        { x: 0.1, y: -0.5, z: 0.05 },
        { snapStepMm: 10, allowY: true, minYDeltaMm: -300 },
      ),
    ).toEqual({ dx: 100, dy: -300, dz: 50 });
  });
});

describe('Mutare obiecte în Viewer3D cu săgeți 3D (integrare sesiune + undo)', () => {
  it('afișează săgețile pe selecție, arată HUD live la tragere, mută obiectul și suportă Undo', async () => {
    const e = uiEnv();
    const r = await e.tab.manager.importFile(exportProject(studioProject(), META));
    if (!r.ok) throw new Error('seed');
    query = `p=${r.value.id}`;
    renderWithRuntime(<EditorClient />, e.runtimeFor(e.tab));
    await screen.findByTestId('plan-editor');

    const session = e.tab.manager.openSessions().get(r.value.id) as ProjectSession;
    const before = { ...session.getState().doc.objects.oSofa!.position };

    fireEvent.click(screen.getByTestId('mode-3d'));
    const stub = await screen.findByTestId('gizmo-canvas-stub');
    expect(stub.getAttribute('data-can-move')).toBe('false');

    // Click pe canapea → selecție + săgeți 3D active (canapea de podea ⇒ allowY=false)
    fireEvent.click(screen.getByTestId('select-sofa'));
    expect(stub.getAttribute('data-selected')).toBe('oSofa');
    expect(stub.getAttribute('data-can-move')).toBe('true');
    expect(stub.getAttribute('data-allow-y')).toBe('false');

    // Preview live afișează HUD cu axa și delta în mm
    fireEvent.click(screen.getByTestId('gizmo-preview-x'));
    expect(screen.getByTestId('viewer3d-gizmo-hud').textContent).toContain('Axă X');
    expect(screen.getByTestId('viewer3d-gizmo-hud').textContent).toContain('+250 mm');

    // Commit la eliberarea mouse-ului → poziție actualizată în document + pas atomic de Undo
    fireEvent.click(screen.getByTestId('gizmo-commit-xz'));
    expect(screen.queryByTestId('viewer3d-gizmo-hud')).toBeNull();
    expect(session.getState().doc.objects.oSofa!.position).toEqual({
      x: before.x + 250,
      y: before.y - 150,
    });
    expect(session.getState().undoLabel).toBe('Mută obiectul în 3D');

    // Undo revine exact la poziția inițială
    session.undo();
    expect(session.getState().doc.objects.oSofa!.position).toEqual(before);
  });

  it('scalare stil Unity (R): comută modul Scale, afișează HUD live, actualizează dimensiunile și suportă Undo', async () => {
    // Matematică pură: axe rotite + cuantizare scalare X, Y și uniform cu limite
    const rx90 = rotatedAxisVector('x', Math.PI / 2);
    expect(rx90.x).toBeCloseTo(0, 5);
    expect(rx90.z).toBeCloseTo(-1, 5);

    const start = { widthMm: 2000, depthMm: 900, heightMm: 800 };
    const limits = {
      widthMm: { min: 1000, max: 2500 },
      depthMm: { min: 600, max: 1400 },
      heightMm: { min: 500, max: 1200 },
    };
    expect(
      quantizeGizmoScaleMm(start, { x: 0.2, y: 0, z: 0 }, 'x', { snapStepMm: 50, limits }).size,
    ).toEqual({ widthMm: 2400, depthMm: 900, heightMm: 800 });
    // Clamp la limită maximă
    expect(
      quantizeGizmoScaleMm(start, { x: 1.0, y: 0, z: 0 }, 'x', { snapStepMm: 50, limits }).size
        .widthMm,
    ).toBe(2500);
    // Uniform (+20%)
    expect(
      quantizeGizmoScaleMm(start, { x: 0.2, y: 0.2, z: 0.2 }, 'uniform', { snapStepMm: 10, limits })
        .size,
    ).toEqual({ widthMm: 2400, depthMm: 1080, heightMm: 960 });

    // Integrare Viewer3D + sesiune
    const e = uiEnv();
    const r = await e.tab.manager.importFile(exportProject(studioProject(), META));
    if (!r.ok) throw new Error('seed');
    query = `p=${r.value.id}`;
    renderWithRuntime(<EditorClient />, e.runtimeFor(e.tab));
    await screen.findByTestId('plan-editor');

    const session = e.tab.manager.openSessions().get(r.value.id) as ProjectSession;
    const origSize = { ...session.getState().doc.objects.oSofa!.size };

    fireEvent.click(screen.getByTestId('mode-3d'));
    const stub = await screen.findByTestId('gizmo-canvas-stub');
    expect(stub.getAttribute('data-gizmo-mode')).toBe('move');

    // Comută pe Scalează (R) cu buton sau tastatură
    fireEvent.click(screen.getByTestId('viewer3d-gizmo-scale'));
    expect(stub.getAttribute('data-gizmo-mode')).toBe('scale');
    fireEvent.keyDown(window, { key: 'w' });
    expect(stub.getAttribute('data-gizmo-mode')).toBe('move');
    fireEvent.keyDown(window, { key: 'r' });
    expect(stub.getAttribute('data-gizmo-mode')).toBe('scale');

    fireEvent.click(screen.getByTestId('select-sofa'));
    fireEvent.click(screen.getByTestId('gizmo-scale-preview'));
    expect(screen.getByTestId('viewer3d-scale-hud').textContent).toContain('Scalare Lățime');
    expect(screen.getByTestId('viewer3d-scale-hud').textContent).toContain('L 2400');

    fireEvent.click(screen.getByTestId('gizmo-scale-commit'));
    expect(screen.queryByTestId('viewer3d-scale-hud')).toBeNull();
    expect(session.getState().doc.objects.oSofa!.size).toEqual({
      widthMm: 2400,
      depthMm: 950,
      heightMm: 850,
    });
    expect(session.getState().undoLabel).toBe('Scalează obiectul în 3D');

    session.undo();
    expect(session.getState().doc.objects.oSofa!.size).toEqual(origSize);
  });
});
