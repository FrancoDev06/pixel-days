"use strict";
// Onglet Liste : ce qu'il me reste à trouver, console, rangement, filtres, recherche tolérante, liste, grille ou mur de jaquettes,
// barre A–Z, chargement au fil du défilement

const L = { plat: 0, group: "prio", scope: "list", deals: false, region: "", cond: "", prio: "", bought: false, view: "list", q: "",
  rows: [], shown: 0 };
const GROUPS = { prio: ["Priorité", "Indispensables, Envies, Bonus, puis sans priorité"], console: ["Console", "Une section par console"],
  alpha: ["A–Z", "Une section par lettre"] };
const byTitle = (() => { const c = new Intl.Collator("fr", { numeric: true }).compare; return (a, b) => c(a.lead.s, b.lead.s); })();
const PAGE = 60;
// Vues : liste détaillée, grille (jaquette + titre), mur (jaquettes seules, le plus de jeux à l'écran)
const VIEWS = {
  list: ["Liste", '<svg viewBox="0 0 24 24"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>'],
  grid: ["Grille", '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="9" rx="1.5"/><path d="M3 16h7M14 16h7M3 20h5M14 20h5"/></svg>'],
  wall: ["Mur de jaquettes", '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="5" height="7" rx="1"/><rect x="9.5" y="3" width="5" height="7" rx="1"/><rect x="16" y="3" width="5" height="7" rx="1"/><rect x="3" y="14" width="5" height="7" rx="1"/><rect x="9.5" y="14" width="5" height="7" rx="1"/><rect x="16" y="14" width="5" height="7" rx="1"/></svg>'],
};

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
  if (L.plat) list = list.filter((g) => onPlat(g, L.plat));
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
  // Rangé par console : une ligne par édition, dans sa section (NES PAL, NES USA, Famicom…)
  const groups = new Map(), split = L.group === "console" && !q;
  for (const g of found) {
    const key = split ? `${g.p}|${g.f}` : g.f;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(g);
  }
  const rows = [...groups.values()].map((items) => family(items[0].f, items));
  if (q) {
    // Ma liste d'abord, puis les titres qui commencent par la recherche
    const mine = (r) => r.items.some((g) => wishOf(g));
    rows.sort((a, b) => (mine(b) - mine(a)) || (!a.lead.n.startsWith(q) - !b.lead.n.startsWith(q)) || byTitle(a, b));
    L.sections = false;
    return rows;
  }
  // Sections : priorité (seulement dans ma liste : le catalogue n'en a pas), console ou lettre
  const order = new Map([...S.plats.values()].map((name, i) => [name, i]));
  L.grouped = L.group === "prio" && L.scope !== "list" ? "alpha" : L.group;
  for (const r of rows) {
    r.sec = L.grouped === "prio" ? r.prio : L.grouped === "console" ? edLabel(r.lead) : letterOf(r.lead);
  }
  if (L.grouped === "prio") rows.sort((a, b) => (a.prio - b.prio) || byTitle(a, b));
  else if (L.grouped === "console") rows.sort((a, b) => (order.get(a.sec) ?? 999) - (order.get(b.sec) ?? 999) || byTitle(a, b));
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
const ownedText = (owned) => owned.map(([g, w]) => `${REGION[w.bought_region || edRegion(g)] || ""} ${ownCond(w).toLowerCase()}`.trim()).join(", ");
function ownedHtml(row) {
  const st = statusOf(row.lead);
  if (st.k === "today") {
    const w = wishOf(st.g);
    return `<span class="own-line today">✓ Acheté au salon${w.price_paid != null ? " · " + euro(w.price_paid) : ""}${w.stand ? " · stand " + esc(w.stand) : ""}</span>`;
  }
  if (st.k === "own") return `<span class="own-line">✓ Dans ta collection · ${ownedText(st.owned)}</span>`;
  return "";
}

