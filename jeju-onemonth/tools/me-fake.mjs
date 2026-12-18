// me-test.mjs가 쓰는 가짜 로그인 서버. 진짜 Supabase 대신 localStorage의 "fake.cloud"에 저장해요.
// 페이지가 열리기 전에 넣어서 index.html이 window.SALAM_CLOUD_FAKE를 cloud로 써요.
// localStorage "fake.off"가 있으면 넣지 않아요(진짜 cloud 코드가 실패하는 길을 시험할 때).
export const script = `
if (!localStorage.getItem("fake.off")) {
  const db = () => JSON.parse(localStorage.getItem("fake.cloud") || '{"user":null,"log":[],"saved":{},"plan":null}');
  const put = (d) => localStorage.setItem("fake.cloud", JSON.stringify(d));
  const call = (...a) => localStorage.setItem("fake.calls", JSON.stringify([...JSON.parse(localStorage.getItem("fake.calls") || "[]"), a]));
  window.SALAM_CLOUD_FAKE = {
    async start() { return !localStorage.getItem("fake.fail"); },
    user() { return db().user; },
    async sendLink(email) { call("sendLink", email); return { ok: true }; },
    async signOut() { const d = db(); d.user = null; put(d); call("signOut"); },
    async pull() { const d = db(); return { log: d.log, saved: d.saved, plan: d.plan }; },
    async push(kind, value) {
      call("push", kind);
      const d = db();
      if (kind === "log") { if (!d.log.some((r) => r.key === value.key)) d.log.unshift(value); }
      if (kind === "saved") { if (value.state) d.saved[value.id] = { kind: value.kind, state: value.state, day: value.day }; else delete d.saved[value.id]; }
      if (kind === "plan") d.plan = value;
      put(d);
    },
    async wipe() { const d = db(); put({ ...d, log: [], saved: {}, plan: null }); call("wipe"); },
  };
}`;

