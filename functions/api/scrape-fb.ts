import { scrapeFacebookPage } from "../../api/_lib/scrape-fb-core";
import { applySecurityHeaders } from "../_lib/security-headers";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export function onRequestOptions(): Response {
  const headers = new Headers(CORS_HEADERS);
  applySecurityHeaders(headers);
  return new Response(null, { status: 200, headers });
}

export async function onRequestGet(context: { request: Request }): Promise<Response> {
  const url = new URL(context.request.url).searchParams.get("url");
  const result = await scrapeFacebookPage(url);

  const headers = new Headers({
    ...CORS_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
  });
  applySecurityHeaders(headers);

  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers,
  });
}
