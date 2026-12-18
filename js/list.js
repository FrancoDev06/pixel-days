"use strict";
// Onglet Liste : console, rangement, filtres, recherche tolérante, liste ou grille, barre A–Z, chargement au fil du défilement

const L = { plat: 0, group: "prio", scope: "list", deals: false, region: "", cond: "", prio: "", bought: false, grid: false, q: "",
  rows: [], shown: 0 };
const GROUPS = { prio: ["Priorité", "Indispensables, puis Envies, puis Bonus"], console: ["Console", "Une section par console"],
  alpha: ["A–Z", "Une section par lettre"] };
const byTitle = (() => { const c = new Intl.Collator("fr", { numeric: true }).compare; return (a, b) => c(a.lead.s, b.lead.s); })();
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
  if (q) {
    // Ma liste d'abord, puis les titres qui commencent par la recherche
    const mine = (r) => r.items.some((g) => wishOf(g));
    rows.sort((a, b) => (mine(b) - mine(a)) || (!a.lead.n.startsWith(q) - !b.lead.n.startsWith(q)) || byTitle(a, b));
    L.sections = false;
    return rows;
  }
  // Sections : priorité (seulement dans ma liste : le catalogue n'en a pas), console ou lettre
  L.grouped = L.group === "prio" && L.scope !== "list" ? "alpha" : L.group;
  for (const r of rows) {
    r.sec = L.grouped === "prio" ? r.prio : L.grouped === "console" ? consoleName(r.lead) : letterOf(r.lead);
  }
  if (L.grouped === "prio") rows.sort((a, b) => (a.prio - b.prio) || byTitle(a, b));
  else if (L.grouped === "console") rows.sort((a, b) => a.sec.localeCompare(b.sec, "fr") || byTitle(a, b));
  else rows.sort(byTitle);
  L.sections = true;
  L.counts = {};
  for (const r of rows) L.counts[r.sec] = (L.counts[r.sec] || 0) + 1;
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

function rowHtml(row, i) {
  if (!row.lead) row = familyRow(row);       // une édition seule (scanner) : sa famille
  const at = i == null ? "" : ` data-i="${i}"`;
  const g = row.lead, w = wishOf(g), ref = refPrice(g, w), best = offersOf(g)[0];
  const owned = ownedIn(familyOf(g)).length > 0, allBought = owned && !row.items.some((x) => { const v = wishOf(x); return v && !v.bought; });
  const cls = `${w ? "in" : ""} ${allBought ? "bought" : owned ? "owned" : ""} ${row.prio < 9 ? "p" + row.prio : ""}`;
  const meta = [!L.plat ? `<span class="con">${esc(consoleName(g))}</span>` : "", g.y ? `<span>${g.y}</span>` : "", editionsHtml(row),
    w && !w.bought ? `<span>${COND[wantCond(w)]}</span>` : "",
    w?.tag ? `<span class="tag">${esc(w.tag === EVENT ? "salon" : w.tag)}</span>` : "",
    best ? `<span class="offer-chip ${priceClass(best.price, g, w)}">${euro(best.price)}</span>` : ""].join("");
  if (L.grid) {
    return `<button class="g-card ${cls}" data-k="${g.k}"${at}>
      ${coverHtml(g)}${owned ? `<span class="own-dot">✓</span>` : ""}<span class="g-title">${esc(g.t)}</span>
      <span class="g-meta">${editionsHtml(row)}${ref && !allBought ? `<span class="ref">${euro(ref.v)}</span>` : ""}</span></button>`;
  }
  const prices = allBought && w?.price_paid != null
    ? `<span class="ref good">${euro(w.price_paid)}</span><span class="lbl">payé</span>`
    : `${ref ? `<span class="ref">${euro(ref.v)}</span>` : ""}${w?.price_max != null ? `<span class="max"><span class="lbl">max</span>${euro(w.price_max)}</span>` : ""}`;
  return `<button class="g-row ${cls}" data-k="${g.k}"${at}>
    ${coverHtml(g)}
    <span class="g-main"><span class="g-title">${esc(g.t)}</span>${ownedHtml(row)}<span class="g-meta">${meta}</span></span>
    <span class="g-prices">${prices}</span></button>`;
}

const SECTIONS = { 1: ["Indispensables", "p1"], 2: ["Envies", "p2"], 3: ["Bonus", "p3"], 9: ["Déjà à toi", "own"] };
function sectionHtml(sec) {
  const [label, cls] = L.grouped === "prio" ? SECTIONS[sec] || SECTIONS[2] : [sec, L.grouped === "alpha" ? "letter" : ""];
  return `<h3 class="sec-head ${cls}"><span>${esc(label)}</span><b>${fmt(L.counts[sec] || 0)}</b></h3>`;
}

