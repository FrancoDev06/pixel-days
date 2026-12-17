"use strict";
// Onglet Liste : consoles, filtres, recherche tolérante, liste ou grille, chargement au fil du défilement

const L = { plat: 0, scope: "list", deals: false, region: "", cond: "", prio: "", bought: false, grid: false, q: "", rows: [], shown: 0 };
const PAGE = 60;

function inList(g) { return !!wishOf(g); }

/* ------------------------------------------------------------------ recherche */
// Recherche collée (« streetfighter ») : seulement à partir du début d'un mot du titre
function compactMatch(g, compact) {
  for (let i = g.nc.indexOf(compact); i >= 0; i = g.nc.indexOf(compact, i + 1)) if (g.starts.has(i)) return true;
  return false;
}
function searchMatch(g, toks, compact) {
  if (compact.length > 2 && compactMatch(g, compact)) return true;
  return toks.every((t) => g.n.includes(t) || (t.length > 1 && g.ni.startsWith(t)));
}
function bigrams(s) {
  const out = new Set();
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  return out;
}
function dice(qb, s) {
  const gb = bigrams(s);
  let inter = 0;
  for (const b of qb) if (gb.has(b)) inter++;
  return 2 * inter / (qb.size + gb.size);
}
// Aucun résultat exact : titres les plus proches (fautes de frappe). La recherche est comparée au titre entier
// et à chaque morceau du titre de la même longueur (« sonik » ressemble au début de « sonic the hedgehog »).
function fuzzy(list, q) {
  const qc = q.replace(/ /g, ""), qb = bigrams(qc);
  if (qb.size < 2) return [];
  const len = qc.length;
  return list.map((g) => {
    let best = dice(qb, g.nc);
    for (let i = 0; i + len <= g.nc.length + 1 && best < 1; i++) best = Math.max(best, dice(qb, g.nc.slice(i, i + len + 1)));
    return [best * Math.min(1, g.nc.length / len), g];   // titre plus court que la recherche : moins probable
  }).filter(([s]) => s >= 0.6).sort((a, b) => b[0] - a[0] || a[1].nc.length - b[1].nc.length).slice(0, 40).map(([, g]) => g);
}

/* ------------------------------------------------------------------ filtrage */
// Chaque édition est filtrée, puis les éditions d'un même jeu sont regroupées sur une ligne (une « famille »)
function keepGame(g) {
  const w = wishOf(g);
  if (L.scope === "list" && !w) return false;
  if (w?.bought && !L.bought && !L.q) return false;
  if (L.region && (w ? wantRegion(g, w) : null) !== L.region && !(!w && (edRegion(g) === L.region || g.r?.includes(L.region)))) return false;
  if (L.cond && wantCond(w) !== L.cond) return false;
  if (L.prio && String(prioOf(w)) !== L.prio) return false;
  if (L.deals) {
    const best = offersOf(g)[0];
    if (!best || priceClass(best.price, g, w) !== "good") return false;
  }
  return true;
}

// Famille affichée : { f, items (éditions retenues), lead (celle montrée), prio (meilleure priorité voulue) }
function family(f, items) {
  const pref = S.pack?.preferred || "EU";
  const wanted = items.filter((g) => { const w = wishOf(g); return w && !w.bought; });
  const pool = wanted.length ? wanted : items;
  const lead = [...pool].sort((a, b) => (prioOf(wishOf(a)) - prioOf(wishOf(b))) || ((edRegion(b) === pref) - (edRegion(a) === pref)))[0];
  return { f, items, lead, prio: wanted.length ? Math.min(...wanted.map((g) => prioOf(wishOf(g)))) : 9 };
}
const familyRow = (g) => family(g.f, familyOf(g).filter((x) => x === g || wishOf(x)));

function computeRows() {
  let list = S.games;
  if (L.plat) list = list.filter((g) => g.c === L.plat);
  const q = norm(L.q);
  let found;
  if (q) {
    const toks = q.split(" "), compact = q.replace(/ /g, "");
    found = list.filter((g) => searchMatch(g, toks, compact));
    L.fuzzy = !found.length;
    if (!found.length) found = fuzzy(list, q);
  } else {
    L.fuzzy = false;
    found = list.filter(keepGame);
  }
  const groups = new Map();
  for (const g of found) {
    if (!groups.has(g.f)) groups.set(g.f, []);
    groups.get(g.f).push(g);
  }
  const rows = [...groups].map(([f, items]) => family(f, items));
  const byTitle = (a, b) => a.lead.n.localeCompare(b.lead.n);
  if (q) {
    // Ma liste d'abord, puis les titres qui commencent par la recherche
    const mine = (r) => r.items.some((g) => wishOf(g));
    rows.sort((a, b) => (mine(b) - mine(a)) || (!a.lead.n.startsWith(q) - !b.lead.n.startsWith(q)) || byTitle(a, b));
  } else if (L.scope === "list") rows.sort((a, b) => (a.prio - b.prio) || byTitle(a, b));
  else rows.sort(byTitle);
  // Sections par priorité : seulement dans ma liste, hors recherche
  L.sections = !q && L.scope === "list";
  L.counts = {};
  if (L.sections) for (const r of rows) L.counts[r.prio] = (L.counts[r.prio] || 0) + 1;
  return rows;
}

