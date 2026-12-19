"use strict";
// Scanner : code-barres lu par l'appareil photo (BarcodeDetector de Chrome Android, hors ligne).
// Un par un : le code connu ouvre la fiche du jeu. En rafale : les boîtes d'un stand s'empilent sous la caméra,
// chacune avec sa couleur (recherché, déjà à moi, pas recherché), sans rien ouvrir ; je touche ensuite celles qui m'intéressent.
// Code inconnu : je choisis le jeu, l'appli s'en souvient (et le PC aussi après l'export).

const SC = { stream: null, detector: null, timer: null, last: null, lastAt: 0, batch: [], flashTimer: null };
const burst = () => S.settings.scanMode === "burst";

async function startScan() {
  const msg = $("#scan-msg");
  renderScanMode();
  if (!("BarcodeDetector" in window)) {
    msg.textContent = "Ce navigateur ne sait pas lire les codes-barres : tape le code à la main.";
    return;
  }
  try {
    SC.detector ||= new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf"] });
    SC.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
    const v = $("#scan-video");
    v.srcObject = SC.stream;
    await v.play();
    scanHint();
    loop();
  } catch (e) {
    msg.textContent = `Appareil photo indisponible (${e.message}). Tape le code à la main.`;
  }
}
function stopScan() {
  clearTimeout(SC.timer);
  SC.stream?.getTracks().forEach((t) => t.stop());
  SC.stream = null;
}
const scanHint = () => ($("#scan-msg").textContent = burst()
  ? "Passe les boîtes une à une devant la caméra : elles s'ajoutent en dessous."
  : "Vise le code-barres de la boîte.");
// Fiche ou mode vendeur ouvert par-dessus : la caméra reste prête mais ne lit plus (pas de fiche sur la fiche, batterie)
const scanPaused = () => !$("#sheet").hidden || !$("#seller").hidden;
async function loop() {
  if (!SC.stream) return;
  if (scanPaused()) { SC.timer = setTimeout(loop, 400); return; }
  try {
    const codes = await SC.detector.detect($("#scan-video"));
    // Le même code n'est relu qu'après 4 s sans lui (la boîte reste souvent devant la caméra)
    const code = codes[0]?.rawValue;
    if (code && (code !== SC.last || Date.now() - SC.lastAt > 4000)) {
      const again = code === SC.last;
      SC.last = code;
      if (!again || !burst()) onCode(code);
    }
    if (code) SC.lastAt = Date.now();
  } catch (e) {}
  SC.timer = setTimeout(loop, 250);
}

const gameOfCode = (code) => { const pg = S.codes.get(code); return pg ? S.byKey.get(keyOf(pg[0], pg[1])) || null : null; };
// Vibrations différentes pour savoir sans regarder : recherché = deux longues, déjà à moi = une longue, sinon courte
const BUZZ = { want: [90, 70, 90], today: [220], own: [220], no: [35], unknown: [30, 50, 30, 50, 30] };
const ST_TEXT = { want: "Recherché !", today: "Déjà acheté au salon", own: "Déjà dans ta collection", no: "Pas recherché", unknown: "Code inconnu" };

function onCode(code) {
  code = String(code).trim();
  if (!code) return;
  const g = gameOfCode(code), st = g ? statusOf(g) : { k: "unknown" };
  if (navigator.vibrate) navigator.vibrate(BUZZ[st.k]);
  flash(st, g);
  if (burst()) {
    SC.batch = [{ code, at: Date.now() }, ...SC.batch.filter((x) => x.code !== code)];
    $("#scan-result").innerHTML = "";
    renderBatch();
    return;
  }
  const res = $("#scan-result");
  if (g) {
    res.innerHTML = `<p class="muted">Code ${esc(code)} :</p>${statusPill(st)}${rowHtml(g)}`;
    watchCovers(res);
    openSheet(g);
    return;
  }
  S.lastCode = code;
  res.innerHTML = `<div class="card"><p>Code <b>${esc(code)}</b> inconnu.</p>
    <p class="muted small">Cherche le jeu : l'appli associera ce code au jeu que tu touches.</p>
    <button class="btn primary block" data-act="assoc-start" data-code="${esc(code)}">⌕ Choisir le jeu</button>
    <a class="btn block web-code" href="https://www.google.com/search?q=${encodeURIComponent(code)}" target="_blank" rel="noopener">🌐 Chercher ce code sur le web</a>
    ${navigator.onLine ? "" : `<p class="muted small">Pas de réseau pour l'instant : la recherche web s'ouvrira quand il reviendra.</p>`}</div>`;
}

// Bandeau sur l'image de la caméra : la réponse en grand, lisible d'un coup d'œil
// En rafale, un jeu recherché : « Je l'achète » et « Offre » directement sur le bandeau, sans passer par la liste
function flash(st, g) {
  const el = $("#scan-flash");
  const acts = burst() && st.k === "want" ? quickActsHtml((st.wanted || g).k, true) : "";
  el.className = "scan-flash st-" + st.k;
  el.innerHTML = `<b>${ST_TEXT[st.k]}</b>${g ? `<span>${esc(g.t)}</span>` : ""}${acts}`;
  el.hidden = false;
  clearTimeout(SC.flashTimer);
  SC.flashTimer = setTimeout(() => (el.hidden = true), acts ? 5000 : 1800);
}
const quickActsHtml = (k, big) => `<span class="q-acts${big ? " big" : ""}">
  <button class="btn ok" data-act="quick-buy" data-k="${k}">✓${big ? " Je l'achète" : ""}</button>
  <button class="btn" data-act="quick-offer" data-k="${k}">€${big ? " Offre" : ""}</button></span>`;
