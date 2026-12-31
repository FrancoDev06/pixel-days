"use strict";
// Données : pack MobyVault + modifications du téléphone, prix de référence, offres, import du pack, export des achats

/* ------------------------------------------------------------------ chargement */
async function loadAll() {
  const [pack, edits, offers, codes, settings] = await Promise.all([
    DB.get("kv", "pack"), DB.all("edits"), DB.all("offers"), DB.all("codes"), DB.get("kv", "settings")]);
  S.settings = settings || {};
  S.edits = new Map(edits.filter(([, e]) => !e.gone));
  S.gone = new Map(edits.filter(([, e]) => e.gone).map(([k, e]) => [k, e.changed_at]));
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
    [g.n, g.s] = titleKeys(g.t);
    g.nc = g.n.replace(/ /g, "");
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
  // Consoles à choisir (liste, tri) : une par région, « SNES PAL », « SNES USA », « Super Famicom »… rangées par famille puis région
  const rank = (p) => ({ EU: 0, US: 1 })[platRegion(p.id)] ?? 2, fam = (p) => S.consoles.get(p.moby || String(p.id)).name;
  // Une console dont le pack n'a que mes jeux possédés (alerte « déjà à toi ») n'est pas proposée
  const open = new Set(S.games.filter((g) => !g.w?.bought).map((g) => g.p));
  S.plats = new Map((pack?.platforms || []).filter((p) => open.has(p.id)).sort((a, b) => fam(a).localeCompare(fam(b), "fr") || rank(a) - rank(b))
    .map((p) => [String(p.id), p.name.replace("Super Nintendo", "SNES").replace(/\s*\((JAP|USA|PAL)\)$/, " $1")]));
  // Toutes les régions d'une console à la fois (tri) : « m:SNES » → « SNES · toutes régions »
  S.fams = new Map([...S.consoles].filter(([, c]) => c.ids.filter((id) => open.has(id)).length > 1)
    .map(([key, c]) => [`m:${key}`, `${c.name.replace("Super Nintendo", "SNES")} · toutes régions`]));
  for (const g of S.games) {
    g.c = S.platforms.get(g.p)?.moby || String(g.p);
    // fa : jeu commun aux éditions, calculé par MobyVault (même fiche MobyGames, sinon même titre)
    g.f = `${g.c}|${g.fa ?? g.g}`;
    if (!S.families.has(g.f)) S.families.set(g.f, []);
    S.families.get(g.f).push(g);
  }
  // Offres déjà importées sur le PC lors d'un salon précédent
  for (const o of pack?.offers || []) {
    if (!S.gone.has(`o:${o.p}/${o.g}/${o.at}`) && !S.offers.some((x) => x.p === o.p && x.g === o.g && x.at === o.at)) S.offers.push({ ...o, fromPack: true });
  }
}

// Chiffres romains en chiffres (« Final Fantasy VII » = « final fantasy 7 », donc « ff7 » le trouve)
const ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15 };
// Une seule passe par titre au chargement (33 000 titres à chaque ouverture) : accents retirés seulement s'il y en a.
// Renvoie [forme de recherche (chiffres romains en chiffres, & = and), clé de tri A–Z (sans chiffres romains :
// « X-Men » reste à X, pas à 10)]
const PLAIN = /^[\x20-\x7e]*$/;
function titleKeys(t) {
  let b = String(t || "");
  if (!PLAIN.test(b)) b = b.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  b = b.toLowerCase();
  const s = b.replace(/[^a-z0-9]+/g, " ").trim();
  const n = b.includes("&") ? b.replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim() : s;
  const words = n.split(" ");
  let roman = false;
  for (let i = 0; i < words.length; i++) if (ROMAN[words[i]]) { words[i] = String(ROMAN[words[i]]); roman = true; }
  return [roman ? words.join(" ") : n, s];
}
const norm = (t) => titleKeys(t)[0];
const sortKey = (t) => titleKeys(t)[1];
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
// Console choisie (c : clé de S.plats, vide pour toutes) : son nom, et les éditions d'un jeu qui y sont sorties
const platLabel = (c) => S.plats.get(c) || S.fams.get(c) || "cette console";
// Console d'une édition, région comprise (« NES PAL ») ; consoleName, sans région, sert à la vidéo et au bilan
const edLabel = (g) => S.plats.get(String(g.p)) || platName(g.p);
const onPlat = (g, c) => !c || String(g.p) === c || `m:${g.c}` === c;
const editionsOn = (fam, c) => c ? fam.filter((g) => onPlat(g, c)) : fam;
// Les autres éditions de ce jeu sur cette console, et celles que j'ai déjà
const familyOf = (g) => S.families.get(g.f) || [g];
const ownedIn = (list) => list.map((x) => [x, wishOf(x)]).filter(([, w]) => w?.bought);
// État d'un exemplaire possédé : cartmod, complet, en boîte sans notice, loose
const ownCond = (w) => w.repro ? COND.cartmod : (w.bought_condition || w.condition) === "complet" ? (w.no_manual ? COND.boxed : COND.complet) : COND.loose;
// 1 indispensable, 2 envie, 3 bonus, 4 voulu sans priorité (rien de choisi)
const prioOf = (w) => +(w?.priority || 4);
// Console d'une seule région (SNES PAL, Super Famicom…) : l'édition est celle de la console, jamais un autre choix
const wantRegion = (g, w) => platRegion(g.p) || w?.region || (g.r?.length && !g.r.includes(S.pack.preferred) ? g.r[0] : S.pack?.preferred || "EU");
// État voulu : loose, boxed, complet ou cartmod. Comme sur le PC, « boxed » est enregistré « complet » + no_manual,
// « cartmod » : « loose » + repro. (jeu acheté : no_manual et repro parlent de l'exemplaire acheté, pas de ce que je cherchais)
const wantCond = (w) => w?.repro && !w.bought ? "cartmod" : w?.condition === "complet" && w.no_manual && !w.bought ? "boxed" : w?.condition || "loose";
const condFields = (state) => ({ condition: state === "loose" || state === "cartmod" ? "loose" : "complet",
  no_manual: state === "boxed" ? 1 : 0, repro: state === "cartmod" ? 1 : 0 });
