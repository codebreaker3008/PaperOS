import { BLOCK_CLOSERS, defaultArgs, getSpec } from '../language/registry';
import { makeId, type ArgValue, type Instruction } from '../language/types';

/**
 * Structure-preserving edits shared by Workflow Studio, the list editor and Card Studio.
 * Inserting a block opener also inserts its closer; deleting any delimiter of a block
 * unwraps it (removes the delimiters, keeps the cards inside).
 */

export interface BlockInfo {
  open: number;
  middle?: number;
  close: number;
}

/** Matching block delimiters for the delimiter at `index`, or undefined. */
export function blockOf(ins: Instruction[], index: number): BlockInfo | undefined {
  const spec = getSpec(ins[index]?.op ?? '');
  if (!spec?.block) return undefined;
  const fam = spec.block.family;
  const opener = fam;
  const closer = BLOCK_CLOSERS[fam];
  let open = index;
  if (spec.block.role !== 'open') {
    let depth = 0;
    for (let k = index - (spec.block.role === 'close' ? 1 : 1); k >= 0; k--) {
      const op = ins[k].op;
      if (op === closer) depth++;
      else if (op === opener) {
        if (depth === 0) {
          open = k;
          break;
        }
        depth--;
      }
      if (k === 0) return undefined;
    }
    if (open === index) return undefined;
  }
  let depth = 0;
  let middle: number | undefined;
  for (let k = open + 1; k < ins.length; k++) {
    const op = ins[k].op;
    if (op === opener) depth++;
    else if (op === closer) {
      if (depth === 0) return { open, middle, close: k };
      depth--;
    } else if (fam === 'IF' && op === 'ELSE' && depth === 0) middle = k;
  }
  return undefined;
}

export function depths(ins: Instruction[]): number[] {
  let d = 0;
  return ins.map((i) => {
    const role = getSpec(i.op)?.block?.role;
    if (role === 'close' || role === 'middle') d = Math.max(0, d - 1);
    const out = d;
    if (role === 'open' || role === 'middle') d++;
    return out;
  });
}

export function newInstruction(op: string, args?: Record<string, ArgValue>): Instruction {
  return { id: makeId(), op, args: args ?? defaultArgs(op) };
}

/** Inserts `op` at `index`; block openers get their closer too. Returns new list and inserted ids. */
export function insertOp(ins: Instruction[], index: number, op: string, args?: Record<string, ArgValue>): { list: Instruction[]; ids: string[] } {
  const at = Math.max(0, Math.min(ins.length, index));
  const first = newInstruction(op, args);
  const add: Instruction[] = [first];
  const spec = getSpec(op);
  if (spec?.block?.role === 'open') add.push(newInstruction(BLOCK_CLOSERS[spec.block.family]));
  return { list: [...ins.slice(0, at), ...add, ...ins.slice(at)], ids: add.map((i) => i.id) };
}

/** Index where new cards go when inserting "after" a selection (never after END). */
export function insertionIndex(ins: Instruction[], afterId?: string): number {
  const endIdx = ins.findIndex((i) => i.op === 'END');
  const fallback = endIdx >= 0 ? endIdx : ins.length;
  if (!afterId) return fallback;
  const k = ins.findIndex((i) => i.id === afterId);
  if (k < 0) return fallback;
  if (ins[k].op === 'END') return k;
  return k + 1;
}

/** Removes instructions; removing a block delimiter unwraps the whole block. */
export function removeIds(ins: Instruction[], ids: Iterable<string>): Instruction[] {
  const kill = new Set<number>();
  const idSet = new Set(ids);
  ins.forEach((i, k) => {
    if (!idSet.has(i.id)) return;
    kill.add(k);
    const b = blockOf(ins, k);
    if (b) {
      kill.add(b.open);
      kill.add(b.close);
      if (b.middle !== undefined) kill.add(b.middle);
    }
  });
  return ins.filter((_, k) => !kill.has(k));
}

/** Duplicates instructions (and whole blocks for openers) right after the originals. */
export function duplicateIds(ins: Instruction[], ids: Iterable<string>): { list: Instruction[]; ids: string[] } {
  const idSet = new Set(ids);
  let list = [...ins];
  const created: string[] = [];
  for (const id of idSet) {
    const k = list.findIndex((i) => i.id === id);
    if (k < 0 || list[k].op === 'START' || list[k].op === 'END') continue;
    const b = getSpec(list[k].op)?.block?.role === 'open' ? blockOf(list, k) : undefined;
    const range = b ? list.slice(b.open, b.close + 1) : [list[k]];
    const copies = range.map((i) => ({ id: makeId(), op: i.op, args: { ...i.args } }));
    const at = (b ? b.close : k) + 1;
    list = [...list.slice(0, at), ...copies, ...list.slice(at)];
    created.push(copies[0].id);
  }
  return { list, ids: created };
}

/** Moves an instruction (or the whole block when it is an opener) to a target index. */
export function moveTo(ins: Instruction[], id: string, target: number): Instruction[] {
  const k = ins.findIndex((i) => i.id === id);
  if (k < 0) return ins;
  const b = getSpec(ins[k].op)?.block?.role === 'open' ? blockOf(ins, k) : undefined;
  const start = b ? b.open : k;
  const end = b ? b.close : k;
  const chunk = ins.slice(start, end + 1);
  const rest = [...ins.slice(0, start), ...ins.slice(end + 1)];
  let t = target > end ? target - chunk.length : target;
  t = Math.max(0, Math.min(rest.length, t));
  return [...rest.slice(0, t), ...chunk, ...rest.slice(t)];
}

/** Places an instruction (or its whole block) so that it starts at `finalIndex` in the result. */
export function placeAt(ins: Instruction[], id: string, finalIndex: number): Instruction[] {
  const k = ins.findIndex((i) => i.id === id);
  if (k < 0) return ins;
  const b = getSpec(ins[k].op)?.block?.role === 'open' ? blockOf(ins, k) : undefined;
  const start = b ? b.open : k;
  const end = b ? b.close : k;
  const chunk = ins.slice(start, end + 1);
  const rest = [...ins.slice(0, start), ...ins.slice(end + 1)];
  // Never before START or after END.
  const startIdx = rest.findIndex((i) => i.op === 'START');
  const endIdx = rest.findIndex((i) => i.op === 'END');
  const lo = startIdx >= 0 ? startIdx + 1 : 0;
  const hi = endIdx >= 0 ? endIdx : rest.length;
  const t = Math.max(lo, Math.min(hi, finalIndex));
  return [...rest.slice(0, t), ...chunk, ...rest.slice(t)];
}

/** Moves up/down by one position, stepping over whole neighbouring blocks is not attempted. */
export function moveBy(ins: Instruction[], id: string, delta: -1 | 1): Instruction[] {
  const k = ins.findIndex((i) => i.id === id);
  if (k < 0) return ins;
  const b = getSpec(ins[k].op)?.block?.role === 'open' ? blockOf(ins, k) : undefined;
  if (delta === -1) return k === 0 ? ins : moveTo(ins, id, (b ? b.open : k) - 1);
  const end = b ? b.close : k;
  if (end >= ins.length - 1) return ins;
  return moveTo(ins, id, end + 2);
}

export function setArg(ins: Instruction[], id: string, name: string, value: ArgValue | undefined): Instruction[] {
  return ins.map((i) => {
    if (i.id !== id) return i;
    const args = { ...i.args };
    if (value === undefined || value === '') delete args[name];
    else args[name] = value;
    return { ...i, args };
  });
}
