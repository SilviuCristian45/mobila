// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CURRENT_VERSION, exportProject } from '@/domain';
import { EditorClient } from '@/app/editor/EditorClient';
import type { ProjectSession } from '@/state/session';
import { a11yIssues } from '../helpers/a11y';
import { renderWithRuntime, uiEnv } from '../helpers/ui';
import { studioProject } from '../reference/projects';

let query = '';
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(query) }));
const downloads: Array<{ name: string; text: string; mime?: string }> = [];
const blobDownloads: Array<{ name: string; size: number }> = [];
vi.mock('@/lib/download', async (orig) => ({
  ...(await orig<typeof import('@/lib/download')>()),
  downloadTextFile: (name: string, text: string, mime?: string) =>
    downloads.push({ name, text, mime }),
  downloadBlob: (name: string, blob: Blob) => blobDownloads.push({ name, size: blob.size }),
}));
vi.mock('@/features/viewer-3d/webgl', () => ({ webglAvailable: () => false }));

beforeEach(() => {
  query = '';
  downloads.length = 0;
  blobDownloads.length = 0;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const META = { exportedAt: '2026-10-27T12:00:00.000Z', appVersion: 'test' };

describe('Modulul „Mobilă la comandă” — Constructor Puzzle liber', () => {
  async function openCustom() {
    const e = uiEnv();
    const r = await e.tab.manager.importFile(exportProject(studioProject(), META));
    if (!r.ok) throw new Error('seed');
    query = `p=${r.value.id}`;
    renderWithRuntime(<EditorClient />, e.runtimeFor(e.tab));
    await screen.findByTestId('plan-editor');
    fireEvent.click(screen.getByTestId('mode-custom'));
    await screen.findByTestId('custom-furniture-studio');
    return {
      session: e.tab.manager.openSessions().get(r.value.id) as ProjectSession,
    };
  }

  it('construiește din șablon convertibil + editare live + materiale reale + 2D Nesting + export CSV/XLSX + plasare în plan (schema v2)', async () => {
    const { session } = await openCustom();
    expect(a11yIssues(document.body, 'mobila la comanda')).toEqual([]);

    // Toggle „Fără fronturi” și slider „Vedere explodată”
    expect(screen.getByTestId('custom-3d-viewport').getAttribute('data-hide-fronts')).toBe('false');
    fireEvent.click(screen.getByTestId('custom-toggle-interior'));
    expect(screen.getByTestId('custom-3d-viewport').getAttribute('data-hide-fronts')).toBe('true');

    fireEvent.change(screen.getByTestId('custom-explode-slider'), { target: { value: '50' } });
    expect(screen.getByTestId('custom-3d-viewport').getAttribute('data-explode-pct')).toBe('50');

    // Redimensionare globală live la 2200 mm (fără blur necesar!)
    const widthInput = screen.getByTestId('custom-width');
    fireEvent.change(widthInput, { target: { value: '2200' } });
    expect(screen.getByTestId('custom-dimensions-overlay').textContent).toContain('2200 mm');

    // Adaugă o poliță nouă și verifică Undo / Redo local
    const beforeParts = Number(
      screen.getByTestId('custom-3d-viewport').getAttribute('data-part-count'),
    );
    fireEvent.click(screen.getByTestId('puzzle-add-horizontal'));
    expect(Number(screen.getByTestId('custom-3d-viewport').getAttribute('data-part-count'))).toBe(
      beforeParts + 1,
    );
    expect(screen.getByTestId('selected-part-inspector')).toBeTruthy();

    fireEvent.click(screen.getByTestId('custom-undo'));
    expect(Number(screen.getByTestId('custom-3d-viewport').getAttribute('data-part-count'))).toBe(
      beforeParts,
    );
    fireEvent.click(screen.getByTestId('custom-redo'));
    expect(Number(screen.getByTestId('custom-3d-viewport').getAttribute('data-part-count'))).toBe(
      beforeParts + 1,
    );

    // Schimbă materialul global pe fronturi (MDF) și pe placa selectată (Lemn masiv)
    fireEvent.click(screen.getByTestId('custom-tab-materials'));
    await screen.findByTestId('custom-panel-materials');
    fireEvent.click(screen.getByTestId('material-scope-global'));
    fireEvent.click(screen.getByTestId('custom-slot-front'));
    fireEvent.click(screen.getByTestId('mat-family-mdf'));
    fireEvent.click(screen.getByTestId('custom-mat-mat.furn.gloss-white'));

    // Override per placă individuală → Lemn masiv Stejar 26 mm
    fireEvent.click(screen.getByTestId('material-scope-part'));
    fireEvent.click(screen.getByTestId('mat-family-solid_wood'));
    fireEvent.click(screen.getByTestId('custom-mat-mat.furn.wood-natural'));

    // Verifică fișa de debitare, diagrama 2D Nesting SVG și export CSV
    fireEvent.click(screen.getByTestId('custom-tab-cutlist'));
    await screen.findByTestId('cutlist-table');
    expect(screen.getByTestId('nesting-svg')).toBeTruthy();
    expect(screen.getByTestId('cutlist-by-material').textContent).toContain('Lemn masiv Stejar');
    expect(screen.getByTestId('cutlist-area').textContent).toMatch(/m²/);
    expect(screen.getByTestId('cutlist-edge').textContent).toMatch(/ml/);

    fireEvent.click(screen.getByTestId('cutlist-export-csv'));
    expect(downloads).toHaveLength(1);
    expect(downloads[0]!.name).toMatch(/-debitare\.csv$/);
    expect(downloads[0]!.text).toContain('Lateral exterior');

    // Plasează în plan → revine în Plan 2D cu piesa selectată, customAssembly salvat, finisaje și buget sincronizat
    const beforeCount = Object.keys(session.getState().doc.objects).length;
    fireEvent.click(screen.getByTestId('custom-place-in-plan'));
    await screen.findByTestId('plan-editor');
    const doc = session.getState().doc;
    expect(doc.schemaVersion).toBe(CURRENT_VERSION);
    expect(Object.keys(doc.objects)).toHaveLength(beforeCount + 1);
    const added = Object.values(doc.objects).find((o) => o.catalogItemId === 'custom.wardrobe')!;
    expect(added.size.widthMm).toBe(2200);
    expect(added.customAssembly).toBeDefined();
    expect(added.customAssembly!.parts.length).toBe(beforeParts + 1);

    // Finisajele pe sloturi + override buget au fost salvate
    const slots = Object.values(doc.finishAssignments).filter(
      (a) => a.target.kind === 'objectSlot' && a.target.objectId === added.id,
    );
    expect(slots.length).toBeGreaterThanOrEqual(2);
    expect(doc.budget.overrides[`object:${added.id}`]?.unitPriceMinor).toBeGreaterThan(0);

    // Redeschide din Inspectorul obiectului → reîncarcă exact ansamblul salvat
    const openBtn = await screen.findByTestId('open-in-custom-configurator');
    fireEvent.click(openBtn);
    await waitFor(() => expect(screen.getByTestId('custom-furniture-studio')).toBeTruthy());
    expect(screen.getByTestId(`custom-piece-${added.id}`)).toBeTruthy();
    expect(Number(screen.getByTestId('custom-3d-viewport').getAttribute('data-part-count'))).toBe(
      beforeParts + 1,
    );
  });

  it('pornește de la zero (Corp liber), construiește placă cu placă și plasează în plan', async () => {
    const { session } = await openCustom();

    fireEvent.click(screen.getByTestId('custom-start-empty'));
    expect(Number(screen.getByTestId('custom-3d-viewport').getAttribute('data-part-count'))).toBe(
      0,
    );

    // Adaugă 2 verticale, 1 poliță, 1 blat și 1 sertar complet
    fireEvent.click(screen.getByTestId('puzzle-add-vertical'));
    fireEvent.click(screen.getByTestId('puzzle-add-vertical'));
    fireEvent.click(screen.getByTestId('puzzle-add-horizontal'));
    fireEvent.click(screen.getByTestId('puzzle-add-top'));
    fireEvent.click(screen.getByTestId('puzzle-add-drawer'));
    expect(Number(screen.getByTestId('custom-3d-viewport').getAttribute('data-part-count'))).toBe(
      5,
    );

    // Redimensionează placa selectată (sertar) cu stepper +10 mm
    const hBefore = Number((screen.getByTestId('part-height') as HTMLInputElement).value);
    fireEvent.click(screen.getByTestId('part-height-step-10'));
    expect(Number((screen.getByTestId('part-height') as HTMLInputElement).value)).toBe(
      hBefore + 10,
    );

    fireEvent.click(screen.getByTestId('custom-place-in-plan'));
    await screen.findByTestId('plan-editor');
    const added = Object.values(session.getState().doc.objects).find(
      (o) => o.catalogItemId === 'custom.assembly',
    )!;
    expect(added).toBeDefined();
    expect(added.customAssembly?.parts).toHaveLength(5);
  });
});
