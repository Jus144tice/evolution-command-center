// Fixture-based tests for the filesystem reader (the data layer behind every API
// route + page). We build a small, deterministic experiment tree in a temp dir,
// point EVO_EXPERIMENT_DIR at it, and assert the shapes the UI relies on.
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let exp: string;
let mod: typeof import("./experiment");

function writeJson(p: string, obj: unknown) {
  fs.writeFileSync(p, JSON.stringify(obj, null, 2));
}

function orgDir(...parts: string[]) {
  return path.join(exp, ...parts);
}

function makeOrg(
  dir: string,
  status: Record<string, unknown>,
  opts: { source?: string; mutation?: Record<string, unknown> } = {},
) {
  fs.mkdirSync(path.join(dir, "children"), { recursive: true });
  writeJson(path.join(dir, "status.json"), status);
  if (opts.source !== undefined) fs.writeFileSync(path.join(dir, "organism.pl"), opts.source);
  if (opts.mutation) writeJson(path.join(dir, "mutation.json"), opts.mutation);
}

beforeAll(async () => {
  exp = fs.mkdtempSync(path.join(os.tmpdir(), "evo-exp-"));
  process.env.EVO_EXPERIMENT_DIR = exp;
  process.env.EVO_RUNNER = "local"; // liveness via daemon.pid (absent) -> not alive

  // global files
  writeJson(orgDir("state.json"), {
    status: "completed",
    mode: "run",
    pid: 4242,
    total_processes: 5,
    spawn_attempts: 9,
    live: 0,
    max_generation: 2,
    started_at: "2026-05-25T12:00:00Z",
    updated_at: "2026-05-25T12:01:00Z",
    resources: {
      cpu_percent: 12.5,
      memory_used_mb: 40.5,
      memory_limit_mb: 512,
      disk_used_mb: 0.4,
      disk_limit_mb: 100,
      process_count: 0,
      max_process_count: 50,
      uptime_seconds: 60,
    },
  });
  fs.writeFileSync(
    orgDir("timeseries.jsonl"),
    [
      JSON.stringify({
        ts: "2026-05-25T12:00:30Z",
        organisms: 3,
        viable: 1,
        failed: 1,
        rejected: 0,
        live: 2,
        total_processes: 3,
        max_generation: 1,
        avg_mutation_count: 4,
        disk_used_mb: 0.2,
        cpu_percent: 5,
        memory_used_mb: 20,
      }),
      JSON.stringify({
        ts: "2026-05-25T12:01:00Z",
        organisms: 5,
        viable: 3,
        failed: 1,
        rejected: 1,
        live: 0,
        total_processes: 5,
        max_generation: 2,
        avg_mutation_count: 12,
        disk_used_mb: 0.4,
        cpu_percent: 12.5,
        memory_used_mb: 40.5,
      }),
      "", // trailing blank line should be ignored
    ].join("\n"),
  );
  fs.writeFileSync(
    orgDir("events.log"),
    [
      JSON.stringify({ ts: "2026-05-25T12:00:01Z", event: "seed_started" }),
      JSON.stringify({ ts: "2026-05-25T12:01:00Z", event: "daemon_exit", status: "completed" }),
    ].join("\n") + "\n",
  );

  // seed (viable) with 3 children
  makeOrg(
    orgDir("seed"),
    {
      id: "seed",
      parent_id: null,
      generation: 0,
      status: "viable",
      source_hash: "aaa",
      children_attempted: 3,
      children_viable: 2,
      children_failed: 1,
      children_rejected: 0,
      process_index: 1,
      created_at: "2026-05-25T12:00:00Z",
      started_at: "2026-05-25T12:00:00Z",
      ended_at: "2026-05-25T12:00:50Z",
    },
    { source: "#!/usr/bin/perl\nmy $x = 1;\n" },
  );

  // child-1 viable, has a grandchild
  makeOrg(
    orgDir("seed", "children", "child-000001"),
    {
      id: "child-000001",
      parent_id: "seed",
      generation: 1,
      status: "viable",
      source_hash: "bbb",
      parent_hash: "aaa",
      children_attempted: 1,
      children_viable: 1,
      children_failed: 0,
      children_rejected: 0,
      process_index: 2,
    },
    {
      source: "#!/usr/bin/perl\n# mutant\n",
      mutation: {
        mutation_rate: 0.01,
        mutation_count: 5,
        parent_hash: "aaa",
        child_hash: "bbb",
        mutations: [],
      },
    },
  );

  makeOrg(
    orgDir("seed", "children", "child-000001", "children", "child-000001"),
    {
      id: "child-000001",
      parent_id: "child-000001",
      generation: 2,
      status: "viable",
      source_hash: "ddd",
      parent_hash: "bbb",
      children_attempted: 0,
      children_viable: 0,
      children_failed: 0,
      children_rejected: 0,
      process_index: 3,
    },
    {
      source: "#!/usr/bin/perl\n",
      mutation: {
        mutation_rate: 0.01,
        mutation_count: 3,
        parent_hash: "bbb",
        child_hash: "ddd",
        mutations: [],
      },
    },
  );

  // child-2 failed (source cleaned up: no organism.pl)
  makeOrg(
    orgDir("seed", "children", "child-000002"),
    {
      id: "child-000002",
      parent_id: "seed",
      generation: 1,
      status: "failed",
      source_hash: "ccc",
      parent_hash: "aaa",
      last_error: "nonzero_exit:255",
      process_index: 4,
    },
    {
      mutation: {
        mutation_rate: 0.01,
        mutation_count: 40,
        parent_hash: "aaa",
        child_hash: "ccc",
        mutations: [],
      },
    },
  );

  // child-3 rejected (identical clone)
  makeOrg(
    orgDir("seed", "children", "child-000003"),
    {
      id: "child-000003",
      parent_id: "seed",
      generation: 1,
      status: "rejected",
      source_hash: "aaa",
      parent_hash: "aaa",
      last_error: "identical_to_parent",
      process_index: null,
    },
    {
      mutation: {
        mutation_rate: 0.01,
        mutation_count: 0,
        parent_hash: "aaa",
        child_hash: "aaa",
        mutations: [],
      },
    },
  );

  mod = await import("./experiment");
});

