// Pure tidy-tree layout for the family tree (spec §4.2). Leaves are placed left to
// right; an internal node sits above the midpoint of its visible children.
// Extracted from the component so it can be unit-tested.
import type { TreeNode } from "./types";

export interface Pos {
  node: TreeNode;
  x: number;
  y: number;
  hasChildren: boolean;
  collapsed: boolean;
}

export interface Edge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Layout {
  positions: Pos[];
  edges: Edge[];
  width: number;
  height: number;
}

export const X_GAP = 60;
export const Y_GAP = 84;
export const NODE_R = 13;

export function computeLayout(
  root: TreeNode | null,
  collapsed: Set<string>,
  xGap = X_GAP,
  yGap = Y_GAP,
): Layout {
  const positions: Pos[] = [];
  const edges: Edge[] = [];
  let leaf = 0;
  let maxDepth = 0;

  function visit(node: TreeNode, depth: number): Pos {
    maxDepth = Math.max(maxDepth, depth);
    const y = depth * yGap + 40;
    const isCollapsed = collapsed.has(node.organismId);
    const kids = isCollapsed ? [] : node.children;
    let pos: Pos;
    if (!kids.length) {
      const x = leaf * xGap + 40;
      leaf++;
      pos = { node, x, y, hasChildren: node.children.length > 0, collapsed: isCollapsed };
    } else {
      const kp = kids.map((k) => visit(k, depth + 1));
      const x = (kp[0].x + kp[kp.length - 1].x) / 2;
      pos = { node, x, y, hasChildren: true, collapsed: false };
      for (const c of kp) edges.push({ x1: x, y1: y, x2: c.x, y2: c.y });
    }
    positions.push(pos);
    return pos;
  }

  if (root) visit(root, 0);
  return {
    positions,
    edges,
    width: Math.max(leaf * xGap + 80, 200),
    height: (maxDepth + 1) * yGap + 60,
  };
}
