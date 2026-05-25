// Server-only: reads the experiment's metadata files (the filesystem is the source
// of truth, spec §8) and shapes them into the API's data model. Never executes
// organism code; only reads JSON/logs the trusted daemon produced.
import fs from "node:fs";
import path from "node:path";
import { paths } from "./config";
import { isAlive } from "./runner";
import type {
  Organism,
  TreeNode,
  ExperimentStatus,
  ExperimentState,
  GlobalStats,
  SystemStats,
  TimeseriesPoint,
  ExperimentEvent,
  LogBundle,
} from "./types";

const EXP = paths.experimentDir;

// ----------------------------------------------------------------------------- //
function readJson<T = any>(p: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as T;
  } catch {
    return null;
  }
}

function fileExists(p: string): boolean {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
}

export function pathToId(absDir: string): string {
  const rel = path.relative(EXP, absDir);
  return rel === "" ? "root" : rel.split(path.sep).join("~");
}

export function idToDir(id: string): string {
  const rel = id === "root" ? "" : id.split("~").join(path.sep);
  const abs = path.resolve(EXP, rel);
  if (abs !== EXP && !abs.startsWith(EXP + path.sep)) {
    throw new Error("invalid organism id");
  }
  return abs;
}

function parentOrgDir(dir: string): string | null {
  // An organism dir is either <exp>/seed or <...>/children/<child>. Its parent
  // organism dir is two levels up, when the immediate parent is a "children" dir.
  if (path.basename(path.dirname(dir)) === "children") {
    return path.dirname(path.dirname(dir));
  }
  return null;
}

function* walkStatusDirs(dir: string): Generator<string> {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  if (entries.some((e) => e.isFile() && e.name === "status.json")) {
    yield dir;
  }
  for (const e of entries) {
    if (e.isDirectory() && e.name !== "spool" && e.name !== "quarantine") {
      yield* walkStatusDirs(path.join(dir, e.name));
    }
  }
}

function toOrganism(dir: string): Organism {
  const s: any = readJson(path.join(dir, "status.json")) ?? {};
  const m: any = readJson(path.join(dir, "mutation.json"));
  const parent = parentOrgDir(dir);
  return {
    id: pathToId(dir),
    name: s.id ?? path.basename(dir),
    parentId: parent ? pathToId(parent) : null,
    parentName: s.parent_id ?? null,
    generation: s.generation ?? 0,
    status: s.status ?? "unknown",
    path: path.relative(EXP, dir).split(path.sep).join("/") || "seed",
    sourceHash: s.source_hash ?? null,
    parentHash: s.parent_hash ?? null,
    mutationRate: m?.mutation_rate ?? null,
    mutationCount: m?.mutation_count ?? null,
    createdAt: s.created_at ?? null,
    startedAt: s.started_at ?? null,
    endedAt: s.ended_at ?? null,
    endedReason: s.ended_reason ?? null,
    runtimeSeconds: s.duration_seconds ?? null,
    exitCode: s.exit_code ?? null,
    processIndex: s.process_index ?? null,
    lastError: s.last_error ?? null,
    lastReproductionAt: s.last_reproduction_at ?? null,
    childrenAttempted: s.children_attempted ?? 0,
    childrenViable: s.children_viable ?? 0,
    childrenFailed: s.children_failed ?? 0,
    childrenRejected: s.children_rejected ?? 0,
    hasSource: fileExists(path.join(dir, "organism.pl")),
  };
}

// ----------------------------------------------------------------------------- //
export function experimentExists(): boolean {
  return fileExists(path.join(EXP, "seed", "status.json"));
}

export function listOrganisms(): Organism[] {
  if (!fileExists(EXP)) return [];
  return [...walkStatusDirs(EXP)].map(toOrganism);
}

export function getOrganism(id: string): Organism | null {
  let dir: string;
  try {
    dir = idToDir(id);
  } catch {
    return null;
  }
  if (!fileExists(path.join(dir, "status.json"))) return null;
  return toOrganism(dir);
}

export function getChildren(id: string): Organism[] {
  return listOrganisms().filter((o) => o.parentId === id);
}

