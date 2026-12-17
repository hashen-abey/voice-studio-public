// Voice Studio service worker.
// - ./app/* is served only from the decrypted cache written by the sign-in page.
// - The sign-in shell (index, manifest, icons) is cached for offline use.
const VERSION = '202612171418-bfcb9673';
const SHELL = 'vs-shell-' + VERSION;
const SHELL_FILES = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('vs-shell-') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

const scope = () => new URL(self.registration.scope);

async function fromApp(url, isNav) {
  const appRoot = new URL('app/', scope()).href;
  let key = url.href.split('#')[0].split('?')[0];
  if (key === appRoot.slice(0, -1)) return Response.redirect(appRoot, 302);
  if (key.endsWith('/')) key += 'index.html';
  const keys = await caches.keys();
  for (const k of keys) {
    if (!k.startsWith('vs-app-')) continue;
    const hit = await (await caches.open(k)).match(key);
    if (hit) return hit;
  }
  if (isNav) return Response.redirect(scope().href, 302);
  return new Response('Not found', { status: 404 });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const root = scope().href;
  if (!url.href.startsWith(root)) return;
  const rel = url.href.slice(root.length);
  if (rel === 'app' || rel.startsWith('app/') || rel.startsWith('app?')) {
    e.respondWith(fromApp(url, req.mode === 'navigate'));
    return;
  }
  if (rel.startsWith('vault.')) return; // always network (fresh versions)
  // Shell: network first, cache fallback (works offline after first visit).
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok && SHELL_FILES.some((f) => new URL(f, root).href === url.href.split('?')[0])) {
        const c = await caches.open(SHELL);
        c.put(req, res.clone());
      }
      return res;
    } catch {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') { const idx = await caches.match(new URL('index.html', root).href); if (idx) return idx; }
      throw new Error('offline');
    }
  })());
});
