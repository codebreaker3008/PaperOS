import { create } from 'zustand';

export type Theme = 'dark' | 'light';

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, typeof v === 'string' ? v : JSON.stringify(v));
  } catch {
    /* storage unavailable */
  }
}

interface SettingsState {
  theme: Theme;
  reducedMotion: boolean;
  cameraId: string;
  sidebarCollapsed: boolean;
  setTheme(t: Theme): void;
  setReducedMotion(v: boolean): void;
  setCameraId(id: string): void;
  toggleSidebar(): void;
}

const initialTheme = (document.documentElement.dataset.theme as Theme) || 'dark';

export const useSettings = create<SettingsState>((set) => ({
  theme: initialTheme,
  reducedMotion: load('paperos.reducedMotion', false),
  cameraId: load('paperos.cameraId', ''),
  sidebarCollapsed: load('paperos.sidebarCollapsed', false),
  setTheme: (theme) => {
    document.documentElement.dataset.theme = theme;
    save('paperos.theme', theme);
    set({ theme });
  },
  setReducedMotion: (v) => {
    document.documentElement.dataset.reducedMotion = String(v);
    save('paperos.reducedMotion', v);
    set({ reducedMotion: v });
  },
  setCameraId: (id) => {
    save('paperos.cameraId', id);
    set({ cameraId: id });
  },
  toggleSidebar: () =>
    set((s) => {
      save('paperos.sidebarCollapsed', !s.sidebarCollapsed);
      return { sidebarCollapsed: !s.sidebarCollapsed };
    }),
}));

document.documentElement.dataset.reducedMotion = String(load('paperos.reducedMotion', false));

// ── Toasts ─────────────────────────────────────────────────────

export type ToastLevel = 'info' | 'success' | 'warning' | 'error';
export interface Toast {
  id: number;
  level: ToastLevel;
  title: string;
  body?: string;
}

interface ToastState {
  toasts: Toast[];
  push(t: Omit<Toast, 'id'>): void;
  dismiss(id: number): void;
}

let tid = 0;
export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  push: (t) => {
    const id = ++tid;
    set((s) => ({ toasts: [...s.toasts.slice(-4), { ...t, id }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), t.level === 'error' ? 9000 : 5000);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));

export const toast = (level: ToastLevel, title: string, body?: string) => useToasts.getState().push({ level, title, body });
