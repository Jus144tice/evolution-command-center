"use client";

import { useEffect, useState } from "react";
import { useExperiment } from "@/components/ExperimentProvider";
import { api } from "@/lib/client";

interface FieldDef {
  key: string;
  label: string;
  type: "number" | "boolean";
  step?: number;
}

const FIELDS: FieldDef[] = [
  { key: "mutation_rate", label: "Mutation rate (per char)", type: "number", step: 0.0001 },
  { key: "max_generations", label: "Max generations", type: "number", step: 1 },
  { key: "max_children_per_organism", label: "Max children per organism", type: "number", step: 1 },
  { key: "max_total_processes", label: "Max total processes", type: "number", step: 1 },
  { key: "max_total_disk_mb", label: "Max total disk (MB)", type: "number", step: 1 },
  { key: "child_max_runtime_seconds", label: "Max runtime / lifespan (s)", type: "number", step: 1 },
  { key: "minimum_viable_runtime_seconds", label: "Min viable runtime (s)", type: "number", step: 0.5 },
  { key: "reproduction_interval_seconds", label: "Reproduction interval (s)", type: "number", step: 0.1 },
  { key: "cleanup_failed_children", label: "Clean up failed children", type: "boolean" },
  { key: "delete_failed_source_only", label: "Delete failed source only (keep metadata)", type: "boolean" },
  { key: "quarantine_failed_children", label: "Quarantine failed children", type: "boolean" },
];

export default function SettingsPage() {
  const { authRequired, hasPassword } = useExperiment();
  const [cfg, setCfg] = useState<Record<string, any>>({});
  const [meta, setMeta] = useState<{ locked: boolean; lockedWhileRunning: string[] }>({
    locked: false,
    lockedWhileRunning: [],
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [interval, setIntervalMs] = useState("1000");

  const load = () =>
    api<{ config: any; meta: any }>("/api/settings").then((r) => {
      setCfg(r.config);
      setMeta(r.meta);
    });

  useEffect(() => {
    load().catch(() => {});
    if (typeof window !== "undefined") setIntervalMs(localStorage.getItem("cc_interval") ?? "1000");
  }, []);

  const isLocked = (key: string) => meta.locked && meta.lockedWhileRunning.includes(key);

  const save = async () => {
    setSaving(true);
    setMsg(null);
    const updates: Record<string, any> = {};
    for (const f of FIELDS) if (!isLocked(f.key)) updates[f.key] = cfg[f.key];
    try {
      const r = await api<{ config: any; meta: any }>("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      setCfg(r.config);
      setMeta(r.meta);
      setMsg("Saved.");
    } catch (e: any) {
      setMsg(e?.message ?? "save failed");
    } finally {
      setSaving(false);
    }
  };

  const needLogin = authRequired && !hasPassword;

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Settings</h1>
        <p className="text-sm text-neutral-500">
          Experiment configuration ( <span className="font-mono">config.json</span>). Some values can only
          change while the experiment is stopped.
        </p>
      </div>

      {meta.locked && (
        <div className="rounded border border-yellow-500/40 bg-yellow-500/10 px-3 py-2 text-sm text-yellow-300">
          The experiment is running — locked fields are disabled. Stop it to change them.
        </div>
      )}
      {needLogin && (
        <div className="rounded border border-yellow-500/40 bg-yellow-500/10 px-3 py-2 text-sm text-yellow-300">
          Admin password required — unlock controls in the sidebar to save changes.
        </div>
      )}

      <div className="space-y-3 rounded-lg border border-neutral-800 bg-neutral-900/50 p-4">
        {FIELDS.map((f) => (
          <div key={f.key} className="flex items-center justify-between gap-4">
            <label className="text-sm text-neutral-300">
              {f.label}
              {isLocked(f.key) && <span className="ml-2 text-xs text-yellow-500">locked</span>}
            </label>
            {f.type === "boolean" ? (
              <input
                type="checkbox"
                checked={!!cfg[f.key]}
                disabled={isLocked(f.key)}
                onChange={(e) => setCfg({ ...cfg, [f.key]: e.target.checked })}
              />
            ) : (
              <input
                type="number"
                step={f.step}
                value={cfg[f.key] ?? ""}
                disabled={isLocked(f.key)}
                onChange={(e) => setCfg({ ...cfg, [f.key]: e.target.value })}
                className="w-40 rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-right text-sm tabular-nums outline-none focus:border-neutral-500 disabled:opacity-40"
              />
            )}
          </div>
        ))}
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-neutral-600">{msg}</span>
          <button
            onClick={save}
            disabled={saving || needLogin}
            className="rounded bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white enabled:hover:bg-emerald-500 disabled:opacity-40"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-neutral-800 bg-neutral-900/50 p-4">
        <div className="text-sm font-medium">Live update interval</div>
        <div className="flex items-center gap-2 text-sm">
          <input
            type="number"
            min={300}
            step={100}
            value={interval}
            onChange={(e) => setIntervalMs(e.target.value)}
            className="w-28 rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-right tabular-nums outline-none focus:border-neutral-500"
          />
          <span className="text-neutral-500">ms</span>
          <button
            onClick={() => {
              localStorage.setItem("cc_interval", interval);
              location.reload();
            }}
            className="rounded border border-neutral-700 px-3 py-1 hover:bg-neutral-800"
          >
            Apply (reloads)
          </button>
        </div>
        <p className="text-xs text-neutral-600">
          Controls how often the dashboard polls the live SSE stream.
        </p>
      </div>
    </div>
  );
}
