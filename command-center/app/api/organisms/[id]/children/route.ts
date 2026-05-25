import { getChildren } from "@/lib/experiment";
import { ok, fail } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    return ok({ children: getChildren(params.id) });
  } catch (e: any) {
    return fail(e?.message ?? "error", 500, e?.stack);
  }
}
