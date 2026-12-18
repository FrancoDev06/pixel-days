"use strict";
// Trier un par un : un jeu à l'écran, une touche (ou un glissé) pour Indispensable, Envie, Bonus ou « je n'en veux plus ».
// Trois passages : les jeux sans priorité, toute ma liste depuis le début, ou le catalogue pour ajouter des jeux.
// On peut s'arrêter quand on veut : ce qui est fait est enregistré tout de suite, et la reprise continue où on en était.

const TR = { mode: "new", c: "", queue: [], i: 0, undo: [], busy: false, changed: false, skipped: false };

// Éditions voulues et pas encore achetées d'un jeu
const wantedIn = (fam) => fam.filter((x) => { const w = wishOf(x); return w && !w.bought; });
const famScore = (fam) => Math.max(0, ...fam.map((x) => x.sc || 0));
const unsorted = (fam) => { const want = wantedIn(fam); return want.length && want.every((x) => wishOf(x).priority == null); };

// Écarté (« Pas pour l'instant ») : sur le PC, ou sur le téléphone, qui a le dernier mot
const isSkipped = (x) => { const e = S.edits.get(x.k); return e && "skipped" in e ? !!e.skipped : !!x.skip; };

// Le jeu fait-il partie du passage choisi ? (ajout : écartés compris seulement si je le demande)
function triKeep(f, fam, mode, seen, withSkipped) {
  const want = wantedIn(fam);
  if (mode === "add") return !want.length && !ownedIn(fam).length && (withSkipped || !fam.some(isSkipped));
  if (!want.length) return false;
  return mode === "new" ? want.every((x) => wishOf(x).priority == null) : !seen.has(f);
}
const triSeen = () => new Set(S.settings.tri_seen || []);

