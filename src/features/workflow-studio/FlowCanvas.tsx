import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlow, Background, Controls, MiniMap, Handle, Position, useReactFlow, ReactFlowProvider, MarkerType, applyNodeChanges, type Edge, type Node, type NodeChange, type NodeProps, type NodeMouseHandler } from '@xyflow/react';
import { CircleX, TriangleAlert } from 'lucide-react';
import type { Diagnostic, Instruction } from '@/core/language/types';
import { CATEGORIES, getSpec } from '@/core/language/registry';
import { blockOf, depths } from '@/core/editing/edits';
import { instructionSummary } from '@/components/program';
import { cx } from '@/components/ui';

export const NODE_H = 62;
const NODE_W = 300;
const INDENT = 34;

export interface CardNodeData extends Record<string, unknown> {
  ins: Instruction;
  index: number;
  depth: number;
  errors: number;
  warnings: number;
  active: boolean;
  breakpoint: boolean;
  inModule: boolean;
  visited: boolean;
}

const CardNode = memo(function CardNode({ data, selected }: NodeProps<Node<CardNodeData>>) {
  const spec = getSpec(data.ins.op);
  const cat = spec ? CATEGORIES[spec.category] : CATEGORIES.structure;
  const role = spec?.block?.role;
  return (
    <div
      className={cx(
        'relative flex h-[50px] w-[300px] items-stretch overflow-hidden rounded-md border bg-surface text-left shadow-sm transition-colors',
        selected ? 'border-accent ring-1 ring-accent' : data.errors ? 'border-error/70' : 'border-line hover:border-line-strong',
        data.active && 'po-active border-exec ring-2 ring-exec',
        data.inModule && 'border-dashed',
      )}
      aria-label={`Card ${data.index + 1}: ${data.ins.op}`}
    >
      <Handle type="target" position={Position.Top} className="!size-1.5 !border-0 !bg-line-strong" isConnectable={false} />
      <Handle id="side-in" type="target" position={Position.Right} className="!opacity-0" isConnectable={false} />
      <Handle id="side-out" type="source" position={Position.Right} className="!opacity-0" isConnectable={false} />
      <span className="w-1.5 shrink-0" style={{ background: `var(${cat.colorVar})` }} aria-hidden />
      <span className="flex w-8 shrink-0 flex-col items-center justify-center border-r border-line bg-surface-2 font-mono text-[10.5px] text-faint">
        <span>{data.index + 1}</span>
        <span style={{ color: `var(${cat.colorVar})` }} aria-hidden>
          {cat.glyph}
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center px-2.5">
        <span className="flex items-center gap-1.5">
          <span className={cx('font-mono text-[12.5px] font-semibold', role === 'close' || role === 'middle' ? 'text-muted' : 'text-text')}>{data.ins.op}</span>
          {data.inModule && <span className="text-[10px] text-faint">module</span>}
        </span>
        <span className="truncate text-[11.5px] text-muted">{instructionSummary(data.ins) || spec?.summary}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end justify-center gap-0.5 pr-2">
        {data.breakpoint && <span className="size-2.5 rounded-full bg-error" title="Breakpoint" aria-label="Breakpoint" />}
        {data.errors > 0 && <CircleX className="size-3.5 text-error" aria-label={`${data.errors} error`} />}
        {!data.errors && data.warnings > 0 && <TriangleAlert className="size-3.5 text-warn" aria-label={`${data.warnings} warning`} />}
      </span>
      <Handle type="source" position={Position.Bottom} className="!size-1.5 !border-0 !bg-line-strong" isConnectable={false} />
    </div>
  );
});

const nodeTypes = { card: CardNode };