export async function tests({ test, check, ev, go, fresh, tap, z, T, two, saved2, U, s }) {
  const calls = async () => JSON.parse((await ev(`return localStorage.getItem('fake.calls')`)) || "[]");
  const fakeDb = async () => JSON.parse(await ev(`return localStorage.getItem('fake.cloud')`));
  const cloudWith = (o) => `localStorage.setItem('fake.cloud',${JSON.stringify(JSON.stringify({ user: null, log: [], saved: {}, plan: null, ...o }))});`;
  const day = "2026-12-18";
  const text = () => ev(`return document.querySelector('#view').innerText`);

  await test("링크 보내기", async () => {
    await fresh(`${cloudWith({})}localStorage.setItem('story.mode','"cloud"')`, "#/me");
    await ev(`document.getElementById('me-email').value='잘못된 주소';document.getElementById('me-login').requestSubmit()`); await z(300);
    check("링크 보내기: 잘못된 형식은 안 보냄", (await calls()).length === 0, await calls());
    await ev(`document.getElementById('me-email').value='tester@example.com';document.getElementById('me-login').requestSubmit()`); await z(500);
    const c = await calls();
    check("링크 보내기: 한 번", c.length === 1 && c[0][0] === "sendLink" && c[0][1] === "tester@example.com", c);
    check("링크 보내기: 안내", (await text()).includes("메일을 보냈어요. 이 브라우저에서 링크를 열어 주세요."), await text());
    check("링크 보내기: 이메일을 기기에 남기지 않음", !(await ev(`return Object.keys(localStorage).filter((k)=>!k.startsWith('fake.')).map((k)=>localStorage.getItem(k)).join(' ')`)).includes("tester@example.com"), "이메일이 남음");
  });

  await test("처음 로그인 합치기", async () => {
    const remote = { user: { id: "u1" }, saved: { surf: { kind: "learn", state: "been", day } }, plan: { town: "aewol", at: 1 } };
    await fresh(`${cloudWith(remote)}localStorage.setItem('story.mode','"cloud"');localStorage.setItem('story.saved',${JSON.stringify(JSON.stringify({ "saebyeol-oreum": { kind: "oreum", state: "want", day } }))});localStorage.setItem('story.town','"hamdeok"')`, "#/me");
    check("합치기: 옮길지 물음", (await text()).includes("이 기기에 있는 기록을 계정에 옮길까요?"), await text());
    await tap("옮길래요"); await z(500);
    check("합치기: 계획을 물음", (await text()).includes("한 달 계획은 어느 쪽을 쓸까요?"), await text());
    await tap("이 기기 (함덕)"); await z(500);
    const saved = await ev(`return load('saved')`), d = await fakeDb();
    check("합치기: 찜 둘 다 기기에", !!saved["saebyeol-oreum"] && !!saved.surf, saved);
    check("합치기: 찜 둘 다 계정에", !!d.saved["saebyeol-oreum"] && !!d.saved.surf, d.saved);
    check("합치기: 계획은 고른 쪽", (await ev(`return load('town')`)) === "hamdeok" && d.plan?.town === "hamdeok", [await ev(`return load('town')`), d.plan]);
    await ev(`location.reload()`); await z(1800);
    check("합치기: 다시 열면 묻지 않음", !(await text()).includes("옮길까요?"), await text());
  });

  await test("옮기지 않음", async () => {
    const remote = { user: { id: "u2" }, saved: { surf: { kind: "learn", state: "been", day } }, plan: null };
    await fresh(`${cloudWith(remote)}localStorage.setItem('story.mode','"cloud"');localStorage.setItem('story.saved',${JSON.stringify(JSON.stringify({ "saebyeol-oreum": { kind: "oreum", state: "want", day } }))})`, "#/me");
    await tap("옮기지 않을래요"); await z(500);
    const saved = await ev(`return load('saved')`), d = await fakeDb();
    check("옮기지 않음: 기기는 계정 기록", !saved["saebyeol-oreum"] && !!saved.surf, saved);
    check("옮기지 않음: 계정은 그대로", !d.saved["saebyeol-oreum"], d.saved);
  });

  await test("쓸 때마다 올림", async () => {
    await fresh(`${cloudWith({ user: { id: "u3" } })}localStorage.setItem('story.mode','"cloud"')`, "#/place/saebyeol-oreum");
    await z(500);
    await ev(`localStorage.setItem('fake.calls','[]')`);
    await tap("가고 싶어요"); await z(300);
    await ev(`save('oreum',${T})`); await go("#/oreum/found", 2500);
    await ev(`save('town','hamdeok')`); await z(1500);
    const kinds = (await calls()).filter((c) => c[0] === "push").map((c) => c[1]);
    check("올림: 찜 1번, 기록 1번, 계획", kinds.filter((k) => k === "saved").length === 1 && kinds.filter((k) => k === "log").length === 1 && kinds.includes("plan"), kinds);
  });

  await test("앱 열 때 가져옴", async () => {
    const remote = { user: { id: "u4" }, log: JSON.parse(two), saved: JSON.parse(saved2), plan: { town: "aewol", at: Date.now() } };
    await fresh(`${cloudWith(remote)}localStorage.setItem('story.mode','"cloud"');localStorage.setItem('story.synced','"u4"')`, "#/me");
    await z(800);
    const t = await text();
    check("가져옴: 기록과 찜과 계획", t.includes("다랑쉬오름") && t.includes("서핑") && t.includes("애월"), t.slice(0, 500));
  });

  await test("로그아웃", async () => {
    await fresh(`${cloudWith({ user: { id: "u5" } })}localStorage.setItem('story.mode','"cloud"');localStorage.setItem('story.synced','"u5"');localStorage.setItem('story.saved',${JSON.stringify(saved2)})`, "#/me");
    await tap("로그아웃할래요"); await z(500);
    check("로그아웃: 기기 기록은 남음", !!(await ev(`return load('saved')`))?.surf, await ev(`return load('saved')`));
    await ev(`localStorage.setItem('fake.calls','[]')`); await go("#/place/saebyeol-oreum", 800); await tap("가고 싶어요"); await z(300);
    check("로그아웃: 올리지 않음", !(await calls()).some((c) => c[0] === "push"), await calls());
  });

  await test("cloud 실패", async () => {
    await fresh(`localStorage.setItem('fake.off','1')`, "#/");
    await ev(`window.SALAM_CLOUD.url=''`);
    await tap("로그인하고 쓸래요"); await z(800);
    check("cloud 실패: 안내", (await text()).includes("지금은 로그인할 수 없어요. 이 기기에는 그대로 남아요."), await text());
    await go("#/oreum", 1200);
    check("cloud 실패: 오름 찾기 정상", (await text()).includes("어떤 오름에 갈까요?"), (await text()).slice(0, 100));
    await ev(`localStorage.removeItem('fake.off')`);
  });

  await test("링크 오류", async () => {
    await fresh(`${cloudWith({})}localStorage.setItem('story.mode','"cloud"')`, "#/");
    await s("Page.navigate", { url: U + "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid" }); await s("Page.reload"); await z(1800); // 메일 링크는 새로 열려요
    check("링크 오류: 내 기록으로", (await ev(`return location.hash`)) === "#/me", await ev(`return location.hash`));
    check("링크 오류: 안내", (await text()).includes("로그인 링크가 열리지 않았어요. 링크를 요청한 같은 브라우저에서 다시 열어 주세요."), await text());
  });

  await test("로그인 상태 모두 지우기", async () => {
    await fresh(`${cloudWith({ user: { id: "u6" }, saved: JSON.parse(saved2) })}localStorage.setItem('story.mode','"cloud"');localStorage.setItem('story.synced','"u6"');localStorage.setItem('story.saved',${JSON.stringify(saved2)})`, "#/me");
    await ev(`localStorage.setItem('fake.calls','[]')`);
    await tap("기록 모두 지울래요"); await z(200); await tap("네, 모두 지울래요"); await z(600);
    check("지우기: 계정도 지움", (await calls()).filter((c) => c[0] === "wipe").length === 1, await calls());
    check("지우기: 기기도 비움", !Object.keys((await ev(`return load('saved')`)) || {}).length, await ev(`return load('saved')`));
  });
}
