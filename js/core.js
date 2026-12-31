"use strict";
// Utilitaires partagés et état global

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => (n ?? 0).toLocaleString("fr-FR");
const euro = (v) => v == null ? "—" : (Math.round(v * 100) / 100).toLocaleString("fr-FR", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }) + " €";
const num = (v) => {   // « 12,50 € » -> 12.5 ; vide -> null
  const s = String(v ?? "").replace(/[€\s]/g, "").replace(",", ".");
  return s && !isNaN(+s) ? Math.round(+s * 100) / 100 : null;
};

const REGION = { JP: "JAP", EU: "EU", US: "US" };
// boxed : jeu et boîte, sans notice ; cartmod : reproduction, pas un original
const COND = { loose: "Loose", boxed: "Boxed", complet: "Complet", cartmod: "Cartmod" };
const PRIO = { 1: "Indispensable", 2: "Envie", 3: "Bonus" };
const EVENT = "Pixel Days 2027";
const APP_VERSION = "31 décembre 2026 (synchro automatique)";   // affichée dans Réglages, à changer à chaque publication

// S.pack : contenu importé depuis MobyVault ; S.edits : ce que j'ai modifié sur le téléphone (gardé entre deux imports) ;
// S.gone : choix annulés et offres supprimées (clé → heure), pour les annuler aussi sur l'autre appareil
const S = { pack: null, games: [], byKey: new Map(), edits: new Map(), gone: new Map(), offers: [], codes: new Map(), settings: {}, view: "list" };
const keyOf = (p, g) => `${p}/${g}`;

let toastTimer;
function toast(msg, opts = {}) {
  const t = $("#toast");
  $("#toast-msg").textContent = msg;
  t.className = "toast" + (opts.error ? " error" : "");
  const undo = $("#toast-undo");
  undo.hidden = !opts.undo;
  undo.textContent = opts.label || "Annuler";
  undo.onclick = () => { t.hidden = true; opts.undo(); };
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), opts.duration || (opts.undo ? 6000 : 3500));
}

// Confirmation sans boîte de dialogue : un second appui dans les 3 s confirme
function confirmTap(btn, msg) {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = "1";
  btn.classList.add("danger");
  toast(msg || "Appuie à nouveau pour confirmer");
  setTimeout(() => { delete btn.dataset.armed; btn.classList.remove("danger"); }, 3000);
  return false;
}

function download(name, text, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