/* ------------------------------------------------------------------ affichage */
function regionBadge(r) { return r ? `<span class="rg ${r}">${REGION[r]}</span>` : ""; }

// Éditions de la ligne : celles voulues en pastilles, celles que j'ai en vert avec ✓
function editionsHtml(row) {
  const all = familyOf(row.lead);
  const shown = all.filter((g) => wishOf(g) || row.items.includes(g));
  if (shown.length < 2 && !ownedIn(shown).length) return regionBadge(edRegion(row.lead) || wantRegion(row.lead, wishOf(row.lead)));
  return shown.map((g) => {
    const w = wishOf(g), r = edRegion(g) || wantRegion(g, w);
    return `<span class="rg ${r} ${w?.bought ? "own" : w ? "want" : "cat"}">${w?.bought ? "✓ " : ""}${REGION[r] || "?"}</span>`;
  }).join("");
}
// Déjà à moi (une édition de ce jeu au moins) : bien visible, pour ne jamais racheter un doublon
function ownedHtml(row) {
  const owned = ownedIn(familyOf(row.lead));
  if (!owned.length) return "";
  return `<span class="own-line">✓ Déjà à toi · ${owned.map(([g, w]) => `${REGION[w.bought_region || edRegion(g)] || ""} ${ownCond(w).toLowerCase()}`.trim()).join(", ")}</span>`;
}

function rowHtml(row) {
  if (!row.lead) row = familyRow(row);       // une édition seule (scanner) : sa famille
  const g = row.lead, w = wishOf(g), ref = refPrice(g, w), best = offersOf(g)[0];
  const owned = ownedIn(familyOf(g)).length > 0, allBought = owned && !row.items.some((x) => { const v = wishOf(x); return v && !v.bought; });
  const cls = `${w ? "in" : ""} ${allBought ? "bought" : owned ? "owned" : ""} ${row.prio < 9 ? "p" + row.prio : ""}`;
  const meta = [!L.plat ? `<span class="con">${esc(consoleName(g))}</span>` : "", g.y ? `<span>${g.y}</span>` : "", editionsHtml(row),
    w && !w.bought ? `<span>${COND[wantCond(w)]}</span>` : "",
    w?.tag ? `<span class="tag">${esc(w.tag === EVENT ? "salon" : w.tag)}</span>` : "",
    best ? `<span class="offer-chip ${priceClass(best.price, g, w)}">${euro(best.price)}</span>` : ""].join("");
  if (L.grid) {
    return `<button class="g-card ${cls}" data-k="${g.k}">
      ${coverHtml(g)}${owned ? `<span class="own-dot">✓</span>` : ""}<span class="g-title">${esc(g.t)}</span>
      <span class="g-meta">${editionsHtml(row)}${ref && !allBought ? `<span class="ref">${euro(ref.v)}</span>` : ""}</span></button>`;
  }
  const prices = allBought && w?.price_paid != null
    ? `<span class="ref good">${euro(w.price_paid)}</span><span class="lbl">payé</span>`
    : `${ref ? `<span class="ref">${euro(ref.v)}</span>` : `<span class="lbl">pas de prix</span>`}${w?.price_max != null ? `<span class="max"><span class="lbl">max</span>${euro(w.price_max)}</span>` : ""}`;
  return `<button class="g-row ${cls}" data-k="${g.k}">
    ${coverHtml(g)}
    <span class="g-main"><span class="g-title">${esc(g.t)}</span>${ownedHtml(row)}<span class="g-meta">${meta}</span></span>
    <span class="g-prices">${prices}</span></button>`;
}

const SECTIONS = { 1: ["Indispensables", "p1"], 2: ["Envies", "p2"], 3: ["Bonus", "p3"], 9: ["Déjà à toi", "own"] };
function sectionHtml(prio) {
  const [label, cls] = SECTIONS[prio] || SECTIONS[2];
  return `<h3 class="sec-head ${cls}"><span>${label}</span><b>${fmt(L.counts[prio] || 0)}</b></h3>`;
}

