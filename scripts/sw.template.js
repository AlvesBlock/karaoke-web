// Generated per build. Only the app shell and versioned static assets are cached.
const CACHE = __CACHE__;
const PATHS = __PATHS__;
self.addEventListener("install", (event) =>
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PATHS))),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("karaoke-shell-") && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (
    req.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/.netlify/")
  )
    return;
  if (req.mode === "navigate" && url.pathname === "/") {
    event.respondWith(
      fetch(req).catch(() =>
        caches
          .open(CACHE)
          .then((cache) => cache.match("/", { ignoreVary: true }))
          .then((r) => r || Response.error()),
      ),
    );
    return;
  }
  if (PATHS.includes(url.pathname) && url.pathname !== "/" && !url.search) {
    event.respondWith(
      caches
        .open(CACHE)
        .then((cache) => cache.match(url.pathname, { ignoreVary: true }))
        .then((r) => r || fetch(req)),
    );
  }
});
