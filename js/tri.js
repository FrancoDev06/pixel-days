"use strict";
// Trier un par un : un jeu à l'écran, une touche (ou un glissé) pour Indispensable, Envie, Bonus ou « je n'en veux plus ».
// « Ajouter » ne demande que oui ou non : le jeu voulu reste sans priorité, à classer plus tard si j'en ai envie.
// Trois passages : les jeux sans priorité, toute ma liste depuis le début, ou le catalogue pour ajouter des jeux.
// On peut s'arrêter quand on veut : ce qui est fait est enregistré tout de suite, et la reprise continue où on en était.
// « Mes choix » montre ce qui a été décidé depuis l'ouverture, modifiable jeu par jeu ; ⟲ réinitialise une console ou tout.

const TR = { mode: "new", c: "", min: 0, queue: [], i: 0, undo: [], busy: false, changed: false, skipped: false,
  conds: ["loose"], condSet: false, picks: new Map() };   // états voulus affichés ; condSet : touchés pour ce jeu ; picks : cases touchées en ajout (édition → Map état → mon prix tapé)

// Éditions voulues et pas encore achetées d'un jeu
const wantedIn = (fam) => fam.filter((x) => { const w = wishOf(x); return w && !w.bought; });
const famScore = (fam) => Math.max(0, ...fam.map((x) => x.sc || 0));
const unsorted = (fam) => { const want = wantedIn(fam); return want.length && want.every((x) => wishOf(x).priority == null); };

// Écarté (« Pas pour l'instant ») : sur le PC, ou sur le téléphone, qui a le dernier mot
const isSkipped = (x) => { const e = S.edits.get(x.k); return e && "skipped" in e ? !!e.skipped : !!x.skip; };

// Le jeu fait-il partie du passage choisi ? (ajout : écartés compris seulement si je le demande)
// Sur une console (« NES PAL »), seules ses éditions comptent, sauf pour « déjà à moi », qui vaut pour toutes les régions
function triKeep(f, fam, mode, seen, withSkipped, c = TR.c) {
  const eds = editionsOn(fam, c), want = wantedIn(eds);
  if (!eds.length) return false;
  if (mode === "add") return !want.length && !ownedIn(fam).length && (withSkipped || !eds.some(isSkipped));
  if (!want.length) return false;
  return mode === "new" ? want.every((x) => wishOf(x).priority == null) : !seen.has(f) && !seen.has(seenKey(f, c));
}
// Éditions du jeu sur la console du tri
const triFam = (f, c = TR.c) => editionsOn(S.families.get(f), c);
// Jeu revu (« Tout revoir ») : par console, ou pour toutes
const seenKey = (f, c) => c ? `${c}|${f}` : f;
const triSeen = () => new Set(S.settings.tri_seen || []);
// Note minimale MobyGames : avec un filtre, les jeux sans note ne sont plus proposés
const triScoreOk = (fam) => !TR.min || famScore(fam) >= TR.min;

// Jeux à passer, les mieux notés d'abord (puis A–Z) : on commence par ceux qui comptent
function triQueue() {
  const seen = triSeen(), out = [];
  for (const [f, fam] of S.families) {
    if (triScoreOk(fam) && triKeep(f, fam, TR.mode, seen, TR.skipped)) out.push(f);
  }
  const col = new Intl.Collator("fr", { numeric: true }).compare;
  const fam = (f) => S.families.get(f);
  return out.sort((a, b) => famScore(fam(b)) - famScore(fam(a)) || col(triFam(a)[0].s, triFam(b)[0].s));
}
// Nombre de jeux à passer par console, pour le menu des consoles
function triCounts() {
  const seen = triSeen(), n = new Map();
  let skipped = 0;
  for (const [f, fam] of S.families) {
    if (!triScoreOk(fam)) continue;
    for (const c of new Set([...fam.map((g) => String(g.p)), `m:${fam[0].c}`])) if (triKeep(f, fam, TR.mode, seen, TR.skipped, c)) n.set(c, (n.get(c) || 0) + 1);
    if (TR.mode === "add" && !TR.skipped && !triKeep(f, fam, "add", seen, false) && triKeep(f, fam, "add", seen, true)) skipped++;
  }
  n.skipped = skipped;
  return n;
}

// Édition montrée : celle que je veux, sinon (ajout) celle de ma région préférée
function triLead(fam) {
  const want = wantedIn(fam);
  if (want.length) return want.sort((a, b) => prioOf(wishOf(a)) - prioOf(wishOf(b)))[0];
  const pref = S.pack?.preferred || "EU";
  return fam.find((x) => platRegion(x.p) === pref) || fam.find((x) => !platRegion(x.p) && (!x.r || x.r.includes(pref))) || fam[0];
}

