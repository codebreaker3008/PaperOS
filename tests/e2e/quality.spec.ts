import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// Layout, interaction and accessibility checks added after the pre-submission audit.

async function seedScannedProgram(page: Page) {
  await page.goto('./#/app/scan');
  await page.getByRole('button', { name: /Starter deck — Pizza planner/ }).click();
  await expect(page.getByText('Loose cards · 10 instructions')).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Save & edit' }).click();
  await page.waitForURL(/#\/app\/studio\//);
  await expect(page.getByLabel('Program name')).toBeVisible();
}

test('Source view: Apply changes is clickable with the mouse and Ctrl+Enter does not open Run', async ({ page }) => {
  await seedScannedProgram(page);
  await page.getByRole('tab', { name: /Source/ }).click();
  const editor = page.getByLabel('PaperCode source');
  const text = await editor.inputValue();
  await editor.fill(text.replace('value="3"', 'value="4"'));
  const apply = page.getByRole('button', { name: 'Apply changes' });
  await apply.click(); // real pointer click; Playwright fails if another element intercepts it
  await expect(apply).toBeDisabled(); // applied → no pending edits
  await expect(page.getByText('✓ Valid')).toBeVisible();
  await expect(editor).toHaveValue(/PARAMETER name=slicesEach value="4"/);

  // Keyboard path: applies, and must not also open the Run dialog.
  await editor.fill((await editor.inputValue()).replace('value="4"', 'value="5"'));
  await editor.press('Control+Enter');
  await expect(editor).toHaveValue(/value="5"/);
  await expect(apply).toBeDisabled();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

for (const vp of [
  { width: 390, height: 844 },
  { width: 820, height: 1180 },
]) test.describe(`viewport ${vp.width}×${vp.height}`, () => {
  test.use({ viewport: vp });

  test('no horizontal overflow and the header does not overlap the page heading', async ({ page }) => {
    await seedScannedProgram(page); // gives long titles like "Scanned: Starter deck — Pizza planner"
    for (const route of ['./', './#/app', './#/app/programs', './#/app/scan', './#/app/studio', './#/app/forms', './#/app/runs', './#/app/library']) {
      await page.goto(route);
      await page.waitForTimeout(400);
      const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: window.innerWidth }));
      expect(sw, `horizontal overflow on ${route}`).toBeLessThanOrEqual(cw);
      // Content clipped by an overflow:hidden container is also overflow (it would be unreachable).
      const clipped = await page.evaluate(() => {
        const vw = window.innerWidth;
        return Array.from(document.querySelectorAll('main button, main a, main h1, main h2'))
          .filter((e) => {
            const r = e.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.right > vw + 1 && getComputedStyle(e).visibility !== 'hidden';
          })
          .map((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 40));
      });
      expect(clipped, `controls past the right edge on ${route}`).toEqual([]);
      const mainOverflow = await page.evaluate(() => {
        const m = document.querySelector('main');
        return m ? m.scrollWidth - m.clientWidth : 0;
      });
      expect(mainOverflow, `main scrolls sideways on ${route}`).toBeLessThanOrEqual(1);
    }
    await page.goto('./#/app');
    const h1 = await page.getByRole('heading', { level: 1, name: 'Overview' }).boundingBox();
    if (vp.width < 768) {
      const header = await page.locator('header').first().boundingBox();
      expect(header && h1 && h1.y >= header.y + header.height).toBeTruthy();
    } else {
      const nav = await page.getByRole('navigation', { name: 'Main' }).boundingBox();
      expect(nav && h1 && h1.x >= nav.x + nav.width).toBeTruthy();
    }
  });

  test('stacked scan and debugger panels do not overlap', async ({ page }) => {
    await page.goto('./#/app/scan');
    const lastSample = await page.getByRole('button', { name: /Program sheet — Expense processor/ }).boundingBox();
    const review = await page.getByRole('complementary', { name: 'Recognition review' }).boundingBox();
    expect(lastSample && review).toBeTruthy();
    if (vp.width < 1024) expect(lastSample!.y + lastSample!.height).toBeLessThanOrEqual(review!.y + 1);
    else expect(lastSample!.x + lastSample!.width).toBeLessThanOrEqual(review!.x + 1);
  });

  test('navigation opens, navigates and closes', async ({ page }) => {
    test.skip(vp.width >= 768, 'drawer is mobile only');
    await page.goto('./#/app');
    await page.getByRole('button', { name: 'Open navigation' }).click();
    const drawer = page.getByRole('dialog', { name: 'Navigation' });
    await expect(drawer).toBeVisible();
    await drawer.getByRole('link', { name: /Scan & Compile/ }).click();
    await page.waitForURL(/#\/app\/scan/);
    await expect(drawer).toHaveCount(0);
  });
});

test('accessibility: no serious or critical axe violations on key screens', async ({ page }) => {
  await seedScannedProgram(page);
  const id = page.url().split('/').pop();
  const results: string[] = [];
  for (const route of ['./', './#/app', './#/app/scan', `./#/app/debug/${id}`, './#/app/forms', `./#/app/studio/${id}`]) {
    for (const theme of ['dark', 'light'] as const) {
      await page.goto(route);
      await page.evaluate((t) => {
        localStorage.setItem('paperos.theme', t);
        document.documentElement.dataset.theme = t;
      }, theme);
      await page.waitForTimeout(500);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('.react-flow__minimap').analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical'))
        results.push(`${route} [${theme}] ${v.id}: ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    }
  }
  expect(results, results.join('\n')).toEqual([]);
});
