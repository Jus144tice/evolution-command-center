"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, getPassword, storePassword } from "@/lib/client";
import type { ExperimentStatus, SystemStats, GlobalStats, TreeNode, ExperimentEvent } from "@/lib/types";

type Busy = null | "start" | "stop" | "kill";

interface Ctx {
  status: ExperimentStatus | null;
  system: SystemStats | null;
  recentEvents: ExperimentEvent[];
  tree: TreeNode | null;
  stats: GlobalStats | null;
  connected: boolean;
  selectedId: string | null;
  select: (id: string | null) => void;
  authRequired: boolean;
  hasPassword: boolean;
  login: (pw: string) => Promise<boolean>;
  busy: Busy;
  error: string | null;
  notice: string | null;
  clearError: () => void;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  kill: (mode: "archive" | "hard") => Promise<void>;
}

const ExperimentContext = createContext<Ctx | null>(null);

export function useExperiment(): Ctx {
  const ctx = useContext(ExperimentContext);
  if (!ctx) throw new Error("useExperiment must be used within ExperimentProvider");
  return ctx;
}

export default function ExperimentProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ExperimentStatus | null>(null);
  const [system, setSystem] = useState<SystemStats | null>(null);
  const [recentEvents, setRecentEvents] = useState<ExperimentEvent[]>([]);
  const [tree, setTree] = useState<TreeNode | null>(null);
  const [stats, setStats] = useState<GlobalStats | null>(null);
  const [connected, setConnected] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [hasPassword, setHasPassword] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    setHasPassword(!!getPassword());
    api<{ required: boolean }>("/api/auth")
      .then((r) => setAuthRequired(r.required))
      .catch(() => {});
    // Seed status immediately so the UI paints without waiting for the SSE
    // handshake; the stream then keeps it live.
    api<ExperimentStatus>("/api/experiment/status")
      .then(setStatus)
      .catch(() => {});
  }, []);

  // Live updates via SSE.
  useEffect(() => {
    const interval = window.localStorage.getItem("cc_interval") || "1000";
    const es = new EventSource(`/api/events?interval=${interval}`);
    esRef.current = es;
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.addEventListener("snapshot", (e) => {
      try {
        const d = JSON.parse((e as MessageEvent).data);
        setStatus(d.status);
        setSystem(d.system);
        setRecentEvents(d.recentEvents ?? []);
        setConnected(true);
      } catch {
        /* ignore */
      }
    });
    es.addEventListener("tree", (e) => {
      try {
        const d = JSON.parse((e as MessageEvent).data);
        setTree(d.tree ?? null);
        setStats(d.stats ?? null);
      } catch {
        /* ignore */
      }
    });
    return () => es.close();
  }, []);

  const select = useCallback((id: string | null) => setSelectedId(id), []);
  const clearError = useCallback(() => setError(null), []);

  const login = useCallback(async (pw: string) => {
    try {
      await api("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: pw }),
      });
      storePassword(pw);
      setHasPassword(true);
      return true;
    } catch (e: any) {
      setError(e?.message ?? "login failed");
      return false;
    }
  }, []);

  const run = useCallback(async (kind: Busy, fn: () => Promise<unknown>, successMsg: string) => {
    setBusy(kind);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(successMsg);
    } catch (e: any) {
      setError(e?.message ?? "action failed");
    } finally {
      setBusy(null);
    }
  }, []);

  const start = useCallback(
    () => run("start", () => api("/api/experiment/start", { method: "POST" }), "Experiment started."),
    [run],
  );
  const stop = useCallback(
    () => run("stop", () => api("/api/experiment/stop", { method: "POST" }), "Experiment paused."),
    [run],
  );
  const kill = useCallback(
    (mode: "archive" | "hard") =>
      run(
        "kill",
        () =>
          api("/api/experiment/kill", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode, confirm: "KILL" }),
          }),
        mode === "archive" ? "Experiment archived and reset." : "Experiment deleted and reset.",
      ),
    [run],
  );

  const value: Ctx = {
    status,
    system,
    recentEvents,
    tree,
    stats,
    connected,
    selectedId,
    select,
    authRequired,
    hasPassword,
    login,
    busy,
    error,
    notice,
    clearError,
    start,
    stop,
    kill,
  };

  return <ExperimentContext.Provider value={value}>{children}</ExperimentContext.Provider>;
}