/* ------------------------------------------------------------------ réinitialiser */
// Trois façons de repartir, sur une console (c) ou partout (c vide). Les achats ne sont jamais touchés.
//   undo  : mes choix du téléphone effacés, la liste redevient celle du pack MobyVault
//   blank : toute la liste repasse « sans priorité », pour tout retrier
//   empty : tous les jeux voulus retirés (« Je n'en veux plus »), à reconstruire avec « Ajouter »
// Renvoie [jeu, modification] ; modification null = effacer ce que le téléphone avait noté pour ce jeu.
const RESET = {
  undo: { t: "Annuler mes choix du téléphone", d: "Priorités, retraits, ajouts, jeux écartés, prix max et notes changés ici sont effacés : la liste redevient celle importée de MobyVault." },
  blank: { t: "Tout remettre sans priorité", d: "Chaque jeu voulu repasse « sans priorité », y compris ceux classés sur le PC, pour tout retrier avec « Sans priorité »." },
  empty: { t: "Vider la wishlist", d: "Tous les jeux voulus sont retirés (« Je n'en veux plus », renvoyé au PC à la synchro). « Ajouter » repropose ensuite tout le catalogue, jeux écartés compris, sauf ceux que tu as déjà." },
};
function resetPlan(kind, c) {
  const out = [];
  if (kind === "undo") {
    for (const [k, e] of S.edits) {
      const g = S.byKey.get(k);
      if (g && onPlat(g, c) && !e.bought) out.push([g, null]);
    }
    return out;
  }
  for (const fam of S.families.values()) {
    for (const g of wantedIn(editionsOn(fam, c))) {
      if (kind === "blank") { if (wishOf(g).priority != null) out.push([g, { priority: null }]); }
      else if (!g.w && S.edits.get(g.k)?.added) out.push([g, null]);   // ajouté sur le téléphone : simplement oublié
      else out.push([g, { removed: 1 }]);
    }
  }
  return out;
}
const planGames = (plan) => new Set(plan.map(([g]) => g.f)).size;

async function applyReset(kind, c) {
  const plan = resetPlan(kind, c), befores = [];
  for (const [g, changes] of plan) {
    if (changes) befores.push([g, await putEdit(g, changes)]);
    else { befores.push([g, S.edits.has(g.k) ? { ...S.edits.get(g.k) } : null]); await restoreEdit(g, null); }
  }
  // Jeux revus (« Tout revoir ») de la console : la revue repart du début
  const seenBefore = S.settings.tri_seen || [];
  await saveSettings({ tri_seen: c ? seenBefore.filter((k) => !k.startsWith(`${c}|`) && !S.families.get(k)?.some((g) => onPlat(g, c))) : [] });
  TR.undo = [];
  TR.changed = true;
  const n = planGames(plan), where = c ? ` sur ${platLabel(c)}` : "";
  toast(`${RESET[kind].t}${where} : ${fmt(n)} jeu${n > 1 ? "x" : ""}`, {
    duration: 10000,
    undo: async () => {
      for (const [g, before] of befores.reverse()) await restoreEdit(g, before);
      await saveSettings({ tri_seen: seenBefore });
      TR.changed = true;
      if (!$("#tri").hidden) loadTri(); else refreshAll();
    },
  });
  if (kind === "blank") TR.mode = "new";
  // Liste vidée : tout le catalogue repasse, même les jeux écartés ou sans note (sauf ceux que j'ai déjà)
  if (kind === "empty") Object.assign(TR, { mode: "add", min: 0, skipped: true });
  loadTri();
}

/* ------------------------------------------------------------------ ouverture */
function openTri(mode) {
  if (!S.pack) return;
  const saved = S.settings.tri || {};
  TR.c = L.plat || "";
  TR.min = +saved.min || 0;
  TR.mode = mode || saved.mode || "new";
  if (!mode && TR.mode === "new" && !triQueue().length) TR.mode = "all";
  Object.assign(TR, { undo: [], changed: false, skipped: false });
  loadTri();
  $("#tri").hidden = false;
  document.body.classList.add("tri-on");
  history.pushState({ tri: true }, "");
}
function closeTri(fromHistory) {
  if ($("#tri").hidden) return;
  if (!$("#tri-panel").hidden) return closePanel(fromHistory);
  $("#tri").hidden = true;
  document.body.classList.remove("tri-on");
  if (TR.changed) refreshAll();
  if (!fromHistory && history.state?.tri) history.back();
}
function loadTri() {
  TR.queue = triQueue();
  TR.i = 0;
  TR.total = TR.queue.length;
  saveSettings({ tri: { mode: TR.mode, min: TR.min } });
  renderTriHead();
  renderTri();
}

function renderTriHead() {
  $$("#tri-mode button").forEach((b) => b.classList.toggle("active", b.dataset.v === TR.mode));
  const n = triCounts();
  const sk = $("#tri-skipped");
  sk.hidden = TR.mode !== "add" || (!TR.skipped && !n.skipped);
  sk.classList.toggle("active", TR.skipped);
  sk.textContent = TR.skipped ? "✓ écartés" : `+ ${fmt(n.skipped)} écartés`;
  sk.title = TR.skipped ? "Sans les jeux écartés" : `Revoir aussi les ${fmt(n.skipped)} jeux écartés (« Pas pour l'instant »)`;
  TR.todo = n;
  renderTriConsoles();
  $("#tri-min").value = String(TR.min);
  $("#tri-min").classList.toggle("on", !!TR.min);
}

