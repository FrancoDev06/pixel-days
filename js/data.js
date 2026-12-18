"use strict";
// Données : pack MobyVault + modifications du téléphone, prix de référence, offres, import du pack, export des achats

/* ------------------------------------------------------------------ chargement */
async function loadAll() {
  const [pack, edits, offers, codes, settings] = await Promise.all([
    DB.get("kv", "pack"), DB.all("edits"), DB.all("offers"), DB.all("codes"), DB.get("kv", "settings")]);
  S.settings = settings || {};
  S.edits = new Map(edits);
  S.offers = offers.map(([, o]) => o);
  S.codes = new Map(Object.entries(pack?.barcodes || {}));
  for (const [code, pg] of codes) S.codes.set(code, pg);
  setPack(pack);
}

function setPack(pack) {
  S.pack = pack;
  S.games = pack?.games || [];
  S.byKey = new Map(S.games.map((g) => [keyOf(g.p, g.g), g]));
  S.platforms = new Map((pack?.platforms || []).map((p) => [p.id, p]));
  for (const g of S.games) {
    g.k = keyOf(g.p, g.g);
    if (typeof g.s === "number") g.skip = g.s;   // « s » du pack : écarté sur le PC (« Pas pour l'instant ») ; g.s devient l'ordre A–Z
    g.n = norm(g.t);
    g.nc = g.n.replace(/ /g, "");
    g.s = sortKey(g.t);
    g.ni = g.n.split(" ").map((w) => w[0]).join("");   // initiales : « ff » trouve « final fantasy »
    g.starts = new Set();
    for (let i = 0, pos = 0, words = g.n.split(" "); i < words.length; pos += words[i++].length) g.starts.add(pos);
  }
  // Famille : un même jeu sur une même console, toutes éditions confondues (JAP, US, PAL ; Mega Drive et Genesis aussi).
  // Console : la famille de consoles, sous son nom européen (« Mega Drive », pas « Genesis (USA) »)
  S.families = new Map();
  S.consoles = new Map();
  for (const p of pack?.platforms || []) {
    const key = p.moby || String(p.id), c = S.consoles.get(key) || { key, name: null, ids: [], done: 0 };
    c.ids.push(p.id);
    const reg = platRegion(p.id), base = p.name.replace(/\s*\((JAP|USA|PAL)\)$/, "");
    if (!c.name || reg === "EU" || (reg === null && !c.eu)) { c.name = base; c.eu = reg === "EU"; }
    S.consoles.set(key, c);
  }
  for (const g of S.games) {
    g.c = S.platforms.get(g.p)?.moby || String(g.p);
    // fa : jeu commun aux éditions, calculé par MobyVault (même fiche MobyGames, sinon même titre)
    g.f = `${g.c}|${g.fa ?? g.g}`;
    if (!S.families.has(g.f)) S.families.set(g.f, []);
    S.families.get(g.f).push(g);
  }
  // Offres déjà importées sur le PC lors d'un salon précédent
  for (const o of pack?.offers || []) {
    if (!S.offers.some((x) => x.p === o.p && x.g === o.g && x.at === o.at)) S.offers.push({ ...o, fromPack: true });
  }
}

// Chiffres romains en chiffres (« Final Fantasy VII » = « final fantasy 7 », donc « ff7 » le trouve)
const ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15 };
function norm(t) {
  return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim()
    .split(" ").map((w) => ROMAN[w] || w).join(" ");
}

// Ordre alphabétique : sans accents ni ponctuation, mais sans chiffres romains (« X-Men » reste à X, pas à 10)
const sortKey = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
// Lettre de la barre A–Z : « # » pour les titres qui commencent par un chiffre
const letterOf = (g) => /[a-z]/.test(g.s[0] || "") ? g.s[0].toUpperCase() : "#";

/* ------------------------------------------------------------------ jeu courant */
// Ce que je veux pour ce jeu : wishlist du pack + mes modifications sur le téléphone
function wishOf(g) {
  const e = S.edits.get(g.k);
  if (e?.removed || (!g.w && !e?.added)) return null;   // retiré de ma liste sur le téléphone
  return { ...(g.w || {}), ...(e || {}) };
}
const platName = (p) => S.platforms.get(p)?.name || String(p);
// Édition d'une console régionale, d'après son nom (« Mega Drive (JAP) ») ; null pour une console d'une seule région
function platRegion(p) {
  const m = / \((JAP|USA|PAL)\)$/.exec(S.platforms.get(p)?.name || "");
  return m ? { JAP: "JP", USA: "US", PAL: "EU" }[m[1]] : null;
}
const edRegion = (g) => platRegion(g.p) || g.r?.[0] || null;
const consoleName = (g) => S.consoles.get(g.c)?.name || platName(g.p);
// Les autres éditions de ce jeu sur cette console, et celles que j'ai déjà
const familyOf = (g) => S.families.get(g.f) || [g];
const ownedIn = (list) => list.map((x) => [x, wishOf(x)]).filter(([, w]) => w?.bought);
// État d'un exemplaire possédé : complet, en boîte sans notice, loose
const ownCond = (w) => (w.bought_condition || w.condition) === "complet" ? (w.no_manual ? "Sans notice" : "Complet") : "Loose";
const prioOf = (w) => +(w?.priority || 2);
// Console d'une seule région (SNES PAL, Super Famicom…) : l'édition est celle de la console, jamais un autre choix
const wantRegion = (g, w) => platRegion(g.p) || w?.region || (g.r?.length && !g.r.includes(S.pack.preferred) ? g.r[0] : S.pack?.preferred || "EU");
const wantCond = (w) => w?.condition || "loose";

