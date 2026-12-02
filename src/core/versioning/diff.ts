import type { ArgValue, Instruction } from '../language/types';
import { normalizeInstruction, semanticHash } from '../serialization/canonical';

export type ChangeKind = 'added' | 'removed' | 'moved' | 'modified' | 'unchanged';

export interface ArgChange {
  name: string;
  before?: ArgValue;
  after?: ArgValue;
}

export interface DiffEntry {
  kind: ChangeKind;
  /** Instruction in the new version (absent for removed). */
  after?: Instruction;
  /** Instruction in the old version (absent for added). */
  before?: Instruction;
  beforeIndex?: number;
  afterIndex?: number;
  args?: ArgChange[];
  /** True when the instruction was moved AND modified. */
  alsoModified?: boolean;
}

export interface ProgramDiff {
  entries: DiffEntry[];
  added: number;
  removed: number;
  moved: number;
  modified: number;
  semanticallyEqual: boolean;
  /** Control-flow cards (IF/loops/modules) touched by the change. */
  structuralChanges: number;
}

const STRUCTURAL = new Set(['IF', 'ELSE', 'END_IF', 'REPEAT', 'END_REPEAT', 'FOR_EACH', 'END_FOR_EACH', 'MODULE', 'END_MODULE', 'CALL', 'START', 'END']);

function lcs(a: string[], b: string[]): Set<string> {
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const keep = new Set<string>();
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      keep.add(a[i]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return keep;
}

function argChanges(a: Instruction, b: Instruction): ArgChange[] {
  const na = normalizeInstruction(a).args;
  const nb = normalizeInstruction(b).args;
  const keys = [...new Set([...Object.keys(na), ...Object.keys(nb)])].sort();
  return keys.filter((k) => na[k] !== nb[k]).map((k) => ({ name: k, before: na[k], after: nb[k] }));
}

/**
 * Diff by stable instruction identity. Order changes are detected with an LCS over ids
 * shared by both versions; instructions outside the LCS are reported as moved.
 */
export function diffPrograms(before: Instruction[], after: Instruction[]): ProgramDiff {
  const bIdx = new Map(before.map((i, k) => [i.id, k]));
  const aIdx = new Map(after.map((i, k) => [i.id, k]));
  const shared = after.filter((i) => bIdx.has(i.id)).map((i) => i.id);
  const sharedBefore = before.filter((i) => aIdx.has(i.id)).map((i) => i.id);
  const stable = lcs(sharedBefore, shared);
  const entries: DiffEntry[] = [];
  let added = 0, removed = 0, moved = 0, modified = 0, structural = 0;

  // Walk the new version, inserting removed items where they used to be.
  const removedItems = before.map((i, k) => ({ i, k })).filter(({ i }) => !aIdx.has(i.id));
  let ri = 0;
  after.forEach((ins, k) => {
    const bk = bIdx.get(ins.id);
    while (ri < removedItems.length && bk !== undefined && removedItems[ri].k < bk) {
      entries.push({ kind: 'removed', before: removedItems[ri].i, beforeIndex: removedItems[ri].k });
      removed++;
      if (STRUCTURAL.has(removedItems[ri].i.op)) structural++;
      ri++;
    }
    if (bk === undefined) {
      entries.push({ kind: 'added', after: ins, afterIndex: k });
      added++;
      if (STRUCTURAL.has(ins.op)) structural++;
      return;
    }
    const prev = before[bk];
    const changes = prev.op === ins.op ? argChanges(prev, ins) : [{ name: 'op', before: prev.op, after: ins.op }];
    const isMoved = !stable.has(ins.id);
    if (isMoved) {
      moved++;
      if (STRUCTURAL.has(ins.op)) structural++;
      if (changes.length) modified++;
      entries.push({ kind: 'moved', before: prev, after: ins, beforeIndex: bk, afterIndex: k, args: changes, alsoModified: changes.length > 0 });
    } else if (changes.length) {
      modified++;
      if (prev.op !== ins.op && (STRUCTURAL.has(prev.op) || STRUCTURAL.has(ins.op))) structural++;
      entries.push({ kind: 'modified', before: prev, after: ins, beforeIndex: bk, afterIndex: k, args: changes });
    } else entries.push({ kind: 'unchanged', before: prev, after: ins, beforeIndex: bk, afterIndex: k });
  });
  while (ri < removedItems.length) {
    entries.push({ kind: 'removed', before: removedItems[ri].i, beforeIndex: removedItems[ri].k });
    removed++;
    if (STRUCTURAL.has(removedItems[ri].i.op)) structural++;
    ri++;
  }
  return { entries, added, removed, moved, modified, semanticallyEqual: semanticHash(before) === semanticHash(after), structuralChanges: structural };
}