// Menu des consoles : entre parenthèses, le nombre de jeux que je veux (pas encore achetés), tenu à jour à chaque choix
function renderTriConsoles() {
  const want = leftByConsole();
  const opts = consoleChoices().filter(([c]) => want.get(c) || TR.todo?.get(c) || c === TR.c);
  $("#tri-console").innerHTML = `<option value="">Toutes les consoles (${fmt(want.total)})</option>`
    + opts.map(([c, name]) => `<option value="${esc(c)}" ${c === TR.c ? "selected" : ""}>${esc(name)} (${fmt(want.get(c) || 0)})</option>`).join("");
}
// Chaque console : toutes régions d'abord, puis région par région
function consoleChoices() {
  const out = [], done = new Set();
  for (const [c, name] of S.plats) {
    const m = `m:${S.platforms.get(+c)?.moby || c}`;
    if (S.fams.has(m) && !done.has(m)) out.push([m, S.fams.get(m)]);
    done.add(m);
    out.push([c, name]);
  }
  return out;
}

// Compteurs de la session : ★ 2 ♥ 5 + 1 ✕ 3
const TALLY = [["want", "♥"], ["1", "★"], ["2", "♥"], ["3", "+"], ["no", "✕"]];
const tallyOf = () => { const n = {}; for (const s of TR.undo) n[s.act] = (n[s.act] || 0) + 1; return n; };
function renderTally() {
  const n = tallyOf(), b = $("#tri-session");
  const parts = TALLY.filter(([a]) => n[a]).map(([a, sym]) => `<span class="s-${a}">${sym} ${n[a]}</span>`);
  b.hidden = !TR.undo.length;
  b.innerHTML = (parts.join("") || `<span>${TR.undo.length} passé${TR.undo.length > 1 ? "s" : ""}</span>`) + "<em>›</em>";
}

