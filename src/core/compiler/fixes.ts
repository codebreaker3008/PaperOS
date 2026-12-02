import type { Diagnostic, Instruction } from '../language/types';

export interface Fix {
  label: string;
  param: string;
  value: string;
}

/** Replaces whole-word identifier `from` with `to` outside of quoted text. */
export function renameIdentifier(src: string, from: string, to: string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!;
      const prev = out[out.length - 1];
      out += m[0] === from && prev !== '.' ? to : m[0];
      i += m[0].length;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/** A concrete, mechanical fix for a diagnostic, when one exists. */
export function suggestFix(d: Diagnostic, ins: Instruction | undefined): Fix | undefined {
  if (!ins || !d.param) return undefined;
  if (d.code === 'UNDEFINED_VARIABLE') {
    const name = /“([A-Za-z_][A-Za-z0-9_]*)”/.exec(d.message)?.[1];
    const sugg = /Did you mean “([A-Za-z_][A-Za-z0-9_]*)”/.exec(d.hint ?? '')?.[1];
    const cur = ins.args[d.param];
    if (!name || !sugg || typeof cur !== 'string') return undefined;
    const value = renameIdentifier(cur, name, sugg);
    if (value === cur) return undefined;
    return { label: `Replace “${name}” with “${sugg}”`, param: d.param, value };
  }
  if (d.code === 'UNKNOWN_MODULE') {
    const sugg = /Did you mean “([A-Za-z_][A-Za-z0-9_]*)”/.exec(d.hint ?? '')?.[1];
    if (sugg) return { label: `Call “${sugg}” instead`, param: d.param, value: sugg };
  }
  return undefined;
}