export function getTree(orgs?: Organism[]): TreeNode | null {
  const all = orgs ?? listOrganisms();
  if (!all.length) return null;
  const byId = new Map<string, TreeNode>();
  for (const o of all) {
    byId.set(o.id, {
      organismId: o.id,
      name: o.name,
      parentId: o.parentId,
      generation: o.generation,
      status: o.status,
      childrenViable: o.childrenViable,
      childrenFailed: o.childrenFailed,
      childrenRejected: o.childrenRejected,
      children: [],
    });
  }
  let root: TreeNode | null = null;
  for (const node of byId.values()) {
    if (node.parentId && byId.has(node.parentId)) {
      byId.get(node.parentId)!.children.push(node);
    } else if (!node.parentId) {
      root = node;
    }
  }
  for (const node of byId.values()) {
    node.children.sort((a, b) => a.name.localeCompare(b.name));
  }
  return root;
}

// ----------------------------------------------------------------------------- //
export function getDaemonPid(): number | null {
  const p: any = readJson(path.join(EXP, "daemon.pid"));
  return p?.pid ?? null;
}

// Liveness is backend-aware: a host PID check for the local runner, or a
// `docker ps` check when the experiment runs in its container.
export function isDaemonAlive(): boolean {
  return isAlive();
}

export function getState(): any {
  return readJson(path.join(EXP, "state.json")) ?? {};
}

export function getExperimentStatus(orgs?: Organism[]): ExperimentStatus {
  const all = orgs ?? listOrganisms();
  const empty: ExperimentStatus = {
    status: "not_started",
    mode: null,
    startedAt: null,
    updatedAt: null,
    daemonAlive: false,
    totalOrganisms: 0,
    runningOrganisms: 0,
    viableOrganisms: 0,
    failedOrganisms: 0,
    rejectedOrganisms: 0,
    totalReproductionAttempts: 0,
    currentGenerationDepth: 0,
  };
  if (!experimentExists()) return empty;

  const state = getState();
  const alive = isDaemonAlive();
  let status: ExperimentState = (state.status as ExperimentState) ?? "error";
  if (!alive && (status === "running" || status === "stopping")) {
    status = "error"; // daemon vanished without writing a terminal status
  }

  const viable = all.filter((o) => o.status === "viable").length;
  const failed = all.filter((o) => o.status === "failed").length;
  const rejected = all.filter((o) => o.status === "rejected").length;
  const running = alive ? (state.live ?? 0) : all.filter((o) => o.status === "running").length;
  const maxGen = all.reduce((m, o) => Math.max(m, o.generation || 0), 0);

  return {
    status,
    mode: state.mode ?? null,
    startedAt: state.started_at ?? null,
    updatedAt: state.updated_at ?? null,
    daemonAlive: alive,
    totalOrganisms: all.length,
    runningOrganisms: running,
    viableOrganisms: viable,
    failedOrganisms: failed,
    rejectedOrganisms: rejected,
    totalReproductionAttempts: state.spawn_attempts ?? 0,
    currentGenerationDepth: maxGen,
  };
}

