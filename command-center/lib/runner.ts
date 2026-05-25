// Server-only: launches/observes the experiment runtime. Two backends:
//   - "docker" (default): runs the supervisor daemon inside the sandboxed
//     evolution-sim container (--network none + memory/cpu/pid caps, read-only FS,
//     non-root). ALL mutating organism code executes only here.
//   - "local": spawns the supervisor with the host python/perl (dev only).
// The experiment directory is shared between host (command center reads it) and
// container (daemon writes it) as a bind mount, so the filesystem stays the
// source of truth either way.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { paths, runtime } from "./config";

const MODE = (process.env.EVO_RUNNER || "docker").toLowerCase();
const IMAGE = process.env.EVO_IMAGE || "evolution-sim:latest";
const CONTAINER = process.env.EVO_CONTAINER || "evolution-experiment";

// The supervisor rewrites state.json every tick; treat the experiment as alive if
// that heartbeat is fresh and its status is active. This is the hot-path liveness
// check (called by every status request + SSE tick), so it must be cheap: a single
// file read, never `docker ps` (which is slow/flaky under load and made the
// dashboard flap to "Error"). The supervisor outranks the idle-class organisms, so
// its heartbeat stays current even when the experiment is busy.
const HEARTBEAT_STALE_MS = 8000;

export const runnerMode: "docker" | "local" = MODE === "local" ? "local" : "docker";

function readConfig(): any {
  try {
    return JSON.parse(fs.readFileSync(paths.configPath, "utf8"));
  } catch {
    return {};
  }
}

// Docker on Windows accepts forward-slashed absolute paths for -v mounts.
function toMount(p: string): string {
  return p.replace(/\\/g, "/");
}

function readPid(): number | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(paths.experimentDir, "daemon.pid"), "utf8")).pid ?? null;
  } catch {
    return null;
  }
}

function docker(args: string[], capture = false): string {
  return (
    execFileSync("docker", args, {
      encoding: "utf8",
      stdio: capture ? ["ignore", "pipe", "ignore"] : "ignore",
    }) ?? ""
  );
}

function readState(): any {
  try {
    return JSON.parse(fs.readFileSync(path.join(paths.experimentDir, "state.json"), "utf8"));
  } catch {
    return null;
  }
}

// Remembers the last heartbeat we saw + the host time we saw it. Liveness is
// "the heartbeat advanced recently", using only timestamp EQUALITY and host-clock
// deltas — so it is immune to container/host clock skew (Docker Desktop's WSL2 VM
// clock can drift behind the host, which would fool an absolute-age check).
let lastHeartbeat = { stamp: "", at: 0 };

// --------------------------------------------------------------------------- //
export function isAlive(): boolean {
  const s = readState();
  if (!s || (s.status !== "running" && s.status !== "stopping")) {
    lastHeartbeat = { stamp: "", at: 0 };
    return false;
  }
  const stamp = String(s.updated_at ?? "");
  const now = Date.now();
  if (stamp !== lastHeartbeat.stamp) {
    lastHeartbeat = { stamp, at: now }; // advanced since last look -> alive
    return true;
  }
  return now - lastHeartbeat.at < HEARTBEAT_STALE_MS; // frozen for too long -> dead
}

export function dockerAvailable(): boolean {
  if (runnerMode === "local") return true;
  try {
    docker(["version", "--format", "{{.Server.Version}}"]);
    return true;
  } catch {
    return false;
  }
}

export function imageAvailable(): boolean {
  if (runnerMode === "local") return true;
  try {
    return docker(["images", "-q", IMAGE], true).trim().length > 0;
  } catch {
    return false;
  }
}

// --------------------------------------------------------------------------- //
export function launch(mode: "run" | "resume"): void {
  fs.mkdirSync(paths.experimentDir, { recursive: true });
  if (runnerMode === "local") return launchLocal(mode);
  return launchDocker(mode);
}

function launchLocal(mode: "run" | "resume") {
  const args = [
    paths.supervisor,
    mode,
    "--experiment",
    paths.experimentDir,
    "--config",
    paths.configPath,
    "--seed",
    paths.seedPath,
  ];
  const child = spawn(runtime.python, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: {
      ...process.env,
      EVO_PERL: runtime.perl,
      EVO_EXPERIMENT_DIR: paths.experimentDir,
      EVO_CONFIG: paths.configPath,
      EVO_SEED: paths.seedPath,
    },
  });
  child.unref();
}

function launchDocker(mode: "run" | "resume") {
  const cfg = readConfig();
  const mem = `${Math.round(Number(cfg.memory_limit_mb) || 512)}m`;
  const maxProc = Number(cfg.max_total_processes) || 100;
  const pids = String(Math.max(128, maxProc + 32));
  const cpus = process.env.EVO_CPUS || "1.0";

  // Clear any stale (exited) container of the same name.
  try {
    docker(["rm", "-f", CONTAINER]);
  } catch {
    /* none */
  }

  const args = [
    "run",
    "-d",
    "--name",
    CONTAINER,
    "--rm",
    // --- safety envelope (spec §11): the mutating code is fully sandboxed ---
    "--network",
    "none",
    "--memory",
    mem,
    "--memory-swap",
    mem,
    "--cpus",
    cpus,
    "--pids-limit",
    pids,
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "--read-only",
    "--tmpfs",
    "/tmp:size=64m",
    "-e",
    "PYTHONDONTWRITEBYTECODE=1",
    // shared experiment dir (host <-> container) + host config (read-only)
    "-v",
    `${toMount(paths.experimentDir)}:/experiment`,
    "-v",
    `${toMount(paths.configPath)}:/app/config.json:ro`,
    IMAGE,
    mode,
    "--experiment",
    "/experiment",
    "--config",
    "/app/config.json",
  ];
  docker(args);
}

// Graceful stop. For docker we use `docker stop` (SIGTERM to the daemon, which is
// PID 1) rather than the control.json file, because host->container bind-mount
// writes don't propagate promptly enough for a responsive stop. The daemon's
// signal handler shuts down cleanly (reaps organisms, writes "paused"). For local
// we drop a control.json command (same filesystem, seen immediately).
export function requestStop(): void {
  if (runnerMode === "local") {
    fs.mkdirSync(paths.experimentDir, { recursive: true });
    const tmp = path.join(paths.experimentDir, "control.json.tmp");
    fs.writeFileSync(tmp, JSON.stringify({ command: "stop", ts: new Date().toISOString() }));
    fs.renameSync(tmp, path.join(paths.experimentDir, "control.json"));
    return;
  }
  try {
    docker(["stop", "-t", "25", CONTAINER]); // blocks until stopped (SIGTERM, then SIGKILL after 25s)
  } catch {
    /* not running */
  }
}

// Force the runtime down (fallback if graceful stop times out).
export function terminate(): void {
  if (runnerMode === "local") {
    const pid = readPid();
    if (pid) {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        /* gone */
      }
    }
    return;
  }
  try {
    docker(["rm", "-f", CONTAINER]);
  } catch {
    /* none */
  }
}
