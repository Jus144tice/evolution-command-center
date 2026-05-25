// Client-side fetch helpers. Attaches the optional admin password to requests.
const PW_KEY = "cc_pw";

export function getPassword(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(PW_KEY) ?? "";
}

export function storePassword(pw: string) {
  if (typeof window !== "undefined") window.localStorage.setItem(PW_KEY, pw);
}

export async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  const pw = getPassword();
  if (pw) headers.set("x-cc-password", pw);
  const res = await fetch(path, { ...init, headers, cache: "no-store" });
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    const msg = body?.message || `${res.status} ${res.statusText}`;
    throw new Error(msg);
  }
  return body as T;
}
