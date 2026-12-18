// 관리자 기능: 회원 현황, 이용 통계, 서비스 자료 고치기, 관리 기록
// - 관리자 로그인 표는 회원 것과 따로 있어요. 회원 표로는 관리자 기능을 쓸 수 없어요.
// - 회원의 비밀번호 해시·salt, 로그인 표, 한 사람의 기록 내용은 보내지 않아요.
// - 통계는 합계만 보내고, 3건보다 적은 칸은 숫자 대신 null(화면에서 "적음")로 보내요.
// - 자료는 data.json을 고치지 않고 places-edits.json에 바꾼 값만 남겨 덧씌워요. 되돌릴 수 있어요.
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { ROOT, readJson, change, same, DUMMY, USERS, RECORDS, ADMINS, EDITS, LOG } from "./store.mjs";

const DAY = 24 * 60 * 60 * 1000, TOKEN_LIFE = 12 * 60 * 60 * 1000;
const adminTokens = new Map(); // 토큰 → { adminId, username, until }

// ---------- 서비스 자료 ----------
// 화면에서 고칠 수 있는 칸. 위치, 추천 조건, id는 추천 결과를 크게 바꾸므로 코드에서만 고쳐요.
const time = (v) => v === null || (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v));
const note = (max) => (v) => v === null || (typeof v === "string" && v.length <= max);
const won = (v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 1000000);
const day = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v + "T00:00:00Z")) && new Date(v + "T00:00:00Z").toISOString().startsWith(v);
const url = (v) => typeof v === "string" && v.length <= 300 && /^https:\/\/[^\s"'<>]+$/.test(v);
const verify = (v) => Array.isArray(v) && v.length <= 10 && v.every((x) => x && typeof x === "object" && typeof x.field === "string" && x.field.length >= 1 && x.field.length <= 40 && typeof x.why === "string" && x.why.length >= 1 && x.why.length <= 300 && (x.label === undefined || note(20)(x.label)));
export const FIELDS = {
  hoursOpen: time, hoursClose: time, hoursLastEntry: time, hoursNote: note(200),
  closedNote: note(200),
  priceAdult: won, priceYouth: won, priceChild: won, priceNote: note(200),
  phone: note(30), source: url, checked: day, verify,
};
const flat = (x) => ({
  hoursOpen: x.hours?.open ?? null, hoursClose: x.hours?.close ?? null, hoursLastEntry: x.hours?.lastEntry ?? null, hoursNote: x.hours?.note ?? null,
  closedNote: x.closed?.note ?? null,
  priceAdult: x.price?.adult ?? null, priceYouth: x.price?.youth ?? null, priceChild: x.price?.child ?? null, priceNote: x.price?.note ?? null,
  phone: x.phone ?? null, source: x.source ?? null, checked: x.checked ?? null, verify: x.verify ?? [],
});
function apply(item, f) {
  const x = structuredClone(item);
  const set = (obj, key, k) => { if (k in f) obj[key] = f[k]; };
  if (["hoursOpen", "hoursClose", "hoursLastEntry", "hoursNote"].some((k) => k in f)) {
    x.hours = x.hours || { open: null, close: null, lastEntry: null, note: null };
    set(x.hours, "open", "hoursOpen"); set(x.hours, "close", "hoursClose"); set(x.hours, "lastEntry", "hoursLastEntry"); set(x.hours, "note", "hoursNote");
  }
  if ("closedNote" in f && x.closed) x.closed.note = f.closedNote;
  if (["priceAdult", "priceYouth", "priceChild", "priceNote"].some((k) => k in f)) {
    x.price = x.price || { adult: null, youth: null, child: null, note: null };
    set(x.price, "adult", "priceAdult"); set(x.price, "youth", "priceYouth"); set(x.price, "child", "priceChild"); set(x.price, "note", "priceNote");
  }
  for (const k of ["phone", "source", "checked", "verify"]) set(x, k, k);
  return x;
}
const original = async () => JSON.parse(await readFile(path.join(ROOT, "data.json"), "utf8"));
// 화면이 받는 data.json: 고친 값을 덧씌우고 숨긴 곳을 빼요
export async function dataJson() {
  const d = await original(), { edits } = await readJson(...EDITS);
  d.items = d.items.filter((i) => !edits[i.id]?.hidden).map((i) => (edits[i.id] ? apply(i, edits[i.id].fields) : i));
  d.count = d.items.length;
  return d;
}

// ---------- 도움 ----------
const mask = (n) => (n >= 3 ? n : null); // 몇 사람의 행동이 드러나지 않게
const counted = (map) => [...map].sort((a, b) => b[1] - a[1]);
function bump(map, key, by = 1) { map.set(key, (map.get(key) || 0) + by); }
async function logIt(admin, action, target, noteText = null) {
  await change(...LOG, (db) => { db.log.push({ at: new Date().toISOString(), admin: admin.username, action, target, note: noteText || null }); });
}

export function makeAdmin({ Say, bodyOf, tooMany, dropUserTokens }) {
  const who = (req) => {
    const m = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization || ""), t = m && adminTokens.get(m[1]);
    if (!t) return null;
    if (t.until < Date.now()) { adminTokens.delete(m[1]); return null; }
    return { ...t, token: m[1] };
  };
  const need = (req) => { const a = who(req); if (!a) throw new Say(401, "관리자 로그인이 필요해요."); return a; };

  return async function admin(req, route, query) {
    const method = req.method;
    if (route === "login" && method === "POST") {
      if (tooMany(req.socket.remoteAddress)) throw new Say(429, "잠시 뒤에 다시 해 주세요.");
      const { username, password } = await bodyOf(req);
      const a = typeof username === "string" && (await readJson(...ADMINS)).admins.find((x) => x.username === username);
      const ok = await same(password, a || DUMMY);
      if (!a || !ok) throw new Say(401, "관리자 아이디나 비밀번호가 맞지 않아요.");
      const token = randomBytes(32).toString("hex");
      adminTokens.set(token, { adminId: a.id, username: a.username, until: Date.now() + TOKEN_LIFE });
      return [200, { token, username: a.username }];
    }
    const a = need(req);
    if (route === "logout" && method === "POST") { adminTokens.delete(a.token); return [200, { ok: true }]; }
    if (route === "me" && method === "GET") return [200, { username: a.username }];

    // 회원 현황
    if (route === "users" && method === "GET") {
      const { users } = await readJson(...USERS), { records } = await readJson(...RECORDS), now = Date.now();
      const list = users.map((u) => {
        const mine = records.filter((r) => r.userId === u.id);
        return { id: u.id, username: u.username, createdAt: u.createdAt, blocked: !!u.blocked, records: mine.length, lastAt: mine.length ? mine[mine.length - 1].createdAt : null };
      }).reverse();
      return [200, { total: users.length, last7: users.filter((u) => now - Date.parse(u.createdAt) < 7 * DAY).length, users: list }];
    }
    const block = /^users\/(u_[0-9a-f]{16})\/block$/.exec(route);
    if (block && method === "POST") {
      const { blocked } = await bodyOf(req);
      if (typeof blocked !== "boolean") throw new Say(400, "막을지 풀지 알려 주세요.");
      await change(...USERS, (db) => { const u = db.users.find((x) => x.id === block[1]); if (!u) throw new Say(404, "회원을 찾지 못했어요."); u.blocked = blocked; });
      if (blocked) dropUserTokens(block[1]);
      await logIt(a, blocked ? "user.block" : "user.unblock", block[1]);
      return [200, { ok: true }];
    }
    const del = /^users\/(u_[0-9a-f]{16})$/.exec(route);
    if (del && method === "DELETE") {
      await change(...USERS, (db) => { const i = db.users.findIndex((x) => x.id === del[1]); if (i < 0) throw new Say(404, "회원을 찾지 못했어요."); db.users.splice(i, 1); });
      await change(...RECORDS, (db) => { db.records = db.records.filter((r) => r.userId !== del[1]); });
      dropUserTokens(del[1]);
      await logIt(a, "user.delete", del[1]);
      return [200, { ok: true }];
    }

    // 이용 통계
    if (route === "stats" && method === "GET") {
      const days = query.get("days") || "all";
      if (!["7", "30", "all"].includes(days)) throw new Say(400, "기간은 7, 30, all 가운데 하나예요.");
      const from = days === "all" ? 0 : Date.now() - Number(days) * DAY;
      const recs = (await readJson(...RECORDS)).records.filter((r) => Date.parse(r.createdAt) >= from);
      const logs = recs.filter((r) => r.type === "oreum"), saved = recs.filter((r) => r.type === "saved");
      const ids = new Map(), area = new Map(), whoM = new Map(), mood = new Map(), rain = new Map(), none = new Map(), by = { ai: 0, rules: 0 };
      for (const { data: d } of logs) {
        d.ids.forEach((id) => bump(ids, id));
        if (d.q.area) bump(area, d.q.area);
        if (d.q.who) bump(whoM, d.q.who);
        [d.q.mood].flat().filter(Boolean).forEach((m) => bump(mood, m));
        bump(rain, d.q.rain ? "yes" : "no");
        if (d.by in by) by[d.by]++;
        if (d.none) bump(none, JSON.stringify({ area: d.q.area || "", who: d.q.who || "", walk: d.q.walk || "", time: d.q.time || "", mood: [d.q.mood].flat().filter(Boolean), rain: !!d.q.rain }));
      }
      const places = new Map();
      for (const { data: d } of saved) { const p = places.get(d.placeId) || { want: 0, been: 0 }; p[d.state]++; places.set(d.placeId, p); }
      const keys = (m) => counted(m).map(([key, n]) => ({ key, n: mask(n) }));
      return [200, {
        days, oreumLogs: logs.length, savedCount: saved.length,
        topOreum: counted(ids).slice(0, 5).map(([id, n]) => ({ id, n: mask(n) })),
        topSaved: [...places].sort((x, y) => y[1].want + y[1].been - x[1].want - x[1].been).slice(0, 5).map(([id, p]) => ({ id, want: mask(p.want), been: mask(p.been) })),
        area: keys(area), who: keys(whoM), mood: keys(mood), rain: { yes: mask(rain.get("yes") || 0), no: mask(rain.get("no") || 0) },
        noMatch: counted(none).slice(0, 10).map(([q, n]) => ({ q: JSON.parse(q), n: mask(n) })),
        by: { ai: mask(by.ai), rules: mask(by.rules) },
      }];
    }

    // 서비스 자료
    if (route === "places" && method === "GET") {
      const d = await original(), { edits } = await readJson(...EDITS);
      return [200, { places: d.items.map((i) => { const x = edits[i.id] ? apply(i, edits[i.id].fields) : i; return { id: i.id, name: i.name, type: i.type, checked: x.checked ?? null, verify: (x.verify || []).length, hidden: !!edits[i.id]?.hidden, edited: !!edits[i.id] && Object.keys(edits[i.id].fields).length > 0 }; }) }];
    }
    const place = /^places\/([a-z0-9-]{1,60})(\/hide|\/undo)?$/.exec(route);
    if (place) {
      const item = (await original()).items.find((i) => i.id === place[1]);
      if (!item) throw new Say(404, "장소를 찾지 못했어요.");
      const id = item.id, empty = { fields: {}, hidden: false, before: [] };
      if (!place[2] && method === "GET") {
        const e = (await readJson(...EDITS)).edits[id];
        return [200, { id, name: item.name, type: item.type, fields: flat(e ? apply(item, e.fields) : item), hidden: !!e?.hidden, hoursKnown: !!item.hours, closedKnown: !!item.closed, canUndo: !!e?.before.length, editedBy: e?.editedBy || null, editedAt: e?.editedAt || null }];
      }
      if (!place[2] && method === "PUT") {
        const { fields, note: why } = await bodyOf(req, 16 * 1024);
        if (!fields || typeof fields !== "object" || Array.isArray(fields) || !Object.keys(fields).length) throw new Say(400, "고칠 내용이 없어요.");
        for (const [k, v] of Object.entries(fields)) if (!FIELDS[k] || !FIELDS[k](v)) throw new Say(400, `'${k}' 값을 다시 봐 주세요.`);
        if ("closedNote" in fields && !item.closed) throw new Say(400, "쉬는 날을 아직 몰라서 메모만 고칠 수 없어요. 코드에서 고쳐요.");
        if (why !== undefined && !note(200)(why)) throw new Say(400, "메모는 200자까지예요.");
        await change(...EDITS, (db) => {
          const e = db.edits[id] || structuredClone(empty);
          e.before.push({ fields: e.fields, hidden: e.hidden });
          e.fields = { ...e.fields, ...fields }; e.editedBy = a.username; e.editedAt = new Date().toISOString();
          db.edits[id] = e;
        });
        await logIt(a, "place.edit", id, why);
        return [200, { ok: true }];
      }
      if (place[2] === "/hide" && method === "POST") {
        const { hidden } = await bodyOf(req);
        if (typeof hidden !== "boolean") throw new Say(400, "숨길지 보일지 알려 주세요.");
        await change(...EDITS, (db) => {
          const e = db.edits[id] || structuredClone(empty);
          e.before.push({ fields: e.fields, hidden: e.hidden });
          e.hidden = hidden; e.editedBy = a.username; e.editedAt = new Date().toISOString();
          db.edits[id] = e;
        });
        await logIt(a, hidden ? "place.hide" : "place.show", id);
        return [200, { ok: true }];
      }
      if (place[2] === "/undo" && method === "POST") {
        await change(...EDITS, (db) => {
          const e = db.edits[id];
          if (!e?.before.length) throw new Say(409, "더 되돌릴 것이 없어요.");
          const prev = e.before.pop();
          e.fields = prev.fields; e.hidden = prev.hidden; e.editedBy = a.username; e.editedAt = new Date().toISOString();
          if (!e.before.length && !Object.keys(e.fields).length && !e.hidden) delete db.edits[id];
        });
        await logIt(a, "place.undo", id);
        return [200, { ok: true }];
      }
    }

    // 관리 기록: 보기만 해요
    if (route === "log" && method === "GET") return [200, { log: (await readJson(...LOG)).log.slice(-200).reverse() }];
    throw new Say(404, "없는 주소예요.");
  };
}
