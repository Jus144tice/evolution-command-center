import { listOrganisms } from "@/lib/experiment";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return handle(() => ({ organisms: listOrganisms() }));
}
