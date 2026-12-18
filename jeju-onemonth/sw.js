// 인터넷이 끊겨도 앱이 열리게 해요. 연결되어 있으면 언제나 새 화면을 먼저 받아요.
const CACHE = "salamsimin-app";
const FILES = ["./", "manifest.webmanifest", "icons/icon-192.png", "data.json", "chat.json", "config.js"];
const urls = FILES.map((f) => new URL(f, self.registration.scope).href);

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const key = (url.origin + url.pathname).replace(/index\.html$/, "");
  if (e.request.method !== "GET" || !urls.includes(key)) return; // 설문과 리포트는 건드리지 않아요
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy))); }
    return res;
  }).catch(async () => (await caches.match(key)) || Response.error()));
});
