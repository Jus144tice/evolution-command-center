import { describe, it, expect } from "vitest";
import { fmtInt, fmtPct, fmtMb, fmtNum, fmtDuration, timeAgo, fmtTime, shortHash } from "./format";

describe("fmtInt", () => {
  it("renders integers with grouping and a dash for null", () => {
    expect(fmtInt(0)).toBe("0");
    expect(fmtInt(1234)).toBe("1,234");
    expect(fmtInt(null)).toBe("–");
    expect(fmtInt(undefined)).toBe("–");
  });
});

describe("fmtPct", () => {
  it("formats a 0..1 ratio as a percentage", () => {
    expect(fmtPct(0)).toBe("0.0%");
    expect(fmtPct(0.4348)).toBe("43.5%");
    expect(fmtPct(1)).toBe("100.0%");
    expect(fmtPct(null)).toBe("–");
  });
});

describe("fmtMb", () => {
  it("formats MB and rolls over to GB", () => {
    expect(fmtMb(0.47)).toBe("0.5 MB");
    expect(fmtMb(2048)).toBe("2.00 GB");
    expect(fmtMb(null)).toBe("n/a");
  });
});

describe("fmtNum", () => {
  it("rounds to the requested precision", () => {
    expect(fmtNum(1.23456, 2)).toBe("1.23");
    expect(fmtNum(0.0006, 5)).toBe("0.00060");
    expect(fmtNum(null)).toBe("–");
  });
});

describe("fmtDuration", () => {
  it("formats seconds / minutes / hours", () => {
    expect(fmtDuration(5)).toBe("5s");
    expect(fmtDuration(75)).toBe("1m 15s");
    expect(fmtDuration(3725)).toBe("1h 2m");
    expect(fmtDuration(null)).toBe("–");
  });
});

describe("timeAgo", () => {
  it("buckets relative time", () => {
    const now = Date.now();
    expect(timeAgo(new Date(now - 2000).toISOString())).toBe("just now");
    expect(timeAgo(new Date(now - 30000).toISOString())).toBe("30s ago");
    expect(timeAgo(new Date(now - 5 * 60000).toISOString())).toBe("5m ago");
    expect(timeAgo(new Date(now - 3 * 3600000).toISOString())).toBe("3h ago");
    expect(timeAgo(null)).toBe("–");
    expect(timeAgo("not-a-date")).toBe("–");
  });
});

describe("fmtTime", () => {
  it("returns a dash for missing/invalid and a string for valid", () => {
    expect(fmtTime(null)).toBe("–");
    expect(fmtTime("nope")).toBe("–");
    expect(fmtTime("2026-05-25T12:00:00Z")).not.toBe("–");
  });
});

describe("shortHash", () => {
  it("truncates to 12 chars", () => {
    expect(shortHash("0123456789abcdef0123")).toBe("0123456789ab");
    expect(shortHash(null)).toBe("–");
    expect(shortHash("")).toBe("–");
  });
});
