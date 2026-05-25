"use client";

import { useState } from "react";
import { useExperiment } from "./ExperimentProvider";
import StatusBadge from "./StatusBadge";
import KillDialog from "./KillDialog";
import { fmtMb, fmtInt } from "@/lib/format";

export default function Sidebar() {
  const exp = useExperiment();
  const [killOpen, setKillOpen] = useState(false);
  const [pw, setPw] = useState("");

  const status = exp.status?.status ?? "not_started";
  const exists = status !== "not_started";
  const running = status === "running" || status === "stopping";
  const canStart = !running && exp.busy === null;
  const canStop = running && exp.busy === null;
  const canKill = exists && exp.busy === null;

  const startLabel =
    exp.busy === "start" ? "Starting…" : status === "paused" || status === "completed" ? "Resume" : "Start";

  return (
    <aside className="flex w-64 shrink-0 flex-col gap-4 overflow-y-auto border-r border-neutral-800 bg-neutral-950 p-4">
      <div>
        <div className="text-[11px] uppercase tracking-wider text-neutral-500">Experiment</div>
        <div className="mt-1.5">
          <StatusBadge status={status} dot />
        </div>
        <div className="mt-1 flex items-center gap-1.5 text-xs text-neutral-500">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: exp.connected ? "#22c55e" : "#ef4444" }}
          />
          {exp.connected ? "live" : "disconnected"}
          {exp.status?.mode ? ` · ${exp.status.mode}` : ""}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <button
          disabled={!canStart}
          onClick={exp.start}
          className="rounded bg-emerald-600 px-3 py-2 text-sm font-medium text-white enabled:hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {startLabel}
        </button>
        <button
          disabled={!canStop}
          onClick={exp.stop}
          className="rounded bg-yellow-600 px-3 py-2 text-sm font-medium text-white enabled:hover:bg-yellow-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {exp.busy === "stop" ? "Stopping…" : "Stop (pause)"}
        </button>
        <button
          disabled={!canKill}
          onClick={() => setKillOpen(true)}
          className="rounded border border-red-600/60 px-3 py-2 text-sm font-medium text-red-400 enabled:hover:bg-red-950 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Kill / Reset…
        </button>
      </div>

      <div className="border-t border-neutral-800 pt-3">
        <div className="text-[11px] uppercase tracking-wider text-neutral-500">Quick metrics</div>
        <dl className="mt-2 space-y-1.5 text-sm">
          <Row label="Population" value={fmtInt(exp.status?.totalOrganisms)} />
          <Row label="Running" value={fmtInt(exp.status?.runningOrganisms)} accent="#22c55e" />
          <Row label="Viable" value={fmtInt(exp.status?.viableOrganisms)} accent="#16a34a" />
          <Row label="Failed" value={fmtInt(exp.status?.failedOrganisms)} accent="#ef4444" />
          <Row label="Rejected" value={fmtInt(exp.status?.rejectedOrganisms)} accent="#9ca3af" />
          <Row label="Gen depth" value={fmtInt(exp.status?.currentGenerationDepth)} />
          <Row label="Attempts" value={fmtInt(exp.status?.totalReproductionAttempts)} />
          <Row label="Processes" value={fmtInt(exp.system?.activeProcessCount)} />
          <Row label="Disk" value={fmtMb(exp.system?.diskUsedMb)} />
        </dl>
      </div>

      {exp.authRequired && !exp.hasPassword && (
        <div className="border-t border-neutral-800 pt-3">
          <div className="text-[11px] uppercase tracking-wider text-neutral-500">Admin login</div>
          <input
            type="password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="password"
            className="mt-2 w-full rounded border border-neutral-700 bg-neutral-950 px-2 py-1.5 text-sm outline-none focus:border-neutral-500"
          />
          <button
            onClick={() => exp.login(pw).then((ok) => ok && setPw(""))}
            className="mt-2 w-full rounded bg-neutral-800 px-3 py-1.5 text-sm hover:bg-neutral-700"
          >
            Unlock controls
          </button>
        </div>
      )}

      <div className="mt-auto text-[11px] leading-relaxed text-neutral-600">
        Local-only · bound to 127.0.0.1. The UI never runs organism code — all actions go through the
        supervisor.
      </div>

      <KillDialog
        open={killOpen}
        busy={exp.busy === "kill"}
        onClose={() => setKillOpen(false)}
        onConfirm={(mode) => {
          setKillOpen(false);
          exp.kill(mode);
        }}
      />
    </aside>
  );
}

function Row({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-neutral-500">{label}</dt>
      <dd className="font-medium tabular-nums" style={accent ? { color: accent } : undefined}>
        {value}
      </dd>
    </div>
  );
}