/* ------------------------------------------------------------------ carte du jeu */
const TRI_ACTS = {
  new: { skip: "Plus tard", no: "Non" },
  all: { skip: "Garder", no: "Non" },
  add: { skip: "Plus tard", no: "Pas pour moi" },
};
const ACT_NAME = { want: "Je le veux", 1: "Indispensable", 2: "Envie", 3: "Bonus", skip: "Plus tard", no: "Non" };
// Éditions : la région, la cote dans l'état choisi, et celle(s) que je veux
function edsHtml(fam) {
  return fam.map((x) => {
    const xw = wishOf(x), reg = edRegion(x), cond = !xw?.bought && TR.condSet ? TR.conds[0] : wantCond(xw);
    const ref = refPrice(x, xw, cond, wantRegion(x, xw)), cls = xw?.bought ? "own" : xw ? "want" : "";
    return `<span class="tri-ed ${cls}">${reg ? REGION[reg] : esc(platName(x.p))}${ref ? ` · ${euro(Math.round(ref.v))}` : ""}${xw?.bought ? " ✓" : ""}</span>`;
  }).join("");
}
// États voulus du jeu (un ou plusieurs), enregistrés avec la décision
function renderTriCond() {
  $$("#tri-cond button").forEach((b) => {
    b.classList.toggle("active", TR.conds.includes(b.dataset.v));
    b.setAttribute("aria-pressed", TR.conds.includes(b.dataset.v));
  });
}
function pickCond(v) {
  const next = Object.keys(COND).filter((c) => (c === v) !== TR.conds.includes(c));
  if (!next.length) return toast("Il faut au moins un état : touche d'abord l'autre");
  TR.conds = next;
  TR.condSet = true;
  renderTriCond();
  const eds = $("#tri-card .tri-eds"), f = TR.queue[TR.i];
  if (eds && f) eds.innerHTML = edsHtml(triFam(f));
}
// En ajout : les prix de chaque région (colonnes) dans chaque état (lignes). Toucher une case choisit cette édition dans
// cet état, et la case devient le champ de mon prix max (✓ pour l'enlever). Autant de cases que je veux : « loose à 60 €
// ou complet à 130 € ». Sans prix connu, la case se choisit quand même.
function gridHtml(eds) {
  const order = [...S.plats.keys()], cols = [...eds].sort((a, b) => order.indexOf(String(a.p)) - order.indexOf(String(b.p)));
  const cell = (x, c) => {
    const ref = refPrice(x, null, c, wantRegion(x, null)), price = TR.picks.get(x.k)?.get(c), name = `${esc(edLabel(x))}, ${COND[c]}`;
    if (price != null) return `<div class="on"><button data-pick="${esc(x.k)}" data-c="${c}" aria-pressed="true" aria-label="Enlever ${name}">✓</button><input
      data-price="${esc(x.k)}" data-c="${c}" inputmode="decimal" autocomplete="off" placeholder="${ref ? `cote ${Math.round(ref.v)}` : "max €"}" value="${esc(price)}" aria-label="Mon prix max, ${name}"></div>`;
    return `<button class="${ref ? "" : "none"}" data-pick="${esc(x.k)}" data-c="${c}" aria-pressed="false"
      aria-label="${name}${ref ? `, ${euro(Math.round(ref.v))}` : ", prix inconnu"}">${ref ? euro(Math.round(ref.v)) : "—"}${ref?.n ? `<small>${ref.n} vu${ref.n > 1 ? "s" : ""}</small>` : ""}</button>`;
  };
  return `<div class="tri-prices" style="grid-template-columns:auto repeat(${cols.length}, minmax(0, 1fr))"><span></span>${cols.map((x) => `<b>${esc(edLabel(x))}</b>`).join("")}
    ${Object.keys(COND).map((c) => `<span>${COND[c]}</span>${cols.map((x) => cell(x, c)).join("")}`).join("")}</div>`;
}
function renderPicks() {
  const f = TR.queue[TR.i], n = TR.picks.size;
  $("#tri-grid").innerHTML = f && TR.mode === "add" ? gridHtml(triFam(f)) : "";
  $("#tri-act .b-want").classList.toggle("off", !n);
  $("#tri-act .b-want b").textContent = !n ? "Touche un prix" : n > 1 ? `Je les veux (${n})` : "Je le veux";
}
function pickCell(k, c) {
  const p = TR.picks.get(k) || new Map(), on = !p.has(c);
  if (on) p.set(c, ""); else p.delete(c);
  if (p.size) TR.picks.set(k, p); else TR.picks.delete(k);
  if (navigator.vibrate) navigator.vibrate(8);
  renderPicks();
  // PC : on tape le prix tout de suite (sur le téléphone, le clavier cacherait la grille)
  if (on && matchMedia("(pointer: fine)").matches) $$("#tri-grid input").find((i) => i.dataset.price === k && i.dataset.c === c)?.focus();
}
// « Je le veux » demande au moins une case
function needPick(act) {
  if (act !== "want" || TR.mode !== "add") return false;
  if ([...TR.picks.values()].some((p) => [...p.values()].some((v) => v.trim() && (num(v) == null || num(v) < 0)))) { toast("Prix illisible", { error: true }); return true; }
  if (TR.picks.size) return false;
  if (navigator.vibrate) navigator.vibrate([20, 40, 20]);   // le bouton dit déjà « Touche un prix »
  return true;
}
function triCardHtml(f, back) {
  const fam = S.families.get(f), eds = triFam(f), g = triLead(eds), w = wishOf(g), add = TR.mode === "add";
  if (back) return `<article class="tri-card back" aria-hidden="true"><div class="tri-cov">${coverHtml(g)}</div><h3>${esc(g.t)}</h3></article>`;
  const owned = ownedIn(fam), sc = famScore(fam), skipped = add && eds.some(isSkipped);
  const p = !add && w?.priority != null ? +w.priority : null;
  const info = [!TR.c ? consoleName(g) : null, g.y].filter(Boolean).join(" · ");
  return `<article class="tri-card" id="tri-card">
      <div class="tri-cov" data-video>${coverHtml(g)}
        ${sc ? `<span class="tri-score ${sc >= 8 ? "hi" : sc >= 7 ? "mid" : ""}">${String(sc).replace(".", ",")}</span>` : ""}
        ${p ? `<span class="tri-cur p${p}">${PRIO[p]}</span>` : ""}
        <span class="tri-play" aria-hidden="true">▶</span>
        <span class="tri-stamp" id="tri-stamp"></span></div>
      <h3>${esc(g.t)}</h3>
      ${info ? `<p class="muted small">${esc(info)}</p>` : ""}
      ${add ? "" : `<div class="tri-eds">${edsHtml(eds)}</div>`}
      ${skipped ? `<p class="muted small">Écarté pour l'instant</p>` : ""}
      ${owned.length ? `<p class="tri-own">✓ Tu as déjà : ${owned.map(([x, xw]) => `${REGION[edRegion(x)] || ""} ${ownCond(xw).toLowerCase()}`.trim()).join(", ")}</p>` : ""}
      ${maxHtml(w) ? `<p class="muted small">Prix max : ${wantsOf(w).map((x, i, all) => `${all.length > 1 ? COND[x.c] + " " : ""}${euro(x.price)}`).join(" · ")}</p>` : ""}
      ${w?.note ? `<p class="muted small">« ${esc(w.note)} »</p>` : ""}
    </article>`;
}
function renderTri() {
  const f = TR.queue[TR.i], left = TR.queue.length - TR.i;
  $("#tri-left").textContent = left ? `${fmt(left)} à passer` : "";
  $("#tri-restart").hidden = !(TR.mode === "all" && S.settings.tri_seen?.length);
  $("#tri-prog").style.width = TR.total ? `${Math.round(100 * TR.i / TR.total)}%` : "0";
  $("#tri-undo").disabled = !TR.undo.length;
  $("#tri-act").hidden = !f;
  $("#tri-hint").hidden = !f;
  renderTally();
  if (!f) return renderTriDone();
  const next = TR.queue[TR.i + 1], add = TR.mode === "add", g = triLead(triFam(f)), w = wishOf(g);
  TR.conds = wantsOf(w).map((x) => x.c);
  TR.condSet = false;
  TR.picks = new Map();
  renderTriCond();
  $("#tri-stage").innerHTML = (next ? triCardHtml(next, true) : "") + triCardHtml(f);
  $$("#tri-stage [data-cover]").forEach(fillCover);
  const p = !add && w?.priority != null ? String(w.priority) : null;
  $$("#tri-act [data-tri]").forEach((b) => b.classList.toggle("cur", b.dataset.tri === p));
  $("#tri-skip").textContent = TRI_ACTS[TR.mode].skip + " ↓";
  $("#tri-no b").textContent = TRI_ACTS[TR.mode].no;
  $("#tri").classList.toggle("adding", add);
  $("#tri-act").classList.toggle("adding", add);
  renderPicks();
  $("#tri-hint").textContent = add ? "touche une ou plusieurs cases, tape ton prix max · → je le veux · ← non"
    : "← non · → envie · ↑ indisp. · ↓ plus tard · jaquette touchée : vidéo";
  bindSwipe($("#tri-card"), g);
}
function renderTriDone() {
  const c = TR.c ? ` sur ${platLabel(TR.c)}` : "";
  const min = TR.min ? `<button class="btn" data-tri-go="nomin">Voir aussi les jeux notés sous ${TR.min}</button>` : "";
  const msg = {
    new: [`Tous tes jeux${c} ont une priorité ✓`, `<button class="btn" data-tri-go="all">Tout revoir depuis le début</button>`],
    all: [`Toute ta liste${c} est passée en revue ✓`, `<button class="btn" data-tri-go="restart">Recommencer du début</button>`],
    add: [`Plus de jeu à proposer${c}.`, TR.skipped ? "" : `<button class="btn" data-tri-go="skipped">Revoir aussi les jeux écartés</button>`],
  }[TR.mode];
  $("#tri-stage").innerHTML = `<div class="tri-done"><p>${msg[0]}</p>${min}${msg[1]}
    ${TR.undo.length ? `<button class="btn" data-panel="session">Revoir mes ${TR.undo.length} choix</button>` : ""}
    <button class="btn primary" data-tri-go="close">Retour à la liste</button></div>`;
}

/* ------------------------------------------------------------------ décisions */
// Cases d'une édition → champs à enregistrer. Sans prix tapé, un prix max déjà noté pour ce même état est gardé
function pickFields(g, states) {
  const fields = wantsFields([...states].map(([c, price]) => ({ c, price: num(price) }))), old = { ...g.w, ...S.edits.get(g.k) };
  if (fields.price_max == null && (old.price_max == null || wantCond(old) === wantCond(fields))) delete fields.price_max;
  return fields;
}
// Applique un choix à un jeu dans un passage ; renvoie de quoi l'annuler
// cond : état(s) voulu(s), ou null pour laisser ceux du jeu ; en ajout, les cases choisies (Map édition → Map état → mon prix)
// c : console du tri ; seules ses éditions changent (toutes les éditions du jeu si c est vide)
async function applyAct(f, act, mode, cond = null, c = "") {
  const fam = triFam(f, c), step = { f, act, mode, cond, c, edits: [], seen: false };
  const picks = cond instanceof Map ? cond : null, state = (g) => cond && !picks ? withStates(wishOf(g), [].concat(cond)) : {};
  // « Non » changé en « Je le veux » dans « Mes choix » : aucune case touchée, l'édition montrée en loose
  if (picks && act === "want" && !picks.size) picks.set(triLead(fam).k, new Map([["loose", ""]]));
  if (act === "skip") {
    if (mode !== "add" && cond) for (const g of wantedIn(fam)) step.edits.push([g, await putEdit(g, state(g))]);
    if (mode === "all") step.seen = true;   // « Garder » : priorité inchangée, jeu revu
  } else if (mode === "add") {
    // « Pas pour moi » : toutes les éditions écartées, comme « Pas pour l'instant » sur le PC
    if (act === "no") for (const g of fam) step.edits.push([g, await putEdit(g, { skipped: 1 })]);
    // Cases choisies : seulement ces éditions, chacune dans son ou ses états
    else if (picks) for (const g of fam.filter((x) => picks.has(x.k))) step.edits.push([g, await putEdit(g, { ...wantAgain(g), priority: null, skipped: null, ...pickFields(g, picks.get(g.k)) })]);
    // Je le veux : toutes ses éditions (JAP, US, PAL…), comme dans la wishlist du PC ; la liste n'en montre qu'une ligne.
    // Sans priorité : elle se donne ensuite, si je veux, dans « Sans priorité » ou sur la fiche
    else for (const g of fam.filter((x) => !wishOf(x)?.bought)) step.edits.push([g, await putEdit(g, { ...wantAgain(g), priority: null, skipped: null, ...state(g) })]);
  } else {
    for (const g of wantedIn(fam)) step.edits.push([g, await putEdit(g, act === "no" ? { removed: 1, skipped: 1 } : { priority: +act, ...state(g) })]);
    step.seen = mode === "all";
  }
  if (step.seen) await saveSettings({ tri_seen: [...(S.settings.tri_seen || []), seenKey(f, c)] });
  if (step.edits.length) TR.changed = true;
  return step;
}
async function revertStep(step) {
  for (const [g, before] of [...step.edits].reverse()) await restoreEdit(g, before);
  if (step.seen) await saveSettings({ tri_seen: (S.settings.tri_seen || []).filter((x) => x !== seenKey(step.f, step.c)) });
  TR.changed = true;
}
async function triAct(act) {
  if (TR.busy) return;
  const f = TR.queue[TR.i];
  if (!f && act !== "undo") return;
  TR.busy = true;
  try {
    if (act === "undo") return await triUndo();
    const step = await applyAct(f, act, TR.mode, TR.mode === "add" ? TR.picks : TR.condSet ? TR.conds : null, TR.c);
    TR.undo.push(step);
    if (step.edits.length) renderTriConsoles();
    if (navigator.vibrate) navigator.vibrate(act === "no" ? [30, 40, 30] : act === "skip" ? 8 : 18);
    TR.i++;
    renderTri();
  } finally { TR.busy = false; }
}
async function triUndo() {
  const step = TR.undo.pop();
  if (!step) return;
  await revertStep(step);
  if (step.edits.length) renderTriConsoles();
  if (TR.queue[TR.i - 1] === step.f) TR.i--; else TR.queue.splice(TR.i, 0, step.f);
  renderTri();
}
// Changer d'avis sur un jeu déjà passé (panneau « Mes choix »)
async function changeStep(idx, act) {
  const step = TR.undo[idx];
  if (!step || step.act === act || TR.busy) return;
  TR.busy = true;
  try {
    await revertStep(step);
    TR.undo[idx] = await applyAct(step.f, act, step.mode, step.cond, step.c);
  } finally { TR.busy = false; }
  if (navigator.vibrate) navigator.vibrate(12);
  renderTally();
  renderTriConsoles();
  renderPanel();
}

/* ------------------------------------------------------------------ la carte part dans le sens du choix */
const FLY = { no: [-1, 0], want: [1, 0], 2: [1, 0], 3: [1, 0], 1: [0, -1], skip: [0, 1] };
function stampFor(act, k) {
  const stamp = $("#tri-stamp");
  if (!stamp) return;
  stamp.textContent = act ? (act === "no" && TR.mode !== "add" ? "Retiré" : ACT_NAME[act]) : "";
  stamp.className = "tri-stamp" + (act ? ` s-${act}` : "");
  stamp.style.opacity = act ? Math.min(1, Math.max(0.35, k)) : 0;
}
// Carte suivante, derrière : remonte à mesure que celle du dessus s'éloigne
function lift(k) {
  const back = $("#tri-stage .tri-card.back");
  k = Math.min(1, k);
  if (back) back.style.transform = `translateY(${(1 - k) * 16}px) scale(${0.92 + 0.08 * k})`;
}
// Boutons et clavier : même départ que le glissé
function flyOut(act) {
  const card = $("#tri-card");
  if (card && needPick(act)) return;
  if (!card || TR.busy || !FLY[act]) return triAct(act);
  const [x, y] = FLY[act];
  stampFor(act, 1);
  card.style.animation = "none";
  card.style.transition = "transform .24s cubic-bezier(.5, 0, .9, .6), opacity .24s";
  card.style.transform = `translate3d(${x * 115}vw, ${y * 85}vh, 0) rotate(${x * 16}deg)`;
  card.style.opacity = "0.3";
  const back = $("#tri-stage .tri-card.back");
  if (back) back.style.transition = "transform .24s ease-out";
  lift(1);
  TR.busy = true;
  setTimeout(() => { TR.busy = false; triAct(act); }, 210);
}

/* ------------------------------------------------------------------ glisser la carte */
// À droite : Envie, à gauche : non, vers le haut : Indispensable, vers le bas : plus tard.
// En ajout : à droite « Je le veux », et rien vers le haut (la carte revient).
// La carte suit le doigt image par image, pivote autour du point opposé à la prise (comme une vraie carte),
// un lancer rapide suffit, et sinon elle revient en place avec un petit rebond.
// Toucher la jaquette sans glisser : la vidéo du jeu
const TAP = 10;
function bindSwipe(card, g) {
  const back = $("#tri-stage .tri-card.back");
  let x0 = null, y0 = 0, dx = 0, dy = 0, onCover = false, frame = 0, hist = [], thr = 90, grabTop = true;
  const which = (vx = 0, vy = 0) => {
    if (Math.abs(dy) > Math.abs(dx)) {
      if (dy < -thr || (vy < -0.6 && dy < -30)) return TR.mode === "add" ? null : "1";
      if (dy > thr || (vy > 0.6 && dy > 30)) return "skip";
    } else {
      if (dx > thr || (vx > 0.5 && dx > 30)) return TR.mode === "add" ? "want" : "2";
      if (dx < -thr || (vx < -0.5 && dx < -30)) return "no";
    }
    return null;
  };
  const paint = () => {
    frame = 0;
    const rot = (dx / card.offsetWidth) * (grabTop ? 12 : -12);
    card.style.transform = `translate3d(${dx}px, ${dy}px, 0) rotate(${rot}deg)`;
    const k = Math.max(Math.abs(dx), Math.abs(dy)) / thr;
    stampFor(which(), k);
    lift(k);
  };
  card.addEventListener("pointerdown", (e) => {
    if (TR.busy || e.button > 0) return;
    const r = card.getBoundingClientRect();
    thr = Math.min(110, r.width * 0.28);
    grabTop = e.clientY < r.top + r.height / 2;
    card.style.transformOrigin = grabTop ? "50% 100%" : "50% 0%";
    x0 = e.clientX; y0 = e.clientY; dx = dy = 0; hist = [[e.timeStamp, 0, 0]];
    onCover = !!e.target.closest("[data-video]");
    card.setPointerCapture(e.pointerId);
    card.style.animation = "none";   // l'animation d'arrivée bloquerait le déplacement pendant ses 0,2 s
    card.style.transition = "none";
    if (back) back.style.transition = "none";
    card.classList.add("drag");
  });
  card.addEventListener("pointermove", (e) => {
    if (x0 == null) return;
    dx = e.clientX - x0; dy = e.clientY - y0;
    if (Math.abs(dx) > TAP || Math.abs(dy) > TAP) onCover = false;
    hist.push([e.timeStamp, dx, dy]);
    if (hist.length > 8) hist.shift();
    if (!frame) frame = requestAnimationFrame(paint);
  });
  const end = (cancel) => {
    if (x0 == null) return;
    x0 = null;
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    card.classList.remove("drag");
    // Vitesse sur les ~80 dernières ms : un lancer franc compte comme un glissé complet
    const last = hist[hist.length - 1], first = hist.find((h) => last[0] - h[0] < 80) || hist[0];
    const dt = Math.max(1, last[0] - first[0]), vx = (last[1] - first[1]) / dt, vy = (last[2] - first[2]) / dt;
    const a = cancel ? null : which(vx, vy);
    if (!a || needPick(a)) {
      card.style.transition = "transform .4s cubic-bezier(.2, 1.35, .4, 1)";
      card.style.transform = "";
      stampFor(null, 0);
      if (back) { back.style.transition = "transform .3s ease-out"; lift(0); }
      if (onCover && !cancel) openVideo(g);
      return;
    }
    // Part dans le sens du geste, d'autant plus vite que le doigt allait vite
    const far = Math.max(window.innerWidth, window.innerHeight) * 1.3, vertical = a === "1" || a === "skip";
    const dist = Math.hypot(dx, dy) || 1;
    const ux = vertical ? dx / dist * 0.4 : Math.sign(dx || (a === "no" ? -1 : 1)), uy = vertical ? (a === "1" ? -1 : 1) : dy / dist;
    const speed = Math.hypot(vx, vy), ms = Math.round(Math.min(260, Math.max(150, 320 - speed * 90)));
    card.style.transition = `transform ${ms}ms cubic-bezier(.25, .6, .6, 1), opacity ${ms}ms`;
    card.style.transform = `translate3d(${dx + ux * far}px, ${dy + uy * far}px, 0) rotate(${(dx / card.offsetWidth) * 30}deg)`;
    card.style.opacity = "0.4";
    if (back) back.style.transition = `transform ${ms}ms ease-out`;
    lift(1);
    TR.busy = true;
    setTimeout(() => { TR.busy = false; triAct(a); }, ms - 40);
  };
  card.addEventListener("pointerup", () => end(false));
  card.addEventListener("pointercancel", () => end(true));
}

/* ------------------------------------------------------------------ panneau : mes choix, réinitialiser */
// Ouvert par-dessus le tri, avec sa propre entrée d'historique : le bouton Retour d'Android le ferme seul
const PANEL = { kind: null, c: "", popping: false };
function openPanel(kind) {
  PANEL.kind = kind;
  PANEL.c = TR.c;
  renderPanel();
  $("#tri-panel").hidden = false;
  $("#tri-panel .tri-panel-box").scrollTop = 0;
  history.pushState({ tri: true, panel: true }, "");
}
function closePanel(fromHistory) {
  if ($("#tri-panel").hidden) return;
  $("#tri-panel").hidden = true;
  const kind = PANEL.kind;
  PANEL.kind = null;
  if (!fromHistory && history.state?.panel) { PANEL.popping = true; history.back(); }
  if (kind === "session") { renderTriHead(); renderTri(); }
}
function renderPanel() {
  const body = $("#tri-panel-body");
  if (PANEL.kind === "reset") {
    const where = PANEL.c ? platLabel(PANEL.c) : "toutes les consoles";
    body.innerHTML = `<h2>Réinitialiser la wishlist</h2>
      <label class="tri-scope"><span class="eyebrow">Sur</span>
        <select id="tri-reset-c"><option value="">Toutes les consoles (toute la Pixel Days)</option>
          ${consoleChoices().map(([c, name]) => `<option value="${esc(c)}" ${c === PANEL.c ? "selected" : ""}>${esc(name)}</option>`).join("")}</select></label>
      ${Object.entries(RESET).map(([k, r]) => {
        const n = planGames(resetPlan(k, PANEL.c));
        return `<button class="tri-reset r-${k}" data-reset="${k}" ${n ? "" : "disabled"}>
          <b>${r.t}</b><small>${r.d}</small>
          <span class="tri-reset-n">${n ? `${fmt(n)} jeu${n > 1 ? "x" : ""} · ${esc(where)}` : "Rien à faire ici"}</span></button>`;
      }).join("")}
      <p class="muted small center">Tes achats et tes offres ne sont jamais touchés. Deux appuis pour confirmer, puis « Annuler » pendant 10 s.</p>`;
    return;
  }
  // Mes choix : du plus récent au plus ancien, chacun modifiable d'un appui
  const rows = TR.undo.map((s, i) => [s, i]).reverse().map(([s, i]) => {
    const g = triLead(triFam(s.f, s.c));
    const btns = (s.mode === "add" ? [["no", "✕"], ["want", "♥"]] : [["no", "✕"], ["3", "+"], ["2", "♥"], ["1", "★"]]).map(([a, sym]) =>
      `<button class="s-${a} ${s.act === a ? "cur" : ""}" data-step="${i}" data-act="${a}" aria-label="${ACT_NAME[a]}">${sym}</button>`).join("");
    return `<div class="tri-row"><span class="tri-row-cov">${coverHtml(g)}</span>
      <span class="tri-row-t"><b>${esc(g.t)}</b><small class="s-${s.act}">${s.act === "skip" ? TRI_ACTS[s.mode].skip : ACT_NAME[s.act]}${s.act !== "no" && wishOf(g) ? ` · ${condText(wishOf(g))}` : ""}${!TR.c ? ` · ${esc(platLabel(String(g.p)))}` : ""}</small></span>
      <span class="tri-row-b">${btns}</span></div>`;
  }).join("");
  const n = tallyOf();
  body.innerHTML = `<h2>Mes choix <span class="count">${TR.undo.length} jeu${TR.undo.length > 1 ? "x" : ""}</span></h2>
    <div class="tri-sum">${[["want", "Voulus"], ["1", "Indisp."], ["2", "Envies"], ["3", "Bonus"], ["no", "Non"], ["skip", "Plus tard"]]
      .filter(([a]) => n[a] || (a !== "want" && (a > "9" || TR.mode !== "add"))).map(([a, l]) => `<span class="s-${a}"><b>${n[a] || 0}</b>${l}</span>`).join("")}</div>
    ${rows || `<p class="muted center">Aucun choix pour l'instant.</p>`}`;
  watchCovers(body);
}

/* ------------------------------------------------------------------ liens */
$("#tri").addEventListener("click", async (e) => {
  if (e.target.closest("#tri-panel")) return;
  const p = e.target.closest("[data-panel]");
  if (p) return openPanel(p.dataset.panel);
  const b = e.target.closest("[data-tri], [data-tri-go]");
  if (!b) return;
  if (b.dataset.tri) return flyOut(b.dataset.tri);
  const go = b.dataset.triGo;
  if (go === "close") return closeTri();
  if (go === "all") TR.mode = "all";
  if (go === "restart") await saveSettings({ tri_seen: [] });
  if (go === "skipped") TR.skipped = true;
  if (go === "nomin") TR.min = 0;
  loadTri();
});
$("#tri-panel").addEventListener("click", async (e) => {
  if (e.target.closest("[data-panel-close]")) return closePanel();
  const s = e.target.closest("[data-step]");
  if (s) return changeStep(+s.dataset.step, s.dataset.act);
  const r = e.target.closest("[data-reset]");
  if (r && !r.disabled) {
    if (!confirmTap(r, `Appuie à nouveau : ${RESET[r.dataset.reset].t.toLowerCase()}`)) return;
    TR.c = PANEL.c;
    closePanel();
    await applyReset(r.dataset.reset, TR.c);
  }
});
$("#tri-panel").addEventListener("change", (e) => {
  if (e.target.id === "tri-reset-c") { PANEL.c = e.target.value; renderPanel(); }
});
$("#tri-mode").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (!b || b.dataset.v === TR.mode) return;
  TR.mode = b.dataset.v;
  loadTri();
});
$("#tri-cond").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (b && !TR.busy) pickCond(b.dataset.v);
});
$("#tri-grid").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pick]");
  if (b && !TR.busy) pickCell(b.dataset.pick, b.dataset.c);
});
// Mon prix : gardé pendant la frappe, enregistré avec « Je le veux » (Entrée sur PC)
$("#tri-grid").addEventListener("input", (e) => {
  const { price: k, c } = e.target.dataset;
  if (k) TR.picks.get(k)?.set(c, e.target.value);
});
$("#tri-grid").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.dataset.price) { e.preventDefault(); e.target.blur(); flyOut("want"); }
});
$("#tri-console").addEventListener("change", (e) => { TR.c = e.target.value; loadTri(); });
$("#tri-min").addEventListener("change", (e) => { TR.min = +e.target.value; loadTri(); });
$("#tri-skipped").addEventListener("click", () => { TR.skipped = !TR.skipped; loadTri(); });
$("#tri-session").addEventListener("click", () => openPanel("session"));
$("#tri-reset").addEventListener("click", () => openPanel("reset"));
$("#tri-close").addEventListener("click", () => closeTri());
$("#tri-restart").addEventListener("click", async () => {
  await saveSettings({ tri_seen: [] });
  loadTri();
});
// Clavier (tablette, PC) : flèches comme les glissés, 1 2 3, Retour arrière pour annuler
document.addEventListener("keydown", (e) => {
  if ($("#tri").hidden || !$("#tri-panel").hidden || e.target.closest?.("select, input")) return;
  const yes = TR.mode === "add" ? { ArrowRight: "want" } : { ArrowRight: "2", ArrowUp: "1", 1: "1", 2: "2", 3: "3" };
  const a = { ArrowLeft: "no", ArrowDown: "skip", Backspace: "undo", ...yes }[e.key];
  if (a) { e.preventDefault(); flyOut(a); }
  if (e.key === "Escape") closeTri();
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-tri-open]");
  if (b) openTri(b.dataset.triOpen || undefined);
});
window.addEventListener("popstate", () => {
  if (PANEL.popping) { PANEL.popping = false; return; }
  closeTri(true);
});
