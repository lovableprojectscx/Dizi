import { isFacebookHost, scrapeFacebookPage } from "../functions/_lib/scrape-fb-core.js";

export { isFacebookHost };

export default async function handler(req: any, res: any) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const { url } = req.query;
  const result = await scrapeFacebookPage(url);
  return res.status(result.status).json(result.body);
}
