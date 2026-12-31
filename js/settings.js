"use strict";
// Onglet Réglages : import du pack, budget, écran allumé, export des achats vers le PC

async function renderSettings() {
  const p = S.pack;
  $("#app-version").textContent = `Version du ${APP_VERSION}`;
  $("#wifi-addr").value = S.settings.wifi_addr || "";
  $("#wifi-key").value = S.settings.wifi_key || "";
  renderSyncState();
  $("#wifi-covers").checked = !(await DB.count("covers"));
  $("#pack-info").innerHTML = p
    ? `Pack du ${new Date(p.created * 1000).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })} : <b>${fmt(p.games.length)}</b> jeux,
       ${p.platforms.length} consoles, <b>${fmt(await DB.count("covers"))}</b> jaquettes.`
    : "Aucun pack importé.";
  $("#set-budget").value = S.settings.budget ?? "";
  $("#set-wake").checked = !!S.settings.wake;
  const n = S.edits.size, bought = purchases().length, offers = S.offers.filter((o) => !o.fromPack).length;
  const un = unsavedCount(), at = S.settings.exported_at;
  $("#sync-info").innerHTML = (n || offers ? `${n} jeu${n > 1 ? "x" : ""} modifié${n > 1 ? "s" : ""} (dont ${bought} achat${bought > 1 ? "s" : ""}), ${offers} offre${offers > 1 ? "s" : ""} à renvoyer au PC.`
    : "Rien à renvoyer pour l'instant.")
    + (at ? `<br>Dernier export : ${new Date(at * 1000).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" })}.` : "")
    + (un ? `<br><b class="near">${un} changement${un > 1 ? "s" : ""} pas encore exporté${un > 1 ? "s" : ""}</b> : exporte de temps en temps pendant le salon, un téléphone perdu ne perd alors rien.` : "");
  if (navigator.storage?.estimate) {
    const { usage, quota } = await navigator.storage.estimate();
    const kept = await navigator.storage.persisted?.();
    $("#storage").textContent = `Stockage utilisé : ${(usage / 1e6).toFixed(0)} Mo sur ${(quota / 1e9).toFixed(1)} Go disponibles`
      + (kept === false ? " · stockage non protégé : Android peut l'effacer s'il manque de place (installe l'appli sur l'écran d'accueil)" : "");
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

/* ------------------------------------------------------------------ synchro Wi-Fi */
$("#wifi-sync").addEventListener("click", async (e) => {
  const btn = e.currentTarget, box = $("#wifi-progress");
  const addr = $("#wifi-addr").value.trim(), key = $("#wifi-key").value.trim().toUpperCase();
  saveSettings({ wifi_addr: addr, wifi_key: key });   // sans attendre : la demande « réseau local » de Chrome suit l'appui
  btn.disabled = true;
  box.hidden = false;
  $("#wifi-bar").style.width = "0%";
  try {
    const r = await exclusive(() => wifiSync(addr, key, $("#wifi-covers").checked,
      (pct, msg) => { $("#wifi-bar").style.width = pct * 100 + "%"; $("#wifi-msg").textContent = msg; }));
    toast(`Synchro faite : ${fmt(r.sent)} choix envoyé(s), ${fmt(r.got)} reçu(s), pack de ${fmt(r.games)} jeux reçu${r.covers ? ` avec ${fmt(r.covers)} jaquettes` : ""}`);
    box.hidden = true;
  } catch (err) {
    $("#wifi-msg").textContent = "Échec : " + err.message;
    toast(err.message, { error: true });
  } finally {
    btn.disabled = false;
    refreshAll();
  }
});

/* ------------------------------------------------------------------ mise à jour de l'appli */
// Tous les fichiers de l'appli repris sur le serveur, puis la page rechargée. Seul le cache des fichiers change :
// les données (IndexedDB) ne sont pas touchées. Un seul échec : rien n'est remplacé.
async function updateApp() {
  for (const name of await caches.keys()) {
    const cache = await caches.open(name);
    const urls = (await cache.keys()).map((r) => r.url).filter((u) => u.startsWith(location.origin));
    const got = await Promise.all(urls.map(async (u) => {
      const res = await fetch(u, { cache: "reload" });
      if (!res.ok) throw new Error(`erreur ${res.status}`);
      return [u, res];
    }));
    for (const [u, res] of got) await cache.put(u, res);
  }
}
$("#app-update").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try { await updateApp(); location.reload(); } catch (err) {
    btn.disabled = false;
    toast("Mise à jour impossible : vérifie le réseau", { error: true });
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
// Partage Android (Drive, mail, Quick Share…) : Chrome refuse les .json, le même contenu part alors en .txt
// (MobyVault accepte les deux). Sans partage possible : téléchargement dans le dossier Téléchargements.
function shareableFile(name, text) {
  if (!navigator.canShare) return null;
  for (const [ext, type] of [["json", "application/json"], ["txt", "text/plain"]]) {
    const f = new File([text], `${name}.${ext}`, { type });
    if (navigator.canShare({ files: [f] })) return f;
  }
  return null;
}
$("#export").addEventListener("click", () => exportPurchases());
async function exportPurchases() {
  const payload = exportPayload();
  const name = `pixeldays-achats-${new Date().toISOString().slice(0, 10)}`, text = JSON.stringify(payload, null, 1);
  const file = shareableFile(name, text);
  if (file) {
    try { await navigator.share({ files: [file], title: "Achats Pixel Days" }); }
    catch (e) {
      if (e.name === "AbortError") return toast("Export annulé : rien n'a été envoyé", { error: true });
      download(name + ".json", text);
    }
  } else download(name + ".json", text);
  await saveSettings({ exported_at: Date.now() / 1000 });
  toast(`${payload.items.length} jeu(x) et ${payload.offers.length} offre(s) exportés`);
  refreshAll();
}

/* ------------------------------------------------------------------ rappel d'export */
// Achats ou offres pas sauvegardés depuis 2 h ou plus : rappel avec un bouton « Exporter » (au plus toutes les 30 min,
// jamais par-dessus un message en cours, qui peut porter un « Annuler »)
let remindedAt = 0;
function remindExport() {
  const h = exportDue();
  if (!h || Date.now() - remindedAt < 30 * 60000 || !$("#toast").hidden || document.visibilityState !== "visible") return;
  remindedAt = Date.now();
  const n = salonUnsaved().length;
  toast(`⚠ ${n} achat${n > 1 ? "s" : ""} ou offre${n > 1 ? "s" : ""} pas sauvegardé${n > 1 ? "s" : ""} depuis ${h} h`, { undo: exportPurchases, label: "Exporter", duration: 12000 });
}
$("#clear-edits").addEventListener("click", async (e) => {
  if (!confirmTap(e.currentTarget, "Appuie à nouveau : tes modifications seront effacées de cet appareil")) return;
  await exclusive(async () => {
    await Promise.all([DB.clear("edits"), DB.clear("offers")]);
    S.edits.clear();
    S.gone.clear();
    S.offers = S.offers.filter((o) => o.fromPack);
    await saveSettings({ share: {} });   // la prochaine synchro reprend toute la version commune
  });
  toast("Modifications effacées ici : la synchro reprend la version commune du PC");
  refreshAll();
});
