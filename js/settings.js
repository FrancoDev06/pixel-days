"use strict";
// Onglet Réglages : import du pack, budget, écran allumé, export des achats vers le PC

async function renderSettings() {
  const p = S.pack;
  $("#pack-info").innerHTML = p
    ? `Pack du ${new Date(p.created * 1000).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })} : <b>${fmt(p.games.length)}</b> jeux,
       ${p.platforms.length} consoles, <b>${fmt(await DB.count("covers"))}</b> jaquettes.`
    : "Aucun pack importé.";
  $("#set-budget").value = S.settings.budget ?? "";
  $("#set-wake").checked = !!S.settings.wake;
  const n = S.edits.size, bought = purchases().length, offers = S.offers.filter((o) => !o.fromPack).length;
  $("#sync-info").textContent = n || offers ? `${n} jeu${n > 1 ? "x" : ""} modifié${n > 1 ? "s" : ""} (dont ${bought} achat${bought > 1 ? "s" : ""}), ${offers} offre${offers > 1 ? "s" : ""} à renvoyer au PC.`
    : "Rien à renvoyer pour l'instant.";
  if (navigator.storage?.estimate) {
    const { usage, quota } = await navigator.storage.estimate();
    $("#storage").textContent = `Stockage utilisé : ${(usage / 1e6).toFixed(0)} Mo sur ${(quota / 1e9).toFixed(1)} Go disponibles`;
  }
}

$("#pack-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const box = $("#pack-progress");
  box.hidden = false;
  try {
    const r = await importPack(file, (pct, msg) => { $("#pack-bar").style.width = pct * 100 + "%"; $("#pack-msg").textContent = msg; });
    toast(`Pack importé : ${fmt(r.games)} jeux${r.covers ? `, ${fmt(r.covers)} jaquettes` : ""}`);
    box.hidden = true;
    refreshAll();
  } catch (err) {
    $("#pack-msg").textContent = "Échec : " + err.message;
    toast(err.message, { error: true });
  }
});

$("#set-budget").addEventListener("change", async (e) => {
  await saveSettings({ budget: num(e.target.value) });
  renderBudget();
});

/* ------------------------------------------------------------------ écran toujours allumé */
let wakeLock = null;
async function applyWake() {
  try {
    if (S.settings.wake && document.visibilityState === "visible" && "wakeLock" in navigator) {
      if (!wakeLock || wakeLock.released) wakeLock = await navigator.wakeLock.request("screen");
    } else if (wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) {}
}
$("#set-wake").addEventListener("change", async (e) => {
  await saveSettings({ wake: e.target.checked });
  applyWake();
});
document.addEventListener("visibilitychange", applyWake);

/* ------------------------------------------------------------------ export */
$("#export").addEventListener("click", () => {
  const payload = exportPayload();
  const d = new Date().toISOString().slice(0, 10);
  download(`pixeldays-achats-${d}.json`, JSON.stringify(payload, null, 1));
  saveSettings({ exported_at: Date.now() / 1000 });
  toast(`${payload.items.length} jeu(x) et ${payload.offers.length} offre(s) exportés`);
});
$("#clear-edits").addEventListener("click", async (e) => {
  if (!confirmTap(e.currentTarget, "Appuie à nouveau : tes modifications seront effacées du téléphone")) return;
  await Promise.all([DB.clear("edits"), DB.clear("offers")]);
  S.edits.clear();
  S.offers = S.offers.filter((o) => o.fromPack);
  toast("Modifications effacées : réimporte un pack à jour depuis MobyVault");
  refreshAll();
});
