import { NextResponse } from "next/server";

export function ok(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data as any, init);
}

export function fail(message: string, status = 500, detail?: unknown) {
  return NextResponse.json(
    { error: true, message, detail: detail === undefined ? undefined : String(detail) },
    { status },
  );
}

// Wrap a read handler so any thrown error becomes a clean JSON 500 (spec §12).
export async function handle(fn: () => unknown | Promise<unknown>) {
  try {
    return ok(await fn());
  } catch (e: any) {
    return fail(e?.message ?? "internal error", 500, e?.stack);
  }
}
