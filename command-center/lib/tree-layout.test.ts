import { describe, it, expect } from "vitest";
import { computeLayout } from "./tree-layout";
import type { TreeNode } from "./types";

function node(id: string, children: TreeNode[] = [], status = "viable"): TreeNode {
  return {
    organismId: id,
    name: id,
    parentId: null,
    generation: 0,
    status,
    childrenViable: 0,
    childrenFailed: 0,
    childrenRejected: 0,
    children,
  };
}

describe("computeLayout", () => {
  it("handles a null tree", () => {
    const l = computeLayout(null, new Set());
    expect(l.positions).toHaveLength(0);
    expect(l.edges).toHaveLength(0);
  });

  it("lays out a single node", () => {
    const l = computeLayout(node("seed"), new Set());
    expect(l.positions).toHaveLength(1);
    expect(l.edges).toHaveLength(0);
    expect(l.positions[0].hasChildren).toBe(false);
  });

  it("centers a parent over its children and emits an edge per child", () => {
    const tree = node("seed", [node("a"), node("b"), node("c")]);
    const l = computeLayout(tree, new Set());
    expect(l.positions).toHaveLength(4);
    expect(l.edges).toHaveLength(3);
    const root = l.positions.find((p) => p.node.organismId === "seed")!;
    const a = l.positions.find((p) => p.node.organismId === "a")!;
    const c = l.positions.find((p) => p.node.organismId === "c")!;
    // parent x is the midpoint of first and last child
    expect(root.x).toBeCloseTo((a.x + c.x) / 2, 5);
    expect(root.hasChildren).toBe(true);
  });

  it("hides children of a collapsed node but still marks it as having children", () => {
    const tree = node("seed", [node("a", [node("a1")]), node("b")]);
    const l = computeLayout(tree, new Set(["a"]));
    const ids = l.positions.map((p) => p.node.organismId);
    expect(ids).toContain("a");
    expect(ids).not.toContain("a1"); // hidden by collapse
    const a = l.positions.find((p) => p.node.organismId === "a")!;
    expect(a.collapsed).toBe(true);
    expect(a.hasChildren).toBe(true);
  });

  it("grows dimensions with breadth and depth", () => {
    const shallow = computeLayout(node("s", [node("a"), node("b")]), new Set());
    const deep = computeLayout(node("s", [node("a", [node("a1", [node("a2")])])]), new Set());
    expect(deep.height).toBeGreaterThan(shallow.height);
  });
});
