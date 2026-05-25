"use client";

import { useEffect, useState } from "react";
import { useExperiment } from "@/components/ExperimentProvider";
import MetricCard from "@/components/MetricCard";
import LineChart from "@/components/LineChart";
import { api } from "@/lib/client";
import { fmtInt, fmtNum, fmtPct } from "@/lib/format";
import type { TimeseriesPoint } from "@/lib/types";

export default function StatsPage() {
  const { stats, status } = useExperiment();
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Global Statistics</h1>
        <p className="text-sm text-neutral-500">
          Experiment-wide analytics (filesystem is the source of truth).
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        <MetricCard label="Total organisms" value={fmtInt(stats?.totalOrganisms)} />
        <MetricCard label="Viable" value={fmtInt(stats?.viableOrganisms)} accent="#16a34a" />
        <MetricCard label="Failed" value={fmtInt(stats?.failedOrganisms)} accent="#ef4444" />
        <MetricCard label="Rejected (identical)" value={fmtInt(stats?.rejectedOrganisms)} accent="#9ca3af" />
        <MetricCard label="Reproduction attempts" value={fmtInt(stats?.totalReproductionAttempts)} />
        <MetricCard label="Viability rate" value={fmtPct(stats?.viabilityRate)} accent="#16a34a" />
        <MetricCard label="Failure rate" value={fmtPct(stats?.failureRate)} accent="#ef4444" />
        <MetricCard label="Max generation" value={fmtInt(stats?.maxGeneration)} />
        <MetricCard label="Avg mutation rate" value={fmtNum(stats?.averageMutationRate ?? null, 5)} />
        <MetricCard label="Avg mutation count" value={fmtNum(stats?.averageMutationCount ?? null)} />
        <MetricCard label="Median mutation count" value={fmtNum(stats?.medianMutationCount ?? null)} />
        <MetricCard label="Avg children / viable" value={fmtNum(stats?.averageChildrenPerViable ?? null)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-4">
          <div className="mb-2 text-sm font-medium">Population over time</div>
          <LineChart
            series={[
              { name: "organisms", color: "#e5e7eb", values: v("organisms") },
              { name: "viable", color: "#16a34a", values: v("viable") },
              { name: "failed", color: "#ef4444", values: v("failed") },
              { name: "rejected", color: "#9ca3af", values: v("rejected") },
            ]}
          />
        </div>
        <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-4">
          <div className="mb-2 text-sm font-medium">Live (running) organisms over time</div>
          <LineChart series={[{ name: "live", color: "#22c55e", values: v("live") }]} />
        </div>
        <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-4">
          <div className="mb-2 text-sm font-medium">Average mutation count over time</div>
          <LineChart
            series={[{ name: "avg mutations", color: "#c084fc", values: v("avg_mutation_count") }]}
            yFormat={(n) => n.toFixed(1)}
          />
        </div>
        <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-4">
          <div className="mb-2 text-sm font-medium">Generation depth over time</div>
          <LineChart series={[{ name: "max generation", color: "#38bdf8", values: v("max_generation") }]} />
        </div>
      </div>

      <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-4 text-sm">
        <div className="mb-1 font-medium">Most successful lineage</div>
        {stats?.mostSuccessfulLineage?.length ? (
          <div className="text-neutral-400">
            {stats.mostSuccessfulLineage.length} organisms deep. Most prolific organism:{" "}
            <span className="text-neutral-200">{stats.mostProlificOrganismName ?? "—"}</span> with{" "}
            {fmtInt(stats.mostProlificChildren)} viable children.
          </div>
        ) : (
          <div className="text-neutral-600">No lineage yet.</div>
        )}
        {status?.status === "not_started" && (
          <div className="mt-2 text-neutral-600">Start the experiment to collect statistics.</div>
        )}
      </div>
    </div>
  );
}
