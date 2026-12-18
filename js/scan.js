"use strict";
// Scanner : code-barres lu par l'appareil photo (BarcodeDetector de Chrome Android, hors ligne).
// Code connu : la fiche du jeu s'ouvre. Code inconnu : je choisis le jeu, l'appli s'en souvient (et le PC aussi après l'export).

const SC = { stream: null, detector: null, timer: null, last: null };

async function startScan() {
  const msg = $("#scan-msg");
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
    msg.textContent = "Vise le code-barres de la boîte.";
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
// Fiche ou mode vendeur ouvert par-dessus : la caméra reste prête mais ne lit plus (pas de fiche sur la fiche, batterie)
const scanPaused = () => !$("#sheet").hidden || !$("#seller").hidden;
async function loop() {
  if (!SC.stream) return;
  if (scanPaused()) { SC.timer = setTimeout(loop, 400); return; }
  try {
    const codes = await SC.detector.detect($("#scan-video"));
    if (codes.length && codes[0].rawValue !== SC.last) {
      SC.last = codes[0].rawValue;
      if (navigator.vibrate) navigator.vibrate(60);
      onCode(SC.last);
    }
  } catch (e) {}
  SC.timer = setTimeout(loop, 250);
}

function onCode(code) {
  code = String(code).trim();
  if (!code) return;
  const pg = S.codes.get(code);
  const g = pg && S.byKey.get(keyOf(pg[0], pg[1]));
  const res = $("#scan-result");
  if (g) {
    res.innerHTML = `<p class="muted">Code ${esc(code)} :</p>${rowHtml(g)}`;
    watchCovers(res);
    openSheet(g);
    return;
  }
  S.lastCode = code;
  res.innerHTML = `<div class="card"><p>Code <b>${esc(code)}</b> inconnu.</p>
    <p class="muted small">Cherche le jeu : l'appli associera ce code au jeu que tu touches.</p>
    <button class="btn primary block" data-act="assoc-start">⌕ Choisir le jeu</button></div>`;
}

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

$("#scan-result").addEventListener("click", (e) => {
  if (e.target.closest("[data-act='assoc-start']")) return startAssoc(S.lastCode);
  const b = e.target.closest("[data-k]");
  if (b) openSheet(S.byKey.get(b.dataset.k));
});
$("#scan-go").addEventListener("click", () => { SC.last = $("#scan-manual").value.trim(); onCode(SC.last); });
$("#scan-manual").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#scan-go").click(); });
$("#assoc-cancel").addEventListener("click", () => { S.assoc = null; $("#assoc").hidden = true; });
