import { create } from 'zustand';
import type { ArgValue, Instruction, Program } from '@/core/language/types';
import * as E from '@/core/editing/edits';

const MAX_HISTORY = 200;

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

interface EditorState {
  program: Program | null;
  past: Instruction[][];
  future: Instruction[][];
  selection: string[];
  saveState: SaveState;
  version: number;
  load(p: Program): void;
  close(): void;
  apply(next: Instruction[], select?: string[]): void;
  rename(name: string): void;
  setDescription(d: string): void;
  undo(): void;
  redo(): void;
  select(ids: string[]): void;
  insert(op: string, args?: Record<string, ArgValue>, at?: number): string | undefined;
  remove(ids?: string[]): void;
  duplicate(ids?: string[]): void;
  move(id: string, delta: -1 | 1): void;
  moveTo(id: string, index: number): void;
  setArg(id: string, name: string, value: ArgValue | undefined): void;
  replaceAll(ins: Instruction[]): void;
  setSaveState(s: SaveState): void;
}

export const useEditor = create<EditorState>((set, get) => ({
  program: null,
  past: [],
  future: [],
  selection: [],
  saveState: 'saved',
  version: 0,
  load: (p) => set({ program: p, past: [], future: [], selection: [], saveState: 'saved', version: get().version + 1 }),
  close: () => set({ program: null, past: [], future: [], selection: [] }),
  apply: (next, select) => {
    const p = get().program;
    if (!p) return;
    set({
      program: { ...p, instructions: next },
      past: [...get().past.slice(-MAX_HISTORY + 1), p.instructions],
      future: [],
      selection: select ?? get().selection.filter((id) => next.some((i) => i.id === id)),
      saveState: 'dirty',
      version: get().version + 1,
    });
  },
  rename: (name) => {
    const p = get().program;
    if (p) set({ program: { ...p, name: name.slice(0, 120) }, saveState: 'dirty', version: get().version + 1 });
  },
  setDescription: (d) => {
    const p = get().program;
    if (p) set({ program: { ...p, description: d.slice(0, 1000) }, saveState: 'dirty', version: get().version + 1 });
  },
  undo: () => {
    const { program: p, past, future } = get();
    if (!p || !past.length) return;
    const prev = past[past.length - 1];
    set({ program: { ...p, instructions: prev }, past: past.slice(0, -1), future: [p.instructions, ...future], saveState: 'dirty', version: get().version + 1 });
  },
  redo: () => {
    const { program: p, past, future } = get();
    if (!p || !future.length) return;
    const [next, ...rest] = future;
    set({ program: { ...p, instructions: next }, past: [...past, p.instructions], future: rest, saveState: 'dirty', version: get().version + 1 });
  },
  select: (ids) => set({ selection: ids }),
  insert: (op, args, at) => {
    const p = get().program;
    if (!p) return;
    const sel = get().selection;
    const index = at ?? E.insertionIndex(p.instructions, sel[sel.length - 1]);
    const { list, ids } = E.insertOp(p.instructions, index, op, args);
    get().apply(list, [ids[0]]);
    return ids[0];
  },
  remove: (ids) => {
    const p = get().program;
    if (!p) return;
    const target = (ids ?? get().selection).filter((id) => {
      const i = p.instructions.find((x) => x.id === id);
      return i && i.op !== 'START' && i.op !== 'END';
    });
    if (!target.length) return;
    get().apply(E.removeIds(p.instructions, target), []);
  },
  duplicate: (ids) => {
    const p = get().program;
    if (!p) return;
    const { list, ids: created } = E.duplicateIds(p.instructions, ids ?? get().selection);
    if (created.length) get().apply(list, created);
  },
  move: (id, delta) => {
    const p = get().program;
    if (!p) return;
    const next = E.moveBy(p.instructions, id, delta);
    if (next !== p.instructions) get().apply(next, [id]);
  },
  moveTo: (id, index) => {
    const p = get().program;
    if (!p) return;
    get().apply(E.placeAt(p.instructions, id, index), [id]);
  },
  setArg: (id, name, value) => {
    const p = get().program;
    if (!p) return;
    get().apply(E.setArg(p.instructions, id, name, value));
  },
  replaceAll: (ins) => get().apply(ins, []),
  setSaveState: (s) => set({ saveState: s }),
}));