$("#scan-flash").addEventListener("click", (e) => {
  const a = e.target.closest("[data-act]");
  if (!a) return;
  $("#scan-flash").hidden = true;
  openSheet(S.byKey.get(a.dataset.k), { open: a.dataset.act === "quick-buy" ? "buy" : "offer" });
});

function statusPill(st) {
  const extra = st.k === "own" && st.wanted ? ` · ${REGION[wantRegion(st.wanted, wishOf(st.wanted))] || ""} recherché` : "";
  return `<span class="st-pill st-${st.k} ${st.prio ? "p" + st.prio : ""}">${st.k === "want" ? "♥ " : st.k === "no" ? "" : "✓ "}${esc(st.label || ST_TEXT[st.k])}${extra}</span>`;
}

function renderBatch() {
  const box = $("#scan-batch");
  box.hidden = !burst() || !SC.batch.length;
  if (box.hidden) return;
  const n = { want: 0, own: 0, no: 0, unknown: 0 };
  const html = SC.batch.map(({ code }) => {
    const g = gameOfCode(code);
    if (!g) {
      n.unknown++;
      return `<div class="b-item st-unknown"><span class="g-main"><span class="b-code">▮▯ ${esc(code)}</span><span class="muted small">Code inconnu : à quel jeu est-il ?</span></span>
        <button class="btn" data-act="assoc-start" data-code="${esc(code)}">Choisir le jeu</button></div>`;
    }
    const st = statusOf(g), w = wishOf(st.wanted || g), best = offersOf(g)[0], ref = refPrice(g, w);
    n[st.k === "today" ? "own" : st.k]++;
    const price = st.k === "want" ? (w?.price_max != null ? `<span class="max"><span class="lbl">max</span>${euro(w.price_max)}</span>` : ref ? `<span class="ref">${euro(ref.v)}</span>` : "")
      : best ? `<span class="ref">${euro(best.price)}</span>` : "";
    const k = (st.wanted || g).k;
    return `<div class="b-item st-${st.k}" data-k="${k}" role="button" tabindex="0">${coverHtml(g)}
      <span class="g-main"><span class="g-title">${esc(g.t)}</span><span class="g-meta"><span class="con">${esc(consoleName(g))}</span></span>${statusPill(st)}</span>
      <span class="g-prices">${price}${st.k === "want" ? quickActsHtml(k) : ""}</span></div>`;
  }).join("");
  $("#batch-list").innerHTML = html;
  $("#batch-sum").innerHTML = [n.want && `<b class="good">${n.want} recherché${n.want > 1 ? "s" : ""}</b>`,
    n.own && `${n.own} déjà à toi`, n.no && `${n.no} pas recherché${n.no > 1 ? "s" : ""}`, n.unknown && `${n.unknown} inconnu${n.unknown > 1 ? "s" : ""}`]
    .filter(Boolean).join(" · ");
  $("#batch-lot").hidden = lotCandidates().length < 2;
  watchCovers($("#batch-list"));
}

function renderScanMode() {
  $$("#scan-mode button").forEach((b) => b.classList.toggle("active", b.dataset.v === (burst() ? "burst" : "one")));
  renderBatch();
}
$("#scan-mode").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-v]");
  if (!b) return;
  await saveSettings({ scanMode: b.dataset.v });
  $("#scan-result").innerHTML = "";
  renderScanMode();
  if (SC.stream) scanHint();
});
$("#batch-clear").addEventListener("click", () => { SC.batch = []; SC.last = null; renderBatch(); });
// Lot : les boîtes de la rafale pas encore à moi (recherchées d'abord, cochées d'office)
function lotCandidates() {
  return SC.batch.map(({ code }) => gameOfCode(code)).filter(Boolean).map((g) => ({ g: statusOf(g).wanted || g, st: statusOf(g) }))
    .filter(({ g, st }, i, all) => (st.k === "want" || st.k === "no") && all.findIndex((x) => x.g === g) === i)
    .map(({ g, st }) => ({ g, on: st.k === "want" }));
}
$("#batch-lot").addEventListener("click", () => openLot(lotCandidates()));

// Mode association : le prochain jeu touché dans la liste reçoit le code
function startAssoc(code) {
  S.assoc = code;
  $("#assoc-code").textContent = code;
  $("#assoc").hidden = false;
  show("list");
  $("#q").focus();
}
async function associate(g) {
  const code = S.assoc;
  S.assoc = null;
  $("#assoc").hidden = true;
  await learnCode(code, g);
  S.lastCode = null;
  toast(`Code ${code} associé à ${g.t}`);
  openSheet(g);
}

for (const id of ["#scan-result", "#batch-list"]) {
  $(id).addEventListener("click", (e) => {
    const a = e.target.closest("[data-act='assoc-start']");
    if (a) return startAssoc(a.dataset.code);
    const q = e.target.closest("[data-act^='quick-']");
    if (q) return openSheet(S.byKey.get(q.dataset.k), { open: q.dataset.act === "quick-buy" ? "buy" : "offer" });
    const b = e.target.closest("[data-k]");
    if (b) openSheet(S.byKey.get(b.dataset.k));
  });
}
$("#scan-go").addEventListener("click", () => { SC.last = $("#scan-manual").value.trim(); onCode(SC.last); $("#scan-manual").value = ""; });
$("#scan-manual").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#scan-go").click(); });
$("#assoc-cancel").addEventListener("click", () => { S.assoc = null; $("#assoc").hidden = true; });
