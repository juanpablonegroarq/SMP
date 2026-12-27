// Guarda la app para abrirla sin conexión. Los datos del tiempo no pasan por acá.
const CACHE = "smp-62";
const FILES = ["./", "index.html", "localidades.js", "ajuste.js", "rayos.js", "sismos.js", "alarmas.js", "luna.js", "astronomia.js", "cielo.js", "app.js", "rio.js", "mareas.js", "camaras.js", "resumen.html", "resumen.js", "manifest.webmanifest", "icon-192.png", "logo.svg"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(n => n.startsWith("smp-") && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request.url.split(/[?#]/)[0], copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === "navigate" ? otherPlace(e.request.url) : Response.error()))));
});
// Sin conexión, una localidad que nunca se abrió se muestra desde la página principal.
const otherPlace = url => { const root = new URL("./", self.location).href, id = url.slice(root.length).split(/[/?#]/)[0]; return id ? Response.redirect(root + "#" + id) : Response.error(); };
