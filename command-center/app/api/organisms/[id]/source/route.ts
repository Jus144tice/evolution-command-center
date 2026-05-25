import { getSource } from "@/lib/experiment";
import { ok, fail } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const result = getSource(params.id);
    // ?download=1 returns the raw file (spec §4.4 download source)
    const url = new URL(req.url);
    if (url.searchParams.get("download") === "1" && result.exists) {
      return new Response(result.source, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": `attachment; filename="${params.id}.pl"`,
        },
      });
    }
    return ok(result);
  } catch (e: any) {
    return fail(e?.message ?? "error", 500, e?.stack);
  }
}
