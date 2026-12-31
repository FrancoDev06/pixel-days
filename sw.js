"use strict";
// Hors ligne : l'appli est mise en cache à l'installation et toujours servie depuis le cache. À chaque ouverture avec du
// réseau, checkUpdate() recharge tous les fichiers d'un coup si l'un a changé, puis la page propose « Recharger ».
// VERSION changée : la nouvelle version s'installe et les pages ouvertes se rechargent seules, sans rien toucher.
const VERSION = "pixel-days-v11";
const SHELL = [
  "index.html", "manifest.webmanifest", "css/app.css",
  "js/core.js", "js/db.js", "js/zip.js", "js/data.js", "js/sync.js", "js/covers.js", "js/list.js", "js/sheet.js",
  "js/scan.js", "js/bought.js", "js/recap.js", "js/tri.js", "js/stand.js", "js/settings.js", "js/main.js",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png",
];

const FONTS = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;700&family=Space+Grotesk:wght@500;600;700&display=swapfamily=JetBrains+Mono:wght@500;700family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;700&family=Space+Grotesk:wght@500;600;700&display=swapfamily=Pixelify+Sans:wght@500;600;700family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;700&family=Space+Grotesk:wght@500;600;700&display=swapfamily=Silkscreenfamily=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;700&family=Space+Grotesk:wght@500;600;700&display=swapfamily=Space+Grotesk:wght@500;600;700family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;700&family=Space+Grotesk:wght@500;600;700&display=swapdisplay=swap";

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
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k !== VERSION);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
    // Page encore sur l'ancienne version : rechargée (sans attendre : la page attend elle-même la fin de l'activation)
    if (old.length) for (const c of await self.clients.matchAll({ type: "window" })) c.navigate(c.url).catch(() => {});
  })());
});

// Mise à jour : à chaque ouverture (avec du réseau), les fichiers de l'appli sont comparés à ceux du serveur. Si l'un a
// changé, tous sont rechargés d'un coup (addAll : tout ou rien) avant de proposer « Recharger » : jamais une page neuve
// avec des scripts anciens.
const tag = (r) => r && (r.headers.get("etag") || r.headers.get("last-modified"));
let checking = null, checkedAt = 0;
function checkUpdate() {
  if (checking || Date.now() - checkedAt < 30000) return checking;
  checking = (async () => {
    const cache = await caches.open(VERSION);
    const stale = await Promise.all(SHELL.map(async (u) => {
      const [hit, res] = await Promise.all([cache.match(u), fetch(u, { cache: "no-cache" })]);
      return res.ok && (!hit || (tag(hit) && tag(res) && tag(hit) !== tag(res)));
    }));
    if (!stale.some(Boolean)) return;
    await cache.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })));
    const list = await self.clients.matchAll({ type: "window" });
    list.forEach((c) => c.postMessage({ type: "updated" }));
  })().catch(() => {}).finally(() => { checking = null; checkedAt = Date.now(); });
  return checking;
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  const fonts = url.host.endsWith("fonts.googleapis.com") || url.host.endsWith("fonts.gstatic.com");
  if (url.origin !== location.origin && !fonts) return;
  const nav = e.request.mode === "navigate";
  // Ouverture de l'appli (/, /index.html…) : la page en cache, même sans réseau ; puis recherche d'une mise à jour
  const key = nav ? "index.html" : e.request;
  if (nav) e.waitUntil(new Promise((r) => setTimeout(r, 2000)).then(checkUpdate));
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(key, { ignoreSearch: true });
    if (hit) return hit;
    // Absent du cache (jaquette d'un autre fichier, police…) : réseau, gardé pour la suite
    // (une requête « navigate » ne peut pas être recopiée avec des options : on refait la demande par son adresse)
    const res = await fetch(nav ? url.href : e.request);
    if (res.ok && (fonts || nav || SHELL.some((u) => url.pathname.endsWith("/" + u)))) cache.put(key, res.clone());
    return res;
  }));
});

// Page revenue au premier plan sans rechargement (appli laissée ouverte) : elle demande elle-même une vérification
self.addEventListener("message", (e) => { if (e.data?.type === "check") e.waitUntil(checkUpdate()); });
