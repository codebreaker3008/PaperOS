import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { OPCODES, REGISTRY, type ParamSpec } from '../../src/core/language/registry';
import { normalizeInstruction, normalizeProgram, semanticHash, stableStringify } from '../../src/core/serialization/canonical';
import { parseSource, printSource } from '../../src/core/serialization/source';
import { decodeCard, encodeCard } from '../../src/core/optical/payload';
import { createPackage, importPackage, serializePackage } from '../../src/core/serialization/package';
import { compile } from '../../src/core/compiler/compile';
import { runProgram } from '../../src/core/runtime/machine';
import { diffPrograms } from '../../src/core/versioning/diff';
import { parseExpr, evaluate } from '../../src/core/language/expr';
import { newProgram, type ArgValue, type Instruction } from '../../src/core/language/types';
import { TEMPLATES, instantiateTemplate } from '../../src/core/library/templates';

const IDENT_POOL = ['a', 'b', 'x', 'total', 'rows', 'item', 'n1', 'value_2', 'row', 'count'];
const ident = fc.constantFrom(...IDENT_POOL);
const text = fc.string({ maxLength: 20 }).map((s) => s.replace(/[\u0000-\u001f]/g, ''));
const idArb = fc.integer({ min: 0, max: 36 ** 6 - 1 }).map((n) => 'i' + n.toString(36).padStart(6, '0'));

function argFor(p: ParamSpec): fc.Arbitrary<ArgValue> {
  switch (p.kind) {
    case 'number':
    case 'int':
      return fc.integer({ min: -1000, max: 1000 });
    case 'bool':
      return fc.boolean();
    case 'enum':
      return fc.constantFrom(...(p.options ?? ['x']));
    case 'ident':
    case 'var':
      return ident;
    case 'expr':
    case 'rowexpr':
      return fc.constantFrom('1 + 2', 'x * 3', 'row.a > 0', '"hi"', 'round(2.5)');
    default:
      return text;
  }
}

const instructionArb: fc.Arbitrary<Instruction> = fc.constantFrom(...OPCODES).chain((op) => {
  const spec = REGISTRY[op];
  const entries = spec.params.map((p) => fc.option(argFor(p), { nil: undefined }).map((v) => [p.name, v] as const));
  return fc.tuple(idArb, ...entries).map(([id, ...kv]) => ({
    id,
    op,
    args: Object.fromEntries((kv as Array<readonly [string, ArgValue | undefined]>).filter(([, v]) => v !== undefined)) as Record<string, ArgValue>,
  }));
});

const programArb = fc.array(instructionArb, { maxLength: 25 }).map((ins) => {
  const seen = new Set<string>();
  return newProgram('prop', ins.filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true))));
});

