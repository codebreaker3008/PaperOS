import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, Link } from 'react-router-dom';
import {
  LayoutDashboard, FolderOpen, Workflow, ScanLine, CreditCard, ClipboardList, AppWindow, Printer, Table2, Bug, History, GitCompare, Library, BookOpen, Settings, PanelLeftClose, PanelLeftOpen, Sun, Moon, X, CircleCheck, CircleAlert, Info, TriangleAlert, Rocket, ChevronDown, Menu,
} from 'lucide-react';
import { useSettings, useToasts } from '@/stores/ui';
import { cx, IconButton } from '@/components/ui';
import { ensureBuiltinForms } from '@/db/repo';
import { ErrorBoundary } from '@/components/ErrorBoundary';

type NavItem = { to: string; label: string; icon: typeof LayoutDashboard; end?: boolean; step?: number };
type NavGroup = { id: string; group: string; hint?: string; collapsible: boolean; items: NavItem[] };

/** The flagship physical loop comes first; everything else is one click away in quieter groups. */
const NAV: NavGroup[] = [
  {
    id: 'loop',
    group: 'Paper loop',
    hint: 'Print → scan → debug → run',
    collapsible: false,
    items: [
      { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/app/print', label: 'Print Studio', icon: Printer, step: 1 },
      { to: '/app/scan', label: 'Scan & Compile', icon: ScanLine, step: 2 },
      { to: '/app/debug', label: 'Debugger', icon: Bug, step: 3 },
      { to: '/app/studio', label: 'Workflow Studio', icon: Workflow, step: 4 },
      { to: '/app/forms', label: 'PaperForms', icon: ClipboardList },
    ],
  },
  {
    id: 'tools',
    group: 'More tools',
    collapsible: true,
    items: [
      { to: '/app/programs', label: 'My programs', icon: FolderOpen },
      { to: '/app/cards', label: 'Card Studio', icon: CreditCard },
      { to: '/app/apps', label: 'PaperApps', icon: AppWindow },
      { to: '/app/data', label: 'Data Lab', icon: Table2 },
      { to: '/app/runs', label: 'Run history', icon: History },
      { to: '/app/history', label: 'Version history', icon: GitCompare },
    ],
  },
  {
    id: 'help',
    group: 'Help & resources',
    collapsible: true,
    items: [
      { to: '/app/library', label: 'Template library', icon: Library },
      { to: '/app/start', label: 'Getting started', icon: Rocket },
      { to: '/app/docs', label: 'Documentation', icon: BookOpen },
      { to: '/app/settings', label: 'Settings', icon: Settings },
    ],
  },
];

const ALL_ITEMS = NAV.flatMap((g) => g.items);
const isActiveItem = (it: NavItem, path: string) => (it.end ? path === it.to : path === it.to || path.startsWith(it.to + '/'));

function useOpenGroups() {
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('paperos.navGroups') ?? '{}');
    } catch {
      return {};
    }
  });
  const toggle = (id: string) =>
    setOpen((o) => {
      const n = { ...o, [id]: !o[id] };
      try {
        localStorage.setItem('paperos.navGroups', JSON.stringify(n));
      } catch {
        /* storage unavailable */
      }
      return n;
    });
  return { open, toggle };
}