// Jeux à passer, les mieux notés d'abord (puis A–Z) : on commence par ceux qui comptent
function triQueue() {
  const seen = triSeen(), out = [];
  for (const [f, fam] of S.families) {
    if ((!TR.c || fam[0].c === TR.c) && triKeep(f, fam, TR.mode, seen, TR.skipped)) out.push(f);
  }
  const col = new Intl.Collator("fr", { numeric: true }).compare;
  const fam = (f) => S.families.get(f);
  return out.sort((a, b) => famScore(fam(b)) - famScore(fam(a)) || col(fam(a)[0].s, fam(b)[0].s));
}
// Nombre de jeux à passer par console, pour le menu des consoles
function triCounts() {
  const seen = triSeen(), n = new Map();
  let skipped = 0;
  for (const [f, fam] of S.families) {
    if (triKeep(f, fam, TR.mode, seen, TR.skipped)) n.set(fam[0].c, (n.get(fam[0].c) || 0) + 1);
    else if (TR.mode === "add" && !TR.skipped && (!TR.c || fam[0].c === TR.c) && triKeep(f, fam, "add", seen, true)) skipped++;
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

/* ------------------------------------------------------------------ ouverture */
function openTri(mode) {
  if (!S.pack) return;
  const saved = S.settings.tri || {};
  TR.c = L.plat || "";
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
  $("#tri").hidden = true;
  document.body.classList.remove("tri-on");
  if (TR.changed) refreshAll();
  if (!fromHistory && history.state?.tri) history.back();
}
function loadTri() {
  TR.queue = triQueue();
  TR.i = 0;
  TR.total = TR.queue.length;
  saveSettings({ tri: { mode: TR.mode } });
  renderTriHead();
  renderTri();
}

function renderTriHead() {
  $$("#tri-mode button").forEach((b) => b.classList.toggle("active", b.dataset.v === TR.mode));
  const n = triCounts(), all = [...n.values()].reduce((a, x) => a + x, 0);
  const sk = $("#tri-skipped");
  sk.hidden = TR.mode !== "add" || (!TR.skipped && !n.skipped);
  sk.classList.toggle("active", TR.skipped);
  sk.textContent = TR.skipped ? "✓ écartés" : "+ écartés";
  sk.title = TR.skipped ? "Sans les jeux écartés" : `Revoir aussi les ${fmt(n.skipped)} jeux écartés (« Pas pour l'instant »)`;
  const opts = [...S.consoles.values()].filter((c) => n.get(c.key) || c.key === TR.c)
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  $("#tri-console").innerHTML = `<option value="">Toutes les consoles (${fmt(all)})</option>`
    + opts.map((c) => `<option value="${esc(c.key)}" ${c.key === TR.c ? "selected" : ""}>${esc(c.name)} (${fmt(n.get(c.key) || 0)})</option>`).join("");
}

/* ------------------------------------------------------------------ carte du jeu */
const TRI_ACTS = {
  new: { skip: "Plus tard", no: "Je n'en veux plus" },
  all: { skip: "Garder", no: "Je n'en veux plus" },
  add: { skip: "Plus tard", no: "Pas pour moi" },
};
function renderTri() {
  const f = TR.queue[TR.i], left = TR.queue.length - TR.i;
  $("#tri-left").textContent = left ? `${fmt(left)} à passer` : "";
  $("#tri-restart").hidden = !(TR.mode === "all" && S.settings.tri_seen?.length);
  $("#tri-prog").style.width = TR.total ? `${Math.round(100 * TR.i / TR.total)}%` : "0";
  $("#tri-undo").disabled = !TR.undo.length;
  $("#tri-act").hidden = !f;
  $("#tri-hint").hidden = !f;
  if (!f) return renderTriDone();
  const fam = S.families.get(f), g = triLead(fam), w = wishOf(g), add = TR.mode === "add";
  const p = !add && w.priority != null ? +w.priority : null;
  // Éditions : la région, la cote, et celle(s) que je veux
  const eds = fam.map((x) => {
    const xw = wishOf(x), reg = edRegion(x), ref = refPrice(x, xw, wantCond(xw), wantRegion(x, xw));
    const cls = xw?.bought ? "own" : xw ? "want" : "";
    return `<span class="tri-ed ${cls}">${reg ? REGION[reg] : esc(platName(x.p))}${ref ? ` · ${euro(Math.round(ref.v))}` : ""}${xw?.bought ? " ✓" : ""}</span>`;
  }).join("");
  const owned = ownedIn(fam), sc = famScore(fam), skipped = add && fam.some(isSkipped);
  const info = [consoleName(g), g.y, sc ? `note ${String(sc).replace(".", ",")}/10` : null].filter(Boolean).join(" · ");
  $("#tri-stage").innerHTML = `<article class="tri-card" id="tri-card">
      <div class="tri-cov" data-video>${coverHtml(g)}<span class="tri-play" aria-hidden="true">▶</span><span class="tri-stamp" id="tri-stamp"></span></div>
      <h3>${esc(g.t)}</h3>
      <p class="muted">${esc(info)}</p>
      <div class="tri-eds">${eds}</div>
      ${skipped ? `<p class="muted small">Écarté pour l'instant</p>` : ""}
      ${owned.length ? `<p class="tri-own">✓ Tu as déjà : ${owned.map(([x, xw]) => `${REGION[edRegion(x)] || ""} ${ownCond(xw).toLowerCase()}`.trim()).join(", ")}</p>` : ""}
      ${w?.price_max != null ? `<p class="muted small">Prix max : ${euro(w.price_max)}</p>` : ""}
      ${w?.note ? `<p class="muted small">« ${esc(w.note)} »</p>` : ""}
    </article>`;
  fillCover($("#tri-stage [data-cover]"));
  $$("#tri-act [data-tri]").forEach((b) => b.classList.toggle("cur", p != null && b.dataset.tri === String(p)));
  $("#tri-skip").textContent = TRI_ACTS[TR.mode].skip;
  $("#tri-no").textContent = "✕ " + TRI_ACTS[TR.mode].no;
  $("#tri-act").classList.toggle("adding", add);
  $("#tri-hint").textContent = add ? "▶ vidéo : touche · glisse → envie · ← non" : "▶ vidéo : touche · → envie · ← non · ↑ indisp.";
  bindSwipe($("#tri-card"), g);
}
function renderTriDone() {
  const c = TR.c ? ` sur ${S.consoles.get(TR.c)?.name || "cette console"}` : "";
  const msg = {
    new: [`Tous tes jeux${c} ont une priorité ✓`, `<button class="btn" data-tri-go="all">Tout revoir depuis le début</button>`],
    all: [`Toute ta liste${c} est passée en revue ✓`, `<button class="btn" data-tri-go="restart">Recommencer du début</button>`],
    add: [`Plus de jeu à proposer${c}.`, TR.skipped ? "" : `<button class="btn" data-tri-go="skipped">Revoir aussi les jeux écartés</button>`],
  }[TR.mode];
  $("#tri-stage").innerHTML = `<div class="tri-done"><p>${msg[0]}</p>${msg[1]}
    <button class="btn primary" data-tri-go="close">Retour à la liste</button></div>`;
}

/* ------------------------------------------------------------------ décisions */
async function triAct(act) {
  if (TR.busy) return;
  const f = TR.queue[TR.i];
  if (!f && act !== "undo") return;
  TR.busy = true;
  try {
    if (act === "undo") return await triUndo();
    const fam = S.families.get(f), step = { f, edits: [], seen: false };
    if (act === "skip") {
      if (TR.mode === "all") step.seen = true;   // « Garder » : priorité inchangée, jeu revu
    } else if (TR.mode === "add") {
      // « Pas pour moi » : toutes les éditions écartées, comme « Pas pour l'instant » sur le PC
      if (act === "no") for (const g of fam) step.edits.push([g, await putEdit(g, { skipped: 1 })]);
      else {
        const g = triLead(fam);
        for (const x of fam) if (x !== g && S.edits.get(x.k)?.skipped) step.edits.push([x, await putEdit(x, { skipped: null })]);
        step.edits.push([g, await putEdit(g, { ...wantAgain(g), priority: +act, skipped: null })]);
      }
    } else {
      const changes = act === "no" ? { removed: 1, skipped: 1 } : { priority: +act };
      for (const g of wantedIn(fam)) step.edits.push([g, await putEdit(g, changes)]);
      step.seen = TR.mode === "all";
    }
    if (step.seen) await saveSettings({ tri_seen: [...(S.settings.tri_seen || []), f] });
    if (step.edits.length) TR.changed = true;
    TR.undo.push(step);
    if (navigator.vibrate) navigator.vibrate(act === "no" ? [30, 40, 30] : 18);
    TR.i++;
    renderTri();
  } finally { TR.busy = false; }
}
async function triUndo() {
  const step = TR.undo.pop();
  if (!step) return;
  for (const [g, before] of step.edits.reverse()) await restoreEdit(g, before);
  if (step.seen) await saveSettings({ tri_seen: (S.settings.tri_seen || []).filter((x) => x !== step.f) });
  if (TR.queue[TR.i - 1] === step.f) TR.i--; else TR.queue.splice(TR.i, 0, step.f);
  TR.changed = true;
  renderTri();
}

/* ------------------------------------------------------------------ glisser la carte */
// À droite : Envie (ou ajouter en envie), à gauche : je n'en veux plus, vers le haut : Indispensable.
// Toucher la jaquette sans glisser : la vidéo du jeu
const SWIPE = 90, TAP = 10;
function bindSwipe(card, g) {
  let x0 = null, y0 = 0, dx = 0, dy = 0, onCover = false;
  const stamp = $("#tri-stamp"), names = { 2: "Envie", 1: "Indispensable", no: TR.mode === "add" ? "Non" : "Retiré" };
  const which = () => dy < -SWIPE && Math.abs(dy) > Math.abs(dx) ? "1" : dx > SWIPE ? "2" : dx < -SWIPE ? "no" : null;
  card.addEventListener("pointerdown", (e) => {
    x0 = e.clientX; y0 = e.clientY; dx = dy = 0; onCover = !!e.target.closest("[data-video]");
    card.setPointerCapture(e.pointerId); card.style.transition = "none";
  });
  card.addEventListener("pointermove", (e) => {
    if (x0 == null) return;
    dx = e.clientX - x0; dy = e.clientY - y0;
    if (Math.abs(dx) > TAP || Math.abs(dy) > TAP) onCover = false;
    dy = Math.min(0, dy);
    card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 18}deg)`;
    const a = which();
    stamp.textContent = a ? names[a] : "";
    stamp.className = "tri-stamp" + (a ? ` on s-${a}` : "");
  });
  const end = () => {
    if (x0 == null) return;
    x0 = null;
    const a = which();
    card.style.transition = "";
    if (!a) {
      card.style.transform = ""; stamp.className = "tri-stamp";
      if (onCover) openVideo(g);
      return;
    }
    card.style.transform = a === "1" ? "translate(0, -120vh)" : `translate(${Math.sign(dx) * 130}vw, ${dy}px) rotate(${dx / 10}deg)`;
    setTimeout(() => triAct(a), 160);
  };
  card.addEventListener("pointerup", end);
  card.addEventListener("pointercancel", () => { x0 = null; card.style.transform = ""; stamp.className = "tri-stamp"; });
}

/* ------------------------------------------------------------------ liens */
$("#tri").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-tri], [data-tri-go]");
  if (!b) return;
  if (b.dataset.tri) return triAct(b.dataset.tri);
  const go = b.dataset.triGo;
  if (go === "close") return closeTri();
  if (go === "all") TR.mode = "all";
  if (go === "restart") await saveSettings({ tri_seen: [] });
  if (go === "skipped") TR.skipped = true;
  loadTri();
});
$("#tri-mode").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (!b || b.dataset.v === TR.mode) return;
  TR.mode = b.dataset.v;
  loadTri();
});
$("#tri-console").addEventListener("change", (e) => { TR.c = e.target.value; loadTri(); });
$("#tri-skipped").addEventListener("click", () => { TR.skipped = !TR.skipped; loadTri(); });
$("#tri-close").addEventListener("click", () => closeTri());
$("#tri-restart").addEventListener("click", async () => {
  await saveSettings({ tri_seen: [] });
  loadTri();
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-tri-open]");
  if (b) openTri(b.dataset.triOpen || undefined);
});
window.addEventListener("popstate", () => closeTri(true));
