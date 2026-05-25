import { statusHex } from "@/lib/status";
import { timeAgo } from "@/lib/format";
import type { ExperimentEvent } from "@/lib/types";

const EVENT_COLOR: Record<string, string> = {
  started: "#22c55e",
  viable: "#16a34a",
  failed: "#ef4444",
  rejected: "#9ca3af",
  lifespan_reached: "#eab308",
  spawn_refused: "#f97316",
  resumed: "#3b82f6",
  daemon_exit: "#6b7280",
  seed_started: "#38bdf8",
};

function summarize(e: ExperimentEvent): string {
  const parts: string[] = [];
  if (e.process_index != null) parts.push(`#${e.process_index}`);
  if (e.exit_code != null) parts.push(`exit ${e.exit_code}`);
  if (e.reason) parts.push(String(e.reason));
  if (e.ended_reason) parts.push(String(e.ended_reason));
  if (e.relaunched != null) parts.push(`${e.relaunched} relaunched`);
  if (e.last_error) parts.push(String(e.last_error));
  return parts.join(" · ");
}

export default function EventFeed({ events }: { events: ExperimentEvent[] }) {
  if (!events.length) return <div className="text-sm text-neutral-600">No events yet.</div>;
  return (
    <ul className="space-y-1 text-xs">
      {events.map((e, i) => (
        <li key={i} className="flex items-center gap-2">
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: EVENT_COLOR[e.event] ?? statusHex(e.event) }}
          />
          <span className="w-16 shrink-0 text-neutral-600">{timeAgo(e.ts)}</span>
          <span className="font-medium text-neutral-300">{e.event}</span>
          <span className="truncate text-neutral-500">{summarize(e)}</span>
        </li>
      ))}
    </ul>
  );
}