function renderList() {
  if (!S.pack) {
    $("#games").innerHTML = "";
    $("#count").textContent = "";
    const e = $("#empty");
    e.innerHTML = `<p>Aucune liste dans le téléphone.</p><button class="btn primary" data-goto="settings">Importer le pack MobyVault</button>`;
    e.classList.add("show");
    return;
  }
  renderToolbar();
  L.rows = computeRows();
  L.shown = 0;
  L.lastSec = null;
  $("#games").className = "games" + (L.grid ? " grid" : "");
  $("#games").innerHTML = "";
  appendRows();
  const n = L.rows.length;
  $("#count").textContent = `${fmt(n)} jeu${n > 1 ? "x" : ""}` + (L.fuzzy && n ? " · titres approchants" : "");
  const e = $("#empty");
  e.innerHTML = L.q ? `<p>Aucun jeu ne ressemble à « ${esc(L.q)} ».</p>` : `<p>Rien à afficher avec ces filtres.</p>`;
  e.classList.toggle("show", !n);
  $("#f-view").textContent = L.grid ? "☰" : "▦";
  renderAz();
}
function appendRows() {
  const next = L.rows.slice(L.shown, L.shown + PAGE);
  let html = "";
  next.forEach((r, n) => {
    if (L.sections && r.sec !== L.lastSec) { html += sectionHtml(r.sec); L.lastSec = r.sec; }
    html += rowHtml(r, L.shown + n);
  });
  $("#games").insertAdjacentHTML("beforeend", html);
  L.shown += next.length;
  watchCovers($("#games"));
}
new IntersectionObserver((en) => {
  if (en[0].isIntersecting && S.view === "list" && L.shown < L.rows.length) appendRows();
}, { rootMargin: "600px 0px" }).observe($("#sentinel"));

/* ------------------------------------------------------------------ barre du haut : console, rangement, filtres */
// Jeux qu'il me reste à trouver, par console (toutes éditions)
function leftByConsole() {
  const left = new Map();
  for (const [, items] of S.families) {
    if (items.some((g) => { const w = wishOf(g); return w && !w.bought; })) left.set(items[0].c, (left.get(items[0].c) || 0) + 1);
  }
  return left;
}
function renderToolbar() {
  $("#f-plat-name").textContent = L.plat ? S.consoles.get(L.plat)?.name || "?" : "Toutes";
  $("#f-plat").classList.toggle("active", !!L.plat);
  $("#f-sort-name").textContent = GROUPS[L.group]?.[0] || "Priorité";
  moreFiltersCount();
}

// Petite fenêtre du bas : choix de la console ou du rangement
let pickerDone = null;
function openPicker(title, html, onPick) {
  $("#picker-title").textContent = title;
  $("#picker-body").innerHTML = html;
  $("#picker").hidden = false;
  $("#picker .sheet-panel").scrollTop = 0;
  pickerDone = onPick;
  history.pushState({ picker: true }, "");
}
function closePicker(fromHistory) {
  if ($("#picker").hidden) return;
  $("#picker").hidden = true;
  pickerDone = null;
  if (!fromHistory && history.state?.picker) history.back();
}
$("#picker").addEventListener("click", (e) => {
  if (e.target.closest("[data-close]")) return closePicker();
  const b = e.target.closest("[data-v]");
  if (!b) return;
  const done = pickerDone;
  closePicker();
  done?.(b.dataset.v);
});
window.addEventListener("popstate", () => closePicker(true));

$("#f-plat").addEventListener("click", () => {
  const left = leftByConsole(), total = [...left.values()].reduce((a, b) => a + b, 0);
  const cons = [...S.consoles.values()].sort((a, b) => (left.get(b.key) || 0) - (left.get(a.key) || 0) || a.name.localeCompare(b.name, "fr"));
  const btn = (id, name, n) => `<button class="pick ${String(L.plat) === String(id) ? "active" : ""} ${n ? "" : "none"}" data-v="${esc(id)}">
    <span>${esc(name)}</span><b>${n ? fmt(n) : "—"}</b></button>`;
  openPicker("Console", `<div class="pick-grid">${btn(0, "Toutes", total)}${cons.map((c) => btn(c.key, c.name, left.get(c.key))).join("")}</div>
    <p class="muted small">Chiffre : jeux qu'il te reste à trouver.</p>`, (v) => {
    L.plat = v === "0" ? 0 : v;
    saveListPrefs();
    renderList();
    window.scrollTo({ top: 0 });
  });
});
$("#f-sort").addEventListener("click", () => {
  openPicker("Ranger par", `<div class="pick-list">${Object.entries(GROUPS).map(([v, [name, help]]) =>
    `<button class="pick ${L.group === v ? "active" : ""}" data-v="${v}"><span>${name}</span><small>${help}</small></button>`).join("")}</div>`, (v) => {
    L.group = v;
    saveListPrefs();
    renderList();
    window.scrollTo({ top: 0 });
  });
});