// Prix de référence : médiane eBay de l'édition et de l'état voulus, sinon PriceCharting, sinon prix net du PC
function refPrice(g, w = wishOf(g), cond = wantCond(w), region = wantRegion(g, w)) {
  const e = g.e?.[region]?.[cond];
  if (e) return { v: e[0], src: e[2] ? "eBay (annonces)" : "eBay", n: e[1] };
  const pc = g.pc?.[region]?.[cond];
  if (pc != null) return { v: pc, src: "PriceCharting" };
  if (w?.price_seen != null) return { v: w.price_seen, src: "prix net" };
  return null;
}

// Vidéo du jeu : recherche YouTube (titre, console, « gameplay »), ouverte dans l'appli YouTube du téléphone
const videoUrl = (g) => "https://www.youtube.com/results?search_query=" + encodeURIComponent(`${g.t} ${consoleName(g)} gameplay`);
function openVideo(g) { window.open(videoUrl(g), "_blank", "noopener"); }

function offersOf(g) {
  return S.offers.filter((o) => o.p === g.p && o.g === g.g).sort((a, b) => a.price - b.price);
}
// Couleur d'un prix demandé : vert ≤ mon prix max, orange jusqu'à +15 %, rouge au-delà (sans prix max : la référence)
function priceClass(price, g, w = wishOf(g)) {
  const limit = w?.price_max ?? refPrice(g, w)?.v;
  if (price == null || limit == null) return "";
  return price <= limit ? "good" : price <= limit * 1.15 ? "near" : "bad";
}

/* ------------------------------------------------------------------ modifications */
// Je veux (de nouveau) ce jeu : retiré sur le téléphone, il revient tel que dans le pack ; sinon il est ajouté au salon
function wantAgain(g) {
  if (g.w) return { removed: null, skipped: null };
  return { added: true, removed: null, skipped: null, tag: EVENT, condition: "loose", region: edRegion(g) || wantRegion(g, null) };
}

// Enregistre une modification ; renvoie l'état d'avant, pour annuler avec restoreEdit
async function putEdit(g, changes) {
  const before = S.edits.has(g.k) ? { ...S.edits.get(g.k) } : null;
  const next = { ...(before || {}), ...changes, p: g.p, g: g.g, title: g.t, changed_at: Date.now() / 1000 };
  S.edits.set(g.k, next);
  await DB.put("edits", next, g.k);
  return before;
}
async function restoreEdit(g, before) {
  if (before) { S.edits.set(g.k, before); await DB.put("edits", before, g.k); }
  else { S.edits.delete(g.k); await DB.del("edits", g.k); }
}

let lastUndo = null;
async function editGame(g, changes, label) {
  const before = await putEdit(g, changes);
  lastUndo = async () => { await restoreEdit(g, before); refreshAll(); };
  if (label) toast(label, { undo: lastUndo });
  refreshAll();
}

async function addOffer(g, price, stand) {
  const o = { p: g.p, g: g.g, price, stand: stand || "", at: Date.now() / 1000 };
  o.id = await DB.tx("offers", "readwrite", (s) => s.add(o));
  S.offers.push(o);
  toast(`Offre notée : ${euro(price)}${stand ? ` (stand ${stand})` : ""}`, {
    undo: async () => { S.offers = S.offers.filter((x) => x !== o); await DB.del("offers", o.id); refreshAll(); },
  });
  refreshAll();
}
async function removeOffer(o) {
  S.offers = S.offers.filter((x) => x !== o);
  if (o.id != null) await DB.del("offers", o.id);
  refreshAll();
}

async function learnCode(code, g) {
  S.codes.set(code, [g.p, g.g]);
  await DB.put("codes", [g.p, g.g], code);
}

async function saveSettings(changes) {
  Object.assign(S.settings, changes);
  await DB.put("kv", S.settings, "settings");
}

