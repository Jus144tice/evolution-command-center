"use client";

import { useExperiment } from "@/components/ExperimentProvider";
import MetricCard from "@/components/MetricCard";
import StatusBadge from "@/components/StatusBadge";
import EventFeed from "@/components/EventFeed";
import { fmtInt, fmtPct, fmtMb, fmtDuration } from "@/lib/format";

function Bar({
  label,
  used,
  limit,
  unit,
}: {
  label: string;
  used: number | null;
  limit: number;
  unit: string;
}) {
  const pct = used != null && limit ? Math.min(100, (used / limit) * 100) : 0;
  const danger = pct >= 90;
  const warn = pct >= 75;
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-neutral-400">{label}</span>
        <span className="tabular-nums text-neutral-500">
          {used == null ? "n/a" : `${used.toFixed(unit === "" ? 0 : 1)}${unit}`}
          {limit ? ` / ${limit}${unit}` : ""}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded bg-neutral-800">
        <div
          className="h-full rounded transition-all"
          style={{
            width: `${pct}%`,
            backgroundColor: danger ? "#ef4444" : warn ? "#eab308" : "#22c55e",
          }}
        />
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { status, system, stats, recentEvents } = useExperiment();
  const s = status;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Command Center</h1>
        <p className="text-sm text-neutral-500">Live state of the self-replication experiment.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <MetricCard label="Status" value={<StatusBadge status={s?.status ?? "not_started"} dot />} />
        <MetricCard
          label="Population"
          value={fmtInt(s?.totalOrganisms)}
          sub={`${fmtInt(s?.runningOrganisms)} running`}
        />
        <MetricCard
          label="Viable"
          value={fmtInt(s?.viableOrganisms)}
          accent="#16a34a"
          sub={`viability ${fmtPct(stats?.viabilityRate)}`}
        />
        <MetricCard
          label="Failed"
          value={fmtInt(s?.failedOrganisms)}
          accent="#ef4444"
          sub={`failure ${fmtPct(stats?.failureRate)}`}
        />
        <MetricCard
          label="Rejected"
          value={fmtInt(s?.rejectedOrganisms)}
          accent="#9ca3af"
          sub="identical clones"
        />
        <MetricCard
          label="Generation"
          value={fmtInt(s?.currentGenerationDepth)}
          sub={`${fmtInt(s?.totalReproductionAttempts)} attempts`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-4 lg:col-span-1">
          <div className="mb-3 text-sm font-medium">Resource usage</div>
          <div className="space-y-3">
            <Bar label="CPU" used={system?.cpuPercent ?? null} limit={100} unit="%" />
            <Bar
              label="RAM"
              used={system?.memoryUsedMb ?? null}
              limit={system?.memoryLimitMb ?? 512}
              unit=" MB"
            />
            <Bar label="Disk" used={system?.diskUsedMb ?? 0} limit={system?.diskLimitMb ?? 0} unit=" MB" />
            <Bar
              label="Processes"
              used={system?.activeProcessCount ?? 0}
              limit={system?.maxProcessCount ?? 0}
              unit=""
            />
          </div>
          <div className="mt-3 text-xs text-neutral-600">
            Uptime: {fmtDuration(system?.containerUptimeSeconds)}
            {system && system.cpuPercent == null && (
              <span className="ml-1">· CPU/RAM need psutil or Docker stats</span>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-4 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-sm font-medium">Recent events</div>
            <div className="text-xs text-neutral-600">live</div>
          </div>
          <EventFeed events={recentEvents} />
        </div>
      </div>

      {stats?.mostSuccessfulLineage && stats.mostSuccessfulLineage.length > 1 && (
        <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-4">
          <div className="mb-1 text-sm font-medium">Most successful lineage</div>
          <div className="text-xs text-neutral-500">
            {stats.mostSuccessfulLineage.length} organisms deep · most prolific:{" "}
            <span className="text-neutral-300">{stats.mostProlificOrganismName ?? "—"}</span> (
            {fmtInt(stats.mostProlificChildren)} viable children)
          </div>
        </div>
      )}
    </div>
  );
}