afterAll(() => {
  fs.rmSync(exp, { recursive: true, force: true });
});

describe("listOrganisms", () => {
  it("walks the whole tree", () => {
    expect(mod.listOrganisms()).toHaveLength(5);
  });
});

describe("getTree", () => {
  it("builds a rooted tree with correct parent/child links", () => {
    const tree = mod.getTree();
    expect(tree).not.toBeNull();
    expect(tree!.organismId).toBe("seed");
    expect(tree!.children).toHaveLength(3);
    const c1 = tree!.children.find((c) => c.name === "child-000001")!;
    expect(c1.children).toHaveLength(1);
    expect(c1.children[0].generation).toBe(2);
  });
});

describe("getOrganism", () => {
  it("returns a fully shaped organism and resolves mutation metadata", () => {
    const c1 = mod.getOrganism("seed~children~child-000001");
    expect(c1).not.toBeNull();
    expect(c1!.generation).toBe(1);
    expect(c1!.status).toBe("viable");
    expect(c1!.parentId).toBe("seed");
    expect(c1!.mutationCount).toBe(5);
    expect(c1!.hasSource).toBe(true);
  });

  it("marks cleaned-up sources as absent", () => {
    const c2 = mod.getOrganism("seed~children~child-000002");
    expect(c2!.hasSource).toBe(false);
    expect(c2!.status).toBe("failed");
  });

  it("rejects path traversal and unknown ids", () => {
    expect(mod.getOrganism("..~..~secret")).toBeNull();
    expect(mod.getOrganism("nope")).toBeNull();
  });
});

describe("getChildren", () => {
  it("returns direct children only", () => {
    expect(mod.getChildren("seed")).toHaveLength(3);
    expect(mod.getChildren("seed~children~child-000001")).toHaveLength(1);
  });
});

