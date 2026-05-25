import { describe, it, expect } from "vitest";
import { diffLines } from "./diff";

describe("diffLines", () => {
  it("reports no changes for identical text", () => {
    const r = diffLines("a\nb\nc", "a\nb\nc");
    expect(r.added).toBe(0);
    expect(r.removed).toBe(0);
    expect(r.rows.every((x) => x.type === "same")).toBe(true);
  });

  it("detects a replaced line as one del + one add", () => {
    const r = diffLines("a\nb\nc", "a\nX\nc");
    expect(r.added).toBe(1);
    expect(r.removed).toBe(1);
    const del = r.rows.find((x) => x.type === "del")!;
    const add = r.rows.find((x) => x.type === "add")!;
    expect(del.text).toBe("b");
    expect(add.text).toBe("X");
    // line numbers: del has only a base number, add only a current number
    expect(del.aNum).not.toBeNull();
    expect(del.bNum).toBeNull();
    expect(add.aNum).toBeNull();
    expect(add.bNum).not.toBeNull();
  });

  it("detects pure additions", () => {
    const r = diffLines("a\nb", "a\nb\nc\nd");
    expect(r.added).toBe(2);
    expect(r.removed).toBe(0);
    expect(r.rows.filter((x) => x.type === "add").map((x) => x.text)).toEqual(["c", "d"]);
  });

  it("detects pure deletions", () => {
    const r = diffLines("a\nb\nc\nd", "a\nd");
    expect(r.removed).toBe(2);
    expect(r.added).toBe(0);
    expect(r.rows.filter((x) => x.type === "del").map((x) => x.text)).toEqual(["b", "c"]);
  });

  it("keeps stable line numbering across same lines", () => {
    const r = diffLines("x\ny\nz", "x\nY\nz");
    const same = r.rows.filter((x) => x.type === "same");
    expect(same[0]).toMatchObject({ text: "x", aNum: 1, bNum: 1 });
    expect(same[1]).toMatchObject({ text: "z", aNum: 3, bNum: 3 });
  });
});
