"use strict";
// Hors ligne : l'appli est mise en cache à l'installation ; changer VERSION pour publier une mise à jour.
const VERSION = "pixel-days-v1";
const SHELL = [
  "index.html", "manifest.webmanifest", "css/app.css",
  "js/core.js", "js/db.js", "js/zip.js", "js/data.js", "js/covers.js", "js/list.js", "js/sheet.js",
  "js/scan.js", "js/bought.js", "js/settings.js", "js/main.js",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png",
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
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL).then(() => cacheFonts(c))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Fichiers de l'appli et polices : le cache d'abord, le réseau seulement s'il manque quelque chose
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  // Ouverture de l'appli (/, /index.html…) : la page en cache, même sans réseau
  const req = e.request.mode === "navigate" ? new Request("index.html") : e.request;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
    const url = new URL(e.request.url);
    if (res.ok && (url.origin === location.origin || url.host.endsWith("fonts.googleapis.com") || url.host.endsWith("fonts.gstatic.com"))) {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy));
    }
    return res;
  })));
});
