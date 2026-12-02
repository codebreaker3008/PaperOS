import base from './playwright.config';
import { defineConfig } from '@playwright/test';

/** Runs the journeys against the Vite dev server (React development warnings visible). */
export default defineConfig({
  ...base,
  use: { ...base.use, baseURL: 'http://localhost:5173/' },
  webServer: { command: 'npx vite --port 5173 --strictPort', url: 'http://localhost:5173/', reuseExistingServer: true, timeout: 90_000 },
});
