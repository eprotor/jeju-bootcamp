// 인터넷(Vercel)에서 API와 data.json을 맡는 함수예요. 몸통은 내 컴퓨터 서버와 같은 server/app.mjs예요.
// vercel.json이 /api/… 과 /data.json 요청을 모두 이 함수로 보내요(__route에 원래 주소를 실어서).
// 저장은 환경 변수 DATABASE_URL(Supabase Postgres)로 해요. 화면 파일은 Vercel이 public 폴더에서 바로 보내요.
import { handle, Say } from "../server/app.mjs";

const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

// server/app.mjs가 읽는 모양(method, headers, 읽을 수 있는 본문)으로 바꿔요
async function nodeLike(request) {
  const headers = {};
  for (const [k, v] of request.headers) headers[k.toLowerCase()] = v;
  const body = ["GET", "HEAD"].includes(request.method) ? Buffer.alloc(0) : Buffer.from(await request.arrayBuffer());
  if (body.length) headers["content-length"] = String(body.length); else delete headers["content-length"];
  delete headers["transfer-encoding"];
  return { method: request.method, headers, socket: {}, async *[Symbol.asyncIterator]() { if (body.length) yield body; } };
}

async function run(request) {
  const url = new URL(request.url), route = url.searchParams.get("__route");
  // 데이터베이스 주소가 아직 없어도 장소 자료(data.json)는 원래 그대로 보내요. 가입·로그인만 기다려요
  if (!process.env.DATABASE_URL && route !== "__data") return json(503, { error: "서버 설정(DATABASE_URL)이 아직 없어요." });
  url.searchParams.delete("__route");
  const pathname = route === "__data" ? "/data.json" : route !== null ? "/api/" + route.replace(/^\/+/, "") : url.pathname;
  try {
    const out = await handle(await nodeLike(request), pathname, url.searchParams);
    return out ? json(...out) : json(404, { error: "없는 주소예요." });
  } catch (e) {
    if (e instanceof Say) return json(e.status, { error: e.message });
    console.error(e);
    return json(500, { error: "서버에서 문제가 생겼어요." });
  }
}
export const GET = run, POST = run, PUT = run, DELETE = run;
