/* Service worker an toàn khi mất mạng (T025): thẻ sơ cứu, trang /an-toan-offline và số khẩn cấp xem được khi không có mạng.
 * Chỉ chạm vào: /so-cuu/*, /an-toan-offline, /assets/* (cùng nguồn, GET). Mọi request khác (API, bản đồ...) đi thẳng, không cache. */
const VERSION = 'so-cuu-v4';
const SHELL = 'so-cuu-shell-v4';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(['/so-cuu-offline.html', '/so-cuu-offline.js']);
    {
      const index = await (await fetch('/so-cuu/index.json', { cache: 'no-store' })).json();
      const urls = ['/so-cuu/index.json'];
      for (const lang of index.langs) { urls.push(`/so-cuu/${lang}/index.json`); for (const ma of index.ma) urls.push(`/so-cuu/${lang}/${ma}.json`); }
      await cache.addAll(urls);
    }
    try { const shell = await caches.open(SHELL); await shell.add(new Request('/', { cache: 'reload' })); } catch { /* bỏ qua */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if ((key.startsWith('so-cuu-v') || key.startsWith('so-cuu-shell-v')) && key !== VERSION && key !== SHELL) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === '/so-cuu-offline.js' || url.pathname === '/so-cuu-offline.html') {
    event.respondWith(caches.open(VERSION).then(async cache => (await cache.match(req)) || fetch(req)));
    return;
  }

  // Thẻ sơ cứu: cache trước, không có thì tải và lưu.
  if (url.pathname.startsWith('/so-cuu/')) {
    event.respondWith(caches.open(VERSION).then(async cache => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    }));
    return;
  }

  // Trang offline (điều hướng): có mạng thì lấy mới; mất mạng thì dùng vỏ SPA đã lưu, router phía trình duyệt tự mở đúng trang.
  if (req.mode === 'navigate' && url.pathname === '/an-toan-offline') {
    event.respondWith((async () => {
      const shell = await caches.open(SHELL);
      try { const res = await fetch(req); if (res.ok) shell.put('/an-toan-offline', res.clone()); return res; }
      catch { return (await (await caches.open(VERSION)).match('/so-cuu-offline.html')) || Response.error(); }
    })());
    return;
  }

  // Mã giao diện đã băm tên: lấy từ cache nếu có, vẫn cập nhật nền.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.open(SHELL).then(async cache => {
      const hit = await cache.match(req);
      const net = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
      return hit || (await net) || Response.error();
    }));
  }
});
