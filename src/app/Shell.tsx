import { Suspense, useEffect } from 'react';
import { NavLink, Outlet, useLocation, Link } from 'react-router-dom';
import {
  LayoutDashboard, FolderOpen, Workflow, ScanLine, CreditCard, ClipboardList, AppWindow, Printer, Table2, Bug, History, GitCompare, Library, BookOpen, Settings, PanelLeftClose, PanelLeftOpen, Sun, Moon, X, CircleCheck, CircleAlert, Info, TriangleAlert, Rocket,
} from 'lucide-react';
import { useSettings, useToasts } from '@/stores/ui';
import { cx, IconButton } from '@/components/ui';
import { ensureBuiltinForms } from '@/db/repo';
import { ErrorBoundary } from '@/components/ErrorBoundary';

const NAV: Array<{ group: string; items: Array<{ to: string; label: string; icon: typeof LayoutDashboard; end?: boolean }> }> = [
  {
    group: 'Workspace',
    items: [
      { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/app/programs', label: 'My programs', icon: FolderOpen },
      { to: '/app/studio', label: 'Workflow Studio', icon: Workflow },
      { to: '/app/scan', label: 'Scan & Compile', icon: ScanLine },
    ],
  },
  {
    group: 'Create',
    items: [
      { to: '/app/cards', label: 'Card Studio', icon: CreditCard },
      { to: '/app/forms', label: 'PaperForms', icon: ClipboardList },
      { to: '/app/apps', label: 'PaperApps', icon: AppWindow },
      { to: '/app/print', label: 'Print Studio', icon: Printer },
    ],
  },
  {
    group: 'Operate',
    items: [
      { to: '/app/data', label: 'Data Lab', icon: Table2 },
      { to: '/app/debug', label: 'Debugger', icon: Bug },
      { to: '/app/runs', label: 'Run history', icon: History },
      { to: '/app/history', label: 'Version history', icon: GitCompare },
    ],
  },
  {
    group: 'Resources',
    items: [
      { to: '/app/library', label: 'Template library', icon: Library },
      { to: '/app/start', label: 'Getting started', icon: Rocket },
      { to: '/app/docs', label: 'Documentation', icon: BookOpen },
      { to: '/app/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <svg viewBox="0 0 32 32" className="size-6 shrink-0" aria-hidden>
        <path d="M9 4h17a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9z" fill="var(--parchment)" />
        <g fill="var(--parchment-ink)">
          <rect x="9" y="11" width="2.2" height="5" rx=".6" />
          <rect x="14" y="15" width="2.2" height="5" rx=".6" />
          <rect x="19" y="11" width="2.2" height="5" rx=".6" />
        </g>
        <rect x="8" y="22" width="11" height="2" rx="1" fill="var(--accent)" />
      </svg>
      {!compact && <span className="font-display text-[15px] font-bold tracking-tight">PaperOS</span>}
    </span>
  );
}

function Toasts() {
  const { toasts, dismiss } = useToasts();
  return (
    <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">
      {toasts.map((t) => {
        const Icon = t.level === 'success' ? CircleCheck : t.level === 'error' ? CircleAlert : t.level === 'warning' ? TriangleAlert : Info;
        const tone = t.level === 'success' ? 'text-exec' : t.level === 'error' ? 'text-error' : t.level === 'warning' ? 'text-warn' : 'text-info';
        return (
          <div key={t.id} role={t.level === 'error' ? 'alert' : 'status'} className="po-fade-in pointer-events-auto flex items-start gap-2 rounded-md border border-line bg-surface-2 p-3 shadow-[var(--shadow)]">
            <Icon className={cx('mt-0.5 size-4 shrink-0', tone)} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium">{t.title}</p>
              {t.body && <p className="text-[12.5px] text-muted">{t.body}</p>}
            </div>
            <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="text-faint hover:text-text">
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function ThemeToggle() {
  const { theme, setTheme } = useSettings();
  return (
    <IconButton label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
      {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </IconButton>
  );
}

export function Shell() {
  const { sidebarCollapsed, toggleSidebar } = useSettings();
  const loc = useLocation();
  const fullBleed = /^\/app\/(studio|scan|debug)/.test(loc.pathname);
  useEffect(() => {
    ensureBuiltinForms().catch(() => undefined);
  }, []);
  useEffect(() => {
    const label = NAV.flatMap((g) => g.items).find((i) => (i.end ? loc.pathname === i.to : loc.pathname.startsWith(i.to)))?.label;
    document.title = label ? `${label} · PaperOS` : 'PaperOS';
  }, [loc.pathname]);
  return (
    <div className="flex h-full">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-accent focus:px-3 focus:py-1 focus:text-accent-ink">
        Skip to content
      </a>
      <nav aria-label="Main" className={cx('flex shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-150', sidebarCollapsed ? 'w-[52px]' : 'w-[212px]', 'max-md:w-[52px]')}>
        <div className="flex h-11 items-center justify-between border-b border-line px-3">
          <Link to="/" aria-label="PaperOS home">
            <Logo compact={sidebarCollapsed} />
          </Link>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto py-2">
          {NAV.map((g) => (
            <div key={g.group} className="mb-2">
              {!sidebarCollapsed && <p className="px-3 pt-1 pb-1 text-[10.5px] font-semibold tracking-wider text-faint uppercase max-md:hidden">{g.group}</p>}
              <ul>
                {g.items.map((it) => (
                  <li key={it.to}>
                    <NavLink
                      to={it.to}
                      end={it.end}
                      title={sidebarCollapsed ? it.label : undefined}
                      className={({ isActive }) =>
                        cx('mx-1.5 flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px]', isActive ? 'bg-surface-3 font-medium text-text' : 'text-muted hover:bg-surface-2 hover:text-text')
                      }
                    >
                      <it.icon className="size-4 shrink-0" aria-hidden />
                      <span className={cx('truncate', sidebarCollapsed && 'sr-only', 'max-md:sr-only')}>{it.label}</span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-line p-1.5 max-md:flex-col">
          <IconButton label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={toggleSidebar} className="max-md:hidden">
            {sidebarCollapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </IconButton>
          <ThemeToggle />
        </div>
      </nav>
      <main id="main" tabIndex={-1} className={cx('min-w-0 flex-1', fullBleed ? 'overflow-hidden' : 'overflow-y-auto')}>
        <Suspense fallback={<div className="p-6 text-muted">Loading…</div>}>
          <ErrorBoundary resetKey={loc.pathname}>
            {fullBleed ? (
              <Outlet />
            ) : (
              <div className="mx-auto max-w-[1280px] px-5 py-5">
                <Outlet />
              </div>
            )}
          </ErrorBoundary>
        </Suspense>
      </main>
      <Toasts />
    </div>
  );
}
