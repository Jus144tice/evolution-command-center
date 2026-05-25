"use client";

import { useEffect } from "react";
import { useExperiment } from "./ExperimentProvider";

export default function GlobalBanner() {
  const { error, notice, clearError } = useExperiment();

  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => {
        /* notices fade on next action; nothing to clear explicitly */
      }, 4000);
      return () => clearTimeout(t);
    }
  }, [notice]);

  if (!error && !notice) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-md space-y-2">
      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/80 px-4 py-3 text-sm text-red-200 shadow-lg backdrop-blur">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="font-semibold text-red-300">Error</div>
              <div className="mt-0.5 break-words">{error}</div>
            </div>
            <button onClick={clearError} className="text-red-400 hover:text-red-200" aria-label="dismiss">
              ✕
            </button>
          </div>
        </div>
      )}
      {notice && !error && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/80 px-4 py-3 text-sm text-emerald-200 shadow-lg backdrop-blur">
          {notice}
        </div>
      )}
    </div>
  );
}
