import { getOrganism } from "@/lib/experiment";
import { ok, fail } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const org = getOrganism(params.id);
    if (!org) return fail("organism not found", 404);
    return ok(org);
  } catch (e: any) {
    return fail(e?.message ?? "error", 500, e?.stack);
  }
}
