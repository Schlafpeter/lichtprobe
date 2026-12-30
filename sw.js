// Hält die App auch ohne Netz startbar. Neue Versionen haben immer Vorrang.
// "no-cache" fragt immer beim Server nach, sonst mischt der Browser nach einem Update bis zu zehn Minuten alte und neue Dateien.
const C = "lichtprobe-1", F = ["./", "config.js", "presets.js", "engine.js", "store.js", "drive.js", "app.js", "style.css", "manifest.webmanifest", "icon-192.png"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F))); });
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => { if (r.ok) { const k = r.clone(), u = new URL(e.request.url); caches.open(C).then(c => c.put(u.origin + u.pathname, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