export function buildGraph(ins: Instruction[], opts: { diagnostics: Diagnostic[]; activeId?: string; breakpoints?: Set<string>; selection: string[] }): { nodes: Node<CardNodeData>[]; edges: Edge[] } {
  const d = depths(ins);
  const moduleRange = new Array<boolean>(ins.length).fill(false);
  ins.forEach((i, k) => {
    if (i.op === 'MODULE') {
      const b = blockOf(ins, k);
      if (b) for (let j = b.open; j <= b.close; j++) moduleRange[j] = true;
    }
  });
  const sel = new Set(opts.selection);
  const nodes: Node<CardNodeData>[] = ins.map((i, k) => ({
    id: i.id,
    type: 'card',
    position: { x: d[k] * INDENT, y: k * NODE_H },
    selected: sel.has(i.id),
    draggable: i.op !== 'START' && i.op !== 'END',
    data: {
      ins: i,
      index: k,
      depth: d[k],
      errors: opts.diagnostics.filter((x) => x.instructionId === i.id && x.severity === 'error').length,
      warnings: opts.diagnostics.filter((x) => x.instructionId === i.id && x.severity === 'warning').length,
      active: opts.activeId === i.id,
      breakpoint: !!opts.breakpoints?.has(i.id),
      inModule: moduleRange[k],
      visited: true,
    },
  }));
  const edges: Edge[] = [];
  const style = { stroke: 'var(--line-strong)', strokeWidth: 1.3 };
  for (let k = 0; k < ins.length - 1; k++) {
    const a = ins[k], b = ins[k + 1];
    if (a.op === 'END' || a.op === 'END_MODULE') continue;
    if (b.op === 'MODULE' && !moduleRange[k]) continue;
    if (b.op === 'ELSE') continue; // the true branch jumps past ELSE
    edges.push({ id: `s-${a.id}`, source: a.id, target: b.id, style, markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12, color: 'var(--line-strong)' } });
  }
  ins.forEach((i, k) => {
    const b = getSpec(i.op)?.block ? blockOf(ins, k) : undefined;
    if (!b || b.open !== k) return;
    const accent = (v: string) => ({ stroke: `var(${v})`, strokeWidth: 1.3, strokeDasharray: '4 3' });
    if (i.op === 'IF') {
      const target = b.middle !== undefined ? ins[b.middle + 1] ?? ins[b.close] : ins[b.close];
      edges.push({ id: `f-${i.id}`, source: i.id, sourceHandle: 'side-out', target: target.id, targetHandle: 'side-in', type: 'smoothstep', label: 'false', style: accent('--cat-logic'), markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--cat-logic)' } });
      if (b.middle !== undefined && b.middle > 0)
        edges.push({ id: `t-${i.id}`, source: ins[b.middle - 1].id, sourceHandle: 'side-out', target: ins[b.close].id, targetHandle: 'side-in', type: 'smoothstep', label: 'then done', style: accent('--line-strong') });
    }
    if (i.op === 'REPEAT' || i.op === 'FOR_EACH')
      edges.push({ id: `l-${i.id}`, source: ins[b.close].id, sourceHandle: 'side-out', target: i.id, targetHandle: 'side-in', type: 'smoothstep', label: 'next', style: accent('--cat-logic'), markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--cat-logic)' } });
  });
  ins.forEach((i) => {
    if (i.op !== 'CALL') return;
    const m = ins.find((x) => x.op === 'MODULE' && x.args.name === i.args.name);
    if (m) edges.push({ id: `c-${i.id}`, source: i.id, sourceHandle: 'side-out', target: m.id, targetHandle: 'side-in', type: 'smoothstep', label: 'call', style: { stroke: 'var(--cat-structure)', strokeDasharray: '2 3' } });
  });
  return { nodes, edges };
}

export interface FlowCanvasProps {
  instructions: Instruction[];
  diagnostics: Diagnostic[];
  selection: string[];
  activeId?: string;
  breakpoints?: Set<string>;
  onSelect(ids: string[]): void;
  onMove?(id: string, index: number): void;
  onDropOp?(op: string, index: number): void;
  onContextMenu?(id: string, x: number, y: number): void;
  readOnly?: boolean;
  fitKey?: number;
}

function Inner(p: FlowCanvasProps) {
  const { screenToFlowPosition, fitView, setCenter, getZoom } = useReactFlow();
  const { instructions, diagnostics, activeId, breakpoints, selection } = p;
  const { nodes, edges } = useMemo(() => buildGraph(instructions, { diagnostics, activeId, breakpoints, selection }), [instructions, diagnostics, activeId, breakpoints, selection]);
  const [rfNodes, setRfNodes] = useState(nodes);
  useEffect(() => {
    setRfNodes(nodes);
  }, [nodes]);
  const onNodesChange = useCallback((changes: NodeChange<Node<CardNodeData>>[]) => setRfNodes((ns) => applyNodeChanges(changes.filter((c) => c.type === 'position' || c.type === 'dimensions'), ns)), []);
  const wrapper = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => fitView({ padding: 0.15, maxZoom: 1.1, duration: 0 }), 30);
    return () => clearTimeout(t);
  }, [p.fitKey, fitView]);

  // Follow the active instruction while debugging.
  useEffect(() => {
    if (!p.activeId) return;
    const k = p.instructions.findIndex((i) => i.id === p.activeId);
    if (k >= 0) setCenter(NODE_W / 2, k * NODE_H + 25, { zoom: Math.max(getZoom(), 0.8), duration: 120 });
  }, [p.activeId, p.instructions, setCenter, getZoom]);

  const indexFromY = useCallback(
    (y: number) => {
      const endIdx = p.instructions.findIndex((i) => i.op === 'END');
      return Math.max(1, Math.min(endIdx >= 0 ? endIdx : p.instructions.length, Math.round(y / NODE_H)));
    },
    [p.instructions],
  );

  const onNodeClick: NodeMouseHandler<Node<CardNodeData>> = (e, n) => {
    if (e.shiftKey || e.metaKey || e.ctrlKey) p.onSelect(p.selection.includes(n.id) ? p.selection.filter((x) => x !== n.id) : [...p.selection, n.id]);
    else p.onSelect([n.id]);
  };

  return (
    <div
      ref={wrapper}
      className="h-full w-full"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-paperos-op')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={(e) => {
        const op = e.dataTransfer.getData('application/x-paperos-op');
        if (!op || !p.onDropOp) return;
        e.preventDefault();
        const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
        p.onDropOp(op, indexFromY(pos.y + NODE_H / 2));
      }}
    >
      <ReactFlow
        nodes={rfNodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        nodesDraggable={!p.readOnly}
        nodesConnectable={false}
        edgesFocusable={false}
        elementsSelectable
        selectNodesOnDrag={false}
        onNodeClick={onNodeClick}
        onPaneClick={() => p.onSelect([])}
        onNodeDragStop={(_, n) => {
          const k = p.instructions.findIndex((i) => i.id === n.id);
          const target = Math.round(n.position.y / NODE_H);
          if (target !== k && p.onMove) p.onMove(n.id, target);
          else setRfNodes(nodes); // snap back into the structured layout
        }}
        onNodeContextMenu={(e, n) => {
          e.preventDefault();
          p.onSelect(p.selection.includes(n.id) ? p.selection : [n.id]);
          p.onContextMenu?.(n.id, e.clientX, e.clientY);
        }}
        minZoom={0.25}
        maxZoom={1.6}
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        aria-label="Program flow. Cards run top to bottom."
      >
        <Background gap={24} size={1} color="var(--line)" />
        <Controls showInteractive={false} position="bottom-left" />
        <MiniMap pannable zoomable nodeColor={(n) => `var(${CATEGORIES[getSpec((n.data as CardNodeData).ins.op)?.category ?? 'structure'].colorVar})`} maskColor="color-mix(in srgb, var(--bg) 70%, transparent)" className="!hidden lg:!block" />
      </ReactFlow>
    </div>
  );
}

export function FlowCanvas(p: FlowCanvasProps) {
  return (
    <ReactFlowProvider>
      <Inner {...p} />
    </ReactFlowProvider>
  );
}
