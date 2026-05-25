"use client";

import { useEffect, useState } from "react";
import { useExperiment } from "@/components/ExperimentProvider";
import MetricCard from "@/components/MetricCard";
import LineChart from "@/components/LineChart";
import { api } from "@/lib/client";
import { fmtDuration, fmtInt, fmtMb, fmtPct } from "@/lib/format";
import type { TimeseriesPoint } from "@/lib/types";

interface Alert {
  level: "warn" | "danger";
  text: string;
}

export default function SystemPage() {
  const { system, status, stats } = useExperiment();
  const [points, setPoints] = useState<TimeseriesPoint[]>([]);

  useEffect(() => {
    const load = () =>
      api<{ points: TimeseriesPoint[] }>("/api/stats/timeseries")
        .then((r) => setPoints(r.points))
        .catch(() => {});
    load();
    const id = setInterval(load, 3000);
    return () => clearInterval(id);
  }, []);

  const v = (key: keyof TimeseriesPoint) => points.map((p) => Number(p[key] ?? 0));

  const alerts: Alert[] = [];
  if (system) {
    const diskPct = system.diskLimitMb ? system.diskUsedMb / system.diskLimitMb : 0;
    const procPct = system.maxProcessCount ? system.activeProcessCount / system.maxProcessCount : 0;
    const ramPct =
      system.memoryLimitMb && system.memoryUsedMb ? system.memoryUsedMb / system.memoryLimitMb : 0;
    if (diskPct >= 0.9) alerts.push({ level: "danger", text: "Disk usage above 90% of limit" });
    else if (diskPct >= 0.75) alerts.push({ level: "warn", text: "Disk usage approaching limit" });
    if (procPct >= 0.9) alerts.push({ level: "danger", text: "Process count near the limit" });
    else if (procPct >= 0.75) alerts.push({ level: "warn", text: "Process count approaching limit" });
    if (ramPct >= 0.9) alerts.push({ level: "danger", text: "RAM usage near limit" });
    if (system.cpuPercent != null && system.cpuPercent >= 90)
      alerts.push({ level: "warn", text: "CPU usage high" });
  }
  if (status && stats) {
    if (status.status === "running" && status.runningOrganisms === 0)
      alerts.push({ level: "warn", text: "Experiment running but no live organisms (possibly stalled)" });
    if (stats.failureRate >= 0.95 && stats.totalOrganisms > 5)
      alerts.push({ level: "warn", text: "Very high failure rate" });
  }
  if (status?.status === "error")
    alerts.push({ level: "danger", text: "Supervisor exited unexpectedly (daemon not alive)" });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">System Monitor</h1>
        <p className="text-sm text-neutral-500">
          Resource usage for the experiment {system?.daemonAlive ? "(daemon live)" : "(daemon stopped)"}.
        </p>
      </div>

      {alerts.length > 0 && (
        <div className="space-y-2">
          {alerts.map((a, i) => (
            <div
              key={i}
              className="rounded border px-3 py-2 text-sm"
              style={{
                color: a.level === "danger" ? "#fca5a5" : "#fde68a",
                borderColor: a.level === "danger" ? "#ef444455" : "#eab30855",
                backgroundColor: a.level === "danger" ? "#ef44441a" : "#eab3081a",
              }}
            >
              ⚠ {a.text}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        <MetricCard
          label="CPU"
          value={system?.cpuPercent != null ? fmtPct(system.cpuPercent / 100) : "n/a"}
        />
        <MetricCard
          label="RAM"
          value={fmtMb(system?.memoryUsedMb ?? null)}
          sub={`limit ${fmtMb(system?.memoryLimitMb ?? null)}`}
        />
        <MetricCard
          label="Disk"
          value={fmtMb(system?.diskUsedMb ?? 0)}
          sub={`limit ${fmtMb(system?.diskLimitMb ?? 0)}`}
        />
        <MetricCard
          label="Processes"
          value={fmtInt(system?.activeProcessCount)}
          sub={`max ${fmtInt(system?.maxProcessCount)}`}
        />
        <MetricCard label="Active perl" value={fmtInt(system?.activeProcessCount)} />
        <MetricCard label="Uptime" value={fmtDuration(system?.containerUptimeSeconds)} />
        <MetricCard
          label="Daemon"
          value={system?.daemonAlive ? "alive" : "stopped"}
          accent={system?.daemonAlive ? "#22c55e" : "#9ca3af"}
        />
        <MetricCard label="Spawn attempts" value={fmtInt(status?.totalReproductionAttempts)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-4">
          <div className="mb-2 text-sm font-medium">Live processes over time</div>
          <LineChart series={[{ name: "processes", color: "#22c55e", values: v("live") }]} />
        </div>
        <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-4">
          <div className="mb-2 text-sm font-medium">Disk usage (MB) over time</div>
          <LineChart
            series={[{ name: "disk MB", color: "#38bdf8", values: v("disk_used_mb") }]}
            yFormat={(n) => n.toFixed(1)}
          />
        </div>
        <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-4">
          <div className="mb-2 text-sm font-medium">CPU % over time</div>
          <LineChart series={[{ name: "cpu %", color: "#f97316", values: v("cpu_percent") }]} />
        </div>
        <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-4">
          <div className="mb-2 text-sm font-medium">RAM (MB) over time</div>
          <LineChart
            series={[{ name: "rss MB", color: "#c084fc", values: v("memory_used_mb") }]}
            yFormat={(n) => n.toFixed(0)}
          />
        </div>
      </div>

      {system && system.cpuPercent == null && (
        <div className="rounded border border-neutral-800 bg-neutral-900/40 p-3 text-xs text-neutral-500">
          CPU and RAM are unavailable because the optional <code className="font-mono">psutil</code> package
          is not installed. Install it for the daemon (<code className="font-mono">pip install psutil</code>)
          or run the experiment in Docker, where <code className="font-mono">docker stats</code> provides
          container metrics. Disk and process counts are always available.
        </div>
      )}
    </div>
  );
}
