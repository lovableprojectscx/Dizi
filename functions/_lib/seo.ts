import { applySecurityHeaders } from "./security-headers";
import {
  DEFAULT_SUPABASE_URL,
  SEO_CACHE_CONTROL,
  injectSeoMetaTags,
  resolveSeoResult,
} from "../../api/_lib/seo-core";

export interface CloudflareSeoEnv {
  ASSETS: {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  };
  VITE_SUPABASE_URL?: string;
  SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  SEO_RESOLVE_TIMEOUT_MS?: number;
}

export interface CloudflareSeoContext {
  request: Request;
  env: CloudflareSeoEnv;
}

export interface SeoRouteArgs {
  slug: string;
  type: "catalog" | "bio";
  categoria?: string;
}

function buildRedirectUrl(url: URL, route: SeoRouteArgs, targetSlug: string): URL {
  const encodedSlug = encodeURIComponent(targetSlug);
  let pathname: string;
  if (route.type === "bio") {
    pathname = `/bio/${encodedSlug}`;
  } else if (route.categoria) {
    pathname = `/t/${encodedSlug}/${encodeURIComponent(route.categoria)}`;
  } else {
    pathname = `/t/${encodedSlug}`;
  }
  return new URL(`${pathname}${url.search}`, url.origin);
}

export async function handleCloudflareSeo(
  context: CloudflareSeoContext,
  route: SeoRouteArgs,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const { request, env } = context;
  const slug = route.slug;

  if (!slug) {
    const headers = new Headers({ "Content-Type": "text/plain; charset=utf-8" });
    applySecurityHeaders(headers);
    return new Response("Missing slug", { status: 400, headers });
  }

  const url = new URL(request.url);
  const p = url.searchParams.get("p") || undefined;
  const producto = url.searchParams.get("producto") || undefined;
  const c = route.categoria || url.searchParams.get("c") || undefined;
  const categoria = url.searchParams.get("categoria") || undefined;

  try {
    const seoResult = await resolveSeoResult(
      { slug, type: route.type, p, producto, c, categoria },
      {
        supabaseUrl: env.VITE_SUPABASE_URL || env.SUPABASE_URL || DEFAULT_SUPABASE_URL,
        supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || "",
        resolveTimeoutMs: env.SEO_RESOLVE_TIMEOUT_MS,
      },
      fetchImpl,
    );

    if (seoResult.redirectSlug) {
      const destUrl = buildRedirectUrl(url, route, seoResult.redirectSlug);
      if (destUrl.toString() !== url.toString()) {
        const headers = new Headers({
          Location: destUrl.toString(),
          "Cache-Control": "no-store",
        });
        applySecurityHeaders(headers);
        return new Response(null, { status: 302, headers });
      }
    }

    const assetReq = new Request(new URL("/index.html", url.origin).toString(), {
      method: "GET",
    });
    const assetRes = await env.ASSETS.fetch(assetReq);
    if (!assetRes.ok) {
      return Response.redirect(new URL("/", url.origin).toString(), 302);
    }

    const baseHtml = await assetRes.text();
    if (!baseHtml) {
      return Response.redirect(new URL("/", url.origin).toString(), 302);
    }

    const html = injectSeoMetaTags(baseHtml, seoResult.meta);

    const headers = new Headers({
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": SEO_CACHE_CONTROL,
    });
    applySecurityHeaders(headers);

    return new Response(html, { status: 200, headers });
  } catch (err) {
    console.error("[SEO Middleware CF] Error serving HTML:", err);
    return Response.redirect(new URL("/", url.origin).toString(), 302);
  }
}
