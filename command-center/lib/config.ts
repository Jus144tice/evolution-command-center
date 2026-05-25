// Server-only: resolves where the experiment + supervisor live, and which
// interpreters launch the daemon. Everything defaults relative to the repo root
// (one level up from this Next app) and is overridable via env (.env.local).
import path from "node:path";

const repoRoot = path.resolve(process.cwd(), "..");

function fromRoot(val: string | undefined, def: string): string {
  const v = val ?? def;
  return path.isAbsolute(v) ? v : path.resolve(repoRoot, v);
}

export const paths = {
  repoRoot,
  experimentDir: fromRoot(process.env.EVO_EXPERIMENT_DIR, "experiment"),
  supervisor: fromRoot(process.env.EVO_SUPERVISOR, "supervisor/supervisor.py"),
  configPath: fromRoot(process.env.EVO_CONFIG, "config.json"),
  seedPath: fromRoot(process.env.EVO_SEED, "seed/organism.pl"),
  archivesDir: fromRoot(process.env.EVO_ARCHIVES, "archives"),
};

export const runtime = {
  python: process.env.EVO_PYTHON || "python",
  perl: process.env.EVO_PERL || "perl",
};

export const adminPassword = process.env.ADMIN_PASSWORD || "";

// Fields that may only be edited while the experiment is stopped (spec §11).
export const LOCKED_WHILE_RUNNING = [
  "mutation_rate",
  "max_generations",
  "max_children_per_organism",
  "max_total_processes",
  "max_total_disk_mb",
  "child_max_runtime_seconds",
];
