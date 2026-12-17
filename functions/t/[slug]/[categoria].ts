import { handleCloudflareSeo, type CloudflareSeoEnv } from "../../_lib/seo";

interface Context {
  request: Request;
  env: CloudflareSeoEnv;
  params: { slug?: string | string[]; categoria?: string | string[] };
}

function getParam(val?: string | string[]): string {
  if (Array.isArray(val)) return val[0] || "";
  return val || "";
}

export async function onRequestGet(context: Context): Promise<Response> {
  return handleCloudflareSeo(context, {
    slug: getParam(context.params.slug),
    type: "catalog",
    categoria: getParam(context.params.categoria),
  });
}

export async function onRequestHead(context: Context): Promise<Response> {
  const res = await onRequestGet(context);
  return new Response(null, { status: res.status, headers: res.headers });
}
