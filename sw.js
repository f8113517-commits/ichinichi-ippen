// 離線功能：有網路時拿最新版並存起來；沒網路或太慢時用存好的版本。
// 要快取的檔案直接從 index.html 讀出來，所以新增文章不必改這裡。
const CACHE = "ichinichi-ippen";
const WAIT = 3000;

self.addEventListener("install", e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  const html = await (await fetch("./", { cache: "no-cache" })).text();
  const files = [...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map(m => m[1]);
  await cache.addAll(["./", ...new Set(files)].map(u => new Request(u, { cache: "no-cache" })));
  await self.skipWaiting();
})()));
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", e => {
  const { request } = e;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
  const key = request.mode === "navigate" ? "./" : request;
  const fresh = fetch(request, { cache: "no-cache" }).then(async res => {
    if (res.ok) await (await caches.open(CACHE)).put(key, res.clone());
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith((async () => {
    const slow = new Promise(r => setTimeout(r, WAIT));
    const res = await Promise.race([fresh, slow]).catch(() => null);
    if (res?.ok) return res;
    return (await caches.match(key)) || fresh;
  })());
});
