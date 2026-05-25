// Server-only: optional local admin gate (spec §10). When ADMIN_PASSWORD is set,
// mutating actions (start/stop/kill, settings writes) require the password via the
// `x-cc-password` header; read-only views stay open. When unset, everything is open.
import { adminPassword } from "./config";

export function authRequired(): boolean {
  return adminPassword.length > 0;
}

export function authOk(req: Request): boolean {
  if (!authRequired()) return true;
  return req.headers.get("x-cc-password") === adminPassword;
}

export function unauthorized(): Response {
  return new Response(
    JSON.stringify({ error: "unauthorized", message: "Admin password required for this action." }),
    { status: 401, headers: { "Content-Type": "application/json" } },
  );
}