function rowHtml(row, i) {
  if (!row.lead) row = familyRow(row);       // une édition seule (scanner) : sa famille
  const at = i == null ? "" : ` data-i="${i}"`;
  const g = row.lead, w = wishOf(g), ref = refPrice(g, w), best = offersOf(g)[0];
  const owned = ownedIn(familyOf(g)).length > 0, allBought = owned && !row.items.some((x) => { const v = wishOf(x); return v && !v.bought; });
  const cls = `${w ? "in" : ""} ${allBought ? "bought" : owned ? "owned" : ""} ${row.prio < 9 ? "p" + row.prio : ""}`;
  const meta = [!L.plat ? `<span class="con">${esc(edLabel(g))}</span>` : "", g.y ? `<span>${g.y}</span>` : "", editionsHtml(row),
    w && !w.bought ? `<span>${COND[wantCond(w)]}</span>` : "",
    w?.tag ? `<span class="tag">${esc(w.tag === EVENT ? "salon" : w.tag)}</span>` : "",
    best ? `<span class="offer-chip ${priceClass(best.price, g, w)}">${euro(best.price)}</span>` : ""].join("");
  if (L.view !== "list") {
    // Sur la jaquette : priorité (coin gauche), déjà à moi (coin droit), meilleure offre ou mon max, sinon la cote (en bas)
    const today = owned && statusOf(g).k === "today";
    const tagPrice = allBought ? (w?.price_paid != null ? [euro(w.price_paid), "good"] : null)
      : best ? [euro(best.price), priceClass(best.price, g, w)] : w?.price_max != null ? [euro(w.price_max), "max"] : ref ? [euro(ref.v), ""] : null;
    return `<button class="g-card ${cls}" data-k="${g.k}"${at} title="${esc(g.t)}">
      <span class="g-cov">${coverHtml(g)}${row.prio < 9 && !allBought ? `<span class="prio-dot p${row.prio}"></span>` : ""}
        ${owned ? `<span class="own-dot ${today ? "today" : ""}">✓</span>` : ""}
        ${tagPrice ? `<span class="price-tag ${tagPrice[1]}">${tagPrice[0]}</span>` : ""}</span>
      ${L.view === "grid" ? `<span class="g-title">${esc(g.t)}</span><span class="g-meta">${!L.plat ? `<span class="con">${esc(edLabel(g))}</span>` : ""}${editionsHtml(row)}</span>` : ""}</button>`;
  }
  const prices = allBought && w?.price_paid != null
    ? `<span class="ref good">${euro(w.price_paid)}</span><span class="lbl">payé</span>`
    : `${ref ? `<span class="ref">${euro(ref.v)}</span>` : ""}${w?.price_max != null ? `<span class="max"><span class="lbl">max</span>${euro(w.price_max)}</span>` : ""}`;
  return `<button class="g-row ${cls}" data-k="${g.k}"${at}>
    ${coverHtml(g)}
    <span class="g-main"><span class="g-title">${esc(g.t)}</span>${ownedHtml(row)}<span class="g-meta">${meta}</span></span>
    <span class="g-prices">${prices}</span></button>`;
}

