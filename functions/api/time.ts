import { applySecurityHeaders } from "../_lib/security-headers";

export function onRequestGet(): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  });
  applySecurityHeaders(headers);
  return new Response(JSON.stringify({ now: Date.now() }), {
    status: 200,
    headers,
  });
}

export function onRequestHead(): Response {
  const res = onRequestGet();
  return new Response(null, { status: res.status, headers: res.headers });
}
