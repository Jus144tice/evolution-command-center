import { readConfig, configMeta, updateConfig } from "@/lib/settings";
import { authOk, unauthorized } from "@/lib/auth";
import { ok, fail } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return ok({ config: readConfig(), meta: configMeta() });
}

export async function POST(req: Request) {
  if (!authOk(req)) return unauthorized();
  let updates: Record<string, any> = {};
  try {
    updates = await req.json();
  } catch {
    return fail("invalid JSON body", 400);
  }
  const result = updateConfig(updates);
  if (!result.ok) return fail(result.message ?? "update failed", 400);
  return ok({ config: result.config, meta: configMeta() });
}
