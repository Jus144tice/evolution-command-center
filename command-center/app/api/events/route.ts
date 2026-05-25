// Server-Sent Events stream (spec §6.4). Emits a `snapshot` (status + system +
// recent events) every tick, and a `tree` (tree + global stats) whenever the
// population changes. The browser subscribes via EventSource.
import {
  getExperimentStatus,
  getSystemStats,
  getRecentEvents,
  getGlobalStats,
  getTree,
  listOrganisms,
} from "@/lib/experiment";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const interval = Math.max(300, Math.min(10000, Number(url.searchParams.get("interval")) || 1000));
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let lastTreeKey = "";

      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          /* controller already closed */
        }
      };

      const tick = () => {
        if (closed) return;
        try {
          const orgs = listOrganisms();
          const status = getExperimentStatus(orgs);
          send("snapshot", {
            status,
            system: getSystemStats(),
            recentEvents: getRecentEvents(15),
          });
          // Refresh the tree when the population or any status changed.
          const key =
            status.totalOrganisms +
            ":" +
            status.viableOrganisms +
            ":" +
            status.failedOrganisms +
            ":" +
            status.rejectedOrganisms +
            ":" +
            status.runningOrganisms +
            ":" +
            status.status;
          if (key !== lastTreeKey) {
            lastTreeKey = key;
            const tree = getTree(orgs);
            send("tree", { tree, stats: getGlobalStats(orgs, tree) });
          }
        } catch (e: any) {
          send("error", { message: e?.message ?? "stream error" });
        }
      };

      send("hello", { ts: new Date().toISOString(), interval });
      tick();
      const timer = setInterval(tick, interval);

      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(timer);
        try {
          controller.close();
        } catch {
          /* */
        }
      };
      req.signal.addEventListener("abort", close);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
