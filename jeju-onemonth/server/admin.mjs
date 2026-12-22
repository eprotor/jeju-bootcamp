// 관리자 기능: 회원 목록과 회원별 이용 기록, 전체 통계, 서비스 자료 추가·수정·삭제, 관리 기록
// - 관리자는 가입자 파일에서 구분(role)이 "admin"인 사람이에요. 로그인은 일반 회원과 같은 칸으로 해요.
// - 모든 관리자 요청은 로그인 표를 본 뒤 가입자 파일을 다시 읽어 지금도 관리자인지 확인해요.
// - 비밀번호, 비밀번호 해시·salt, 로그인 표는 어떤 응답에도 넣지 않아요.
// - 자료를 바꾸는 요청(추가·수정·삭제·숨기기·되돌리기)과 회원 지우기는 confirm: true가 있어야 해요(화면에서 한 번 더 확인).
// - 통계는 합계만 보내고, 3건보다 적은 칸은 숫자 대신 null(화면에서 "적음")로 보내요.
// - 자료는 data.json을 고치지 않고 places-edits.json에 바꾼 값만 남겨 덧씌워요. 되돌릴 수 있어요.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, readJson, change, USERS, RECORDS, EDITS, LOG } from "./store.mjs";

const DAY = 24 * 60 * 60 * 1000;