// Plusieurs choix pour un jeu (« loose à 60 € ou complet à 130 € ») : le premier dans condition et price_max, comme sur
// le PC, les autres dans alts [{ c: état, price: mon prix max }] ; toujours rangés dans l'ordre de COND
function wantsOf(w) {
  const main = { c: wantCond(w), price: w?.price_max ?? null };
  let alts = w?.bought ? null : w?.alts;
  if (typeof alts === "string") try { alts = JSON.parse(alts); } catch (e) { alts = null; }
  return [main, ...(Array.isArray(alts) ? alts : []).filter((x) => COND[x?.c] && x.c !== main.c)];
}
function wantsFields(list) {
  const order = Object.keys(COND), [main, ...alts] = [...list].sort((a, b) => order.indexOf(a.c) - order.indexOf(b.c))
    .map(({ c, price }) => ({ c, price: price ?? null }));
  return { ...condFields(main.c), price_max: main.price, alts: alts.length ? alts : null };
}
// Autres états voulus : le prix de ceux que je garde ne change pas
const withStates = (w, states) => wantsFields(states.map((c) => ({ c, price: wantsOf(w).find((x) => x.c === c)?.price })));
const condText = (w) => wantsOf(w).map((x) => COND[x.c]).join(" ou ");
// Mes prix max, un par choix : « max 60 € », ou « Loose 60 € » et « Complet 130 € »
function maxHtml(w) {
  const list = wantsOf(w);
  return list.filter((x) => x.price != null).map((x) =>
    `<span class="max"><span class="lbl">${list.length > 1 ? COND[x.c] : "max"}</span>${euro(x.price)}</span>`).join("");
}

// Prix de référence : médiane eBay de l'édition et de l'état voulus, sinon PriceCharting, sinon prix net du PC
function refPrice(g, w = wishOf(g), cond = wantCond(w), region = wantRegion(g, w)) {
  if (cond === "cartmod" || (w?.bought && w.repro)) return null;   // les cotes sont celles des originaux
  const e = g.e?.[region]?.[cond];
  if (e) return { v: e[0], src: e[2] ? "eBay (annonces)" : "eBay", n: e[1] };
  const pc = g.pc?.[region]?.[cond];
  if (pc != null) return { v: pc, src: "PriceCharting" };
  // Prix net du PC : seulement pour l'état voulu sur le PC, pas pour un autre choisi ici
  if (w?.price_seen != null && cond === wantCond(g.w)) return { v: w.price_seen, src: "prix net" };
  return null;
}

// Vidéo du jeu : recherche YouTube (titre, console, « gameplay »), ouverte dans l'appli YouTube du téléphone
const videoUrl = (g) => "https://www.youtube.com/results?search_query=" + encodeURIComponent(`${g.t} ${consoleName(g)} gameplay`);
function openVideo(g) { window.open(videoUrl(g), "_blank", "noopener"); }