function renderList() {
  if (!S.pack) {
    $("#games").innerHTML = "";
    $("#count").textContent = "";
    $("#plat-chips").innerHTML = "";
    const e = $("#empty");
    e.innerHTML = `<p>Aucune liste dans le téléphone.</p><button class="btn primary" data-goto="settings">Importer le pack MobyVault</button>`;
    e.classList.add("show");
    return;
  }
  renderChips();
  L.rows = computeRows();
  L.shown = 0;
  L.lastPrio = null;
  $("#games").className = "games" + (L.grid ? " grid" : "");
  $("#games").innerHTML = "";
  appendRows();
  const n = L.rows.length;
  $("#count").textContent = `${fmt(n)} jeu${n > 1 ? "x" : ""}` + (L.fuzzy && n ? " · titres approchants" : "");
  const e = $("#empty");
  e.innerHTML = L.q ? `<p>Aucun jeu ne ressemble à « ${esc(L.q)} ».</p>` : `<p>Rien à afficher avec ces filtres.</p>`;
  e.classList.toggle("show", !n);
  $("#f-view").textContent = L.grid ? "☰" : "▦";
}
function appendRows() {
  const next = L.rows.slice(L.shown, L.shown + PAGE);
  let html = "";
  for (const r of next) {
    if (L.sections && r.prio !== L.lastPrio) { html += sectionHtml(r.prio); L.lastPrio = r.prio; }
    html += rowHtml(r);
  }
  $("#games").insertAdjacentHTML("beforeend", html);
  L.shown += next.length;
  watchCovers($("#games"));
}
new IntersectionObserver((en) => {
  if (en[0].isIntersecting && S.view === "list" && L.shown < L.rows.length) appendRows();
}, { rootMargin: "600px 0px" }).observe($("#sentinel"));

// Une puce par console (toutes éditions), avec le nombre de jeux qu'il me reste à trouver
function renderChips() {
  const left = new Map();
  for (const [f, items] of S.families) {
    if (items.some((g) => { const w = wishOf(g); return w && !w.bought; })) left.set(items[0].c, (left.get(items[0].c) || 0) + 1);
  }
  const total = [...left.values()].reduce((a, b) => a + b, 0);
  const chip = (id, name, n) => `<button class="chip ${L.plat === id ? "active" : ""}" data-p="${esc(id)}">${esc(name)}${n ? `<b>${fmt(n)}</b>` : ""}</button>`;
  const cons = [...S.consoles.values()].sort((a, b) => (left.get(b.key) || 0) - (left.get(a.key) || 0) || a.name.localeCompare(b.name));
  $("#plat-chips").innerHTML = chip(0, "Toutes", total) + cons.map((c) => chip(c.key, c.name, left.get(c.key))).join("");
  $("#plat-chips .active")?.scrollIntoView({ inline: "nearest", block: "nearest" });
}

function moreFiltersCount() {
  const n = [L.region, L.cond, L.prio].filter(Boolean).length + (L.bought ? 1 : 0);
  $("#f-more-n").textContent = n || "";
}

/* ------------------------------------------------------------------ événements */
$("#plat-chips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-p]");
  if (!b) return;
  L.plat = b.dataset.p === "0" ? 0 : b.dataset.p;
  saveListPrefs();
  renderList();
  window.scrollTo({ top: 0 });
});
function bindSeg(id, prop) {
  $$(`${id} button`).forEach((b) => b.addEventListener("click", () => {
    L[prop] = b.dataset.v;
    $$(`${id} button`).forEach((x) => x.classList.toggle("active", x === b));
    moreFiltersCount();
    saveListPrefs();
    renderList();
  }));
}
bindSeg("#f-scope", "scope");
bindSeg("#f-region", "region");
bindSeg("#f-cond", "cond");
bindSeg("#f-prio", "prio");
$("#f-deals").addEventListener("click", (e) => {
  L.deals = !L.deals;
  e.currentTarget.classList.toggle("active", L.deals);
  renderList();
});
$("#f-more").addEventListener("click", (e) => {
  const p = $("#f-more-panel");
  p.hidden = !p.hidden;
  e.currentTarget.classList.toggle("active", !p.hidden);
});
$("#f-bought").addEventListener("change", (e) => { L.bought = e.target.checked; moreFiltersCount(); saveListPrefs(); renderList(); });
$("#f-view").addEventListener("click", () => { L.grid = !L.grid; saveListPrefs(); renderList(); });

let qTimer;
$("#q").addEventListener("input", () => {
  clearTimeout(qTimer);
  qTimer = setTimeout(() => { L.q = $("#q").value; if (S.view !== "list") show("list"); renderList(); window.scrollTo({ top: 0 }); }, 150);
});
$("#q").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });
$("#q-clear").addEventListener("click", () => { $("#q").value = ""; L.q = ""; renderList(); });

$("#games").addEventListener("click", (e) => {
  const b = e.target.closest("[data-k]");
  if (!b) return;
  const g = S.byKey.get(b.dataset.k);
  if (S.assoc) return associate(g);
  openSheet(g);
});

function saveListPrefs() {
  saveSettings({ list: { plat: L.plat, scope: L.scope, region: L.region, cond: L.cond, prio: L.prio, bought: L.bought, grid: L.grid } });
}
function restoreListPrefs() {
  Object.assign(L, S.settings.list || {});
  if (typeof L.plat === "number" && L.plat) L.plat = 0;    // ancienne puce (une console par édition) : toutes
  for (const [id, prop] of [["#f-scope", "scope"], ["#f-region", "region"], ["#f-cond", "cond"], ["#f-prio", "prio"]]) {
    $$(`${id} button`).forEach((b) => b.classList.toggle("active", b.dataset.v === String(L[prop])));
  }
  $("#f-bought").checked = L.bought;
  moreFiltersCount();
}
