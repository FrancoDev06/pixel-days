"use strict";
// Mêmes choix sur le PC et le téléphone : chaque copie de l'appli échange les siens avec MobyVault, qui garde la
// version commune (pixeldays/share.py). Le choix le plus récent gagne, jeu par jeu.

const SHARED_SETTINGS = ["budget", "tri_seen"];
const PACK_MAX_AGE = 12 * 3600;   // prix et liste MobyVault repris seuls au-delà
const offerKey = (o) => `o:${o.p}/${o.g}/${o.at}`;

// Ce qui a changé ici depuis le dernier échange (since : 0 pour tout envoyer) : [{ k, at, v (null : annulé), item }]
function shareRecords(since = 0) {
  const out = [], add = (r) => { if (!since || r.at > since) out.push(r); };
  for (const [k, e] of S.edits) add({ k, at: e.changed_at || 0, v: e, item: exportItem(e) });
  for (const [k, at] of S.gone) add({ k, at, v: null });
  for (const { id, fromPack, ...o } of S.offers) if (!fromPack) add({ k: offerKey(o), at: o.at, v: o });
  if (!since) for (const [c, pg] of S.codes) if (!(S.pack?.barcodes || {})[c]) add({ k: `c:${c}`, at: 0, v: pg });
  for (const s of SHARED_SETTINGS) if (S.settings[s] != null || S.settings.at?.[s]) add({ k: `s:${s}`, at: S.settings.at?.[s] || 0, v: S.settings[s] ?? null });
  return out;
}

// Range ici les choix reçus, sauf ceux qui sont plus anciens que les miens ; renvoie le nombre de changements
async function applyRecords(records) {
  let n = 0;
  const puts = [];
  for (const { k, at, v } of records) {
    if (k.startsWith("c:")) {
      if (!v || S.codes.has(k.slice(2))) continue;
      S.codes.set(k.slice(2), v);
      await DB.put("codes", v, k.slice(2));
    } else if (k.startsWith("s:")) {
      const s = k.slice(2);
      if (!SHARED_SETTINGS.includes(s) || at < (S.settings.at?.[s] || 0) || (at === (S.settings.at?.[s] || 0) && S.settings[s] != null)) continue;
      if (JSON.stringify(S.settings[s] ?? null) === JSON.stringify(v)) continue;
      S.settings[s] = v;
      S.settings.at = { ...S.settings.at, [s]: at };
    } else if (k.startsWith("o:")) {
      const mine = S.offers.find((o) => offerKey(o) === k);
      if (v ? (mine && !mine.fromPack) || S.gone.has(k) : S.gone.has(k)) continue;
      S.offers = S.offers.filter((o) => o !== mine);
      if (v) {
        const o = { ...v };
        S.offers.push(o);
        o.id = await DB.tx("offers", "readwrite", (s) => s.add({ ...v }));
      } else {
        S.gone.set(k, at);
        puts.push([k, { gone: 1, changed_at: at }]);
        if (mine?.id != null) await DB.del("offers", mine.id);
      }
    } else {
      if (at <= stampOf(k)) continue;
      if (v) { S.edits.set(k, v); S.gone.delete(k); } else { S.edits.delete(k); S.gone.set(k, at); }
      puts.push([k, v || { gone: 1, changed_at: at }]);
    }
    n++;
  }
  if (puts.length) await DB.putMany("edits", puts);
  return n;
}

// Un échange avec MobyVault. Renvoie { sent, got } : choix pris par le PC, choix reçus ici
async function shareSync(base, key) {
  let sent = 0;
  for (let turn = 0; ; turn++) {
    const link = S.settings.share || {}, started = Date.now() / 1000;
    let res;
    try {
      res = await (await wifiFetch(base, key, "/pixeldays/share", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ app: "pixel-days", id: link.id, rev: link.rev || 0, records: shareRecords(link.pushed || 0) }) })).json();
    } catch (e) {
      throw e.message === "introuvable" ? new Error("MobyVault doit être mis à jour : ferme-le puis relance-le") : e;
    }
    sent += res.received;
    // Version commune inconnue ici alors que je n'ai envoyé que mes derniers choix : tout renvoyer
    if (link.pushed && link.id !== res.id && turn === 0) { S.settings.share = {}; continue; }
    const got = await applyRecords(res.records);
    // Code-barres appris pendant l'échange (share.pushed remis à 0) : il partira au prochain
    const again = link.pushed && !S.settings.share?.pushed;
    await saveSettings({ share: { id: res.id, rev: res.rev, pushed: again ? 0 : started }, exported_at: started, synced_at: started, sync_error: null });
    return { sent, got };
  }
}

/* ------------------------------------------------------------------ automatique */
// Prête après une première synchro réussie à la main (accord de Chrome) ; ensuite à l'ouverture, au retour dans l'appli,
// quelques secondes après un choix, et chaque minute. PC éteint ou autre réseau : elle réessaie sans rien dire.
let syncBusy = null, syncTimer, syncRefresh = false;
// Rien n'est redessiné pendant une saisie, ni sous une fiche ouverte
const syncCalm = () => !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")
  && ["#sheet", "#tool", "#seller"].every((s) => $(s).hidden);

// Une seule synchro à la fois, automatique ou non
async function exclusive(fn) {
  while (syncBusy) await syncBusy.catch(() => {});
  try { return await (syncBusy = fn()); } finally { syncBusy = null; }
}

async function autoSync() {
  if (syncRefresh && syncCalm()) { syncRefresh = false; refreshAll(); }
  if (!S.settings.synced_at || !S.settings.wifi_addr || syncBusy || document.visibilityState !== "visible") return;
  try {
    await exclusive(async () => {
      const base = wifiBase(S.settings.wifi_addr), key = S.settings.wifi_key;
      if ((await shareSync(base, key)).got) syncRefresh = true;
      if (Date.now() / 1000 - (S.pack?.created || 0) > PACK_MAX_AGE && syncCalm() && $("#tri").hidden) {
        const blob = await fetchPack(base, key, false, () => {});
        if (syncCalm() && $("#tri").hidden) { await importPack(blob, () => {}); syncRefresh = true; }
      }
    });
  } catch (e) { S.settings.sync_error = e.message; }
  if (syncRefresh && syncCalm()) { syncRefresh = false; refreshAll(); }
  else renderSyncState();
}
function syncSoon() {
  if (!S.settings.synced_at) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(autoSync, 3000);
}
function startAutoSync() {
  autoSync();
  setInterval(autoSync, 60000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") autoSync(); });
}

function renderSyncState() {
  const at = S.settings.synced_at, el = $("#sync-state");
  el.textContent = !at ? "Après une première synchro ici, elle se fait toute seule."
    : `Synchro automatique · dernière : ${new Date(at * 1000).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" })}`
      + (S.settings.sync_error ? ` · en attente du PC (${S.settings.sync_error})` : "");
}
