/* ইন্টারনেট ছাড়াও ক্যালকুলেটর খোলে ও চলে */
const PREFIX = 'bc|' + self.registration.scope + '|';
const CACHE = PREFIX + '1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const ROOT = new URL('./', self.registration.scope).pathname;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function keep(req, res) {
  if (res && (res.ok || res.type === 'opaque')) (await caches.open(CACHE)).put(req, res.clone()).catch(() => {});
  return res;
}
const fromCache = async req => (await caches.open(CACHE)).match(req, { ignoreSearch: true, ignoreVary: true });
const cacheFirst = async req => (await fromCache(req)) || keep(req, await fetch(req));
/* নতুন ফাইল আগে; নেট ধীর বা বন্ধ হলে সেভ করা ফাইল */
async function networkFirst(e) {
  const net = fetch(e.request).then(res => keep(e.request, res));
  e.waitUntil(net.catch(() => {}));
  const slow = new Promise(r => setTimeout(r, 3000)).then(() => fromCache(e.request)).then(c => c || net);
  try { return await Promise.race([net, slow]); }
  catch (err) { return (await fromCache(e.request)) || (e.request.mode === 'navigate' && await fromCache('index.html')) || Response.error(); }
}
/* অ্যাডের তালিকা বদলালে পুরোনো অ্যাডের ছবি মুছে ফেলা */
async function prune(res) {
  const d = await res.json();
  const used = new Set([...(d.banners || []), d.popup].filter(Boolean).map(a => new URL(a.src, self.registration.scope).href));
  const c = await caches.open(CACHE);
  for (const req of await c.keys()) if (req.url.startsWith(self.registration.scope + 'ads/') && !used.has(req.url)) await c.delete(req);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') { e.respondWith(cacheFirst(req)); return; }
  if (url.origin !== location.origin || !url.pathname.startsWith(ROOT)) return;
  const path = url.pathname.slice(ROOT.length);
  if (path === 'admin.html') return;
  if (path === 'ads.json') {
    const net = fetch(req);
    e.respondWith(net.then(r => r.clone()));
    e.waitUntil(net.then(r => r.ok ? prune(r.clone()) : null).catch(() => {}));
    return;
  }
  if (path.startsWith('ads/')) { e.respondWith(cacheFirst(req)); return; }
  e.respondWith(networkFirst(e));
});
