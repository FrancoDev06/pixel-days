"use strict";
// Jaquettes : lues dans IndexedDB seulement quand elles apparaissent à l'écran, URL gardées pour les 600 dernières

const coverCache = new Map();
const COVER_KEEP = 600;

async function coverUrl(k) {
  if (coverCache.has(k)) {
    const url = coverCache.get(k);
    coverCache.delete(k);
    coverCache.set(k, url);   // remis en tête
    return url;
  }
  const blob = await DB.get("covers", k);
  const url = blob ? URL.createObjectURL(blob) : null;
  coverCache.set(k, url);
  if (coverCache.size > COVER_KEEP) {
    const [old, oldUrl] = coverCache.entries().next().value;
    coverCache.delete(old);
    if (oldUrl && !document.querySelector(`img[src="${oldUrl}"]`)) URL.revokeObjectURL(oldUrl);
  }
  return url;
}

function coverHtml(g) {
  return `<span class="cover" data-cover="${g.k}"><span class="nc">${esc(g.t)}</span></span>`;
}

const coverObserver = new IntersectionObserver((entries) => {
  for (const en of entries) {
    if (!en.isIntersecting) continue;
    const el = en.target;
    coverObserver.unobserve(el);
    fillCover(el);
  }
}, { rootMargin: "400px 0px" });

async function fillCover(el) {
  const url = await coverUrl(el.dataset.cover);
  if (url && el.isConnected) el.innerHTML = `<img src="${url}" alt="">`;
}

function watchCovers(root = document) {
  for (const el of root.querySelectorAll("[data-cover]:not([data-watched])")) {
    el.dataset.watched = "1";
    coverObserver.observe(el);
  }
}
