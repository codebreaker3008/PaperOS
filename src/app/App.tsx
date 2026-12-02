import { lazy, Suspense } from 'react';
import { HashRouter, Route, Routes, Navigate } from 'react-router-dom';
import { Shell } from './Shell';

// Route-based code splitting: heavy editors, charts and the camera load only when needed.
const Landing = lazy(() => import('@/features/landing/Landing'));
const Overview = lazy(() => import('@/features/dashboard/Overview'));
const Programs = lazy(() => import('@/features/programs/Programs'));
const StudioEntry = lazy(() => import('@/features/workflow-studio/StudioEntry'));
const Studio = lazy(() => import('@/features/workflow-studio/Studio'));
const Scan = lazy(() => import('@/features/scanner/Scan'));
const CardStudio = lazy(() => import('@/features/card-studio/CardStudio'));
const Forms = lazy(() => import('@/features/paper-forms/Forms'));
const Apps = lazy(() => import('@/features/paper-apps/Apps'));
const AppRunner = lazy(() => import('@/features/paper-apps/AppRunner'));
const Print = lazy(() => import('@/features/print-studio/Print'));
const DataLab = lazy(() => import('@/features/data-lab/DataLab'));
const Debugger = lazy(() => import('@/features/debugger/Debugger'));
const Runs = lazy(() => import('@/features/run-history/Runs'));
const History = lazy(() => import('@/features/version-history/History'));
const LibraryPage = lazy(() => import('@/features/template-library/Library'));
const Docs = lazy(() => import('@/features/docs/Docs'));
const SettingsPage = lazy(() => import('@/features/settings/Settings'));
const GettingStarted = lazy(() => import('@/features/onboarding/GettingStarted'));
const Pick = lazy(() => import('@/features/programs/PickProgram'));

export function App() {
  return (
    <HashRouter>
      <Suspense fallback={<div className="p-6 text-muted">Loading…</div>}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/app" element={<Shell />}>
            <Route index element={<Overview />} />
            <Route path="programs" element={<Programs />} />
            <Route path="studio" element={<StudioEntry />} />
            <Route path="studio/:id" element={<Studio />} />
            <Route path="scan" element={<Scan />} />
            <Route path="cards" element={<CardStudio />} />
            <Route path="forms" element={<Forms />} />
            <Route path="apps" element={<Apps />} />
            <Route path="apps/:id" element={<AppRunner />} />
            <Route path="print" element={<Print />} />
            <Route path="print/:id" element={<Print />} />
            <Route path="data" element={<DataLab />} />
            <Route path="debug" element={<Pick target="debug" title="Debugger" description="Choose a program to debug. Breakpoints, stepping and variable inspection run on this device." />} />
            <Route path="debug/:id" element={<Debugger />} />
            <Route path="runs" element={<Runs />} />
            <Route path="history" element={<Pick target="history" title="Version history" description="Choose a program to see its revisions, compare versions and restore earlier ones." />} />
            <Route path="history/:id" element={<History />} />
            <Route path="library" element={<LibraryPage />} />
            <Route path="docs" element={<Docs />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="start" element={<GettingStarted />} />
            <Route path="*" element={<Navigate to="/app" replace />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </HashRouter>
  );
}
