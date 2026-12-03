/* Place2BE mobile — fonctionnement hors ligne.
   L'appli et ses données de référence sont gardées sur le téléphone ; chaque ouverture avec Internet
   les met à jour en arrière-plan (la nouvelle version s'affiche à l'ouverture suivante). */
const CACHE = "p2b-v1";
const SHELL = ["./", "index.html", "core.js", "app.js", "manifest.webmanifest", "data/ref.json", "data/geo0.json",
  "data/geo1.json", "data/flags.json", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response("Hors ligne", { status: 503 });
  }));
});