function NavList({ compact, onNavigate }: { compact: boolean; onNavigate?: () => void }) {
  const loc = useLocation();
  const { open, toggle } = useOpenGroups();
  return (
    <>
      {NAV.map((g) => {
        const containsActive = g.items.some((it) => isActiveItem(it, loc.pathname));
        const expanded = !g.collapsible || compact || open[g.id] || containsActive;
        const listId = `nav-${g.id}`;
        return (
          <div key={g.id} className={cx('mb-2', g.id === 'loop' && !compact && 'pb-1')}>
            {!compact &&
              (g.collapsible ? (
                <button type="button" aria-expanded={expanded} aria-controls={listId} onClick={() => toggle(g.id)} disabled={containsActive} className="flex w-full items-center justify-between px-3 pt-1 pb-1 text-[10.5px] font-semibold tracking-wider text-faint uppercase hover:text-muted disabled:cursor-default">
                  {g.group}
                  <ChevronDown className={cx('size-3.5 transition-transform', expanded ? '' : '-rotate-90')} aria-hidden />
                </button>
              ) : (
                <div className="px-3 pt-1 pb-1.5">
                  <p className="text-[10.5px] font-semibold tracking-wider text-accent uppercase">{g.group}</p>
                  {g.hint && <p className="text-[11px] text-faint">{g.hint}</p>}
                </div>
              ))}
            {expanded && (
              <ul id={listId}>
                {g.items.map((it) => (
                  <li key={it.to}>
                    <NavLink
                      to={it.to}
                      end={it.end}
                      onClick={onNavigate}
                      title={compact ? it.label : undefined}
                      className={({ isActive }) =>
                        cx('mx-1.5 flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px]', isActive ? 'bg-surface-3 font-medium text-text' : g.id === 'loop' ? 'text-text/85 hover:bg-surface-2 hover:text-text' : 'text-muted hover:bg-surface-2 hover:text-text')
                      }
                    >
                      <it.icon className="size-4 shrink-0" aria-hidden />
                      <span className={cx('min-w-0 flex-1 truncate', compact && 'sr-only')}>{it.label}</span>
                      {it.step && !compact && <span className="font-mono text-[10.5px] text-faint" aria-label={`step ${it.step}`}>{it.step}</span>}
                    </NavLink>
                  </li>
                ))}
              </ul>
            )}
            {compact && g.id !== 'help' && <div className="mx-3 mt-2 border-t border-line" aria-hidden />}
          </div>
        );
      })}
    </>
  );
}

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
  const [drawer, setDrawer] = useState(false);
  const fullBleed = /^\/app\/(studio|scan|debug)/.test(loc.pathname);
  useEffect(() => {
    ensureBuiltinForms().catch(() => undefined);
  }, []);
  useEffect(() => {
    const label = ALL_ITEMS.find((i) => isActiveItem(i, loc.pathname))?.label;
    document.title = label ? `${label} · PaperOS` : 'PaperOS';
    setDrawer(false);
  }, [loc.pathname]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);
  const current = ALL_ITEMS.find((i) => isActiveItem(i, loc.pathname))?.label ?? 'PaperOS';
  return (
    <div className="flex h-full max-md:flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-accent focus:px-3 focus:py-1 focus:text-accent-ink">
        Skip to content
      </a>

      {/* Mobile top bar */}
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-line bg-surface px-2 md:hidden">
        <IconButton label="Open navigation" aria-expanded={drawer} aria-controls="mobile-nav" onClick={() => setDrawer(true)}>
          <Menu className="size-5" />
        </IconButton>
        <Link to="/" aria-label="PaperOS home" className="shrink-0">
          <Logo />
        </Link>
        <span className="min-w-0 flex-1 truncate text-right text-[12.5px] text-muted">{current}</span>
        <ThemeToggle />
      </header>
      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button type="button" aria-label="Close navigation" className="absolute inset-0 bg-black/50" onClick={() => setDrawer(false)} />
          <nav id="mobile-nav" aria-label="Main" className="po-fade-in absolute inset-y-0 left-0 flex w-[min(280px,85vw)] flex-col border-r border-line bg-surface shadow-[var(--shadow)]">
            <div className="flex h-11 items-center justify-between border-b border-line px-3">
              <Logo />
              <IconButton label="Close navigation" autoFocus onClick={() => setDrawer(false)}>
                <X className="size-4" />
              </IconButton>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto py-2">
              <NavList compact={false} onNavigate={() => setDrawer(false)} />
            </div>
          </nav>
        </div>
      )}

      {/* Desktop sidebar */}
      <nav aria-label="Main" className={cx('flex shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-150 max-md:hidden', sidebarCollapsed ? 'w-[52px]' : 'w-[212px]')}>
        <div className="flex h-11 items-center justify-between border-b border-line px-3">
          <Link to="/" aria-label="PaperOS home">
            <Logo compact={sidebarCollapsed} />
          </Link>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto py-2">
          <NavList compact={sidebarCollapsed} />
        </div>
        <div className="flex items-center justify-between border-t border-line p-1.5">
          <IconButton label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={toggleSidebar}>
            {sidebarCollapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </IconButton>
          <ThemeToggle />
        </div>
      </nav>
      <main id="main" tabIndex={-1} className={cx('min-h-0 min-w-0 flex-1 overflow-x-hidden', fullBleed ? 'overflow-y-hidden max-md:overflow-y-auto' : 'overflow-y-auto')}>
        <Suspense fallback={<div className="p-6 text-muted">Loading…</div>}>
          <ErrorBoundary resetKey={loc.pathname}>
            {fullBleed ? (
              <Outlet />
            ) : (
              <div className="mx-auto max-w-[1280px] px-5 py-5 max-sm:px-3 max-sm:py-4">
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
