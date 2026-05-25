"use client";

import {
  useMemo,
  useRef,
  useState,
  useCallback,
  type PointerEvent as RPointerEvent,
  type WheelEvent as RWheelEvent,
} from "react";
import { useExperiment } from "./ExperimentProvider";
import { statusHex } from "@/lib/status";
import { computeLayout, NODE_R as R } from "@/lib/tree-layout";
import type { TreeNode } from "@/lib/types";

export default function FamilyTree() {
  const { tree, stats, selectedId, select } = useExperiment();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [view, setView] = useState({ k: 0.85, tx: 30, ty: 20 });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [genFilter, setGenFilter] = useState("all");
  const [showLineage, setShowLineage] = useState(true);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const drag = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);

  const { positions, edges, width, height } = useMemo(
    () => computeLayout(tree, collapsed),
    [tree, collapsed],
  );

  const lineage = useMemo(
    () => new Set(showLineage ? (stats?.mostSuccessfulLineage ?? []) : []),
    [stats, showLineage],
  );

  const generations = useMemo(() => {
    const s = new Set<number>();
    positions.forEach((p) => s.add(p.node.generation));
    return [...s].sort((a, b) => a - b);
  }, [positions]);

  const matches = useCallback(
    (n: TreeNode) => {
      if (search && !n.name.toLowerCase().includes(search.toLowerCase())) return false;
      if (statusFilter !== "all" && n.status !== statusFilter) return false;
      if (genFilter !== "all" && String(n.generation) !== genFilter) return false;
      return true;
    },
    [search, statusFilter, genFilter],
  );

  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const onWheel = (e: RWheelEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    setView((v) => {
      const k = Math.min(3, Math.max(0.15, v.k * factor));
      const scale = k / v.k;
      return { k, tx: mx - (mx - v.tx) * scale, ty: my - (my - v.ty) * scale };
    });
  };

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    setView((v) => ({
      ...v,
      tx: drag.current!.tx + (e.clientX - drag.current!.x),
      ty: drag.current!.ty + (e.clientY - drag.current!.y),
    }));
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const fit = () => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const k = Math.min(rect.width / width, rect.height / height, 1) * 0.92;
    setView({ k: Math.max(0.15, k), tx: (rect.width - width * k) / 2, ty: 20 });
  };

  if (!tree) {
    return (
      <div className="flex h-full items-center justify-center text-neutral-500">
        No experiment yet — press <span className="mx-1 font-semibold text-emerald-400">Start</span> to plant
        the seed.
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950">
      {/* toolbar */}
      <div className="absolute left-2 top-2 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-neutral-800 bg-neutral-900/90 p-2 text-xs backdrop-blur">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="search id…"
          className="w-28 rounded border border-neutral-700 bg-neutral-950 px-2 py-1 outline-none focus:border-neutral-500"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded border border-neutral-700 bg-neutral-950 px-1 py-1"
        >
          <option value="all">all status</option>
          <option value="viable">viable</option>
          <option value="running">running</option>
          <option value="failed">failed</option>
          <option value="rejected">rejected</option>
        </select>
        <select
          value={genFilter}
          onChange={(e) => setGenFilter(e.target.value)}
          className="rounded border border-neutral-700 bg-neutral-950 px-1 py-1"
        >
          <option value="all">all gens</option>
          {generations.map((g) => (
            <option key={g} value={String(g)}>
              gen {g}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={showLineage} onChange={(e) => setShowLineage(e.target.checked)} />
          lineage
        </label>
        <button onClick={fit} className="rounded border border-neutral-700 px-2 py-1 hover:bg-neutral-800">
          Fit
        </button>
        <button
          onClick={() => setCollapsed(new Set())}
          className="rounded border border-neutral-700 px-2 py-1 hover:bg-neutral-800"
        >
          Expand all
        </button>
      </div>

      {/* legend */}
      <div className="absolute bottom-2 left-2 z-10 flex gap-3 rounded border border-neutral-800 bg-neutral-900/80 px-3 py-1.5 text-[10px] text-neutral-400 backdrop-blur">
        {[
          ["viable", "viable"],
          ["running", "running"],
          ["failed", "failed"],
          ["rejected", "rejected"],
        ].map(([s, label]) => (
          <span key={s} className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: statusHex(s) }} />
            {label}
          </span>
        ))}
      </div>

      <svg
        ref={svgRef}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
      >
        <g transform={`translate(${view.tx},${view.ty}) scale(${view.k})`}>
          {edges.map((e, i) => (
            <line key={i} x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} stroke="#374151" strokeWidth={1} />
          ))}
          {positions.map((p) => {
            const hex = statusHex(p.node.status);
            const dim = !matches(p.node);
            const selected = p.node.organismId === selectedId;
            const inLineage = lineage.has(p.node.organismId);
            return (
              <g key={p.node.organismId} transform={`translate(${p.x},${p.y})`} opacity={dim ? 0.18 : 1}>
                {inLineage && <circle r={R + 5} fill="none" stroke="#fbbf24" strokeWidth={2} opacity={0.8} />}
                {selected && <circle r={R + 3} fill="none" stroke="#e5e7eb" strokeWidth={2} />}
                <circle
                  r={R}
                  fill={hex}
                  stroke="#0a0a0a"
                  strokeWidth={1.5}
                  className="cursor-pointer"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    select(p.node.organismId);
                  }}
                />
                <text
                  textAnchor="middle"
                  dy={R + 12}
                  fontSize={9}
                  fill="#9ca3af"
                  className="pointer-events-none select-none"
                >
                  {p.node.name.replace("child-", "c")}
                </text>
                {p.hasChildren && (
                  <g
                    transform={`translate(0,${-R - 2})`}
                    className="cursor-pointer"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      toggleCollapse(p.node.organismId);
                    }}
                  >
                    <circle r={6} fill="#1f2937" stroke="#4b5563" />
                    <text textAnchor="middle" dy={3} fontSize={9} fill="#e5e7eb" className="select-none">
                      {p.collapsed ? "+" : "−"}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
