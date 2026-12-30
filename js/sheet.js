"use strict";
// Fiche jeu : priorité, ce que je veux, prix, offres repérées, achat, mode vendeur

let SH = null;   // { g, buying }

// opts.open : « buy » ou « offer » pour ouvrir directement le formulaire (bandeau du scanner, mode stand)
function openSheet(g, opts = {}) {
  SH = { g, buying: !!opts.buying, open: opts.open || (opts.buying ? "buy" : null) };
  renderSheet();
  $("#sheet").hidden = false;
  $("#sheet .sheet-panel").scrollTop = 0;
  history.pushState({ sheet: true }, "");
  if (SH.open) $(SH.open === "buy" ? "#buy-price" : "#of-price")?.scrollIntoView({ block: "center" });
}

// Prix en un appui : les prix de ce jeu (offre vue, mon max, cote), puis des montants ronds ; remplit le champ
function quickPricesHtml(g, w, target) {
  const { named, round } = quickPrices(g, w);
  return `<div class="qp" data-for="${target}">${named.map((x) => `<button type="button" data-qp="${x.v}">${euro(x.v)}<small>${x.l}</small></button>`).join("")}${
    round.map((v) => `<button type="button" data-qp="${v}">${v} €</button>`).join("")}</div>`;
}
// Prix à proposer au vendeur, sous la cote
function haggleHtml(g, w) {
  const wants = wantsOf(w);
  return wants.map(({ c }) => haggleLine(haggle(g, w, c), wants.length > 1 ? `${COND[c]} : ` : "")).join("");
}
function haggleLine(h, name) {
  if (!h) return "";
  if (h.fine) return `<p class="haggle good">✓ ${name}Le prix vu (${euro(h.asked)}) est déjà bon : pas besoin de négocier.</p>`;
  return `<p class="haggle">💬 ${name}Propose <b>${euro(h.open)}</b>, monte jusqu'à <b>${euro(h.top)}</b> <small>(${h.topSrc === "max" ? "ton max" : "la cote"})</small></p>`;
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
  const cur = (r, c) => w && wantRegion(g, w) === r && wantsOf(w).some((x) => x.c === c) ? "cur" : "";
  const cell = (r, c) => {
    const e = g.e?.[r]?.[c], pc = g.pc?.[r]?.[c];
    return `<span class="${cur(r, c)}">${e ? `${e[2] ? "~" : ""}${euro(e[0])}<small>${e[1]} ${e[2] ? "annonce" : "vente"}${e[1] > 1 ? "s" : ""}</small>` : "—"}${pc != null ? `<small>PC ${euro(pc)}</small>` : ""}</span>`;
  };
  return `<div class="price-grid" style="grid-template-columns:auto repeat(${regs.length},1fr)">
    <span class="h l"></span>${regs.map((r) => `<span class="h">${REGION[r]}</span>`).join("")}
    ${Object.keys(COND).filter((c) => c !== "cartmod" && (c !== "boxed" || regs.some((r) => g.e?.[r]?.boxed))).map((c) => `<span class="l">${COND[c]}</span>${regs.map((r) => cell(r, c)).join("")}`).join("")}
    ${regs.some((r) => g.pc?.[r]?.new != null) ? `<span class="l">Neuf</span>${regs.map((r) => `<span>${g.pc?.[r]?.new != null ? `<small>PC ${euro(g.pc[r].new)}</small>` : "—"}</span>`).join("")}` : ""}
  </div><p class="legend">eBay : médiane des ventes réussies (~ : annonces en cours) · PC : PriceCharting.</p>`;
}

// Valeurs en cours de saisie, gardées quand la fiche est redessinée (priorité changée pendant la saisie…)
const TYPED = [...Object.keys(COND).map((c) => "want-" + c), "of-price", "of-stand", "buy-price", "buy-stand", "buy-note"];

