// Server-only: the control plane. It NEVER touches an organism process. It writes
// intent to control.json (which the trusted daemon polls) and starts/stops the
// runtime via the runner backend (Docker by default). UI -> Supervisor boundary.
import fs from "node:fs";
import path from "node:path";
import { paths } from "./config";
import {
  isAlive,
  launch,
  terminate,
  requestStop,
  runnerMode,
  dockerAvailable,
  imageAvailable,
} from "./runner";

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitUntil(pred: () => boolean, timeoutMs: number, intervalMs = 200): Promise<boolean> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (pred()) return true;
    await sleep(intervalMs);
  }
  return pred();
}

function seedExists(): boolean {
  return fs.existsSync(path.join(paths.experimentDir, "seed", "status.json"));
}

function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-").replace("Z", "");
}

function renameWithRetry(from: string, to: string, attempts = 10) {
  for (let i = 0; i < attempts; i++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (e: any) {
      if (i === attempts - 1) throw e;
    }
    // brief wait for Windows / Docker to release the just-unmounted dir
    const end = Date.now() + 150;
    while (Date.now() < end) {
      /* spin */
    }
  }
}

export async function startExperiment(): Promise<{ ok: boolean; mode: string; message?: string }> {
  if (isAlive()) return { ok: true, mode: "already_running" };
  if (runnerMode === "docker") {
    if (!dockerAvailable())
      return {
        ok: false,
        mode: "",
        message: "Docker is not available — start Docker Desktop, or set EVO_RUNNER=local.",
      };
    if (!imageAvailable())
      return {
        ok: false,
        mode: "",
        message: "Image evolution-sim:latest not found — build it with: docker build -t evolution-sim .",
      };
  }
  const mode = seedExists() ? "resume" : "run";
  try {
    launch(mode);
  } catch (e: any) {
    return { ok: false, mode, message: "launch failed: " + (e?.message ?? String(e)) };
  }
  const up = await waitUntil(() => isAlive(), 12000);
  return up
    ? { ok: true, mode }
    : { ok: false, mode, message: "runtime did not come up — check Docker / image / logs" };
}

export async function stopExperiment(): Promise<{ ok: boolean; message?: string }> {
  if (!isAlive()) return { ok: true, message: "already stopped" };
  requestStop();
  let down = await waitUntil(() => !isAlive(), 30000);
  if (!down) {
    terminate(); // fallback: force the runtime down
    down = await waitUntil(() => !isAlive(), 10000);
  }
  await sleep(400); // let the daemon's final "paused" write flush to the host view
  return down ? { ok: true } : { ok: false, message: "runtime did not stop within timeout" };
}

export async function killExperiment(
  mode: "archive" | "hard" = "archive",
): Promise<{ ok: boolean; archivedTo?: string; message?: string }> {
  if (isAlive()) {
    requestStop();
    let down = await waitUntil(() => !isAlive(), 30000);
    if (!down) {
      terminate();
      down = await waitUntil(() => !isAlive(), 10000);
    }
    if (!down) return { ok: false, message: "runtime did not stop; not deleting anything" };
  }
  const exp = paths.experimentDir;
  if (!fs.existsSync(exp)) return { ok: true };
  if (mode === "archive") {
    fs.mkdirSync(paths.archivesDir, { recursive: true });
    const dest = path.join(paths.archivesDir, "experiment-" + timestamp());
    renameWithRetry(exp, dest);
    return { ok: true, archivedTo: dest };
  }
  fs.rmSync(exp, { recursive: true, force: true });
  return { ok: true };
}