/* ------------------------------------------------------------------ barre A–Z (pouce sur le bord droit) */
const LETTERS = "#ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
$("#az").innerHTML = LETTERS.map((l) => `<span>${l}</span>`).join("");
function renderAz() {
  const on = !!S.pack && !L.q && L.rows.length > 30;   // dans l'onglet Liste : caché avec lui
  $("#az").hidden = !on;
  $("#view-list").classList.toggle("with-az", on);
}
// Saute à la lettre dans la section affichée en haut de l'écran (ou dans toute la liste rangée A–Z)
function jumpTo(letter) {
  const want = LETTERS.indexOf(letter);
  let cur = null;
  if (L.grouped !== "alpha") {
    const top = [...$("#games").querySelectorAll("[data-i]")].find((el) => el.getBoundingClientRect().bottom > 110);
    cur = top ? L.rows[+top.dataset.i]?.sec : L.rows[0]?.sec;
  }
  let j = -1, last = -1;
  for (let i = 0; i < L.rows.length; i++) {
    const r = L.rows[i];
    if (cur !== null && r.sec !== cur) { if (last >= 0) break; continue; }
    last = i;
    if (LETTERS.indexOf(letterOf(r.lead)) >= want) { j = i; break; }
  }
  if (j < 0) j = last;
  if (j < 0) return;
  while (L.shown <= j) appendRows();
  const el = $(`#games [data-i="${j}"]`);
  if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - (L.sections ? 104 : 66) });
}
(() => {
  const az = $("#az"), bubble = $("#az-bubble");
  let lastLetter = null;
  const pick = (e) => {
    const r = az.getBoundingClientRect();
    const i = Math.max(0, Math.min(LETTERS.length - 1, Math.floor((e.clientY - r.top) / r.height * LETTERS.length)));
    const l = LETTERS[i];
    if (l === lastLetter) return;
    lastLetter = l;
    bubble.textContent = l;
    bubble.hidden = false;
    jumpTo(l);
  };
  az.addEventListener("pointerdown", (e) => { e.preventDefault(); az.setPointerCapture(e.pointerId); az.classList.add("on"); lastLetter = null; pick(e); });
  az.addEventListener("pointermove", (e) => { if (az.hasPointerCapture(e.pointerId)) pick(e); });
  const end = () => { az.classList.remove("on"); bubble.hidden = true; };
  az.addEventListener("pointerup", end);
  az.addEventListener("pointercancel", end);
})();

function moreFiltersCount() {
  const on = [L.scope === "all" && "catalogue", L.deals && "affaires", L.region, L.cond && COND[L.cond], L.prio && "priorité", L.bought && "achetés"].filter(Boolean);
  $("#f-more-n").textContent = !on.length ? "aucun" : on.length === 1 ? on[0] : `${on.length} actifs`;
  $("#f-more").classList.toggle("active", on.length > 0);
}

/* ------------------------------------------------------------------ événements */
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
  moreFiltersCount();
  renderList();
});
$("#f-more").addEventListener("click", (e) => {
  const p = $("#f-more-panel");
  p.hidden = !p.hidden;
  e.currentTarget.setAttribute("aria-expanded", String(!p.hidden));
  e.currentTarget.classList.toggle("open", !p.hidden);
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
  saveSettings({ list: { plat: L.plat, group: L.group, scope: L.scope, region: L.region, cond: L.cond, prio: L.prio, bought: L.bought, grid: L.grid } });
}
function restoreListPrefs() {
  Object.assign(L, S.settings.list || {});
  if (typeof L.plat === "number" && L.plat) L.plat = 0;    // ancienne puce (une console par édition) : toutes
  for (const [id, prop] of [["#f-scope", "scope"], ["#f-region", "region"], ["#f-cond", "cond"], ["#f-prio", "prio"]]) {
    $$(`${id} button`).forEach((b) => b.classList.toggle("active", b.dataset.v === String(L[prop])));
  }
  $("#f-bought").checked = L.bought;
  if (!GROUPS[L.group]) L.group = "prio";
  moreFiltersCount();
}
