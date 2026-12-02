# Deployment

PaperOS builds to static files (`dist/`). Any static host works; no environment variables
or secrets are needed. Routes use `#/…`, so direct links and refresh work without server
rewrites. Asset paths are relative (`base: './'`), so it also works from a sub-path.

**Status: nothing has been deployed by the agent.** The steps below are prepared.

## Build locally (Windows PowerShell, macOS, Linux)
```powershell
npm install --legacy-peer-deps
npm run build
npx vite preview --port 4173     # open http://localhost:4173
```
Camera access requires https or `localhost`. Photo upload works everywhere.

## GitHub Pages (prepared workflow)
`.github/workflows/deploy.yml` builds and publishes on every push to `main`.
1. Push the repository to GitHub and make it public.
2. Repository → Settings → Pages → Source: **GitHub Actions**.
3. Push to `main`; the site appears at `https://<user>.github.io/PaperOS/`.

## Netlify / Vercel / Cloudflare Pages
Build command `npm install --legacy-peer-deps && npm run build`, output directory `dist`.

## After deploying, check
- The landing page shows "Order 3 pizzas" (computed live).
- Scan & Compile → sample image decodes (confirms WASM and workers load under the CSP).
- Reload on `#/app/programs` keeps your programs (IndexedDB).
- Offline: load the app once, then DevTools → Network → Offline (or airplane mode) and
  reload — the app shell, decoder and templates come from the service worker cache. Sample
  photos are cached after first use.
