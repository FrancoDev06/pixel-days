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
function computeRows() {
  let list = S.games;
  if (L.plat) list = list.filter((g) => g.p === L.plat);
  const q = norm(L.q);
  if (q) {
    const toks = q.split(" "), compact = q.replace(/ /g, "");
    let found = list.filter((g) => searchMatch(g, toks, compact));
    L.fuzzy = !found.length;
    if (!found.length) found = fuzzy(list, q);
    // Ma liste d'abord, puis les titres qui commencent par la recherche
    return found.map((g) => [g, wishOf(g)]).sort(([a, wa], [b, wb]) =>
      (!wa - !wb) || (!a.n.startsWith(q) - !b.n.startsWith(q)) || a.n.localeCompare(b.n)).map(([g]) => g);
  }
  L.fuzzy = false;
  const rows = [];
  for (const g of list) {
    const w = wishOf(g);
    if (L.scope === "list" && !w) continue;
    if (w?.bought && !L.bought) continue;
    if (L.region && (w ? wantRegion(g, w) : null) !== L.region && !(!w && g.r?.includes(L.region))) continue;
    if (L.cond && wantCond(w) !== L.cond) continue;
    if (L.prio && String(prioOf(w)) !== L.prio) continue;
    if (L.deals) {
      const best = offersOf(g)[0];
      if (!best || priceClass(best.price, g, w) !== "good") continue;
    }
    rows.push(g);
  }
  if (L.scope === "list") rows.sort((a, b) => (prioOf(wishOf(a)) - prioOf(wishOf(b))) || a.n.localeCompare(b.n));
  else rows.sort((a, b) => a.n.localeCompare(b.n));
  return rows;
}

/* ------------------------------------------------------------------ affichage */
function regionBadge(r) { return r ? `<span class="rg ${r}">${REGION[r]}</span>` : ""; }

function rowHtml(g) {
  const w = wishOf(g), ref = refPrice(g, w), best = offersOf(g)[0];
  const bought = w?.bought;
  const meta = [
    w ? `<span class="prio p${prioOf(w)}" title="${PRIO[prioOf(w)]}"></span>` : "",
    !L.plat ? `<span>${esc(platName(g.p))}</span>` : "",
    g.y ? `<span>${g.y}</span>` : "",
    w ? regionBadge(wantRegion(g, w)) + `<span>${COND[wantCond(w)]}</span>` : (g.r || []).map(regionBadge).join(""),
    w?.tag ? `<span class="tag">${esc(w.tag === EVENT ? "salon" : w.tag)}</span>` : "",
    best ? `<span class="offer-chip ${priceClass(best.price, g, w)}">${euro(best.price)}</span>` : "",
  ].join("");
  if (L.grid) {
    return `<button class="g-card ${w ? "in" : ""} ${bought ? "bought" : ""}" data-k="${g.k}">
      ${coverHtml(g)}<span class="g-title">${bought ? '<span class="done-mark">✓</span> ' : ""}${esc(g.t)}</span>
      <span class="g-meta">${!L.plat ? `<span>${esc(platName(g.p))}</span>` : ""}${ref ? `<span>${euro(ref.v)}</span>` : ""}${w?.price_max != null ? `<span class="max">≤ ${euro(w.price_max)}</span>` : ""}</span></button>`;
  }
  const prices = bought
    ? `<span class="ref good">${euro(w.price_paid)}</span><span><span class="lbl">payé</span></span>`
    : `${ref ? `<span class="ref">${euro(ref.v)}</span>` : `<span class="lbl">pas de prix</span>`}${w?.price_max != null ? `<span class="max"><span class="lbl">max</span>${euro(w.price_max)}</span>` : ""}`;
  return `<button class="g-row ${w ? "in" : ""} ${bought ? "bought" : ""}" data-k="${g.k}">
    ${coverHtml(g)}
    <span class="g-main"><span class="g-title">${bought ? '<span class="done-mark">✓</span> ' : ""}${esc(g.t)}</span><span class="g-meta">${meta}</span></span>
    <span class="g-prices">${prices}</span></button>`;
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
  $("#games").className = "games" + (L.grid ? " grid" : "");
  $("#games").innerHTML = "";
  appendRows();
  $("#count").textContent = `${fmt(L.rows.length)} jeu${L.rows.length > 1 ? "x" : ""}` + (L.fuzzy && L.rows.length ? " · titres approchants" : "");
  const e = $("#empty");
  e.innerHTML = L.q ? `<p>Aucun jeu ne ressemble à « ${esc(L.q)} ».</p>` : `<p>Rien à afficher avec ces filtres.</p>`;
  e.classList.toggle("show", !L.rows.length);
  $("#f-view").textContent = L.grid ? "☰" : "▦";
}
function appendRows() {
  const next = L.rows.slice(L.shown, L.shown + PAGE);
  $("#games").insertAdjacentHTML("beforeend", next.map(rowHtml).join(""));
  L.shown += next.length;
  watchCovers($("#games"));
}
new IntersectionObserver((en) => {
  if (en[0].isIntersecting && S.view === "list" && L.shown < L.rows.length) appendRows();
}, { rootMargin: "600px 0px" }).observe($("#sentinel"));

function renderChips() {
  const left = new Map();
  for (const g of S.games) {
    const w = wishOf(g);
    if (w && !w.bought) left.set(g.p, (left.get(g.p) || 0) + 1);
  }
  const total = [...left.values()].reduce((a, b) => a + b, 0);
  const chip = (id, name, n) => `<button class="chip ${L.plat === id ? "active" : ""}" data-p="${id}">${esc(name)}${n ? `<b>${fmt(n)}</b>` : ""}</button>`;
  $("#plat-chips").innerHTML = chip(0, "Toutes", total) + (S.pack.platforms || []).map((p) => chip(p.id, p.name, left.get(p.id))).join("");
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
  L.plat = +b.dataset.p;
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
  for (const [id, prop] of [["#f-scope", "scope"], ["#f-region", "region"], ["#f-cond", "cond"], ["#f-prio", "prio"]]) {
    $$(`${id} button`).forEach((b) => b.classList.toggle("active", b.dataset.v === String(L[prop])));
  }
  $("#f-bought").checked = L.bought;
  moreFiltersCount();
}
