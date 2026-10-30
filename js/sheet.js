"use strict";
// Fiche jeu : priorité, ce que je veux, prix, offres repérées, achat, mode vendeur

let SH = null;   // { g, buying }

function openSheet(g, opts = {}) {
  SH = { g, buying: !!opts.buying };
  renderSheet();
  $("#sheet").hidden = false;
  $(".sheet-panel").scrollTop = 0;
  history.pushState({ sheet: true }, "");
}
function closeSheet(fromHistory) {
  if ($("#sheet").hidden) return;
  $("#sheet").hidden = true;
  SH = null;
  if (!fromHistory && history.state?.sheet) history.back();
}

const segHtml = (field, opts, cur) => `<div class="seg full" data-field="${field}">${Object.entries(opts).map(([v, l]) =>
  `<button class="${String(v) === String(cur) ? "active" : ""}" data-v="${v}">${l}</button>`).join("")}</div>`;

function priceTable(g, w) {
  const regs = Object.keys(REGION).filter((r) => g.e?.[r] || g.pc?.[r]);
  if (!regs.length) return `<p class="muted small">Aucun prix eBay ni PriceCharting pour ce jeu.</p>`;
  const cur = (r, c) => w && wantRegion(g, w) === r && wantCond(w) === c ? "cur" : "";
  const cell = (r, c) => {
    const e = g.e?.[r]?.[c], pc = g.pc?.[r]?.[c];
    return `<span class="${cur(r, c)}">${e ? `${e[2] ? "~" : ""}${euro(e[0])}<small>${e[1]} ${e[2] ? "annonce" : "vente"}${e[1] > 1 ? "s" : ""}</small>` : "—"}${pc != null ? `<small>PC ${euro(pc)}</small>` : ""}</span>`;
  };
  return `<div class="price-grid" style="grid-template-columns:auto repeat(${regs.length},1fr)">
    <span class="h l"></span>${regs.map((r) => `<span class="h">${REGION[r]}</span>`).join("")}
    ${Object.keys(COND).map((c) => `<span class="l">${COND[c]}</span>${regs.map((r) => cell(r, c)).join("")}`).join("")}
    ${regs.some((r) => g.pc?.[r]?.new != null) ? `<span class="l">Neuf</span>${regs.map((r) => `<span>${g.pc?.[r]?.new != null ? `<small>PC ${euro(g.pc[r].new)}</small>` : "—"}</span>`).join("")}` : ""}
  </div><p class="legend">eBay : médiane des ventes réussies (~ : annonces en cours) · PC : PriceCharting.</p>`;
}

// Valeurs en cours de saisie, gardées quand la fiche est redessinée (priorité changée pendant la saisie…)
const TYPED = ["of-price", "of-stand", "buy-price", "buy-stand", "buy-note"];

