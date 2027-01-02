/* 離線用：把網站檔案存在手機上，沒網路也打得開（訓練資料本來就存在手機）。
   打開時直接用手機裡存著的那一份，新版在背景下載好才換：畫面上按「有新版，點這裡更新」就換；沒按的話，下次打開自動換。
   改了網站檔案一定要把 NAME 的版號加一（和 app.js 的 VERSION 一樣），不然手機會一直用舊的。 */
const NAME = 'fl-0.2.0', VER = NAME.slice(3);
const OWN = ['./', 'index.html', 'exercises.js', 'logic.js', 'store.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(NAME);
    await Promise.all(OWN.map(async f => {
      const r = await fetch(new Request(f + '?v=' + VER, { cache: 'reload' }));
      if (!r.ok) throw new Error(f + ' ' + r.status);
      if (f === 'app.js' && !(await r.clone().text()).includes("VERSION = '" + VER + "'")) throw new Error('網站還沒更新完');
      await c.put(f, r);
    }));
    if (!self.registration.active) await self.skipWaiting();
  })());
});
self.addEventListener('message', e => {
  if (e.data === 'skip') return self.skipWaiting();
  if (e.data && e.data.type === 'refresh') {
    const port = e.ports && e.ports[0];
    e.waitUntil((async () => {
      try {
        const t = Date.now();
        const list = await Promise.all(OWN.map(async f => {
          const r = await fetch(new Request(f + '?v=' + VER + '&t=' + t, { cache: 'reload' }));
          if (!r.ok) throw new Error(f + ' ' + r.status);
          return [f, r];
        }));
        const c = await caches.open(NAME);
        await Promise.all(list.map(([f, r]) => c.put(f, r)));
        if (port) port.postMessage({ ok: true });
      } catch (err) {
        if (port) port.postMessage({ ok: false, err: String(err && err.message || err) });
      }
    })());
  }
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('fl-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.endsWith('/version.txt') || u.pathname.endsWith('/sw.js')) return; // 檢查更新用：一定要問網站
  const root = new URL('./', location).pathname, page = r.mode === 'navigate' && (u.pathname === root || u.pathname === root + 'index.html');
  e.respondWith(caches.open(NAME).then(c => c.match(page ? './' : r, { ignoreSearch: true })).then(m => m || fetch(r)));
});