function offersOf(g) {
  return S.offers.filter((o) => o.p === g.p && o.g === g.g).sort((a, b) => a.price - b.price);
}
// Mon prix max dans un état, sinon la cote de cet état
const limitOf = (g, w, c = wantCond(w)) => wantsOf(w).find((x) => x.c === c)?.price ?? refPrice(g, w, c)?.v ?? null;
// Couleur d'un prix demandé : vert ≤ mon prix max, orange jusqu'à +15 %, rouge au-delà (sans prix max : la référence)
// c : état de l'exemplaire proposé, si je l'ai noté
function priceClass(price, g, w = wishOf(g), c = undefined) {
  const limit = limitOf(g, w, c);
  if (price == null || limit == null) return "";
  return price <= limit ? "good" : price <= limit * 1.15 ? "near" : "bad";
}
// Offre à montrer : la moins chère dans mes prix, sinon la moins chère
function bestOffer(g, w = wishOf(g)) {
  const list = offersOf(g);
  return list.find((o) => priceClass(o.price, g, w, o.c) === "good") || list[0];
}

/* ------------------------------------------------------------------ modifications */
// Je veux (de nouveau) ce jeu : retiré sur le téléphone, il revient tel que dans le pack ; sinon il est ajouté au salon
function wantAgain(g) {
  if (g.w) return { removed: null, skipped: null };
  return { added: true, removed: null, skipped: null, tag: EVENT, condition: "loose", region: edRegion(g) || wantRegion(g, null) };
}

// Heure du dernier choix d'un jeu (-1 : aucun), et d'un nouveau : toujours après, même si les horloges diffèrent
const stampOf = (k) => S.edits.has(k) ? S.edits.get(k).changed_at || 0 : S.gone.get(k) ?? -1;
const newStamp = (k) => Math.max(Date.now() / 1000, stampOf(k) + 0.001);

// Enregistre une modification ; renvoie l'état d'avant, pour annuler avec restoreEdit
async function putEdit(g, changes) {
  const before = S.edits.has(g.k) ? { ...S.edits.get(g.k) } : null;
  const next = { ...(before || {}), ...changes, p: g.p, g: g.g, title: g.t, changed_at: newStamp(g.k) };
  S.edits.set(g.k, next);
  S.gone.delete(g.k);
  await DB.put("edits", next, g.k);
  syncSoon();
  return before;
}
async function restoreEdit(g, before) {
  // Annuler est aussi un choix, daté de maintenant : l'autre appareil l'annule à son tour
  const at = newStamp(g.k), next = before ? { ...before, changed_at: at } : { gone: 1, changed_at: at };
  if (before) { S.edits.set(g.k, next); S.gone.delete(g.k); }
  else { S.edits.delete(g.k); S.gone.set(g.k, at); }
  await DB.put("edits", next, g.k);
  syncSoon();
}

let lastUndo = null;
async function editGame(g, changes, label) {
  const before = await putEdit(g, changes);
  lastUndo = async () => { await restoreEdit(g, before); refreshAll(); };
  if (label) toast(label, { undo: lastUndo });
  refreshAll();
}

async function addOffer(g, price, stand, c) {
  const o = { p: g.p, g: g.g, price, stand: stand || "", at: Date.now() / 1000, ...(c ? { c } : {}) };   // c : état de l'exemplaire
  o.id = await DB.tx("offers", "readwrite", (s) => s.add(o));
  S.offers.push(o);
  syncSoon();
  toast(`Offre notée : ${euro(price)}${stand ? ` (stand ${stand})` : ""}`, {
    undo: () => removeOffer(o),
  });
  refreshAll();
}
async function removeOffer(o) {
  S.offers = S.offers.filter((x) => x !== o);
  if (o.id != null) await DB.del("offers", o.id);
  const k = offerKey(o), at = Date.now() / 1000;
  S.gone.set(k, at);
  await DB.put("edits", { gone: 1, changed_at: at }, k);
  syncSoon();
  refreshAll();
}

async function learnCode(code, g) {
  S.codes.set(code, [g.p, g.g]);
  await DB.put("codes", [g.p, g.g], code);
  if (S.settings.share) { await saveSettings({ share: { ...S.settings.share, pushed: 0 } }); syncSoon(); }   // code sans date : tout renvoyer
}

