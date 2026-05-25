import { describe, it, expect } from "vitest";
import { statusHex, statusLabel, STATUS_HEX } from "./status";

describe("statusHex", () => {
  it("maps known statuses and falls back to the unknown color", () => {
    expect(statusHex("viable")).toBe(STATUS_HEX.viable);
    expect(statusHex("failed")).toBe("#ef4444");
    expect(statusHex("rejected")).toBe("#9ca3af");
    expect(statusHex("something-weird")).toBe(STATUS_HEX.unknown);
    expect(statusHex(null)).toBe(STATUS_HEX.unknown);
    expect(statusHex(undefined)).toBe(STATUS_HEX.unknown);
  });
});

describe("statusLabel", () => {
  it("humanizes known statuses and passes through unknown", () => {
    expect(statusLabel("not_started")).toBe("Not Started");
    expect(statusLabel("viable")).toBe("Viable");
    expect(statusLabel("weird")).toBe("weird");
    expect(statusLabel(null)).toBe("Unknown");
  });
});