// ----------------------------------------------------------------------------- //
function median(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function getGlobalStats(orgs?: Organism[], prebuiltTree?: TreeNode | null): GlobalStats {
  const all = orgs ?? listOrganisms();
  const viable = all.filter((o) => o.status === "viable");
  const failed = all.filter((o) => o.status === "failed");
  const rejected = all.filter((o) => o.status === "rejected");
  const running = all.filter((o) => o.status === "running");
  const mutCounts = all.map((o) => o.mutationCount).filter((n): n is number => typeof n === "number");
  const mutRates = all.map((o) => o.mutationRate).filter((n): n is number => typeof n === "number");
  const evaluated = viable.length + failed.length; // attempts that actually ran
  const totalChildrenOfViable = viable.reduce((s, o) => s + o.childrenViable, 0);

  let mostProlific: Organism | null = null;
  for (const o of all) {
    if (!mostProlific || o.childrenViable > mostProlific.childrenViable) mostProlific = o;
  }

  // Most successful lineage: root->tip path maximising the number of viable nodes,
  // tie-broken by depth.
  const tree = prebuiltTree !== undefined ? prebuiltTree : getTree(all);
  let bestPath: string[] = [];
  let bestScore = -1;
  const dfs = (node: TreeNode | null, pathIds: string[], viableCount: number) => {
    if (!node) return;
    const ids = [...pathIds, node.organismId];
    const vc = viableCount + (node.status === "viable" ? 1 : 0);
    const score = vc * 1000 + ids.length;
    if (score > bestScore) {
      bestScore = score;
      bestPath = ids;
    }
    for (const c of node.children) dfs(c, ids, vc);
  };
  dfs(tree, [], 0);

  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

  return {
    totalOrganisms: all.length,
    viableOrganisms: viable.length,
    failedOrganisms: failed.length,
    rejectedOrganisms: rejected.length,
    runningOrganisms: running.length,
    totalReproductionAttempts: getState().spawn_attempts ?? all.length - 1,
    averageMutationRate: round(avg(mutRates), 5),
    averageMutationCount: round(avg(mutCounts), 2),
    medianMutationCount: round(median(mutCounts), 2),
    maxGeneration: all.reduce((m, o) => Math.max(m, o.generation || 0), 0),
    averageChildrenPerViable: round(viable.length ? totalChildrenOfViable / viable.length : 0, 2),
    viabilityRate: round(evaluated ? viable.length / evaluated : 0, 4),
    failureRate: round(evaluated ? failed.length / evaluated : 0, 4),
    mostProlificOrganismId: mostProlific && mostProlific.childrenViable > 0 ? mostProlific.id : null,
    mostProlificOrganismName: mostProlific && mostProlific.childrenViable > 0 ? mostProlific.name : null,
    mostProlificChildren: mostProlific ? mostProlific.childrenViable : 0,
    mostSuccessfulLineage: bestPath,
  };
}

function round(n: number, d: number): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

// ----------------------------------------------------------------------------- //
export function getSystemStats(): SystemStats {
  const state = getState();
  const r = state.resources ?? {};
  const alive = isDaemonAlive();
  return {
    cpuPercent: r.cpu_percent ?? null,
    memoryUsedMb: r.memory_used_mb ?? null,
    memoryLimitMb: r.memory_limit_mb ?? 512,
    diskUsedMb: r.disk_used_mb ?? 0,
    diskLimitMb: r.disk_limit_mb ?? 0,
    activeProcessCount: alive ? (r.process_count ?? state.live ?? 0) : 0,
    maxProcessCount: r.max_process_count ?? 0,
    containerUptimeSeconds: alive ? (r.uptime_seconds ?? 0) : 0,
    daemonAlive: alive,
  };
}

export function getTimeseries(limit = 1000): TimeseriesPoint[] {
  const p = path.join(EXP, "timeseries.jsonl");
  let raw: string;
  try {
    raw = fs.readFileSync(p, "utf8");
  } catch {
    return [];
  }
  const lines = raw.split("\n").filter(Boolean);
  const out: TimeseriesPoint[] = [];
  for (const line of lines.slice(-limit)) {
    try {
      out.push(JSON.parse(line));
    } catch {
      /* skip partial line */
    }
  }
  return out;
}

export function getRecentEvents(n = 20): ExperimentEvent[] {
  const p = path.join(EXP, "events.log");
  let raw: string;
  try {
    raw = fs.readFileSync(p, "utf8");
  } catch {
    return [];
  }
  const lines = raw.split("\n").filter(Boolean);
  const out: ExperimentEvent[] = [];
  for (const line of lines.slice(-n)) {
    try {
      out.push(JSON.parse(line));
    } catch {
      /* skip */
    }
  }
  return out.reverse();
}

// ----------------------------------------------------------------------------- //
function tailFile(p: string, maxChars = 200_000): string {
  try {
    const text = fs.readFileSync(p, "utf8");
    return text.length > maxChars ? "... (truncated) ...\n" + text.slice(text.length - maxChars) : text;
  } catch {
    return "";
  }
}

export function getSource(id: string): { source: string; exists: boolean; hash: string | null } {
  const dir = idToDir(id);
  const org = toOrganism(dir);
  const p = path.join(dir, "organism.pl");
  if (!fileExists(p)) return { source: "", exists: false, hash: org.sourceHash };
  let source = "";
  try {
    source = fs.readFileSync(p, "utf8");
  } catch {
    /* */
  }
  return { source, exists: true, hash: org.sourceHash };
}

export function getMutation(id: string): any | null {
  return readJson(path.join(idToDir(id), "mutation.json"));
}

export function getLogs(id: string): LogBundle {
  const dir = idToDir(id);
  return {
    stdout: tailFile(path.join(dir, "stdout.log")),
    stderr: tailFile(path.join(dir, "stderr.log")),
    events: tailFile(path.join(dir, "events.log")),
  };
}
