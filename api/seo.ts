import fs from "fs";
import path from "path";
import { DEFAULT_SUPABASE_URL, SEO_CACHE_CONTROL, renderSeoHtml } from "../functions/_lib/seo-core.js";

const SUPABASE_URL =
  process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL;

const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "";

export default async function handler(req: any, res: any) {
  const { slug, type, p, producto, c, categoria } = req.query;

  if (!slug) {
    return res.status(400).send("Missing slug");
  }

  try {
    let baseHtml = "";
    const distIndexPath = path.join(process.cwd(), "dist", "index.html");
    const rootIndexPath = path.join(process.cwd(), "index.html");

    if (fs.existsSync(distIndexPath)) {
      baseHtml = fs.readFileSync(distIndexPath, "utf-8");
    } else if (fs.existsSync(rootIndexPath)) {
      baseHtml = fs.readFileSync(rootIndexPath, "utf-8");
    } else {
      const host = req.headers.host || "dizi.idenza.site";
      const protocol =
        req.headers["x-forwarded-proto"] ||
        (host.includes("localhost") || host.includes("127.0.0.1") ? "http" : "https");
      const resp = await fetch(`${protocol}://${host}/index.html`);
      if (resp.ok) {
        baseHtml = await resp.text();
      }
    }

    if (baseHtml) {
      const html = await renderSeoHtml(
        baseHtml,
        { slug, type, p, producto, c, categoria },
        {
          supabaseUrl: SUPABASE_URL,
          supabaseAnonKey: SUPABASE_ANON_KEY,
        },
      );

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", SEO_CACHE_CONTROL);
      if (typeof res.status === "function") {
        const s = res.status(200);
        if (s && typeof s.send === "function") {
          return s.send(html);
        }
      }
      res.statusCode = 200;
      return res.end(html);
    }
  } catch (err: any) {
    console.error("[SEO Middleware] Error serving HTML:", err);
  }

  if (typeof res.redirect === "function") {
    return res.redirect("/");
  }
  if (typeof res.writeHead === "function") {
    res.writeHead(302, { Location: "/" });
  }
  return res.end();
}