// ---------- 서비스 자료 ----------
// 화면에서 고칠 수 있는 칸. 위치, 추천 조건, id는 추천 결과를 크게 바꾸므로 코드에서만 고쳐요.
const time = (v) => v === null || (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v));
// 보안: 자료 글은 모든 방문자 화면에 나가요. HTML을 만드는 꺾쇠(<, >)는 받지 않아요. 따옴표는 화면에서 이스케이프해요.
const plain = (v) => typeof v === "string" && !/[<>]/.test(v);
const note = (max) => (v) => v === null || (plain(v) && v.length <= max);
const won = (v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 1000000);
const day = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v + "T00:00:00Z")) && new Date(v + "T00:00:00Z").toISOString().startsWith(v);
const url = (v) => typeof v === "string" && v.length <= 300 && /^https:\/\/[^\s"'<>]+$/.test(v);
const text = (max) => (v) => plain(v) && v.trim().length >= 1 && v.length <= max;
const phone = (v) => v === null || (typeof v === "string" && /^[0-9+\-() ~,]{3,30}$/.test(v)); // 전화번호는 숫자와 + - ( ) ~ , 띄어쓰기만
const verify = (v) => Array.isArray(v) && v.length <= 10 && v.every((x) => x && typeof x === "object" && plain(x.field) && x.field.length >= 1 && x.field.length <= 40 && plain(x.why) && x.why.length >= 1 && x.why.length <= 300 && (x.label === undefined || note(20)(x.label)));
export const FIELDS = {
  name: text(40), good: text(200), but: text(200),
  hoursOpen: time, hoursClose: time, hoursLastEntry: time, hoursNote: note(200),
  closedNote: note(200),
  priceAdult: won, priceYouth: won, priceChild: won, priceNote: note(200),
  phone, source: url, checked: day, verify,
};
const flat = (x) => ({
  name: x.name, good: x.good ?? "", but: x.but ?? "",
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
  for (const k of ["name", "good", "but", "phone", "source", "checked", "verify"]) set(x, k, k);
  return x;
}
const original = async () => JSON.parse(await readFile(path.join(ROOT, "data.json"), "utf8"));
// 원래 자료 + 관리자가 더한 자료. 고친 값은 덧씌워요.
async function allItems() {
  const d = await original(), db = await readJson(...EDITS), added = Object.values(db.added || {});
  const items = [...d.items.map((i) => ({ i, added: false })), ...added.map((i) => ({ i, added: true }))];
  return { d, edits: db.edits, list: items.map(({ i, added: a }) => ({ base: i, added: a, e: db.edits[i.id], x: db.edits[i.id] ? apply(i, db.edits[i.id].fields) : i })) };
}
// 화면이 받는 data.json: 더한 곳을 넣고, 고친 값을 덧씌우고, 숨기거나 지운 곳을 빼요
export async function dataJson() {
  const { d, list } = await allItems();
  d.items = list.filter(({ e }) => !e?.hidden && !e?.deleted).map(({ x }) => x);
  d.count = d.items.length;
  return d;
}

// ---------- 자료 추가 ----------
const AREAS = { city: "제주시내", east: "동쪽", west: "서쪽", south: "남쪽", southeast: "남동쪽" };
const PLACE = { indoor: "실내", mixed: "실내와 바깥", outdoor: "바깥", ask: "하는 곳마다 다름" };
const WEATHER = ["good", "partly", "bad", "ask"];
const ZONES = ["동", "서", "남", "북", "중산간"], LEVELS = ["쉬움", "보통", "어려움"], TIME_OF = ["정상까지", "정상 코스", "정상 아래까지", "한 바퀴", "둘러보기"];
const WITH = ["혼자", "커플", "가족", "친구"], MOODS = ["일출", "노을", "억새", "숲길", "바다 전망", "분화구"];
const NEEDS = ["toilet", "parking", "nursing", "motherRoom", "highchair", "stepFree", "elevator", "wheelchair", "accessibleToilet"];
const mins = (v) => Number.isInteger(v) && v >= 1 && v <= 300;
const someOf = (all) => (v) => Array.isArray(v) && v.length >= 1 && v.length <= all.length && new Set(v).size === v.length && v.every((x) => all.includes(x));
const ADD = {
  id: (v) => typeof v === "string" && v.length >= 3 && v.length <= 60 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v),
  name: text(40), area: (v) => v in AREAS, region: (v) => v === null || v === undefined || text(40)(v), address: text(200),
  lat: (v) => typeof v === "number" && v >= 33.0 && v <= 33.7, lng: (v) => typeof v === "number" && v >= 126.0 && v <= 127.1,
  good: text(200), but: text(200), source: url, checked: day,
};
const ADD_PLACE = { place: (v) => v in PLACE, weatherRain: (v) => WEATHER.includes(v), weatherWind: (v) => WEATHER.includes(v) };
const ADD_OREUM = {
  zone: (v) => ZONES.includes(v), level: (v) => LEVELS.includes(v), timeOf: (v) => TIME_OF.includes(v), walkMin: mins, walkMax: mins,
  with: someOf(WITH), moods: someOf(MOODS), rainOk: (v) => typeof v === "boolean", rainWhy: text(200), intro: text(200),
};
// 앱이 읽는 data.json과 같은 칸으로 만들어요. 모르는 값은 null(앱에서 "확인 중")이에요.
function newItem(b) {
  const o = b.type === "oreum", withTag = { 혼자: "혼자", 커플: "커플과", 가족: "가족과", 친구: "친구와" };
  const item = {
    id: b.id, name: b.name.trim(), type: b.type, place: o ? "outdoor" : b.place, region: b.region ?? null, area: b.area, town: null,
    address: b.address.trim(), lat: b.lat, lng: b.lng,
    weather: o ? { rain: b.rainOk ? "partly" : "bad", wind: "bad" } : { rain: b.weatherRain, wind: b.weatherWind },
    who: o ? {} : { kids: null, parents: null }, needs: Object.fromEntries(NEEDS.map((k) => [k, null])),
    hours: null, closed: null, months: null, price: { adult: null, youth: null, child: null, note: null },
    bus: { status: "확인 중", routes: [], stop: null, walkMinutes: null, note: null },
    walkMinutes: o ? { min: b.walkMin, max: b.walkMax } : null, good: b.good.trim(), but: b.but.trim(),
    phone: null, source: b.source, checked: b.checked, verify: [],
    tags: o ? ["오름", "자연", "바깥", AREAS[b.area], b.level, ...b.moods, ...b.with.map((w) => withTag[w]), b.rainOk ? "비 오는 날" : "맑은 날"]
      : [PLACE[b.place], AREAS[b.area], ...(["good", "partly"].includes(b.weatherRain) ? ["비 오는 날"] : []), ...(["good", "partly"].includes(b.weatherWind) ? ["바람 센 날"] : [])],
    adultOnly: false, spots: null,
    oreum: o ? { zone: b.zone, timeOf: b.timeOf, level: b.level, with: b.with, moods: b.moods, rainOk: b.rainOk, rainWhy: b.rainWhy.trim(), intro: b.intro.trim() } : null,
  };
  return b.fields ? apply(item, b.fields) : item;
}

// ---------- 도움 ----------
const mask = (n) => (n >= 3 ? n : null); // 몇 사람의 행동이 드러나지 않게
const counted = (map) => [...map].sort((a, b) => b[1] - a[1]);
function bump(map, key, by = 1) { map.set(key, (map.get(key) || 0) + by); }
async function logIt(admin, action, target, noteText = null) {
  await change(...LOG, (db) => { db.log.push({ at: new Date().toISOString(), admin: admin.username, action, target, note: noteText || null }); });
}

export function makeAdmin({ Say, bodyOf, who, dropUserTokens }) {
  // 요청마다: 로그인 표 → 가입자 파일을 다시 읽어 지금도 관리자인지, 막히지 않았는지 확인해요
  const need = async (req) => {
    const t = await who(req);
    if (!t) throw new Say(401, "로그인이 필요해요.");
    const user = (await readJson(...USERS)).users.find((u) => u.id === t.userId);
    if (!user || user.blocked) throw new Say(401, "로그인이 필요해요.");
    if (user.role !== "admin") throw new Say(403, "관리자만 쓸 수 있어요.");
    return { id: user.id, username: user.username };
  };
  const sure = (b) => { if (b?.confirm !== true) throw new Say(400, "바꾸기 전에 한 번 더 확인해 주세요."); };
  const bodyIf = async (req) => (Number(req.headers["content-length"] || 0) > 0 || req.headers["transfer-encoding"] ? bodyOf(req, 16 * 1024) : {});

  return async function admin(req, route, query) {
    const method = req.method;
    const a = await need(req);

    // 회원 현황
    if (route === "users" && method === "GET") {
      const { users } = await readJson(...USERS), { records } = await readJson(...RECORDS), now = Date.now();
      const list = users.map((u) => {
        const mine = records.filter((r) => r.userId === u.id);
        return { id: u.id, username: u.username, role: u.role === "admin" ? "admin" : "user", createdAt: u.createdAt, blocked: !!u.blocked, records: mine.length, lastAt: mine.length ? mine[mine.length - 1].createdAt : null };
      }).reverse();
      return [200, { total: users.length, last7: users.filter((u) => now - Date.parse(u.createdAt) < 7 * DAY).length, users: list }];
    }
    const recs = /^users\/(u_[0-9a-f]{16})\/records$/.exec(route);
    if (recs && method === "GET") { // 회원별 이용 기록: 기록 내용만, 비밀번호 정보는 없어요
      const user = (await readJson(...USERS)).users.find((u) => u.id === recs[1]);
      if (!user) throw new Say(404, "회원을 찾지 못했어요.");
      const list = (await readJson(...RECORDS)).records.filter((r) => r.userId === user.id).reverse().map(({ id, type, createdAt, data }) => ({ id, type, createdAt, data }));
      return [200, { username: user.username, role: user.role === "admin" ? "admin" : "user", records: list }];
    }
    const notAdmin = (u) => { if (!u) throw new Say(404, "회원을 찾지 못했어요."); if (u.role === "admin") throw new Say(400, "관리자 계정은 여기서 막거나 지울 수 없어요."); };
    const block = /^users\/(u_[0-9a-f]{16})\/block$/.exec(route);
    if (block && method === "POST") {
      const { blocked } = await bodyOf(req);
      if (typeof blocked !== "boolean") throw new Say(400, "막을지 풀지 알려 주세요.");
      await change(...USERS, (db) => { const u = db.users.find((x) => x.id === block[1]); notAdmin(u); u.blocked = blocked; });
      if (blocked) await dropUserTokens(block[1]);
      await logIt(a, blocked ? "user.block" : "user.unblock", block[1]);
      return [200, { ok: true }];
    }
    const del = /^users\/(u_[0-9a-f]{16})$/.exec(route);
    if (del && method === "DELETE") {
      sure(await bodyIf(req));
      await change(...USERS, (db) => { const i = db.users.findIndex((x) => x.id === del[1]); notAdmin(db.users[i]); db.users.splice(i, 1); });
      await change(...RECORDS, (db) => { db.records = db.records.filter((r) => r.userId !== del[1]); });
      await dropUserTokens(del[1]);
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
      const { list } = await allItems();
      return [200, { places: list.map(({ base, x, e, added }) => ({ id: base.id, name: x.name, type: base.type, checked: x.checked ?? null, verify: (x.verify || []).length, hidden: !!e?.hidden, deleted: !!e?.deleted, added, edited: !!e && Object.keys(e.fields).length > 0 })) }];
    }
    if (route === "places" && method === "POST") { // 추가
      const b = await bodyOf(req, 16 * 1024);
      sure(b);
      if (!["place", "oreum"].includes(b.type)) throw new Say(400, "추가할 수 있는 종류는 가볼 곳과 오름이에요.");
      for (const [k, ok] of Object.entries({ ...ADD, ...(b.type === "oreum" ? ADD_OREUM : ADD_PLACE) })) if (!ok(b[k])) throw new Say(400, `'${k}' 값을 다시 봐 주세요.`);
      if (b.type === "oreum" && b.walkMin > b.walkMax) throw new Say(400, "'walkMin' 값을 다시 봐 주세요.");
      if (b.fields !== undefined) {
        if (!b.fields || typeof b.fields !== "object" || Array.isArray(b.fields)) throw new Say(400, "'fields' 값을 다시 봐 주세요.");
        for (const [k, v] of Object.entries(b.fields)) if (!FIELDS[k] || k === "closedNote" || !FIELDS[k](v)) throw new Say(400, `'${k}' 값을 다시 봐 주세요.`);
      }
      const { list } = await allItems();
      if (list.some(({ base }) => base.id === b.id)) throw new Say(409, "이미 있는 id예요. 다른 id를 써 주세요.");
      const item = newItem(b);
      await change(...EDITS, (db) => { db.added = db.added || {}; if (db.added[b.id]) throw new Say(409, "이미 있는 id예요. 다른 id를 써 주세요."); db.added[b.id] = item; });
      await logIt(a, "place.add", b.id, typeof b.note === "string" ? b.note.slice(0, 200) : null);
      return [201, { ok: true, id: b.id }];
    }
    const place = /^places\/([a-z0-9-]{1,60})(\/hide|\/undo)?$/.exec(route);
    if (place) {
      const { list } = await allItems(), found = list.find(({ base }) => base.id === place[1]);
      if (!found) throw new Say(404, "장소를 찾지 못했어요.");
      const item = found.base, id = item.id, empty = { fields: {}, hidden: false, deleted: false, before: [] };
      const step = (db, fn) => { // 바꾸기 전 상태를 남겨 되돌릴 수 있게 해요
        const e = db.edits[id] || structuredClone(empty);
        e.before.push({ fields: e.fields, hidden: !!e.hidden, deleted: !!e.deleted });
        fn(e); e.editedBy = a.username; e.editedAt = new Date().toISOString();
        db.edits[id] = e;
      };
      if (!place[2] && method === "GET") {
        const e = found.e;
        return [200, { id, name: found.x.name, type: item.type, added: found.added, fields: flat(found.x), hidden: !!e?.hidden, deleted: !!e?.deleted, hoursKnown: !!item.hours, closedKnown: !!item.closed, canUndo: !!e?.before.length, editedBy: e?.editedBy || null, editedAt: e?.editedAt || null }];
      }
      if (!place[2] && method === "PUT") { // 수정
        const b = await bodyOf(req, 16 * 1024), { fields, note: why } = b;
        sure(b);
        if (!fields || typeof fields !== "object" || Array.isArray(fields) || !Object.keys(fields).length) throw new Say(400, "고칠 내용이 없어요.");
        for (const [k, v] of Object.entries(fields)) if (!FIELDS[k] || !FIELDS[k](v)) throw new Say(400, `'${k}' 값을 다시 봐 주세요.`);
        if ("closedNote" in fields && !item.closed) throw new Say(400, "쉬는 날을 아직 몰라서 메모만 고칠 수 없어요. 코드에서 고쳐요.");
        if (why !== undefined && !note(200)(why)) throw new Say(400, "메모는 200자까지예요.");
        await change(...EDITS, (db) => step(db, (e) => { e.fields = { ...e.fields, ...fields }; }));
        await logIt(a, "place.edit", id, why);
        return [200, { ok: true }];
      }
      if (!place[2] && method === "DELETE") { // 삭제: 앱에서 빠지고, 되돌릴 수 있어요
        const b = await bodyIf(req);
        sure(b);
        if (found.e?.deleted) throw new Say(409, "이미 지운 곳이에요.");
        await change(...EDITS, (db) => step(db, (e) => { e.deleted = true; }));
        await logIt(a, "place.delete", id, typeof b.note === "string" ? b.note.slice(0, 200) : null);
        return [200, { ok: true }];
      }
      if (place[2] === "/hide" && method === "POST") {
        const b = await bodyOf(req);
        sure(b);
        if (typeof b.hidden !== "boolean") throw new Say(400, "숨길지 보일지 알려 주세요.");
        await change(...EDITS, (db) => step(db, (e) => { e.hidden = b.hidden; }));
        await logIt(a, b.hidden ? "place.hide" : "place.show", id);
        return [200, { ok: true }];
      }
      if (place[2] === "/undo" && method === "POST") {
        sure(await bodyIf(req));
        await change(...EDITS, (db) => {
          const e = db.edits[id];
          if (!e?.before.length) throw new Say(409, "더 되돌릴 것이 없어요.");
          const prev = e.before.pop();
          e.fields = prev.fields; e.hidden = prev.hidden; e.deleted = !!prev.deleted; e.editedBy = a.username; e.editedAt = new Date().toISOString();
          if (!e.before.length && !Object.keys(e.fields).length && !e.hidden && !e.deleted) delete db.edits[id];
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
