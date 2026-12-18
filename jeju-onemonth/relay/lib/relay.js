// 살암시민 중간 서버의 본체
// 화면(GitHub Pages)이 보낸 요청을 받아 Claude에게 묻고, 답의 JSON만 돌려줘요.
// - API 키는 이 서버의 환경 변수(ANTHROPIC_API_KEY)에만 있어요. 화면과 저장소에는 없어요.
// - 고정 지시와 모델은 서버가 정해요. 화면이 보낸 system, model은 쓰지 않아요.
// - 살암시민 주소에서 온 요청만 받고, 한 사람이 너무 자주 부르면 잠시 막아요.
import Anthropic from "@anthropic-ai/sdk";

const env = (k, d) => process.env[k] || d;
const MODEL = env("SALAM_MODEL", "claude-opus-5-5");
const PROMPT_URL = env("SALAM_PROMPT_URL", "https://eprotor.github.io/jeju-bootcamp/jeju-onemonth/prompts/system-prompt.md");
const ORIGINS = env("SALAM_ORIGINS", "https://eprotor.github.io").split(",").map((s) => s.trim()).filter(Boolean);
const LOCAL_OK = env("SALAM_ALLOW_LOCAL", "") === "1"; // 내 컴퓨터에서 시험할 때만 켜요
const PER_IP = Number(env("SALAM_PER_IP", "20")); // 한 사람이 10분에 부를 수 있는 횟수
const PER_DAY = Number(env("SALAM_PER_DAY", "300")); // 서버 하나가 하루에 부를 수 있는 횟수
const MAX_BODY = 400_000; // 요청 크기 상한 (바이트)

let client; // 키가 없을 때 서버가 바로 죽지 않도록 처음 부를 때 만들어요
const ai = () => (client ??= new Anthropic({ timeout: 40_000, maxRetries: 1 }));

// 고정 지시: 공개된 파일을 읽어 10분 동안 기억해요. 화면과 같은 파일을 쓰려고요.
let prompt = { text: "", at: 0 };
async function systemPrompt() {
  if (prompt.text && Date.now() - prompt.at < 600_000) return prompt.text;
  const res = await fetch(PROMPT_URL);
  if (!res.ok) { if (prompt.text) return prompt.text; throw new Error("고정 지시를 못 읽었어요"); }
  prompt = { text: await res.text(), at: Date.now() };
  return prompt.text;
}

// 횟수 제한: 서버가 켜져 있는 동안만 세는 간단한 방법이에요. 비용의 마지막 안전장치는 Anthropic 콘솔의 사용 한도예요.
const hits = new Map();
let day = { key: "", n: 0 };
function tooMany(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 600_000);
  const today = new Date().toISOString().slice(0, 10);
  if (day.key !== today) day = { key: today, n: 0 };
  if (list.length >= PER_IP || day.n >= PER_DAY) return true;
  list.push(now); hits.set(ip, list); day.n++;
  if (hits.size > 5000) hits.clear();
  return false;
}

const allowed = (origin) => !!origin && (ORIGINS.includes(origin) || (LOCAL_OK && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)));
const cors = (origin) => allowed(origin) ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600", Vary: "Origin" } : { Vary: "Origin" };
const out = (status, origin, json) => ({ status, headers: { ...cors(origin), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, json });

// 화면이 보내는 요청 모양(docs/AI추천.md)인지 가볍게 봐요.
function checkRequest(r) {
  if (!r || typeof r !== "object" || Array.isArray(r)) return "요청이 비어 있어요";
  if (![4, 5].includes(r.version)) return "요청 버전이 달라요";
  if (!Array.isArray(r.oreums) || !r.oreums.length || r.oreums.length > 40) return "오름 목록이 달라요";
  if (r.talk !== undefined && (!Array.isArray(r.talk) || r.talk.length > 40)) return "대화가 너무 길어요";
  return "";
}

// 답에서 JSON 하나만 꺼내요. 앞뒤 글이나 코드 블록 표시가 붙어 와도 읽어요.
function readJson(text) {
  const s = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try { return JSON.parse(s); } catch {}
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) return JSON.parse(s.slice(a, b + 1));
  throw new Error("JSON이 아니에요");
}

export async function handle({ method, origin, ip, raw }) {
  if (method === "OPTIONS") return { status: allowed(origin) ? 204 : 403, headers: cors(origin), json: null };
  if (method !== "POST") return out(405, origin, { error: "POST로만 받아요" });
  if (!allowed(origin)) return out(403, origin, { error: "살암시민 주소에서 온 요청만 받아요" });
  if (!process.env.ANTHROPIC_API_KEY) return out(503, origin, { error: "서버에 AI 키가 아직 없어요" });
  if (!raw || raw.length > MAX_BODY) return out(413, origin, { error: "요청이 너무 커요" });
  if (tooMany(ip || "?")) return out(429, origin, { error: "잠시 뒤에 다시 물어봐 주세요" });

  let request;
  try { request = JSON.parse(raw).request; } catch { return out(400, origin, { error: "JSON이 아니에요" }); }
  const bad = checkRequest(request);
  if (bad) return out(400, origin, { error: bad });

  try {
    const res = await ai().beta.messages.create({
      model: MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default", // 안전 분류기가 거절하면 API가 알맞은 모델로 한 번 더 답해요
      output_config: { effort: "low" }, // 대화는 빠른 답이 더 중요해요
      system: [{ type: "text", text: await systemPrompt(), cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: JSON.stringify(request) }],
    });
    if (res.stop_reason === "refusal") return out(502, origin, { error: "AI가 답하지 않았어요" });
    if (res.stop_reason === "max_tokens") return out(502, origin, { error: "AI의 답이 너무 길어요" });
    const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    let answer;
    try { answer = readJson(text); } catch { return out(502, origin, { error: "AI의 답이 JSON이 아니에요" }); }
    console.log(JSON.stringify({ ok: true, type: answer.type || "card", in: res.usage.input_tokens, cached: res.usage.cache_read_input_tokens, out: res.usage.output_tokens }));
    return out(200, origin, answer);
  } catch (err) {
    // 키나 내부 내용은 화면에 보내지 않아요. 종류만 남겨요.
    const status = err instanceof Anthropic.AuthenticationError ? 503
      : err instanceof Anthropic.RateLimitError ? 429
      : err instanceof Anthropic.APIConnectionTimeoutError ? 504
      : err instanceof Anthropic.APIError ? 502 : 500;
    console.error(JSON.stringify({ ok: false, kind: err?.constructor?.name, status: err?.status }));
    return out(status, origin, { error: status === 429 ? "잠시 뒤에 다시 물어봐 주세요" : "AI가 답하지 못했어요" });
  }
}