function renderSheet() {
  if (!SH) return;
  const { g } = SH;
  const typed = SH.shown === g.k ? Object.fromEntries(TYPED.map((id) => [id, $("#" + id)?.value])) : {};
  SH.shown = g.k;
  const w = wishOf(g), ref = refPrice(g, w), offers = offersOf(g);
  const best = offers[0];
  let html = `<div class="sh-head">
      <button class="cover" data-cover="${g.k}" data-act="zoom"><span class="nc">${esc(g.t)}</span></button>
      <div>
        <h1>${esc(g.t)}</h1>
        <div class="g-meta"><span>${esc(platName(g.p))}</span>${g.y ? `<span>${g.y}</span>` : ""}${(g.r || []).map(regionBadge).join("")}
          ${w?.tag ? `<span class="tag">${esc(w.tag)}</span>` : ""}</div>
        <div class="sh-actions">
          <button class="btn" data-act="seller">👁 Mode vendeur</button>
          ${S.lastCode && !S.codes.has(S.lastCode) ? `<button class="btn ghost" data-act="assoc">▮▯ Associer le code ${esc(S.lastCode)}</button>` : ""}
        </div>
      </div></div>`;

  if (!w) {
    html += `<div class="sh-sec"><p class="muted">Ce jeu n'est pas dans ta wishlist.</p>
      <button class="btn primary block" data-act="add">＋ Ajouter à ma liste (${EVENT})</button>
      <button class="btn ok block" data-act="buy-now">✓ Je l'achète maintenant</button></div>`;
  } else if (w.bought && !SH.buying) {
    const saved = ref && w.price_paid != null ? ref.v - w.price_paid : null;
    html += `<div class="sh-sec bought-box">
      <span class="eyebrow">Acheté ${w.bought_at ? new Date(w.bought_at * 1000).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" }) : ""}</span>
      <strong>${w.price_paid != null ? euro(w.price_paid) : "✓ Je l'ai"}</strong>
      <span class="muted">${[w.bought_condition && COND[w.bought_condition], w.bought_region && REGION[w.bought_region], w.stand && `stand ${esc(w.stand)}`].filter(Boolean).join(" · ")}</span>
      ${saved != null ? `<span class="${saved >= 0 ? "good" : "bad"}">${saved >= 0 ? "Économie" : "Surcoût"} de ${euro(Math.abs(saved))} vs ${ref.src}</span>` : ""}
      ${w.note ? `<span class="muted">${esc(w.note)}</span>` : ""}
      <div class="two"><button class="btn" data-act="edit-buy">✎ Modifier</button><button class="btn ghost" data-act="unbuy">Annuler l'achat</button></div>
    </div>`;
  }

  if (w && (!w.bought || SH.buying)) {
    html += `<div class="sh-sec"><span class="eyebrow">Priorité</span>${segHtml("priority", PRIO, prioOf(w))}</div>
      <div class="sh-sec"><span class="eyebrow">Ce que je cherche</span>
        ${segHtml("condition", COND, wantCond(w))}
        ${segHtml("region", REGION, wantRegion(g, w))}
        <div class="two">
          <label class="field"><span>Mon prix max</span><input data-f="price_max" inputmode="decimal" value="${w.price_max ?? ""}" placeholder="—"></label>
          <div class="field"><span>Référence</span><input readonly value="${ref ? euro(ref.v) : "—"}" title="${ref?.src || ""}"></div>
        </div>
      </div>`;
  }

  if (SH.buying || !w?.bought) {
    // Offres repérées sur les stands
    html += `<div class="sh-sec"><span class="eyebrow">Offres repérées</span>
      ${offers.map((o, i) => `<div class="offer"><div><b class="${priceClass(o.price, g, w)}">${euro(o.price)}</b>
        <small>${o.stand ? `stand ${esc(o.stand)} · ` : ""}${new Date(o.at * 1000).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" })}</small></div>
        <button class="btn" data-act="buy-offer" data-i="${i}">Acheté</button><button class="icon-btn" data-act="del-offer" data-i="${i}" aria-label="Supprimer">✕</button></div>`).join("")}
      <div class="two">
        <label class="field"><span>Prix demandé</span><input id="of-price" inputmode="decimal" placeholder="€"></label>
        <label class="field"><span>Stand</span><input id="of-stand" placeholder="ex. B12" value="${esc(S.settings.lastStand || "")}"></label>
      </div>
      <p class="legend" id="of-hint">Vert : sous mon prix max · orange : jusqu'à 15 % au-dessus · rouge : trop cher.</p>
      <button class="btn block" data-act="offer">＋ Noter l'offre</button>
    </div>`;
  }

  if (w && (!w.bought || SH.buying)) {
    const bp = SH.buying ? w : {};
    html += `<div class="sh-sec"><span class="eyebrow">${SH.buying && w.bought ? "Modifier l'achat" : "Je l'achète"}</span>
      <label class="field"><span>Prix payé</span><input class="big" id="buy-price" inputmode="decimal" placeholder="€" value="${bp.price_paid ?? (best ? best.price : "")}"></label>
      ${segHtml("bought_condition", COND, bp.bought_condition || wantCond(w))}
      ${segHtml("bought_region", REGION, bp.bought_region || wantRegion(g, w))}
      <div class="two">
        <label class="field"><span>Stand</span><input id="buy-stand" value="${esc(bp.stand ?? best?.stand ?? S.settings.lastStand ?? "")}"></label>
        <label class="field"><span>Note</span><input id="buy-note" value="${esc(bp.note ?? "")}" placeholder="facultatif"></label>
      </div>
      <button class="btn ok block" data-act="buy">✓ Valider l'achat</button>
    </div>`;
  }

  html += `<div class="sh-sec"><span class="eyebrow">Prix</span>${priceTable(g, w)}</div>`;
  $("#sheet-body").innerHTML = html;
  for (const [id, v] of Object.entries(typed)) if (v != null && $("#" + id)) $("#" + id).value = v;
  watchCovers($("#sheet-body"));
  // Les choix d'achat (état, édition) restent locaux jusqu'à « Valider l'achat »
  SH.buy = { bought_condition: SH.buying ? w?.bought_condition : null, bought_region: SH.buying ? w?.bought_region : null };
}

$("#sheet").addEventListener("click", async (e) => {
  if (e.target.closest("[data-close]")) return closeSheet();
  if (!SH) return;
  const { g } = SH;
  const w = wishOf(g);
  const segBtn = e.target.closest(".seg[data-field] button");
  if (segBtn) {
    const field = segBtn.parentElement.dataset.field;
    $$("button", segBtn.parentElement).forEach((b) => b.classList.toggle("active", b === segBtn));
    if (field.startsWith("bought_")) { SH.buy[field] = segBtn.dataset.v; return; }
    const v = field === "priority" ? +segBtn.dataset.v : segBtn.dataset.v;
    await editGame(g, { [field]: v });
    return;
  }
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (!act) return;
  if (act === "zoom") {
    const url = await coverUrl(g.k);
    if (url) { $("#lightbox img").src = url; $("#lightbox").hidden = false; }
  }
  if (act === "seller") openSeller(g);
  if (act === "assoc") { await learnCode(S.lastCode, g); toast(`Code ${S.lastCode} associé à ${g.t}`); S.lastCode = null; renderSheet(); }
  if (act === "add") await editGame(g, { added: true, tag: EVENT, condition: "loose", region: wantRegion(g, null) }, "Ajouté à ta liste");
  if (act === "buy-now") { await editGame(g, { added: true, tag: EVENT, condition: "loose", region: wantRegion(g, null) }); SH.buying = true; renderSheet(); $("#buy-price")?.focus(); }
  if (act === "offer") {
    const price = num($("#of-price").value), stand = $("#of-stand").value.trim();
    if (price == null) return toast("Tape le prix demandé", { error: true });
    if (stand) await saveSettings({ lastStand: stand });
    $("#of-price").value = "";
    await addOffer(g, price, stand);
  }
  if (act === "del-offer") {
    const o = offersOf(g)[+e.target.closest("[data-i]").dataset.i];
    if (confirmTap(e.target.closest("button"), "Appuie à nouveau pour supprimer l'offre")) await removeOffer(o);
  }
  if (act === "buy-offer") {
    const o = offersOf(g)[+e.target.closest("[data-i]").dataset.i];
    await buy(g, { price_paid: o.price, stand: o.stand });
  }
  if (act === "buy") {
    const price = num($("#buy-price").value);
    if ($("#buy-price").value.trim() && price == null) return toast("Prix payé illisible", { error: true });
    await buy(g, { price_paid: price, stand: $("#buy-stand").value.trim() || null, note: $("#buy-note").value.trim() || null });
  }
  if (act === "edit-buy") { SH.buying = true; renderSheet(); }
  if (act === "unbuy") {
    if (!confirmTap(e.target.closest("button"), "Appuie à nouveau pour annuler l'achat")) return;
    await editGame(g, { bought: 0, price_paid: null, bought_at: null, bought_condition: null, bought_region: null }, "Achat annulé");
  }
});

async function buy(g, values) {
  const w = wishOf(g);
  const changes = {
    bought: 1, bought_at: SH.buying && w?.bought_at ? w.bought_at : Date.now() / 1000,
    bought_condition: SH.buy.bought_condition || wantCond(w), bought_region: SH.buy.bought_region || wantRegion(g, w), ...values,
  };
  if (!w) Object.assign(changes, { added: true, tag: EVENT });
  if (values.stand) await saveSettings({ lastStand: values.stand });
  SH.buying = false;
  await editGame(g, changes, `✓ ${g.t} acheté${changes.price_paid != null ? ` ${euro(changes.price_paid)}` : ""}`);
  if (navigator.vibrate) navigator.vibrate(40);
}

// Prix max et autres champs : enregistrés en quittant le champ
$("#sheet").addEventListener("change", async (e) => {
  const input = e.target.closest("input[data-f]");
  if (!input || !SH) return;
  const v = num(input.value);
  if (input.value.trim() && v == null) return toast("Prix illisible", { error: true });
  await editGame(SH.g, { [input.dataset.f]: v });
});
// Couleur du prix demandé pendant la frappe
$("#sheet").addEventListener("input", (e) => {
  if (e.target.id !== "of-price" || !SH) return;
  const p = num(e.target.value), cls = priceClass(p, SH.g);
  e.target.className = cls;
  const w = wishOf(SH.g), limit = w?.price_max ?? refPrice(SH.g, w)?.v;
  $("#of-hint").innerHTML = p == null || limit == null ? "Vert : sous mon prix max · orange : jusqu'à 15 % au-dessus · rouge : trop cher."
    : `<span class="${cls}">${p <= limit ? `${euro(limit - p)} sous` : `${euro(p - limit)} au-dessus de`} ${w?.price_max != null ? "mon prix max" : "la référence"} (${euro(limit)})</span>`;
});
window.addEventListener("popstate", () => { closeSheet(true); closeSeller(true); });

/* ------------------------------------------------------------------ mode vendeur */
async function openSeller(g) {
  const w = wishOf(g), ref = refPrice(g, w);
  const url = await coverUrl(g.k);
  const el = $("#seller");
  el.innerHTML = `<button class="icon-btn close" data-close-seller aria-label="Fermer">✕</button>
    ${url ? `<img src="${url}" alt="">` : ""}
    <h1>${esc(g.t)}</h1><div class="plat">${esc(platName(g.p))} · ${REGION[wantRegion(g, w)]} · ${COND[wantCond(w)]}</div>
    ${ref ? `<div class="big">${euro(ref.v)}</div><div class="src">${ref.src === "eBay" ? `médiane de ${ref.n} vente${ref.n > 1 ? "s" : ""} eBay` : ref.src}</div>` : `<div class="src">Pas de prix de référence</div>`}`;
  el.hidden = false;
  history.pushState({ seller: true }, "");
}
function closeSeller(fromHistory) {
  if ($("#seller").hidden) return;
  $("#seller").hidden = true;
  if (!fromHistory && history.state?.seller) history.back();
}
$("#seller").addEventListener("click", () => closeSeller());
$("#lightbox").addEventListener("click", () => ($("#lightbox").hidden = true));