describe("getGlobalStats", () => {
  it("aggregates counts, rates, median and lineage", () => {
    const s = mod.getGlobalStats();
    expect(s.totalOrganisms).toBe(5);
    expect(s.viableOrganisms).toBe(3);
    expect(s.failedOrganisms).toBe(1);
    expect(s.rejectedOrganisms).toBe(1);
    expect(s.maxGeneration).toBe(2);
    // mutation counts across [5,3,40,0] -> mean 12, median 4
    expect(s.averageMutationCount).toBe(12);
    expect(s.medianMutationCount).toBe(4);
    // evaluated = viable+failed = 4 -> 0.75 / 0.25
    expect(s.viabilityRate).toBe(0.75);
    expect(s.failureRate).toBe(0.25);
    expect(s.mostProlificOrganismName).toBe("seed");
    expect(s.mostProlificChildren).toBe(2);
    // deepest all-viable lineage: seed -> child1 -> grandchild
    expect(s.mostSuccessfulLineage).toHaveLength(3);
    expect(s.mostSuccessfulLineage[0]).toBe("seed");
  });
});

describe("getExperimentStatus", () => {
  it("reflects state.json + (not) alive", () => {
    const st = mod.getExperimentStatus();
    expect(st.status).toBe("completed");
    expect(st.daemonAlive).toBe(false);
    expect(st.totalOrganisms).toBe(5);
    expect(st.viableOrganisms).toBe(3);
    expect(st.currentGenerationDepth).toBe(2);
    expect(st.totalReproductionAttempts).toBe(9);
  });
});

describe("getSystemStats", () => {
  it("reads the resource sample and zeroes live counts when stopped", () => {
    const sys = mod.getSystemStats();
    expect(sys.memoryUsedMb).toBe(40.5);
    expect(sys.diskUsedMb).toBe(0.4);
    expect(sys.maxProcessCount).toBe(50);
    expect(sys.daemonAlive).toBe(false);
    expect(sys.activeProcessCount).toBe(0); // not alive -> 0 regardless of sample
  });
});

describe("getTimeseries", () => {
  it("parses JSONL and skips blank lines", () => {
    const pts = mod.getTimeseries();
    expect(pts).toHaveLength(2);
    expect(pts[1].organisms).toBe(5);
  });
});

describe("getRecentEvents", () => {
  it("returns events newest-first", () => {
    const ev = mod.getRecentEvents(10);
    expect(ev[0].event).toBe("daemon_exit");
  });
});

describe("getSource / getMutation / getLogs", () => {
  it("serves source for living organisms and reports absence otherwise", () => {
    const src = mod.getSource("seed");
    expect(src.exists).toBe(true);
    expect(src.source).toContain("#!/usr/bin/perl");
    expect(mod.getSource("seed~children~child-000002").exists).toBe(false);
  });

  it("returns mutation metadata", () => {
    expect(mod.getMutation("seed~children~child-000001")!.mutation_count).toBe(5);
    expect(mod.getMutation("seed")).toBeNull(); // seed has no mutation.json
  });
});

describe("liveness heartbeat (skew-immune, advancing)", () => {
  const statePath = () => path.join(exp, "state.json");
  let original: string;
  beforeAll(() => {
    original = fs.readFileSync(statePath(), "utf8");
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  afterAll(() => {
    fs.writeFileSync(statePath(), original); // restore the "completed" fixture
  });

  function writeState(s: Record<string, unknown>) {
    writeJson(statePath(), s);
  }

  it("is NOT alive when paused, regardless of freshness", () => {
    writeState({ status: "paused", updated_at: new Date().toISOString(), resources: {} });
    expect(mod.isDaemonAlive()).toBe(false);
    expect(mod.getExperimentStatus().status).toBe("paused");
  });

  it("is alive when running and the heartbeat keeps advancing", () => {
    writeState({ status: "running", updated_at: "2026-05-25T12:00:00Z", resources: {} });
    expect(mod.isDaemonAlive()).toBe(true); // first sighting of a running heartbeat
    writeState({ status: "running", updated_at: "2026-05-25T12:00:01Z", resources: {} });
    expect(mod.isDaemonAlive()).toBe(true); // advanced -> still alive
    expect(mod.getExperimentStatus().status).toBe("running");
  });

  it("reports error when running but the heartbeat stops advancing (host-clock timed)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));
    writeState({ status: "running", updated_at: "2026-05-25T12:00:00Z", resources: {} });
    expect(mod.isDaemonAlive()).toBe(true); // first sighting
    vi.setSystemTime(new Date("2030-01-01T00:00:20Z")); // 20s pass, same heartbeat
    expect(mod.isDaemonAlive()).toBe(false);
    expect(mod.getExperimentStatus().status).toBe("error");
  });
});
