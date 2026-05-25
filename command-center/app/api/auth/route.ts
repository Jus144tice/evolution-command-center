import { authRequired } from "@/lib/auth";
import { adminPassword } from "@/lib/config";
import { ok, fail } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Tells the UI whether a password is required (so it can show a login field).
export async function GET() {
  return ok({ required: authRequired() });
}

// Verifies a password so the UI can store it and send it on mutating calls.
export async function POST(req: Request) {
  if (!authRequired()) return ok({ ok: true, required: false });
  let password = "";
  try {
    password = String((await req.json())?.password ?? "");
  } catch {
    return fail("invalid body", 400);
  }
  if (password !== adminPassword) return fail("incorrect password", 401);
  return ok({ ok: true, required: true });
}