// Modifications et offres notées depuis le dernier export : ce qui serait perdu avec le téléphone
function unsavedCount() {
  const since = S.settings.exported_at || 0;
  return [...S.edits.values()].filter((e) => (e.changed_at || 0) > since).length
    + S.offers.filter((o) => !o.fromPack && o.at > since).length;
}

/* ------------------------------------------------------------------ statistiques */
function purchases() {
  // Achats faits avec le téléphone (les jeux déjà possédés avant le salon ne comptent pas dans le budget)
  return [...S.edits.values()].filter((e) => e.bought && e.bought_at).map((e) => {
    const g = S.byKey.get(keyOf(e.p, e.g)) || { p: e.p, g: e.g, t: e.title, k: keyOf(e.p, e.g) };
    const w = wishOf(g) || e;
    const ref = refPrice(g, w, e.bought_condition || wantCond(w), e.bought_region || wantRegion(g, w));
    return { g, e, ref, saved: ref && e.price_paid != null ? ref.v - e.price_paid : null };
  }).sort((a, b) => b.e.bought_at - a.e.bought_at);
}

/* ------------------------------------------------------------------ « est-ce que je l'ai déjà ? » */
// Acheté au salon : avec le téléphone, ou rapporté par le PC moins de 4 jours après l'achat
function boughtHere(g) {
  if (S.edits.get(g.k)?.bought) return true;
  const w = wishOf(g);
  return !!(w?.bought && w.bought_at && Date.now() / 1000 - w.bought_at < 4 * 86400);
}
// Statut d'un jeu, toutes éditions confondues : today (acheté au salon), own (déjà dans ma collection),
// want (recherché), no (pas recherché). wanted : l'édition recherchée, owned : les éditions que j'ai
function statusOf(g) {
  const fam = familyOf(g);
  const wanted = fam.filter((x) => { const w = wishOf(x); return w && !w.bought; })
    .sort((a, b) => prioOf(wishOf(a)) - prioOf(wishOf(b)))[0] || null;
  const here = fam.find((x) => wishOf(x)?.bought && boughtHere(x));
  if (here) return { k: "today", label: "Acheté au salon", g: here, wanted };
  const owned = ownedIn(fam);
  if (owned.length) return { k: "own", label: "Déjà dans ta collection", owned, wanted };
  if (wanted) return { k: "want", label: PRIO[prioOf(wishOf(wanted))], g: wanted, wanted, prio: prioOf(wishOf(wanted)) };
  return { k: "no", label: "Pas recherché" };
}

/* ------------------------------------------------------------------ ce qu'il me reste à trouver */
// Prix estimé d'un jeu à trouver : mon prix max, sinon la cote, sinon la meilleure offre vue
function estimate(g, w = wishOf(g)) {
  return w?.price_max ?? refPrice(g, w)?.v ?? offersOf(g)[0]?.price ?? null;
}
// Par priorité, un exemplaire par jeu (toutes éditions) : { 1: { n, sum, unknown }, 2: …, 3: … }
function remaining(keep = null) {
  const out = { 1: { n: 0, sum: 0, unknown: 0 }, 2: { n: 0, sum: 0, unknown: 0 }, 3: { n: 0, sum: 0, unknown: 0 } };
  for (const items of S.families.values()) {
    if (keep && !keep(items[0])) continue;
    let best = null, bp = 9;
    for (const g of items) {
      const w = wishOf(g);
      if (w && !w.bought && prioOf(w) < bp) { best = g; bp = prioOf(w); }
    }
    if (!best) continue;
    const o = out[bp] || out[2], v = estimate(best);
    o.n++;
    if (v == null) o.unknown++; else o.sum += v;
  }
  return out;
}

/* ------------------------------------------------------------------ import du pack */
const PACK_VERSION = 1;   // format de data.json compris par cette appli (pixeldays/catalog.py de MobyVault)
function checkPack(pack) {
  if (pack?.app !== "pixel-days") throw new Error("ce zip n'est pas un pack Pixel Days");
  if ((pack.version || 1) > PACK_VERSION) throw new Error("pack plus récent que l'appli : rouvre l'appli avec du réseau pour la mettre à jour, puis réimporte");
}

async function importPack(file, progress) {
  const zip = await Zip.open(file);
  progress(0, "Lecture des données…");
  const pack = JSON.parse(await Zip.text(zip, "data.json"));
  checkPack(pack);
  const covers = [...zip.entries.values()].filter((e) => e.name.startsWith("covers/") && e.name.endsWith(".webp"));
  if (covers.length) {
    try { await navigator.storage?.persist?.(); } catch (e) {}
    const BATCH = 400;
    for (let i = 0; i < covers.length; i += BATCH) {
      const part = await Promise.all(covers.slice(i, i + BATCH).map(async (e) =>
        [e.name.slice(7, -5), await Zip.blob(zip, e, "image/webp")]));
      await DB.putMany("covers", part);
      progress((i + part.length) / covers.length, `Jaquettes : ${fmt(i + part.length)} / ${fmt(covers.length)}`);
    }
  }
  pack.imported_at = Date.now() / 1000;
  await DB.put("kv", pack, "pack");
  coverCache.clear();
  await loadAll();
  return { games: pack.games.length, covers: covers.length };
}

