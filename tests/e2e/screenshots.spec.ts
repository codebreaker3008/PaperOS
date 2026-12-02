import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// Captures real screens for visual review and for the landing page / README.
// Run: $env:PAPEROS_SHOTS='1'; npx playwright test tests/e2e/screenshots.spec.ts
test.skip(!process.env.PAPEROS_SHOTS, 'screenshots only on demand');
test.setTimeout(300_000);

const OUT = 'docs/screenshots';
mkdirSync(OUT, { recursive: true });
mkdirSync('public/screenshots', { recursive: true });

async function shot(page: Page, name: string, publish = false) {
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  if (publish) await page.screenshot({ path: `public/screenshots/${name.replace(/-1366.*$/, '')}.png` });
}

async function setTheme(page: Page, theme: 'dark' | 'light') {
  await page.evaluate((t) => {
    localStorage.setItem('paperos.theme', t);
    document.documentElement.dataset.theme = t;
  }, theme);
}

test('capture screens', async ({ page }) => {
  await page.goto('./');
  await setTheme(page, 'dark');
  await page.reload();
  await shot(page, 'landing-1366-dark');

  // Seed: scan the bug deck into the debugger.
  await page.goto('./#/app/scan');
  await page.getByRole('button', { name: /Starter deck — Pizza planner/ }).click();
  await expect(page.getByText('Loose cards · 10 instructions')).toBeVisible({ timeout: 45_000 });
  await shot(page, 'scan-1366-dark', true);
  await page.getByRole('button', { name: 'Save & edit' }).click();
  await page.waitForURL(/studio/);
  await expect(page.getByText('✓ Valid')).toBeVisible();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Run program' }).click();
  await expect(page.getByText(/Order 3 pizzas/)).toBeVisible();
  await page.locator('.react-flow__node').nth(3).click();
  await shot(page, 'studio-1366-dark', true);

  await page.goto('./#/app/scan');
  await page.getByRole('button', { name: /Deck with a mistake/ }).click();
  await expect(page.getByText(/is not defined/).first()).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Debug errors' }).click();
  await page.waitForURL(/debug/);
  await expect(page.getByText('The program cannot run yet')).toBeVisible();
  await shot(page, 'debugger-1366-dark', true);

  // Expense template run, data lab, history, print, forms, app.
  await page.goto('./#/app/library');
  await shot(page, 'library-1366-dark');
  await page.locator('li', { has: page.getByRole('heading', { name: 'Expense processor' }) }).getByRole('button', { name: 'Run' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Use sample (fictional)' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Run program' }).click();
  await page.waitForURL(/runs/);
  await expect(page.getByText('Spending by category').first()).toBeVisible();
  await shot(page, 'runs-1366-dark');

  await page.goto('./#/app/data');
  await page.getByRole('button', { name: /^expenses\.csv/ }).first().click();
  await page.getByLabel('Step to add').selectOption('GROUP_BY');
  await page.getByRole('button', { name: 'Add step' }).click();
  await page.getByLabel('Step to add').selectOption('CHART');
  await page.getByRole('button', { name: 'Add step' }).click();
  await shot(page, 'datalab-1366-dark', true);

  await page.goto('./#/app/apps');
  await page.getByRole('button', { name: 'New app from Quote generator' }).click();
  await page.waitForURL(/apps\//);
  await page.getByRole('button', { name: 'Calculate quote' }).click();
  await expect(page.getByRole('button', { name: 'Download quote' })).toBeVisible();
  await shot(page, 'app-1366-dark', true);

  await page.goto('./#/app/forms');
  await page.getByRole('tab', { name: 'Scan filled form' }).click();
  await page.getByRole('button', { name: /Sample: Filled survey form/ }).click();
  await expect(page.getByText(/fields read/)).toBeVisible({ timeout: 45_000 });
  await shot(page, 'forms-1366-dark', true);

  await page.goto('./#/app/programs');
  await shot(page, 'programs-1366-dark');
  await page.getByRole('link', { name: /^Scanned: Starter deck/ }).first().click();
  await page.waitForURL(/studio/);
  await page.getByRole('button', { name: 'Print cards or sheets' }).click();
  await expect(page.getByAltText(/Card page 1/)).toBeVisible();
  await shot(page, 'print-1366-dark', true);

  await page.goto('./#/app/scan');
  await page.getByRole('button', { name: /Same deck, rearranged/ }).click();
  await expect(page.getByText(/printed from/)).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Compare & update' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Update program' }).click();
  await page.waitForURL(/history/);
  await shot(page, 'history-1366-dark', true);

  await page.goto('./#/app');
  await shot(page, 'overview-1366-dark');
  await page.goto('./#/app/cards');
  await shot(page, 'cards-1366-dark');

  // Light theme
  await setTheme(page, 'light');
  for (const [route, name] of [['./', 'landing'], ['./#/app', 'overview'], ['./#/app/library', 'library'], ['./#/app/runs', 'runs'], ['./#/app/docs', 'docs']] as const) {
    await page.goto(route);
    await page.reload();
    await shot(page, `${name}-1366-light`);
  }
  // Other sizes
  await setTheme(page, 'dark');
  for (const [w, h] of [[1920, 1080], [1440, 900], [820, 1180], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('./');
    await shot(page, `landing-${w}`);
    await page.goto('./#/app/programs');
    await shot(page, `programs-${w}`);
    await page.getByRole('link', { name: /^Scanned: Starter deck/ }).first().click();
    await page.waitForURL(/studio/);
    await shot(page, `studio-${w}`);
    await page.goto('./#/app/scan');
    await shot(page, `scan-${w}`);
  }
});
