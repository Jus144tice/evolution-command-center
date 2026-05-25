// Client-safe status color + label maps (spec §4.2 node colors).
export const STATUS_HEX: Record<string, string> = {
  running: "#22c55e", // green
  viable: "#16a34a", // green (alive & viable)
  paused: "#eab308", // yellow
  stopping: "#eab308",
  failed: "#ef4444", // red
  rejected: "#9ca3af", // gray
  killed: "#374151", // dark
  created: "#38bdf8",
  completed: "#3b82f6", // blue
  not_started: "#6b7280",
  error: "#f97316", // orange
  unknown: "#f97316",
};

export function statusHex(s: string | null | undefined): string {
  return STATUS_HEX[s ?? "unknown"] ?? STATUS_HEX.unknown;
}

export const STATUS_LABEL: Record<string, string> = {
  not_started: "Not Started",
  running: "Running",
  stopping: "Stopping",
  paused: "Paused",
  completed: "Completed",
  killing: "Killing",
  error: "Error",
  viable: "Viable",
  failed: "Failed",
  rejected: "Rejected",
  killed: "Killed",
  created: "Created",
  unknown: "Unknown",
};

export function statusLabel(s: string | null | undefined): string {
  if (!s) return "Unknown";
  return STATUS_LABEL[s] ?? s;
}