/* ------------------------------------------------------------------ synchro Wi-Fi avec MobyVault */
// « 192.168.1.20 », « http://192.168.1.20:8766/ » → « http://192.168.1.20:8766 »
// Clavier du téléphone : espaces, virgules à la place des points, « ; » à la place de « : » corrigés
function wifiBase(addr) {
  const a = String(addr || "").replace(/\s+/g, "").replace(/^https?:\/\//i, "").replace(/\/.*$/, "")
    .replace(/,/g, ".").replace(/;/g, ":");
  if (!a) throw new Error("saisis l'adresse affichée dans MobyVault");
  const m = /^(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?$/.exec(a);
  if (!m) throw new Error(`adresse « ${addr} » mal écrite : recopie-la comme dans MobyVault, ex. 192.168.1.12:8766`);
  return `http://${m[1]}:${m[2] || 8766}`;
}
// targetAddressSpace : Chrome laisse l'appli (https) parler au PC en http sur le réseau local, après autorisation
async function wifiFetch(base, key, path, init = {}) {
  let res;
  try {
    res = await fetch(base + path, { ...init, targetAddressSpace: "local", cache: "no-store",
      headers: { ...(init.headers || {}), "X-Pixel-Days-Key": String(key || "").trim().toUpperCase() } });
  } catch (e) {
    let state = "";
    for (const name of ["local-network-access", "local-network"]) {
      try { state = (await navigator.permissions.query({ name })).state; break; } catch (err) {}
    }
    if (state === "denied") throw new Error("Chrome bloque l'accès au réseau local pour l'appli : ouvre le site dans Chrome, cadenas → Autorisations → Réseau local → Autoriser, puis réessaie");
    throw new Error(`PC injoignable (${e.message}${state ? `, réseau local : ${state}` : ""}) : même box ? MobyVault ouvert avec la synchro activée ?`);
  }
  if (!res.ok) {
    let msg = `erreur ${res.status}`;
    try { msg = (await res.json()).error || msg; } catch (e) {}
    throw new Error(msg);
  }
  return res;
}
// Envoie les achats, puis reçoit et importe le pack. progress(part 0..1, message)
async function wifiSync(addr, key, withCovers, progress) {
  const base = wifiBase(addr);
  progress(0, "Connexion au PC…");
  await wifiFetch(base, key, "/pixeldays/hello");
  const payload = exportPayload();
  progress(0, "Envoi de tes achats…");
  const sent = await (await wifiFetch(base, key, "/pixeldays/import", { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })).json();
  await saveSettings({ exported_at: Date.now() / 1000 });
  progress(0, "Préparation du pack sur le PC…");
  const res = await wifiFetch(base, key, `/pixeldays/pack${withCovers ? "?covers=1" : ""}`);
  // Morceaux regroupés en Blob tous les ~16 Mo : Chrome les range sur le disque, pas en mémoire
  const reader = res.body.getReader(), blobs = [];
  let parts = [], size = 0, got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    got += value.length;
    if (size >= 16e6) { blobs.push(new Blob(parts)); parts = []; size = 0; }
    progress(0, `Réception du pack : ${(got / 1e6).toFixed(1)} Mo`);
  }
  const r = await importPack(new Blob([...blobs, ...parts], { type: "application/zip" }), progress);
  return { sent, ...r };
}

/* ------------------------------------------------------------------ export des achats */
function exportPayload() {
  const items = [...S.edits.values()].map((e) => {
    // « Je n'en veux plus » ; écarté : aussi « Pas pour l'instant » sur le PC
    if (e.removed || e.skipped) return { p: e.p, g: e.g, title: e.title, removed: 1, ...(e.skipped ? { skipped: 1 } : {}) };
    const { changed_at, added, removed, ...rest } = e;
    const g = S.byKey.get(keyOf(e.p, e.g));
    if (added && !g?.w) Object.assign(rest, { tag: rest.tag || EVENT, condition: rest.condition || "loose",
      region: rest.region || (g ? wantRegion(g, null) : S.pack?.preferred) });
    return rest;
  });
  const codes = Object.fromEntries([...S.codes].filter(([c]) => !(S.pack?.barcodes || {})[c]));
  return { app: "pixel-days", version: 1, exported: Date.now() / 1000, event: EVENT,
    items, offers: S.offers.filter((o) => !o.fromPack).map(({ p, g, stand, price, at }) => ({ p, g, stand, price, at })), barcodes: codes };
}
