"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useExperiment } from "./ExperimentProvider";
import StatusBadge from "./StatusBadge";
import PerlSource from "./PerlSource";
import SourceDiff from "./SourceDiff";
import TreePicker from "./TreePicker";
import { api } from "@/lib/client";
import { fmtDuration, fmtNum, fmtTime, shortHash, timeAgo } from "@/lib/format";
import type { Organism, LogBundle } from "@/lib/types";

type Tab = "overview" | "source" | "mutation" | "logs" | "children";

export default function OrganismDrawer() {
  const { selectedId, select } = useExperiment();
  const [org, setOrg] = useState<Organism | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!selectedId) {
      setOrg(null);
      return;
    }
    setTab("overview");
    setLoading(true);
    api<Organism>(`/api/organisms/${selectedId}`)
      .then(setOrg)
      .catch(() => setOrg(null))
      .finally(() => setLoading(false));
  }, [selectedId]);

  if (!selectedId) return null;

  return (
    <div className="fixed inset-y-0 right-0 z-40 flex w-full max-w-3xl flex-col border-l border-neutral-800 bg-neutral-950 shadow-2xl">
      <div className="flex items-center justify-between border-b border-neutral-800 p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate font-mono text-lg font-semibold">{org?.name ?? selectedId}</h2>
            {org && <StatusBadge status={org.status} />}
          </div>
          <div className="truncate text-xs text-neutral-500">{org?.path}</div>
        </div>
        <button
          onClick={() => select(null)}
          className="rounded p-1 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
          aria-label="close"
        >
          ✕
        </button>
      </div>

      <div className="flex gap-1 border-b border-neutral-800 px-2">
        {(["overview", "source", "mutation", "logs", "children"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={
              "px-3 py-2 text-sm capitalize " +
              (tab === t
                ? "border-b-2 border-emerald-500 text-neutral-100"
                : "text-neutral-500 hover:text-neutral-300")
            }
          >
            {t}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-auto p-4">
        {loading && <div className="text-sm text-neutral-500">Loading…</div>}
        {!loading && !org && <div className="text-sm text-neutral-500">Organism not found.</div>}
        {!loading && org && tab === "overview" && <Overview org={org} onOpen={select} />}
        {!loading && org && tab === "source" && <SourceTab org={org} />}
        {!loading && org && tab === "mutation" && <MutationTab id={org.id} />}
        {!loading && org && tab === "logs" && <LogsTab id={org.id} />}
        {!loading && org && tab === "children" && <ChildrenTab id={org.id} onOpen={select} />}
      </div>
    </div>
  );
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-neutral-900 py-1.5 text-sm">
      <span className="text-neutral-500">{label}</span>
      <span className="text-right font-medium tabular-nums break-all">{value}</span>
    </div>
  );
}

function Overview({ org, onOpen }: { org: Organism; onOpen: (id: string | null) => void }) {
  return (
    <div className="space-y-4">
      <div>
        <Field label="ID" value={org.name} />
        <Field
          label="Parent"
          value={
            org.parentId ? (
              <button onClick={() => onOpen(org.parentId)} className="text-sky-400 hover:underline">
                {org.parentName ?? "parent"}
              </button>
            ) : (
              "— (seed)"
            )
          }
        />
        <Field label="Generation" value={org.generation} />
        <Field label="Status" value={<StatusBadge status={org.status} />} />
        <Field label="Created" value={fmtTime(org.createdAt)} />
        <Field label="Started" value={fmtTime(org.startedAt)} />
        <Field
          label="Ended"
          value={org.endedAt ? `${fmtTime(org.endedAt)} (${org.endedReason ?? "—"})` : "—"}
        />
        <Field label="Runtime" value={fmtDuration(org.runtimeSeconds)} />
        <Field label="Process index" value={org.processIndex ?? "—"} />
        <Field label="Exit code" value={org.exitCode ?? "—"} />
        <Field label="Last error" value={org.lastError ?? "—"} />
      </div>

      <div>
        <div className="mb-1 text-[11px] uppercase tracking-wider text-neutral-500">Genome</div>
        <Field label="Source hash" value={<span className="font-mono">{shortHash(org.sourceHash)}</span>} />
        <Field label="Parent hash" value={<span className="font-mono">{shortHash(org.parentHash)}</span>} />
        <Field label="Mutation rate" value={org.mutationRate ?? "—"} />
        <Field label="Mutation count" value={org.mutationCount ?? "—"} />
        <Field label="Source on disk" value={org.hasSource ? "yes" : "no (cleaned up)"} />
      </div>

      <div>
        <div className="mb-1 text-[11px] uppercase tracking-wider text-neutral-500">Replication</div>
        <Field label="Children attempted" value={org.childrenAttempted} />
        <Field label="Children viable" value={org.childrenViable} />
        <Field label="Children failed" value={org.childrenFailed} />
        <Field label="Children rejected (identical)" value={org.childrenRejected} />
        <Field
          label="Avg child mutations"
          value={fmtNum(org.childrenAttempted ? (org.mutationCount ?? null) : null)}
        />
        <Field
          label="Last reproduction"
          value={org.lastReproductionAt ? timeAgo(org.lastReproductionAt) : "—"}
        />
      </div>
    </div>
  );
}

type SourceResp = { source: string; exists: boolean; hash: string | null };

function SourceTab({ org }: { org: Organism }) {
  const { tree } = useExperiment();
  const seedId = tree?.organismId ?? "seed";
  const [cur, setCur] = useState<SourceResp | null>(null);
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
  const [targetSrc, setTargetSrc] = useState<SourceResp | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  // this organism's source
  useEffect(() => {
    setCur(null);
    api<SourceResp>(`/api/organisms/${org.id}/source`)
      .then(setCur)
      .catch(() => setCur({ source: "", exists: false, hash: org.sourceHash }));
  }, [org.id, org.sourceHash]);

  // default the diff target to the seed (unless this IS the seed)
  useEffect(() => {
    setTarget(org.id !== seedId ? { id: seedId, name: "seed" } : null);
  }, [org.id, seedId]);

  // the target's source
  useEffect(() => {
    if (!target) {
      setTargetSrc(null);
      return;
    }
    setTargetSrc(null);
    api<SourceResp>(`/api/organisms/${target.id}/source`)
      .then(setTargetSrc)
      .catch(() => setTargetSrc({ source: "", exists: false, hash: null }));
  }, [target]);

  if (!cur) return <div className="text-sm text-neutral-500">Loading…</div>;
  if (!cur.exists)
    return (
      <div className="text-sm text-neutral-500">
        Source not on disk (failed/rejected organisms have their source cleaned up to save space).
        <div className="mt-2 font-mono text-xs">hash: {shortHash(cur.hash)}</div>
      </div>
    );

  const btn = (active: boolean) =>
    "rounded border px-2 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-40 " +
    (active
      ? "border-emerald-500 text-emerald-300"
      : "border-neutral-700 text-neutral-300 enabled:hover:bg-neutral-800");

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-neutral-500">Diff vs:</span>
        <button
          className={btn(target?.id === seedId)}
          disabled={org.id === seedId}
          onClick={() => setTarget({ id: seedId, name: "seed" })}
        >
          seed
        </button>
        <button
          className={btn(!!target && org.parentId != null && target.id === org.parentId)}
          disabled={!org.parentId}
          onClick={() => org.parentId && setTarget({ id: org.parentId, name: org.parentName ?? "parent" })}
        >
          parent
        </button>
        <button className={btn(false)} onClick={() => setPickerOpen(true)}>
          pick from tree…
        </button>
        <button className={btn(target === null)} onClick={() => setTarget(null)}>
          source only
        </button>
        <a
          href={`/api/organisms/${org.id}/source?download=1`}
          className="ml-auto rounded border border-neutral-700 px-2 py-1 text-xs hover:bg-neutral-800"
        >
          Download
        </a>
      </div>

      {target === null && (
        <>
          <div className="font-mono text-xs text-neutral-600">sha256: {shortHash(cur.hash)}</div>
          <PerlSource source={cur.source} />
        </>
      )}

      {target !== null && !targetSrc && <div className="text-sm text-neutral-500">Loading diff…</div>}

      {target !== null && targetSrc && !targetSrc.exists && (
        <div className="rounded border border-neutral-800 bg-neutral-900/40 px-3 py-2 text-sm text-neutral-500">
          Source for <span className="font-mono">{target.name}</span> isn&apos;t on disk (only viable
          organisms keep their source). Pick a viable organism to diff against.
        </div>
      )}

      {target !== null && targetSrc && targetSrc.exists && (
        <SourceDiff
          base={targetSrc.source}
          current={cur.source}
          baseName={target.name}
          currentName={org.name}
        />
      )}

      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-neutral-700 bg-neutral-900 p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Diff against… (pick a viable organism)</h3>
              <button
                onClick={() => setPickerOpen(false)}
                className="text-neutral-400 hover:text-neutral-200"
                aria-label="close"
              >
                ✕
              </button>
            </div>
            <TreePicker
              currentId={org.id}
              onPick={(id, name) => {
                setTarget({ id, name });
                setPickerOpen(false);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function MutationTab({ id }: { id: string }) {
  const [data, setData] = useState<{ mutation: any } | null>(null);
  useEffect(() => {
    setData(null);
    api(`/api/organisms/${id}/mutation`)
      .then(setData)
      .catch(() => setData({ mutation: null }));
  }, [id]);
  if (!data) return <div className="text-sm text-neutral-500">Loading…</div>;
  if (!data.mutation)
    return <div className="text-sm text-neutral-500">No mutation metadata (the seed has no parent).</div>;
  const m = data.mutation;
  return (
    <div className="space-y-3">
      <Field label="Mutation rate" value={m.mutation_rate} />
      <Field label="Mutation count" value={m.mutation_count} />
      <Field label="Parent hash" value={<span className="font-mono">{shortHash(m.parent_hash)}</span>} />
      <Field label="Child hash" value={<span className="font-mono">{shortHash(m.child_hash)}</span>} />
      <div className="mt-2 text-[11px] uppercase tracking-wider text-neutral-500">Operations</div>
      <div className="max-h-80 overflow-auto rounded border border-neutral-800">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-neutral-900 text-neutral-500">
            <tr>
              <th className="px-2 py-1">offset</th>
              <th className="px-2 py-1">type</th>
              <th className="px-2 py-1">before</th>
              <th className="px-2 py-1">after</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {(m.mutations ?? []).map((op: any, i: number) => (
              <tr key={i} className="border-t border-neutral-900">
                <td className="px-2 py-1 tabular-nums">{op.offset}</td>
                <td className="px-2 py-1">{op.type}</td>
                <td className="px-2 py-1">{JSON.stringify(op.before)}</td>
                <td className="px-2 py-1">{JSON.stringify(op.after)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LogsTab({ id }: { id: string }) {
  const [logs, setLogs] = useState<LogBundle | null>(null);
  const [which, setWhich] = useState<keyof LogBundle>("stdout");
  useEffect(() => {
    setLogs(null);
    api<LogBundle>(`/api/organisms/${id}/logs`)
      .then(setLogs)
      .catch(() => setLogs(null));
  }, [id]);
  if (!logs) return <div className="text-sm text-neutral-500">Loading…</div>;
  return (
    <div className="space-y-2">
      <div className="flex gap-1">
        {(["stdout", "stderr", "events"] as (keyof LogBundle)[]).map((k) => (
          <button
            key={k}
            onClick={() => setWhich(k)}
            className={
              "rounded px-2 py-1 text-xs " +
              (which === k ? "bg-neutral-800 text-neutral-100" : "text-neutral-500 hover:text-neutral-300")
            }
          >
            {k}.log
          </button>
        ))}
      </div>
      <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded border border-neutral-800 bg-neutral-950 p-3 font-mono text-xs text-neutral-300">
        {logs[which] || "(empty)"}
      </pre>
    </div>
  );
}

function ChildrenTab({ id, onOpen }: { id: string; onOpen: (id: string | null) => void }) {
  const [children, setChildren] = useState<Organism[] | null>(null);
  useEffect(() => {
    setChildren(null);
    api<{ children: Organism[] }>(`/api/organisms/${id}/children`)
      .then((r) => setChildren(r.children))
      .catch(() => setChildren([]));
  }, [id]);
  if (!children) return <div className="text-sm text-neutral-500">Loading…</div>;
  if (!children.length) return <div className="text-sm text-neutral-500">No children.</div>;
  return (
    <div className="divide-y divide-neutral-900">
      {children.map((c) => (
        <button
          key={c.id}
          onClick={() => onOpen(c.id)}
          className="flex w-full items-center justify-between py-2 text-left hover:bg-neutral-900/50"
        >
          <span className="font-mono text-sm">{c.name}</span>
          <span className="flex items-center gap-2 text-xs text-neutral-500">
            gen {c.generation}
            <StatusBadge status={c.status} />
          </span>
        </button>
      ))}
    </div>
  );
}
