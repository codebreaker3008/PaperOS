import { test, expect, type Page } from '@playwright/test';

// End-to-end journeys against the production build (npm run build first).

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(`${e.message}\n${e.stack ?? ''}`);
    if (process.env.PAPEROS_E2E_VERBOSE) console.log('PAGEERROR', e.message, e.stack);
  });
  page.on('console', (m) => {
    if (process.env.PAPEROS_E2E_VERBOSE && (m.type() === 'error' || m.type() === 'warning')) console.log('CONSOLE', m.type(), m.text().slice(0, 2500));
    if (m.type() === 'error' && !/favicon|service worker/i.test(m.text())) errors.push(m.text().slice(0, 1500));
  });
  return errors;
}

test('landing explains the product and computes a live demo output', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('./');
  await expect(page.getByRole('heading', { name: /Software doesn’t have to live on a screen/ })).toBeVisible();
  await expect(page.getByText('Order 3 pizzas')).toBeVisible();
  expect(errors).toEqual([]);
});

test('template → run → output, recorded in run history', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('./#/app/library');
  const card = page.locator('li', { has: page.getByRole('heading', { name: 'Expense processor' }) });
  await card.getByRole('button', { name: 'Run' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('✓ Valid')).toBeVisible();
  await dialog.getByRole('button', { name: 'Use sample (fictional)' }).click();
  await expect(dialog.getByText(/29 rows/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Run program' }).click();
  await page.waitForURL(/#\/app\/runs/);
  await expect(page.getByText('Spending by category').first()).toBeVisible();
  await expect(page.getByText('✓ Completed').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('scan a sample photo → reconstruct → save → studio shows valid program', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('./#/app/scan');
  await page.getByRole('button', { name: /Starter deck — Pizza planner/ }).click();
  await expect(page.getByText('Loose cards · 10 instructions')).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText('The reconstructed program is valid.')).toBeVisible();
  await page.getByRole('button', { name: 'Save & edit' }).click();
  await page.waitForURL(/#\/app\/studio\//);
  await expect(page.getByText('✓ Valid')).toBeVisible();
  // Run it from the studio.
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('How many people?').fill('20');
  await dialog.getByRole('button', { name: 'Run program' }).click();
  await expect(page.getByText(/Order 8 large pizzas/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('physical debugging: a mistaken card is mapped to the photo and fixed', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('./#/app/scan');
  await page.getByRole('button', { name: /Deck with a mistake/ }).click();
  await expect(page.getByText(/uses “pizza”, which is not defined/).first()).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Debug errors' }).click();
  await page.waitForURL(/#\/app\/debug\//);
  await expect(page.getByText('The program cannot run yet')).toBeVisible();
  await expect(page.getByAltText('Photo the program was compiled from')).toBeVisible();
  await page.getByRole('button', { name: 'Replace “pizza” with “pizzas”' }).click();
  await expect(page.getByText('Run with breakpoints')).toBeVisible();
  await page.getByRole('button', { name: 'Step (one instruction)' }).click();
  await expect(page.getByRole('tab', { name: 'Trace (1)' })).toBeVisible();
  await page.getByRole('button', { name: 'Step (one instruction)' }).click();
  await expect(page.getByRole('rowheader', { name: 'people' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('digital edit then print as cards and package', async ({ page }) => {
  await page.goto('./#/app/library');
  const card = page.locator('li', { has: page.getByRole('heading', { name: 'Pizza planner (starter deck)' }) });
  await card.getByRole('button', { name: 'Customize' }).click();
  await page.waitForURL(/#\/app\/studio\//);
  await page.getByRole('tab', { name: /List/ }).click();
  await page.getByRole('button', { name: /^Card \d+ PARAMETER/ }).click();
  await page.getByLabel(/^Value/).fill('4');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Print cards or sheets' }).click();
  await expect(page.getByAltText(/Card page 1/)).toBeVisible();
  await page.getByRole('tab', { name: 'Package' }).click();
  await expect(page.getByAltText(/Sheet 1 of 1/)).toBeVisible();
});

test('program sheet sample reconstructs with verified checksum', async ({ page }) => {
  await page.goto('./#/app/scan');
  await page.getByRole('button', { name: /Program sheet — Expense processor/ }).click();
  await expect(page.getByText(/checksum verified/)).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText('Program sheet · 17 instructions')).toBeVisible();
});

test('rescanning a rearranged deck shows a version comparison', async ({ page }) => {
  await page.goto('./#/app/scan');
  await page.getByRole('button', { name: /Starter deck — Pizza planner/ }).click();
  await expect(page.getByText('Loose cards · 10 instructions')).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Save & edit' }).click();
  await page.waitForURL(/#\/app\/studio\//);
  await expect(page.getByLabel('Program name')).toBeVisible();
  await page.getByRole('link', { name: 'Scan & Compile' }).click();
  await page.getByRole('button', { name: /Same deck, rearranged/ }).click();
  await expect(page.getByText(/printed from “Scanned: Starter deck/)).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Compare & update' }).click();
  const d = page.getByRole('dialog');
  // Two DISPLAY cards swapped: by stable ids, both left their place (minimal LCS edit = 2 moves).
  await expect(d.getByText('↕ 2 moved')).toBeVisible();
  await expect(d.getByText('~ 1 changed')).toBeVisible();
  await d.getByRole('button', { name: 'Update program' }).click();
  await page.waitForURL(/#\/app\/history\//);
  await expect(page.getByText('Before applying a scan').first()).toBeVisible();
});

test('PaperApp: quote generator computes from form fields', async ({ page }) => {
  await page.goto('./#/app/apps');
  await page.getByRole('button', { name: 'New app from Quote generator' }).click();
  await page.waitForURL(/#\/app\/apps\//);
  await page.getByLabel('Estimated hours').fill('10');
  await page.getByLabel('Service tier').selectOption('rush');
  await page.getByLabel('Include 30-day support (+10%)').check();
  await page.getByRole('button', { name: 'Calculate quote' }).click();
  await expect(page.getByText('1168.20').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download quote' })).toBeVisible();
});

test('PaperForms: sample filled survey is read and verified', async ({ page }) => {
  await page.goto('./#/app/forms');
  await page.getByRole('tab', { name: 'Scan filled form' }).click();
  await page.getByRole('button', { name: /Sample: Filled survey form/ }).click();
  await expect(page.getByText(/fields read/)).toBeVisible({ timeout: 45_000 });
  await expect(page.getByLabel('Overall satisfaction *')).toHaveValue('Excellent');
  await page.getByLabel('Comment (optional)').fill('Great visit');
  await page.getByRole('button', { name: 'Save verified submission' }).click();
  await expect(page.getByText('Great visit')).toBeVisible();
});

test('data lab pipeline runs on real data', async ({ page }) => {
  await page.goto('./#/app/data');
  await page.getByRole('button', { name: /^expenses\.csv/ }).click();
  await expect(page.getByText(/29 rows · 4 columns/)).toBeVisible();
  await page.getByLabel('Step to add').selectOption('GROUP_BY');
  await page.getByRole('button', { name: 'Add step' }).click();
  await expect(page.getByText('✓ Valid')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Groceries' }).first()).toBeVisible();
});

test('version history and offline-capable reload keep programs', async ({ page }) => {
  await page.goto('./#/app/programs');
  await page.getByRole('button', { name: 'New program' }).first().click();
  await page.waitForURL(/#\/app\/studio\//);
  await page.getByLabel('Program name').fill('Persistence check');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Program name')).toHaveValue('Persistence check');
});
