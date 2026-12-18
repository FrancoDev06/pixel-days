"use strict";
// Hors ligne : l'appli est mise en cache à l'installation, puis chaque fichier ouvert avec du réseau est rafraîchi en
// arrière-plan (servi depuis le cache, à jour à l'ouverture suivante). Changer VERSION force un rechargement complet.
const VERSION = "pixel-days-v3";
const SHELL = [
  "index.html", "manifest.webmanifest", "css/app.css",
  "js/core.js", "js/db.js", "js/zip.js", "js/data.js", "js/covers.js", "js/list.js", "js/sheet.js",
  "js/scan.js", "js/bought.js", "js/settings.js", "js/main.js",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png",
];

const FONTS = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;700&family=Space+Grotesk:wght@500;600;700&display=swap";

// Polices Google : la feuille et ses fichiers, pour un affichage identique sans réseau (facultatif si hors ligne)
async function cacheFonts(cache) {
  try {
    const css = await fetch(FONTS);
    const text = await css.clone().text();
    await cache.put(FONTS, css);
    const urls = [...text.matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1]);
    await Promise.all(urls.map((u) => fetch(u).then((r) => r.ok && cache.put(u, r))));
  } catch (e) {}
}

self.addEventListener("install", (e) => {
  // cache: "reload" : jamais une copie périmée du cache HTTP du navigateur dans la nouvelle version
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" }))).then(() => cacheFonts(c)))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Fichier de l'appli changé sur le serveur : la page propose de recharger (sinon il faut la rouvrir deux fois)
const changed = (a, b) => {
  const tag = (r) => r.headers.get("etag") || r.headers.get("last-modified");
  return tag(a) && tag(b) && tag(a) !== tag(b);
};
let announced = 0;
function announce() {
  if (Date.now() - announced < 5000) return;
  announced = Date.now();
  setTimeout(() => self.clients.matchAll({ type: "window" })
    .then((list) => list.forEach((c) => c.postMessage({ type: "updated" }))), 1500);
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  const fonts = url.host.endsWith("fonts.googleapis.com") || url.host.endsWith("fonts.gstatic.com");
  if (url.origin !== location.origin && !fonts) return;
  // Ouverture de l'appli (/, /index.html…) : la page en cache, même sans réseau
  const key = e.request.mode === "navigate" ? "index.html" : e.request;
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(key, { ignoreSearch: true });
    // Polices : elles ne changent pas, le cache suffit. Fichiers de l'appli : rafraîchis en arrière-plan.
    // (une requête « navigate » ne peut pas être recopiée avec des options : on refait la demande par son adresse)
    const fresh = hit && fonts ? null : fetch(e.request.mode === "navigate" ? url.href : e.request, { cache: "no-cache" }).then(async (res) => {
      if (res.ok) {
        await cache.put(key, res.clone());
        if (hit && !fonts && changed(hit, res)) announce();
      }
      return res;
    });
    if (hit) {
      if (fresh) e.waitUntil(fresh.catch(() => {}));
      return hit;
    }
    return fresh;
  }));
});
