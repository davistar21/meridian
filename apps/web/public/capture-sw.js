/*
 * The observer app's service worker, scoped to /capture.
 *
 * Network first for the page and its static files, with a cached copy for
 * when there's no signal, so the app opens offline. API calls are never
 * cached: evidence lives encrypted in IndexedDB and sends from the outbox.
 */
const CACHE = "notes-v1";
const SHELL = "/capture";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.add(SHELL))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_next/webpack-hmr")) return;

  const isPage = req.mode === "navigate";
  const isStatic =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/capture-icons/") ||
    url.pathname === "/capture.webmanifest";
  if (!isPage && !isStatic) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          void caches.open(CACHE).then((c) => c.put(isPage ? SHELL : req, copy));
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(isPage ? SHELL : req);
        return cached ?? Response.error();
      }),
  );
});
