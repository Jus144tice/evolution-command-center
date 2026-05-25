// Builds a deterministic, read-only fixture experiment so the e2e tests have a
// real tree to render without ever running organism code. Regenerated each run.
import fs from "node:fs";
import path from "node:path";

export const FIXTURE_DIR = path.resolve(process.cwd(), "e2e", ".fixture");

function wj(p: string, o: unknown) {
  fs.writeFileSync(p, JSON.stringify(o, null, 2));
}

function org(
  dir: string,
  status: Record<string, unknown>,
  source?: string,
  mutation?: Record<string, unknown>,
) {
  fs.mkdirSync(path.join(dir, "children"), { recursive: true });
  wj(path.join(dir, "status.json"), status);
  if (source !== undefined) fs.writeFileSync(path.join(dir, "organism.pl"), source);
  if (mutation) wj(path.join(dir, "mutation.json"), mutation);
}

export function buildFixture(root: string = FIXTURE_DIR) {
  fs.rmSync(root, { recursive: true, force: true });
  fs.mkdirSync(root, { recursive: true });

  wj(path.join(root, "state.json"), {
    status: "completed",
    mode: "run",
    pid: 1,
    total_processes: 4,
    spawn_attempts: 6,
    live: 0,
    max_generation: 1,
    started_at: "2026-05-25T12:00:00Z",
    updated_at: "2026-05-25T12:01:00Z",
    resources: {
      cpu_percent: 8,
      memory_used_mb: 35,
      memory_limit_mb: 512,
      disk_used_mb: 0.3,
      disk_limit_mb: 100,
      process_count: 0,
      max_process_count: 50,
      uptime_seconds: 60,
    },
  });

  fs.writeFileSync(
    path.join(root, "timeseries.jsonl"),
    [
      JSON.stringify({
        ts: "2026-05-25T12:00:30Z",
        organisms: 2,
        viable: 1,
        failed: 0,
        rejected: 0,
        live: 1,
        total_processes: 2,
        max_generation: 0,
        avg_mutation_count: 3,
        disk_used_mb: 0.1,
        cpu_percent: 4,
        memory_used_mb: 20,
      }),
      JSON.stringify({
        ts: "2026-05-25T12:01:00Z",
        organisms: 4,
        viable: 2,
        failed: 1,
        rejected: 1,
        live: 0,
        total_processes: 4,
        max_generation: 1,
        avg_mutation_count: 11,
        disk_used_mb: 0.3,
        cpu_percent: 8,
        memory_used_mb: 35,
      }),
    ].join("\n") + "\n",
  );
  fs.writeFileSync(
    path.join(root, "events.log"),
    JSON.stringify({ ts: "2026-05-25T12:01:00Z", event: "daemon_exit", status: "completed" }) + "\n",
  );

  org(
    path.join(root, "seed"),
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
    },
    "#!/usr/bin/perl\nmy $x = 1;\n",
  );
  org(
    path.join(root, "seed", "children", "child-000001"),
    {
      id: "child-000001",
      parent_id: "seed",
      generation: 1,
      status: "viable",
      source_hash: "bbb",
      parent_hash: "aaa",
      children_attempted: 0,
      children_viable: 0,
      children_failed: 0,
      children_rejected: 0,
      process_index: 2,
    },
    "#!/usr/bin/perl\n# mutant\n",
    { mutation_rate: 0.01, mutation_count: 5, parent_hash: "aaa", child_hash: "bbb", mutations: [] },
  );
  org(
    path.join(root, "seed", "children", "child-000002"),
    {
      id: "child-000002",
      parent_id: "seed",
      generation: 1,
      status: "failed",
      source_hash: "ccc",
      parent_hash: "aaa",
      last_error: "nonzero_exit:255",
      process_index: 3,
    },
    undefined,
    { mutation_rate: 0.01, mutation_count: 30, parent_hash: "aaa", child_hash: "ccc", mutations: [] },
  );
  org(
    path.join(root, "seed", "children", "child-000003"),
    {
      id: "child-000003",
      parent_id: "seed",
      generation: 1,
      status: "rejected",
      source_hash: "aaa",
      parent_hash: "aaa",
      last_error: "identical_to_parent",
    },
    undefined,
    { mutation_rate: 0.01, mutation_count: 0, parent_hash: "aaa", child_hash: "aaa", mutations: [] },
  );
}

export default async function globalSetup() {
  buildFixture();
}
