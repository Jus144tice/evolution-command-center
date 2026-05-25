"use client";

import { useExperiment } from "./ExperimentProvider";
import { statusHex } from "@/lib/status";
import type { TreeNode } from "@/lib/types";

// Only viable/running organisms keep their source on disk, so only those are
// diffable targets.
const HAS_SOURCE = new Set(["viable", "running"]);

function flatten(node: TreeNode, depth: number, out: { node: TreeNode; depth: number }[]) {
  out.push({ node, depth });
  for (const c of node.children) flatten(c, depth + 1, out);
}

export default function TreePicker({
  onPick,
  currentId,
}: {
  onPick: (id: string, name: string) => void;
  currentId?: string;
}) {
  const { tree } = useExperiment();
  if (!tree) return <div className="text-sm text-neutral-500">No tree yet.</div>;

  const rows: { node: TreeNode; depth: number }[] = [];
  flatten(tree, 0, rows);

  return (
    <div className="max-h-[55vh] overflow-auto">
      {rows.map(({ node, depth }) => {
        const isCurrent = node.organismId === currentId;
        const diffable = HAS_SOURCE.has(node.status) && !isCurrent;
        return (
          <button
            key={node.organismId}
            disabled={!diffable}
            onClick={() => onPick(node.organismId, node.name)}
            style={{ paddingLeft: depth * 16 + 8 }}
            className={
              "flex w-full items-center gap-2 rounded py-1 pr-2 text-left text-sm " +
              (diffable ? "hover:bg-neutral-800/60" : "cursor-not-allowed opacity-40")
            }
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: statusHex(node.status) }}
            />
            <span className="font-mono">{node.name}</span>
            <span className="text-xs text-neutral-500">
              gen {node.generation} · {node.status}
            </span>
            {isCurrent && <span className="text-xs text-neutral-600">(current)</span>}
          </button>
        );
      })}
    </div>
  );
}
