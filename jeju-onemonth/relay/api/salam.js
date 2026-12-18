// Vercel 함수: https://<프로젝트>.vercel.app/api/salam
import { handle } from "../lib/relay.js";

export default async function handler(req, res) {
  const raw = typeof req.body === "string" ? req.body : req.body ? JSON.stringify(req.body) : "";
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket?.remoteAddress;
  const r = await handle({ method: req.method, origin: req.headers.origin, ip, raw });
  for (const [k, v] of Object.entries(r.headers)) res.setHeader(k, v);
  res.status(r.status);
  r.json === null ? res.end() : res.send(JSON.stringify(r.json));
}
