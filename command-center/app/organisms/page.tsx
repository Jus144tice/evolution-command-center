"use client";

import { useEffect, useMemo, useState } from "react";
import { useExperiment } from "@/components/ExperimentProvider";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/lib/client";
import { fmtDuration, fmtInt } from "@/lib/format";
import type { Organism } from "@/lib/types";

export default function OrganismsPage() {
  const { select, status } = useExperiment();
  const [orgs, setOrgs] = useState<Organism[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  // Refetch whenever the live population count changes (cheap signal from SSE).
  const popKey = status?.totalOrganisms ?? 0;
  useEffect(() => {
    let active = true;
    api<{ organisms: Organism[] }>("/api/organisms")
      .then((r) => active && setOrgs(r.organisms))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [popKey]);

  const rows = useMemo(() => {
    let list = orgs;
    if (filter !== "all") list = list.filter((o) => o.status === filter);
    if (search) list = list.filter((o) => o.name.toLowerCase().includes(search.toLowerCase()));
    return [...list].sort((a, b) => (a.processIndex ?? 1e9) - (b.processIndex ?? 1e9));
  }, [orgs, filter, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Organisms</h1>
          <p className="text-sm text-neutral-500">{fmtInt(orgs.length)} total · click a row for details.</p>
        </div>
        <div className="flex gap-2 text-sm">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="search id…"
            className="rounded border border-neutral-700 bg-neutral-950 px-2 py-1 outline-none focus:border-neutral-500"
          />
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="rounded border border-neutral-700 bg-neutral-950 px-2 py-1"
          >
            <option value="all">all status</option>
            <option value="viable">viable</option>
            <option value="running">running</option>
            <option value="failed">failed</option>
            <option value="rejected">rejected</option>
          </select>
        </div>
      </div>

      <div className="overflow-auto rounded-lg border border-neutral-800">
        <table className="w-full text-left text-sm">
          <thead className="bg-neutral-900 text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">ID</th>
              <th className="px-3 py-2">Gen</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Children v/f/r</th>
              <th className="px-3 py-2">Mutations</th>
              <th className="px-3 py-2">Runtime</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-900">
            {rows.map((o) => (
              <tr key={o.id} onClick={() => select(o.id)} className="cursor-pointer hover:bg-neutral-900/60">
                <td className="px-3 py-1.5 tabular-nums text-neutral-500">{o.processIndex ?? "—"}</td>
                <td className="px-3 py-1.5 font-mono">{o.name}</td>
                <td className="px-3 py-1.5 tabular-nums">{o.generation}</td>
                <td className="px-3 py-1.5">
                  <StatusBadge status={o.status} />
                </td>
                <td className="px-3 py-1.5 tabular-nums text-neutral-400">
                  {o.childrenViable}/{o.childrenFailed}/{o.childrenRejected}
                </td>
                <td className="px-3 py-1.5 tabular-nums text-neutral-400">{o.mutationCount ?? "—"}</td>
                <td className="px-3 py-1.5 tabular-nums text-neutral-400">{fmtDuration(o.runtimeSeconds)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-neutral-600">
                  No organisms.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
