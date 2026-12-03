# Deployment

PaperOS builds to static files (`dist/`). Any static host works; no environment variables
or secrets are needed. Routes use `#/…`, so direct links and refresh work without server
rewrites. Asset paths are relative (`base: './'`), so it also works from a sub-path.

**Live deployment (set up by the project owner): https://paperos-six.vercel.app/**

Checked on 2026-12-03: the URL returns HTTP 200 and serves the sample images. It was still
serving the build from before the pre-submission fixes (its bundle did not contain the new
"Paper loop" navigation). Redeploy after pushing so judges get the fixed build — see
"Vercel" below. The agent did not deploy anything itself.

## Vercel (current host)
- Framework preset: **Vite** (or "Other").
- Install command: `npm install --legacy-peer-deps`
- Build command: `npm run build` · Output directory: `dist`
- No environment variables are needed. Hash routes mean no rewrites are required.
- Pushing to the connected branch redeploys. After it finishes, check the bullet list at
  the end of this page on the live URL.

## Build locally (Windows PowerShell, macOS, Linux)
```powershell
npm install --legacy-peer-deps
npm run build
npx vite preview --port 4173     # open http://localhost:4173
```
Camera access requires https or `localhost`. Photo upload works everywhere.

## Continuous integration
`.github/workflows/deploy.yml` (named "CI") runs the registry check, typecheck, lint,
unit/integration/property tests and the build on every push and pull request. It does not
deploy; Vercel does that. To host on GitHub Pages instead, add an
`actions/upload-pages-artifact` + `actions/deploy-pages` job and enable Pages → Source:
GitHub Actions.

## Netlify / Cloudflare Pages
Build command `npm install --legacy-peer-deps && npm run build`, output directory `dist`.

## After deploying, check
- The landing page shows "Order 3 pizzas" (computed live).
- Scan & Compile → sample image decodes (confirms WASM and workers load under the CSP).
- Reload on `#/app/programs` keeps your programs (IndexedDB).
- Offline: load the app once, then DevTools → Network → Offline (or airplane mode) and
  reload — the app shell, decoder and templates come from the service worker cache. Sample
  photos are cached after first use.
