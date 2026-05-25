"use client";

import { useExperiment } from "@/components/ExperimentProvider";
import EventFeed from "@/components/EventFeed";

export default function LogsPage() {
  const { recentEvents } = useExperiment();
  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Event Log</h1>
        <p className="text-sm text-neutral-500">
          Live experiment-wide events. Per-organism{" "}
          <span className="font-mono">stdout / stderr / events</span> logs are on the Logs tab of each
          organism&apos;s detail panel (click any node in the Tree or a row in Organisms).
        </p>
      </div>
      <div className="rounded-lg border border-neutral-800 bg-neutral-900/50 p-4">
        <EventFeed events={recentEvents} />
      </div>
    </div>
  );
}
