const cacheName = "luna-app-v7";
const assets = [
  "./", "./index.html", "./style.css", "./app.mjs", "./astro.mjs", "./cities.mjs",
  "./storage.mjs", "./thoughts.mjs", "./manifest.webmanifest", "./cities.json",
  "./favicon.png", "./apple-touch-icon.png", "./icon-192.png", "./icon.png", "./icon-maskable.png",
  "./vendor/astronomy.browser.min.js",
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName)
    .then(cache => cache.addAll(assets.map(path => new Request(path, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then(keys => Promise.all(keys
      .filter(key => key.startsWith("luna-app-") && key !== cacheName)
      .map(key => caches.delete(key)))),
  ]));
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    if (event.request.mode === "navigate") {
      try {
        return await fetch(event.request, { cache: "reload" });
      } catch {
        return await cache.match("./") ?? Response.error();
      }
    }
    return await cache.match(event.request) ?? fetch(event.request);
  }));
});
