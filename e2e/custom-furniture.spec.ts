import { expect, test, type Page } from '@playwright/test';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text()))
      errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().endsWith('/favicon.ico'))
      errors.push(`http ${r.status()}: ${r.url()}`);
  });
  return errors;
}

async function createProject(page: Page, name: string): Promise<void> {
  await page.goto('./');
  await page
    .getByRole('button', { name: /^(\+ Proiect nou|Creează primul proiect)$/ })
    .first()
    .click();
  const dialog = page.getByRole('dialog', { name: 'Proiect nou' });
  await dialog.getByLabel('Numele proiectului').fill(name);
  await dialog.getByRole('button', { name: 'Creează' }).click();
  await expect(page.getByTestId('plan-editor')).toBeVisible();
}

test.describe('mobilă la comandă — constructor puzzle liber (build static)', () => {
  test('construiește o piesă din plăci cu 3 materiale diferite (PAL + MDF + Lemn masiv), inspectează croierea 2D și o plasează în plan + buget', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await createProject(page, 'Atelier Puzzle');
    await page.getByTestId('room-form-submit').click();

    // Deschide studioul Mobilă la comandă
    await page.getByTestId('mode-custom').click();
    await expect(page.getByTestId('custom-furniture-studio')).toBeVisible();

    // Pornește de la zero (Corp liber)
    await page.getByTestId('custom-start-empty').click();
    await expect(page.getByTestId('custom-3d-viewport')).toHaveAttribute('data-part-count', '0');

    // Setează dimensiunile globale (Parametric Resize)
    await page.getByTestId('custom-width').fill('1400');
    await page.getByTestId('custom-height').fill('900');
    await page.getByTestId('custom-depth').fill('550');

    // 1. Adaugă 2 laterale (PAL Stejar Sonoma — implicit carcasă)
    await page.getByTestId('puzzle-add-vertical').click();
    await page.getByTestId('puzzle-add-vertical').click();
    // Mută al doilea lateral la marginea dreaptă (1400 - 18 = 1382)
    await page.getByTestId('part-pos-x').fill('1382');

    // 2. Adaugă o poliță (PAL)
    await page.getByTestId('puzzle-add-horizontal').click();

    // 3. Adaugă blat superior → schimbă materialul plăcii la Lemn masiv Stejar (26 mm)
    await page.getByTestId('puzzle-add-top').click();
    await page.getByTestId('custom-tab-materials').click();
    await page.getByTestId('material-scope-part').click();
    await page.getByTestId('mat-family-solid_wood').click();
    await page.getByTestId('custom-mat-mat.furn.wood-natural').click();

    // 4. Adaugă un sertar complet → schimbă materialul frontului la MDF Lucios Alb
    await page.getByTestId('puzzle-add-drawer').click();
    await page.getByTestId('custom-tab-materials').click();
    await page.getByTestId('material-scope-part').click();
    await page.getByTestId('mat-family-mdf').click();
    await page.getByTestId('custom-mat-mat.furn.gloss-white').click();

    // Verifică numărul de piese și vederea explodată
    await expect(page.getByTestId('custom-3d-viewport')).toHaveAttribute('data-part-count', '5');
    await page.getByTestId('custom-explode-slider').fill('40');
    await expect(page.getByTestId('custom-3d-viewport')).toHaveAttribute('data-explode-pct', '40');

    // Verifică tab-ul Debitare & Cost: toate cele 3 materiale reale + diagrama 2D Nesting SVG
    await page.getByTestId('custom-tab-cutlist').click();
    await expect(page.getByTestId('nesting-svg')).toBeVisible();
    const matSummary = page.getByTestId('cutlist-by-material');
    await expect(matSummary).toContainText('PAL Stejar Sonoma');
    await expect(matSummary).toContainText('MDF Lucios / Acrilic Alb');
    await expect(matSummary).toContainText('Lemn masiv Stejar');

    // Plasează piesa în Plan 2D
    await page.getByTestId('custom-place-in-plan').click();
    await expect(page.getByTestId('plan-editor')).toBeVisible();
    await expect(page.locator('g[data-testid^="object-"]')).toHaveCount(1);

    // Verifică sincronizarea în Buget
    await page.getByTestId('mode-budget').click();
    await expect(page.getByTestId('budget-panel')).toBeVisible();
    await expect(page.getByTestId('budget-panel')).toContainText('Corp liber');

    expect(errors).toEqual([]);
  });
});
