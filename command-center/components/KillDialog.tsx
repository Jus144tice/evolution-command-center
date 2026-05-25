"use client";

import { useState } from "react";

export default function KillDialog({
  open,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (mode: "archive" | "hard") => void;
}) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"archive" | "hard">("archive");
  if (!open) return null;
  const armed = text === "KILL";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-xl border border-red-500/40 bg-neutral-900 p-6 shadow-2xl">
        <h2 className="text-lg font-semibold text-red-300">Kill / Reset Experiment</h2>
        <p className="mt-2 text-sm text-neutral-400">
          This stops every running organism and resets the experiment to a clean state. This cannot be undone.
        </p>

        <div className="mt-4 space-y-2 text-sm">
          <label className="flex items-start gap-2">
            <input
              type="radio"
              checked={mode === "archive"}
              onChange={() => setMode("archive")}
              className="mt-0.5"
            />
            <span>
              <span className="font-medium text-neutral-200">Archive reset</span>{" "}
              <span className="text-neutral-500">
                (recommended) — move the current tree to /archives/&lbrace;timestamp&rbrace;.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input
              type="radio"
              checked={mode === "hard"}
              onChange={() => setMode("hard")}
              className="mt-0.5"
            />
            <span>
              <span className="font-medium text-neutral-200">Hard reset</span>{" "}
              <span className="text-neutral-500">— permanently delete everything.</span>
            </span>
          </label>
        </div>

        <label className="mt-4 block text-sm text-neutral-400">
          Type <span className="font-mono font-semibold text-red-300">KILL</span> to confirm:
        </label>
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2 font-mono text-sm outline-none focus:border-red-500"
          placeholder="KILL"
        />

        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={() => {
              setText("");
              onClose();
            }}
            className="rounded border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:bg-neutral-800"
          >
            Cancel
          </button>
          <button
            disabled={!armed || busy}
            onClick={() => {
              onConfirm(mode);
              setText("");
            }}
            className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white enabled:hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? "Killing…" : "Kill experiment"}
          </button>
        </div>
      </div>
    </div>
  );
}