function renderSheet() {
  if (!SH) return;
  const { g } = SH;
  const focused = document.activeElement?.id;
  const typed = SH.shown === g.k ? Object.fromEntries(TYPED.map((id) => [id, $("#" + id)?.value])) : {};
  SH.shown = g.k;
  const w = wishOf(g), ref = refPrice(g, w), offers = offersOf(g);
  const best = bestOffer(g, w), wants = wantsOf(w);
  if (!wants.some((x) => x.c === SH.offerC)) SH.offerC = wants[0].c;   // état de l'offre que je note
  initBuy(w, best?.c);
  const fam = familyOf(g), owned = ownedIn(fam).filter(([x]) => x !== g);
  const edBtn = (x) => {
    const v = wishOf(x), r = edRegion(x) || wantRegion(x, v);
    return `<button class="${x === g ? "active" : ""} ${v?.bought ? "own" : v ? "want" : ""}" data-ed="${x.k}">${v?.bought ? "✓ " : v ? "♥ " : ""}${REGION[r] || platName(x.p)}</button>`;
  };
  let html = `<div class="sh-head">
      <button class="cover" data-cover="${g.k}" data-act="zoom"><span class="nc">${esc(g.t)}</span></button>
      <div>
        <h1>${esc(g.t)}</h1>
        <div class="g-meta"><span>${esc(edLabel(g))}</span>${g.y ? `<span>${g.y}</span>` : ""}${fam.length < 2 ? regionBadge(edRegion(g)) : ""}
          ${w?.tag ? `<span class="tag">${esc(w.tag)}</span>` : ""}</div>
        <div class="sh-actions">
          <button class="btn" data-act="seller">👁 Mode vendeur</button>
          <a class="btn" href="${esc(videoUrl(g))}" target="_blank" rel="noopener">▶ Vidéo</a>
          ${S.lastCode && !S.codes.has(S.lastCode) ? `<button class="btn ghost" data-act="assoc">▮▯ Associer le code ${esc(S.lastCode)}</button>` : ""}
        </div>
      </div></div>
    ${fam.length > 1 ? `<div class="ed-switch" role="group" aria-label="Édition">${fam.map(edBtn).join("")}</div>` : ""}
    ${owned.length ? `<div class="own-banner">✓ Tu as déjà ce jeu : ${owned.map(([x, v]) => `${REGION[v.bought_region || edRegion(x)] || ""} ${ownCond(v).toLowerCase()}`).join(", ")}</div>` : ""}`;

  if (!w) {
    html += `<div class="sh-sec"><p class="muted">Ce jeu n'est pas dans ta wishlist.</p>
      <div class="two"><button class="btn ok big-act" data-act="buy-now">✓ Je l'achète</button><button class="btn big-act" data-act="add">♥ Je le veux</button></div></div>`;
  } else if (w.bought && !SH.buying) {
    const saved = ref && w.price_paid != null ? ref.v - w.price_paid : null;
    html += `<div class="sh-sec bought-box">
      <span class="eyebrow">Déjà à toi${w.bought_at ? " · acheté " + new Date(w.bought_at * 1000).toLocaleString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : ""}</span>
      <strong>${w.price_paid != null ? euro(w.price_paid) : "✓ Je l'ai"}</strong>
      <span class="muted">${[ownCond(w), (w.bought_region || edRegion(g)) && REGION[w.bought_region || edRegion(g)], w.stand && `stand ${esc(w.stand)}`].filter(Boolean).join(" · ")}</span>
      ${saved != null ? `<span class="${saved >= 0 ? "good" : "bad"}">${saved >= 0 ? "Économie" : "Surcoût"} de ${euro(Math.abs(saved))} vs ${ref.src}</span>` : ""}
      ${w.note ? `<span class="muted">${esc(w.note)}</span>` : ""}
      <div class="two"><button class="btn" data-act="edit-buy">✎ Modifier</button><button class="btn ghost" data-act="unbuy">Annuler l'achat</button></div>
    </div>`;
  }

  if (w && (!w.bought || SH.buying)) {
    // En haut : la cote et mon max en grand, la meilleure offre vue, et les deux gestes du salon
    const cls = best ? priceClass(best.price, g, w, best.c) : "";
    html += `<div class="quick">
      <div class="q-prices ${wants.length > 1 ? "many" : ""}">
        ${wants.length > 1 ? wants.map((x) => { const r = refPrice(g, w, x.c);
          return `<div><span class="eyebrow">${COND[x.c]}</span><strong class="max">${euro(x.price)}</strong><small>${r ? `cote ${euro(r.v)}` : "sans cote"}</small></div>`; }).join("") : `<div><span class="eyebrow">Cote ${ref ? `<small>${esc(ref.src)}</small>` : ""}</span><strong>${ref ? euro(ref.v) : "—"}</strong><small>${COND[wantCond(w)]} · ${REGION[wantRegion(g, w)]}</small></div>
        <div><span class="eyebrow">Mon max</span><strong class="max">${w.price_max != null ? euro(w.price_max) : "—"}</strong><small>${w.price_max != null ? "" : "à fixer plus bas"}</small></div>`}
        ${best ? `<div><span class="eyebrow">Vu à</span><strong class="${cls}">${euro(best.price)}</strong><small>${best.c ? COND[best.c] + " · " : ""}${best.stand ? "stand " + esc(best.stand) : "offre notée"}</small></div>` : ""}
      </div>
      ${haggleHtml(g, w)}
      <div class="two">
        <button class="btn ok big-act ${SH.open === "buy" ? "on" : ""}" data-act="open-buy">✓ ${SH.buying && w.bought ? "Modifier l'achat" : "Je l'achète"}</button>
        <button class="btn big-act ${SH.open === "offer" ? "on" : ""}" data-act="open-offer">€ Noter une offre</button>
      </div></div>`;
    if (SH.open === "buy") {
      const bp = SH.buying ? w : {};
      html += `<div class="sh-sec form-box">
        <label class="field"><span>Prix payé</span><input class="big" id="buy-price" inputmode="decimal" placeholder="€" value="${bp.price_paid ?? (best ? best.price : "")}"></label>
        ${quickPricesHtml(g, w, "buy-price")}
        <div class="cib-box">${cibHtml()}</div>
        ${platRegion(g.p) ? "" : segHtml("bought_region", REGION, bp.bought_region || wantRegion(g, w))}
        <div class="two">
          <label class="field"><span>Stand</span><input id="buy-stand" value="${esc(bp.stand ?? (S.settings.stand || best?.stand || S.settings.lastStand || ""))}"></label>
          <label class="field"><span>Note</span><input id="buy-note" value="${esc(bp.note ?? "")}" placeholder="facultatif"></label>
        </div>
        <button class="btn ok block" data-act="buy">✓ Valider l'achat</button>
      </div>`;
    }
    if (SH.open === "offer" || offers.length) {
      html += `<div class="sh-sec"><span class="eyebrow">Offres repérées</span>
        ${offers.map((o, i) => `<div class="offer"><div><b class="${priceClass(o.price, g, w, o.c)}">${euro(o.price)}</b>
          <small>${o.c ? `${COND[o.c]} · ` : ""}${o.stand ? `stand ${esc(o.stand)} · ` : ""}${new Date(o.at * 1000).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" })}</small></div>
          <button class="btn" data-act="buy-offer" data-i="${i}">Acheté</button><button class="icon-btn" data-act="del-offer" data-i="${i}" aria-label="Supprimer">✕</button></div>`).join("")}
        ${SH.open === "offer" ? `<div class="form-box">${wants.length > 1 ? `<div class="seg full" id="of-cond" role="group" aria-label="État proposé">${wants.map((x) =>
          `<button class="${x.c === SH.offerC ? "active" : ""}" data-offer-c="${x.c}">${COND[x.c]}</button>`).join("")}</div>` : ""}<div class="two">
          <label class="field"><span>Prix demandé</span><input id="of-price" inputmode="decimal" placeholder="€"></label>
          <label class="field"><span>Stand</span><input id="of-stand" placeholder="ex. B12" value="${esc(standOrLast())}"></label>
        </div>
        ${quickPricesHtml(g, w, "of-price")}
        <p class="legend" id="of-hint">Vert : sous mon prix max · orange : jusqu'à 15 % au-dessus · rouge : trop cher.</p>
        <button class="btn block" data-act="offer">＋ Noter l'offre</button></div>` : ""}
      </div>`;
    }
    html += `<div class="sh-sec"><span class="eyebrow">Priorité</span>${segHtml("priority", PRIO, prioOf(w))}</div>
      <div class="sh-sec"><span class="eyebrow">Ce que je cherche</span>
        <div class="wants">${Object.keys(COND).map((c) => { const x = wants.find((y) => y.c === c);
          return `<div class="${x ? "on" : ""}"><button data-want="${c}" aria-pressed="${!!x}">${x ? "✓ " : ""}${COND[c]}</button>${
            x ? `<input id="want-${c}" data-want-price="${c}" inputmode="decimal" autocomplete="off" value="${String(x.price ?? "").replace(".", ",")}" placeholder="max €" aria-label="Mon prix max, ${COND[c]}">` : ""}</div>`; }).join("")}</div>
        <p class="legend">Un ou plusieurs états, chacun avec ton prix max.</p>
        ${platRegion(g.p) ? "" : segHtml("region", REGION, wantRegion(g, w))}
      </div>`;
    if (!w.bought) html += `<div class="sh-sec"><button class="btn ghost block" data-act="remove">✕ Je n'en veux plus</button></div>`;
  }

  html += `<div class="sh-sec"><span class="eyebrow">Prix</span>${priceTable(g, w)}</div>`;
  $("#sheet-body").innerHTML = html;
  for (const [id, v] of Object.entries(typed)) if (v != null && $("#" + id)) $("#" + id).value = v;
  if (focused && focused !== document.activeElement?.id) $("#sheet-body").querySelector(`[id="${focused}"]`)?.focus();   // clavier gardé ouvert
  watchCovers($("#sheet-body"));
}

// Ce que j'achète : le jeu, avec ou sans boîte, avec ou sans notice (complet = boîte + notice ; boîte seule = sans notice)
function cibHtml() {
  const { box, manual, repro } = SH.buy;
  return `<div class="cib" role="group" aria-label="Ce que j'achète">
      <span class="on fixed">✓ Jeu</span>
      <button class="${box ? "on" : ""}" data-cib="box" aria-pressed="${box}">${box ? "✓ " : ""}Boîte</button>
      <button class="${manual ? "on" : ""}" data-cib="manual" aria-pressed="${manual}">${manual ? "✓ " : ""}Notice</button>
      <button class="${repro ? "on" : ""}" data-cib="repro" aria-pressed="${repro}">${repro ? "✓ " : ""}Cartmod</button>
    </div>
    <p class="legend">${repro ? "Cartmod : une reproduction, pas un original" : box && manual ? "Complet" : box ? "En boîte, sans notice" : manual ? "Loose avec sa notice (compté loose)" : "Loose : le jeu seul"}</p>`;
}
// Les choix d'achat (boîte, notice, édition) restent locaux jusqu'à « Valider l'achat » ; gardés quand la fiche est redessinée
// c : état de l'offre que j'achète, sinon le premier que je cherche
function initBuy(w, c) {
  if (SH.buy?.k === SH.g.k) return;
  const cond = SH.buying ? w?.bought_condition || wantCond(w) : c || wantCond(w);
  const box = cond !== "loose" && cond !== "cartmod";
  SH.buy = { k: SH.g.k, box, manual: cond === "complet" && !(SH.buying && w?.no_manual),
    repro: SH.buying ? !!w?.repro : cond === "cartmod", bought_region: SH.buying ? w?.bought_region : null };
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
    // Toucher la priorité déjà choisie l'enlève : le jeu reste voulu, sans priorité
    const v = field !== "priority" ? segBtn.dataset.v : +segBtn.dataset.v === prioOf(w) ? null : +segBtn.dataset.v;
    await editGame(g, { [field]: v });
    return;
  }
  const want = e.target.closest("[data-want]");
  if (want) {
    const c = want.dataset.want, list = wantsOf(w), next = list.filter((x) => x.c !== c);
    if (next.length === list.length) next.push({ c, price: null });
    if (!next.length) return toast("Il faut au moins un état : touche d'abord l'autre");
    await editGame(g, wantsFields(next));
    return;
  }
  const offerC = e.target.closest("[data-offer-c]");
  if (offerC) {
    SH.offerC = offerC.dataset.offerC;
    $$("button", offerC.parentElement).forEach((b) => b.classList.toggle("active", b === offerC));
    $("#of-price").dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  const qp = e.target.closest("[data-qp]");
  if (qp) {
    const input = $("#" + qp.parentElement.dataset.for);
    input.value = String(qp.dataset.qp).replace(".", ",");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    $$("button", qp.parentElement).forEach((b) => b.classList.toggle("on", b === qp));
    if (navigator.vibrate) navigator.vibrate(10);
    return;
  }
  const cib = e.target.closest("[data-cib]");
  if (cib) {
    SH.buy[cib.dataset.cib] = !SH.buy[cib.dataset.cib];
    cib.closest(".cib-box").innerHTML = cibHtml();
    return;
  }
  const ed = e.target.closest("[data-ed]");
  if (ed) { SH.g = S.byKey.get(ed.dataset.ed) || g; SH.buying = false; SH.open = null; SH.buy = null; renderSheet(); return; }
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (!act) return;
  if (act === "open-buy" || act === "open-offer") {
    const want = act === "open-buy" ? "buy" : "offer";
    SH.open = SH.open === want ? null : want;
    if (want === "buy" && !SH.buying) SH.buy = null;   // état repris de la meilleure offre
    renderSheet();
    $(want === "buy" ? "#buy-price" : "#of-price")?.focus();
    return;
  }
  if (act === "zoom") {
    const url = await coverUrl(g.k);
    if (url) { $("#lightbox img").src = url; $("#lightbox").hidden = false; }
  }
  if (act === "seller") openSeller(g);
  if (act === "assoc") { await learnCode(S.lastCode, g); toast(`Code ${S.lastCode} associé à ${g.t}`); S.lastCode = null; renderSheet(); }
  if (act === "add") await editGame(g, wantAgain(g), "Ajouté à ta liste");
  if (act === "buy-now") { await editGame(g, wantAgain(g)); SH.open = "buy"; renderSheet(); $("#buy-price")?.focus(); }
  if (act === "remove") await editGame(g, { removed: 1 }, `${g.t} retiré de ta liste`);
  if (act === "offer") {
    const price = num($("#of-price").value), stand = $("#of-stand").value.trim();
    if (price == null) return toast("Tape le prix demandé", { error: true });
    if (stand) await saveSettings({ lastStand: stand });
    $("#of-price").value = "";
    await addOffer(g, price, stand, wantsOf(w).length > 1 ? SH.offerC : null);
  }
  if (act === "del-offer") {
    const o = offersOf(g)[+e.target.closest("[data-i]").dataset.i];
    if (confirmTap(e.target.closest("button"), "Appuie à nouveau pour supprimer l'offre")) await removeOffer(o);
  }
  if (act === "buy-offer") {
    const o = offersOf(g)[+e.target.closest("[data-i]").dataset.i];
    if (o.c) { SH.buy = null; initBuy(w, o.c); }
    await buy(g, { price_paid: o.price, stand: o.stand });
  }
  if (act === "buy") {
    const price = num($("#buy-price").value);
    if ($("#buy-price").value.trim() && price == null) return toast("Prix payé illisible", { error: true });
    await buy(g, { price_paid: price, stand: $("#buy-stand").value.trim() || null, note: $("#buy-note").value.trim() || null });
  }
  if (act === "edit-buy") { SH.buying = true; SH.open = "buy"; SH.buy = null; renderSheet(); }
  if (act === "unbuy") {
    if (!confirmTap(e.target.closest("button"), "Appuie à nouveau pour annuler l'achat")) return;
    await editGame(g, { bought: 0, price_paid: null, bought_at: null, bought_condition: null, bought_region: null, no_manual: w?.want_no_manual ?? 0, want_no_manual: null,
      repro: w?.want_repro ?? 0, want_repro: null }, "Achat annulé");
  }
});

async function buy(g, values) {
  const w = wishOf(g), fix = SH.buying && w?.bought;   // fix : exemplaire déjà à moi, corrigé (sans date d'achat, il n'entre pas dans le budget)
  const changes = {
    bought: 1, bought_at: fix ? w.bought_at ?? null : Date.now() / 1000,
    bought_condition: SH.buy.box ? "complet" : "loose", no_manual: SH.buy.box && !SH.buy.manual ? 1 : 0, repro: SH.buy.repro ? 1 : 0,
    bought_region: SH.buy.bought_region || wantRegion(g, w), ...values,
  };
  if (!w?.bought) Object.assign(changes, { want_no_manual: w?.no_manual ? 1 : 0, want_repro: w?.repro ? 1 : 0 });   // « boxed » ou « cartmod » voulu : retrouvé si j'annule l'achat
  if (!w) Object.assign(changes, wantAgain(g));
  if (values.stand) await saveSettings({ lastStand: values.stand });
  SH.buying = false;
  SH.open = null;
  SH.buy = null;
  await editGame(g, changes, fix ? `✓ ${g.t} modifié` : `✓ ${g.t} acheté${changes.price_paid != null ? ` ${euro(changes.price_paid)}` : ""}`);
  if (navigator.vibrate) navigator.vibrate(40);
}

// Mes prix max, un par état voulu : enregistrés en quittant le champ. La fiche est redessinée un peu après :
// toucher un autre état juste après avoir tapé un prix doit marcher du premier coup
$("#sheet").addEventListener("change", async (e) => {
  const input = e.target.closest("input[data-want-price]");
  if (!input || !SH) return;
  const v = num(input.value);
  if (input.value.trim() && v == null) return toast("Prix illisible", { error: true });
  const { g } = SH;
  await putEdit(g, wantsFields(wantsOf(wishOf(g)).map((x) => x.c === input.dataset.wantPrice ? { c: x.c, price: v } : x)));
  setTimeout(refreshAll, 350);
});
// Couleur du prix demandé pendant la frappe
$("#sheet").addEventListener("input", (e) => {
  if (e.target.id !== "of-price" || !SH) return;
  const p = num(e.target.value), cls = priceClass(p, SH.g, undefined, SH.offerC);
  e.target.className = cls;
  const w = wishOf(SH.g), limit = limitOf(SH.g, w, SH.offerC), mine = wantsOf(w).find((x) => x.c === SH.offerC)?.price != null;
  $("#of-hint").innerHTML = p == null || limit == null ? "Vert : sous mon prix max · orange : jusqu'à 15 % au-dessus · rouge : trop cher."
    : `<span class="${cls}">${p === limit ? "pile à" : p < limit ? `${euro(limit - p)} sous` : `${euro(p - limit)} au-dessus de`} ${mine ? "mon prix max" : "la référence"} (${euro(limit)})</span>`;
});
window.addEventListener("popstate", () => { closeSheet(true); closeSeller(true); });

/* ------------------------------------------------------------------ mode vendeur */
async function openSeller(g) {
  const w = wishOf(g), refs = wantsOf(w).map((x) => ({ ...x, ref: refPrice(g, w, x.c) })).filter((x) => x.ref);   // la cote de chaque état voulu
  const url = await coverUrl(g.k);
  const el = $("#seller");
  el.innerHTML = `<button class="icon-btn close" data-close-seller aria-label="Fermer">✕</button>
    ${url ? `<img src="${url}" alt="">` : ""}
    <h1>${esc(g.t)}</h1><div class="plat">${esc(platName(g.p))} · ${REGION[wantRegion(g, w)]} · ${condText(w)}</div>
    ${refs.length ? refs.map(({ c, ref }) => `<div class="big">${euro(ref.v)}</div><div class="src">${wantsOf(w).length > 1 ? `${COND[c]} · ` : ""}${ref.src === "eBay" ? `médiane de ${ref.n} vente${ref.n > 1 ? "s" : ""} eBay` : ref.src}</div>`).join("") : `<div class="src">Pas de prix de référence</div>`}`;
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