async function saveSettings(changes) {
  Object.assign(S.settings, changes);
  for (const s of SHARED_SETTINGS) if (s in changes) { S.settings.at = { ...S.settings.at, [s]: Date.now() / 1000 }; syncSoon(); }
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
  const e = S.edits.get(g.k);
  if (e?.bought && e.bought_at) return true;   // sans date : jeu déjà à moi, seulement corrigé ici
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
  if (wanted) return { k: "want", label: PRIO[prioOf(wishOf(wanted))] || "Recherché", g: wanted, wanted, prio: prioOf(wishOf(wanted)) };
  return { k: "no", label: "Pas recherché" };
}

/* ------------------------------------------------------------------ ce qu'il me reste à trouver */
// Prix estimé d'un jeu à trouver : mon prix max, sinon la cote, sinon la meilleure offre vue
function estimate(g, w = wishOf(g)) {
  for (const { c } of wantsOf(w)) { const v = limitOf(g, w, c); if (v != null) return v; }   // plusieurs choix : le premier chiffré
  return offersOf(g)[0]?.price ?? null;
}
// Par priorité, un exemplaire par jeu (toutes éditions) : { 1: { n, sum, unknown }, 2: …, 3: …, 4: … }
function remaining(keep = null) {
  const out = { 1: { n: 0, sum: 0, unknown: 0 }, 2: { n: 0, sum: 0, unknown: 0 }, 3: { n: 0, sum: 0, unknown: 0 },
    4: { n: 0, sum: 0, unknown: 0 } };
  for (const items of S.families.values()) {
    let best = null, bp = 9;
    for (const g of items) {
      if (keep && !keep(g)) continue;
      const w = wishOf(g);
      if (w && !w.bought && prioOf(w) < bp) { best = g; bp = prioOf(w); }
    }
    if (!best) continue;
    const o = out[bp] || out[4], v = estimate(best);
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
async function fetchPack(base, key, withCovers, progress) {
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
  return new Blob([...blobs, ...parts], { type: "application/zip" });
}
// Échange les choix (sync.js), puis reçoit et importe le pack. progress(part 0..1, message)
async function wifiSync(addr, key, withCovers, progress) {
  const base = wifiBase(addr);
  progress(0, "Connexion au PC…");
  await wifiFetch(base, key, "/pixeldays/hello");
  progress(0, "Échange de tes choix…");
  const shared = await shareSync(base, key);
  progress(0, "Préparation du pack sur le PC…");
  const r = await importPack(await fetchPack(base, key, withCovers, progress), progress);
  return { ...shared, ...r };
}

/* ------------------------------------------------------------------ export des achats */
// Une modification au format de MobyVault (pixeldays/sync.py)
function exportItem(e) {
  // « Je n'en veux plus » ; écarté : aussi « Pas pour l'instant » sur le PC
  if (e.removed || e.skipped) return { p: e.p, g: e.g, title: e.title, removed: 1, ...(e.skipped ? { skipped: 1 } : {}) };
  const { changed_at, added, removed, ...rest } = e;
  const g = S.byKey.get(keyOf(e.p, e.g));
  if (added && !g?.w) Object.assign(rest, { tag: rest.tag || EVENT, condition: rest.condition || "loose",
    region: rest.region || (g ? wantRegion(g, null) : S.pack?.preferred) });
  return rest;
}
function exportPayload() {
  const items = [...S.edits.values()].map(exportItem);
  const codes = Object.fromEntries([...S.codes].filter(([c]) => !(S.pack?.barcodes || {})[c]));
  return { app: "pixel-days", version: 1, exported: Date.now() / 1000, event: EVENT,
    items, offers: S.offers.filter((o) => !o.fromPack).map(({ p, g, stand, price, at }) => ({ p, g, stand, price, at })), barcodes: codes };
}

/* ------------------------------------------------------------------ au stand : prix en un appui, négociation, lot */
// Arrondi vers le bas à un prix « de stand » : à l'euro sous 20 €, aux 5 € au-delà
const standPrice = (v) => v < 20 ? Math.max(1, Math.floor(v)) : Math.floor(v / 5) * 5;
const ROUND_PRICES = [1, 2, 3, 5, 8, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 120, 150, 200, 250, 300, 400, 500];

// Boutons de prix d'un jeu : ses prix utiles (offre vue, mon max, cote), puis 6 montants ronds autour de ces prix
function quickPrices(g, w = wishOf(g)) {
  const best = offersOf(g)[0]?.price, wants = wantsOf(w), maxes = wants.filter((x) => x.price != null), max = maxes[0]?.price, ref = refPrice(g, w)?.v;
  const named = [];
  if (best != null) named.push({ v: best, l: "vu" });
  for (const { c, price } of maxes) if (!named.some((x) => x.v === price)) named.push({ v: price, l: wants.length > 1 ? `max ${COND[c].toLowerCase()}` : "max" });
  if (ref != null && !named.some((x) => x.v === Math.round(ref))) named.push({ v: Math.round(ref), l: "cote" });
  const pivot = max ?? ref ?? best ?? 15;
  const round = ROUND_PRICES.filter((v) => !named.some((x) => x.v === v))
    .sort((a, b) => Math.abs(Math.log(a / pivot)) - Math.abs(Math.log(b / pivot))).slice(0, 6).sort((a, b) => a - b);
  return { named, round };
}

// Prix à proposer au vendeur : ~75 % de la cote (ou de mon max s'il est plus bas), arrondi ; jamais plus de 85 %
// du prix qu'il demande. Plafond : mon max, sinon la cote. null sans aucun repère.
// c : état négocié, si j'ai plusieurs choix (offres notées sans état : le premier)
function haggle(g, w = wishOf(g), c = wantCond(w)) {
  const wants = wantsOf(w), ref = refPrice(g, w, c)?.v ?? null, max = wants.find((x) => x.c === c)?.price ?? null, top = max ?? ref;
  if (top == null) return null;
  const asked = offersOf(g).find((o) => wants.length < 2 || (o.c || wants[0].c) === c)?.price ?? null;
  const base = standPrice(Math.min(top, ref ?? top) * 0.75);
  const open = asked != null ? Math.min(base, standPrice(asked * 0.85)) : base;
  return { open, top, topSrc: max != null ? "max" : "cote", asked, fine: asked != null && asked <= base };
}

// Lot (« les 3 pour 40 € ») : le total réparti selon la cote de chaque jeu (sans cote : la moyenne des autres),
// au centime près, la somme des parts égale toujours le total
function splitLot(games, total) {
  const vals = games.map((g) => { const w = wishOf(g); return refPrice(g, w)?.v ?? w?.price_max ?? null; });
  const known = vals.filter((v) => v > 0);
  const avg = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
  const weights = vals.map((v) => (v > 0 ? v : avg)), sum = weights.reduce((a, b) => a + b, 0);
  const cents = Math.round(total * 100);
  let left = cents;
  return weights.map((wt, i) => {
    if (i === weights.length - 1) return left / 100;
    const c = Math.round(cents * wt / sum);
    left -= c;
    return c / 100;
  });
}

/* ------------------------------------------------------------------ mode stand */
// Stand où je suis (réglage « stand ») : prérempli dans les offres et les achats ; ce que j'y ai repéré et acheté
const sameStand = (a, b) => !!a && !!b && String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
function standActivity(stand) {
  const offers = S.offers.filter((o) => !o.fromPack && sameStand(o.stand, stand))
    .map((o) => ({ g: S.byKey.get(keyOf(o.p, o.g)), o })).filter((x) => x.g).sort((a, b) => b.o.at - a.o.at);
  const bought = purchases().filter((x) => sameStand(x.e.stand, stand));
  return { offers, bought };
}
// Stands récents (offres et achats), le plus récent d'abord
function recentStands(n = 8) {
  const seen = new Map();
  for (const o of S.offers) if (!o.fromPack && o.stand) seen.set(o.stand.toUpperCase(), Math.max(seen.get(o.stand.toUpperCase()) || 0, o.at));
  for (const e of S.edits.values()) if (e.stand && e.bought_at) seen.set(e.stand.toUpperCase(), Math.max(seen.get(e.stand.toUpperCase()) || 0, e.bought_at));
  return [...seen].sort((a, b) => b[1] - a[1]).slice(0, n).map(([s]) => s);
}
const standOrLast = () => S.settings.stand || S.settings.lastStand || "";

/* ------------------------------------------------------------------ rappel d'export */
// Achats et offres notés au salon, pas encore exportés. Les choix de la wishlist ne comptent pas : préparer sa liste
// pendant des heures ne doit déclencher aucun rappel
function salonUnsaved() {
  const since = S.settings.exported_at || 0;
  return [...[...S.edits.values()].filter((e) => e.bought && e.bought_at && (e.changed_at || 0) > since).map((e) => e.changed_at),
    ...S.offers.filter((o) => !o.fromPack && o.at > since).map((o) => o.at)];
}
// Heures depuis le plus ancien, si c'est 2 h ou plus ; 0 sinon
function exportDue(now = Date.now() / 1000) {
  const oldest = Math.min(...salonUnsaved());
  return oldest !== Infinity && now - oldest >= 2 * 3600 ? Math.floor((now - oldest) / 3600) : 0;
}
