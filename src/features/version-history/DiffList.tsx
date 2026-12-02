import type { ProgramDiff } from '@/core/versioning/diff';
import { instructionSummary } from '@/components/program';
import { Badge, cx } from '@/components/ui';

const SYMBOL = { added: '+', removed: '−', moved: '↕', modified: '~', unchanged: ' ' } as const;
const TONE = { added: 'text-exec bg-exec-bg/60', removed: 'text-error bg-error-bg/60 line-through decoration-error/50', moved: 'text-info bg-info-bg/50', modified: 'text-warn bg-warn-bg/50', unchanged: 'text-muted' } as const;

export function DiffSummary({ diff }: { diff: ProgramDiff }) {
  return (
    <p className="flex flex-wrap gap-1.5 text-[12px]">
      <Badge tone="exec">+ {diff.added} added</Badge>
      <Badge tone="error">− {diff.removed} removed</Badge>
      <Badge tone="info">↕ {diff.moved} moved</Badge>
      <Badge tone="warn">~ {diff.modified} changed</Badge>
      {diff.structuralChanges > 0 && <Badge tone="neutral">{diff.structuralChanges} control-flow card{diff.structuralChanges > 1 ? 's' : ''} affected</Badge>}
      {diff.semanticallyEqual ? <Badge tone="exec">Same behavior</Badge> : <Badge tone="neutral">Behavior differs</Badge>}
    </p>
  );
}

/** Line-by-line difference between two versions of a program, by stable card identity. */
export function DiffList({ diff, hideUnchanged }: { diff: ProgramDiff; hideUnchanged?: boolean }) {
  return (
    <div className="space-y-2">
      <DiffSummary diff={diff} />
      <ol className="overflow-hidden rounded-md border border-line font-mono text-[12px]" aria-label="Differences">
        {diff.entries
          .filter((e) => !hideUnchanged || e.kind !== 'unchanged')
          .map((e, k) => {
            const ins = e.after ?? e.before!;
            return (
              <li key={k} className={cx('flex gap-2 border-b border-line/60 px-2 py-1 last:border-0', TONE[e.kind])}>
                <span aria-label={e.kind} className="w-3 shrink-0 text-center font-bold">
                  {SYMBOL[e.kind]}
                </span>
                <span className="w-14 shrink-0 text-faint">
                  {e.beforeIndex !== undefined ? e.beforeIndex + 1 : '·'}→{e.afterIndex !== undefined ? e.afterIndex + 1 : '·'}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{ins.op}</span> <span className="opacity-80">{instructionSummary(ins)}</span>
                  {e.args && e.args.length > 0 && (
                    <span className="block font-sans text-[11.5px] text-text/80">
                      {e.args.map((a) => (
                        <span key={a.name} className="mr-3">
                          {a.name}: <span className="text-error line-through">{String(a.before ?? '∅')}</span> → <span className="text-exec">{String(a.after ?? '∅')}</span>
                        </span>
                      ))}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
      </ol>
    </div>
  );
}