describe('serialization properties', () => {
  it('P1 normalization is idempotent', () => {
    fc.assert(fc.property(programArb, (p) => {
      const once = normalizeProgram(p);
      expect(stableStringify(normalizeProgram(once))).toBe(stableStringify(once));
    }), { numRuns: 300 });
  });

  it('P2 source text round-trips to the same canonical program', () => {
    fc.assert(fc.property(programArb, (p) => {
      const parsed = parseSource(printSource(p.instructions));
      expect(parsed.errors).toEqual([]);
      expect(parsed.instructions.map(normalizeInstruction)).toEqual(p.instructions.map(normalizeInstruction));
    }), { numRuns: 300 });
  });

  it('P3 card payloads round-trip for every instruction', () => {
    fc.assert(fc.property(instructionArb, fc.option(fc.integer({ min: 0, max: 400 }), { nil: undefined }), (ins, seq) => {
      const d = decodeCard(encodeCard({ instruction: ins, seq, packageId: seq !== undefined ? 'kp' : undefined }));
      expect(d.ok).toBe(true);
      if (d.ok) {
        expect(d.value.instruction).toEqual(normalizeInstruction(ins));
        expect(d.value.seq).toBe(seq);
      }
    }), { numRuns: 400 });
  });

  it('P3b any single-character corruption of a payload is rejected or decodes identically', () => {
    fc.assert(fc.property(instructionArb, fc.nat(), fc.integer({ min: 32, max: 126 }), (ins, pos, ch) => {
      const s = encodeCard({ instruction: ins });
      const k = pos % s.length;
      const t = s.slice(0, k) + String.fromCharCode(ch) + s.slice(k + 1);
      const d = decodeCard(t);
      if (t === s) expect(d.ok).toBe(true);
      else expect(d.ok).toBe(false);
    }), { numRuns: 400 });
  });

  it('P4 the compiler never throws on arbitrary programs', () => {
    fc.assert(fc.property(programArb, (p) => {
      expect(() => compile(p)).not.toThrow();
    }), { numRuns: 400 });
  });

  it('P5 valid generated programs either complete or fail with a structured error', () => {
    fc.assert(fc.property(programArb, (p) => {
      const c = compile(p);
      if (!c.ok) return;
      const r = runProgram(c, { limits: { maxSteps: 20_000 } });
      expect(['completed', 'failed']).toContain(r.status);
      if (r.status === 'failed') expect(r.error?.instructionId).toBeTruthy();
    }), { numRuns: 300 });
  });

  it('P6 packages round-trip and reject tampering', () => {
    for (const t of TEMPLATES) {
      const p = instantiateTemplate(t);
      const text = serializePackage(createPackage(p));
      const r = importPackage(text);
      expect(r.ok).toBe(true);
      if (r.ok) expect(semanticHash(r.program)).toBe(semanticHash(p));
      const tampered = text.replace('"END"', '"END" ').replace(/"value": "(\d)"/, '"value": "9$1"');
      if (tampered !== text) {
        const bad = importPackage(text.replace(/"op": "DISPLAY"/, '"op": "NOTIFY"'));
        if (text.includes('"op": "DISPLAY"')) expect(bad.ok).toBe(false);
      }
    }
  });

  it('P7 diff of a program with itself is empty and diff counts are consistent', () => {
    fc.assert(fc.property(programArb, programArb, (a, b) => {
      const self = diffPrograms(a.instructions, a.instructions);
      expect(self.added + self.removed + self.moved + self.modified).toBe(0);
      expect(self.semanticallyEqual).toBe(true);
      const d = diffPrograms(a.instructions, b.instructions);
      const ids = new Set(b.instructions.map((i) => i.id));
      expect(d.removed).toBe(a.instructions.filter((i) => !ids.has(i.id)).length);
      expect(d.entries.filter((e) => e.after).length).toBe(b.instructions.length);
    }), { numRuns: 300 });
  });

  it('P8 reordering two shared instructions is reported as a move', () => {
    const p = instantiateTemplate(TEMPLATES[0]);
    const swapped = [...p.instructions];
    [swapped[2], swapped[3]] = [swapped[3], swapped[2]];
    const d = diffPrograms(p.instructions, swapped);
    expect(d.moved).toBe(1);
    expect(d.semanticallyEqual).toBe(false);
  });
});

describe('expression properties', () => {
  const env = { lookup: () => undefined, tick: () => {}, now: '2026-01-01T00:00:00Z', maxText: 1e5, maxList: 1e5 };
  it('integer arithmetic matches JavaScript for + - *', () => {
    fc.assert(fc.property(fc.integer({ min: -1e6, max: 1e6 }), fc.integer({ min: -1e6, max: 1e6 }), fc.constantFrom('+', '-', '*'), (a, b, op) => {
      const expected = op === '+' ? a + b : op === '-' ? a - b : a * b;
      expect(evaluate(parseExpr(`(${a}) ${op} (${b})`), env)).toBe(expected);
    }));
  });
  it('the parser never throws anything other than a positioned ExprError', () => {
    fc.assert(fc.property(fc.string({ maxLength: 40 }), (s) => {
      try {
        parseExpr(s);
      } catch (e) {
        expect((e as Error).name).toBe('ExprError');
        expect(typeof (e as { pos: number }).pos).toBe('number');
      }
    }), { numRuns: 1000 });
  });
});