const SECTIONS = { 1: ["Indispensables", "p1"], 2: ["Envies", "p2"], 3: ["Bonus", "p3"], 4: ["Sans priorité", "p4"], 9: ["Déjà à toi", "own"] };
function sectionHtml(sec) {
  const [label, cls] = L.grouped === "prio" ? SECTIONS[sec] || SECTIONS[4] : [sec, L.grouped === "alpha" ? "letter" : ""];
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
  $("#games").className = "games" + (L.view === "list" ? "" : " grid " + L.view);
  $("#games").innerHTML = "";
  appendRows();
  const n = L.rows.length;
  $("#count").textContent = `${fmt(n)} jeu${n > 1 ? "x" : ""}` + (L.fuzzy && n ? " · titres approchants" : "");
  const e = $("#empty");
  e.innerHTML = L.q ? `<p>Aucun jeu ne ressemble à « ${esc(L.q)} ».</p>` : `<p>Rien à afficher avec ces filtres.</p>`;
  e.classList.toggle("show", !n);
  $("#f-view").innerHTML = VIEWS[L.view][1];
  renderPlan();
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

/* ------------------------------------------------------------------ ce qu'il me reste à trouver, comparé au budget */
// Un exemplaire par jeu, au prix max (sinon la cote) ; de la console choisie. Toucher une priorité filtre la liste.
function renderPlan() {
  const el = $("#plan");
  if (!S.pack || L.q || L.scope !== "list") { el.hidden = true; return; }
  const left = remaining(L.plat ? (g) => onPlat(g, L.plat) : null);
  const total = left[1].n + left[2].n + left[3].n + left[4].n;
  let todo = 0;
  for (const [, fam] of S.families) if (unsorted(editionsOn(fam, L.plat))) todo++;
  const tri = `<button class="plan-tri" data-tri-open=""><svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>
    <span><b>Trier un par un</b><small>${todo ? `${fmt(todo)} jeu${todo > 1 ? "x" : ""} sans priorité` : "revoir ma liste, ajouter des jeux"}</small></span><i>›</i></button>`;
  if (!total) {
    el.innerHTML = `<p class="plan-line">${L.plat ? "Rien à trouver sur cette console." : "Ta liste est vide."}</p>
      <button class="plan-tri" data-tri-open="add"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
      <span><b>Ajouter des jeux un par un</b><small>les mieux notés d'abord</small></span><i>›</i></button>`;
    el.hidden = false;
    return;
  }
  const budget = S.settings.budget, spent = purchases().reduce((a, x) => a + (x.e.price_paid || 0), 0);
  const cell = (p, name) => {
    const o = left[p];
    return `<button class="plan-p p${p} ${L.prio === String(p) ? "active" : ""}" data-prio="${p}">
      <span class="eyebrow">${name}</span><strong>${fmt(o.n)}</strong>
      <small>${!o.n ? "—" : o.n === o.unknown ? "pas de prix max" : `≈ ${euro(Math.round(o.sum))}${o.unknown ? ` · ${fmt(o.unknown)} sans prix` : ""}`}</small></button>`;
  };
  // Le budget est comparé aux indispensables, ou aux envies quand il n'y a pas (ou plus) d'indispensables
  // Les jeux voulus sans priorité comptent avec les envies
  const wants = { n: left[2].n + left[4].n, sum: left[2].sum + left[4].sum, unknown: left[2].unknown + left[4].unknown };
  const lvl = left[1].n ? 1 : 2, names = { 1: "indispensables", 2: !left[4].n ? "envies" : left[2].n ? "envies et jeux sans priorité" : "jeux sans priorité" };
  const aim = lvl === 1 ? left[1] : wants, need = aim.sum, needAll = left[1].sum + wants.sum;
  const priced = aim.n > aim.unknown;
  let line;
  if (!budget) line = `<span class="muted">Fixe un budget dans Réglages pour savoir ce qu'il couvre.</span>`;
  else {
    const rest = budget - spent;
    line = rest <= 0 ? `<span class="bad">Budget dépassé de ${euro(-rest)}</span>`
      : `Il te reste <b>${euro(rest)}</b> · ` + (!aim.n ? `<span class="good">rien d'autre à trouver ✓</span>`
        : !priced ? `<span class="muted">mets des prix max dans les fiches pour comparer</span>`
        : rest >= needAll ? `<span class="good">couvre tout ce qu'il reste${aim.unknown ? " (avec prix)" : ""}</span>`
        : rest >= need ? `<span class="good">couvre les ${names[lvl]}</span>${lvl === 1 ? ` · manque ${euro(Math.round(needAll - rest))} pour les envies` : ""}`
        : `<span class="near">manque ${euro(Math.round(need - rest))} pour les ${names[lvl]}</span>`);
  }
  // Rien de classé : une seule case ; sinon les trois priorités, et « Sans » s'il en reste
  const cells = (total > left[4].n ? cell(1, "Indisp.") + cell(2, "Envies") + cell(3, "Bonus") : "")
    + (left[4].n ? cell(4, total > left[4].n ? "Sans" : "Je les veux, sans priorité") : "");
  el.innerHTML = `<div class="plan-ps">${cells}</div>
    <p class="plan-line">${line}</p>${tri}`;
  el.hidden = false;
}
$("#plan").addEventListener("click", (e) => {
  const b = e.target.closest("[data-prio]");
  if (!b) return;
  L.prio = L.prio === b.dataset.prio ? "" : b.dataset.prio;
  $$("#f-prio button").forEach((x) => x.classList.toggle("active", x.dataset.v === L.prio));
  moreFiltersCount();
  saveListPrefs();
  renderList();
});

/* ------------------------------------------------------------------ barre du haut : console, rangement, filtres */
// Jeux qu'il me reste à trouver, par console (NES PAL, NES USA, Famicom…). total : un jeu voulu en plusieurs éditions compte une fois
function leftByConsole() {
  const left = new Map();
  let total = 0;
  for (const [, items] of S.families) {
    const on = new Set(items.filter((g) => { const w = wishOf(g); return w && !w.bought; }).map((g) => String(g.p)));
    if (on.size) on.add(`m:${items[0].c}`);          // toutes régions réunies
    for (const c of on) left.set(c, (left.get(c) || 0) + 1);
    if (on.size) total++;
  }
  left.total = total;
  return left;
}
function renderToolbar() {
  // Bouton étroit : « NES PAL » en entier ; nom long : la région au-dessus, pour qu'elle ne soit jamais coupée
  const full = L.plat ? platLabel(L.plat) : "Toutes";
  const [, name, reg] = full.length < 9 ? [full, full] : /^(.*?)(?: (PAL|USA|JAP))?$/.exec(full);
  $("#f-plat-name").textContent = name;
  $("#f-plat small").textContent = reg ? `Console ${reg}` : "Console";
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
  const left = leftByConsole();
  const btn = (id, name, n) => `<button class="pick ${String(L.plat) === String(id) ? "active" : ""} ${n ? "" : "none"}" data-v="${esc(id)}">
    <span>${esc(name)}</span><b>${n ? fmt(n) : "—"}</b></button>`;
  openPicker("Console", `<div class="pick-grid">${btn(0, "Toutes", left.total)}${[...S.plats].map(([c, name]) => btn(c, name, left.get(c))).join("")}</div>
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
$("#f-view").addEventListener("click", () => {
  const keys = Object.keys(VIEWS);
  L.view = keys[(keys.indexOf(L.view) + 1) % keys.length];
  saveListPrefs();
  renderList();
  toast(`Vue : ${VIEWS[L.view][0].toLowerCase()}`);
});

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
  saveSettings({ list: { plat: L.plat, group: L.group, scope: L.scope, region: L.region, cond: L.cond, prio: L.prio, bought: L.bought, view: L.view } });
}
function restoreListPrefs() {
  Object.assign(L, S.settings.list || {});
  if (L.grid && !S.settings.list?.view) L.view = "grid";   // ancien réglage : grille oui / non
  if (!VIEWS[L.view]) L.view = "list";
  L.grid = undefined;
  if (!S.plats?.has(L.plat)) L.plat = 0;                   // ancien réglage (toutes régions réunies) ou console absente du pack : toutes
  for (const [id, prop] of [["#f-scope", "scope"], ["#f-region", "region"], ["#f-cond", "cond"], ["#f-prio", "prio"]]) {
    $$(`${id} button`).forEach((b) => b.classList.toggle("active", b.dataset.v === String(L[prop])));
  }
  $("#f-bought").checked = L.bought;
  if (!GROUPS[L.group]) L.group = "prio";
  moreFiltersCount();
}
