// Server-only: read/write the experiment config.json (spec §11). Some keys may
// only change while the experiment is stopped.
import fs from "node:fs";
import { paths, LOCKED_WHILE_RUNNING } from "./config";
import { isDaemonAlive } from "./experiment";

const EDITABLE = new Set([
  "mutation_rate",
  "max_generations",
  "max_children_per_organism",
  "max_total_processes",
  "max_total_disk_mb",
  "child_max_runtime_seconds",
  "minimum_viable_runtime_seconds",
  "reproduction_interval_seconds",
  "cleanup_failed_children",
  "delete_failed_source_only",
  "quarantine_failed_children",
]);

export function readConfig(): Record<string, any> {
  try {
    return JSON.parse(fs.readFileSync(paths.configPath, "utf8"));
  } catch {
    return {};
  }
}

export function configMeta() {
  return {
    locked: isDaemonAlive(),
    editableKeys: [...EDITABLE],
    lockedWhileRunning: LOCKED_WHILE_RUNNING,
  };
}

export function updateConfig(updates: Record<string, any>): { ok: boolean; message?: string; config?: any } {
  const running = isDaemonAlive();
  const cfg = readConfig();
  for (const [k, v] of Object.entries(updates)) {
    if (!EDITABLE.has(k)) return { ok: false, message: `field "${k}" is not editable` };
    if (running && LOCKED_WHILE_RUNNING.includes(k)) {
      return { ok: false, message: `"${k}" can only change while the experiment is stopped` };
    }
    if (typeof cfg[k] === "number" || ["mutation_rate"].includes(k)) {
      const n = Number(v);
      if (Number.isNaN(n)) return { ok: false, message: `"${k}" must be a number` };
      cfg[k] = n;
    } else if (typeof cfg[k] === "boolean") {
      cfg[k] = Boolean(v);
    } else {
      cfg[k] = v;
    }
  }
  try {
    fs.writeFileSync(paths.configPath, JSON.stringify(cfg, null, 2) + "\n");
  } catch (e: any) {
    return { ok: false, message: "could not write config.json: " + String(e?.message ?? e) };
  }
  return { ok: true, config: cfg };
}
