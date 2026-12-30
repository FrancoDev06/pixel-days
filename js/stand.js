"use strict";
// Mode stand : je dis une fois à quel stand je suis ; il est prérempli dans les offres et les achats, et ce que j'y ai
// repéré ou acheté s'affiche en haut de la liste.
// Lot : plusieurs jeux pour un prix global (« les 3 pour 40 € »), réparti selon la cote de chacun.

let TOOL = null;   // { kind: "stand" } ou { kind: "lot", items: [{ g, on }] }

function openTool(state) {
  TOOL = state;
  renderTool();
  $("#tool").hidden = false;
  $("#tool .sheet-panel").scrollTop = 0;
  history.pushState({ tool: true }, "");
}
function closeTool(fromHistory) {
  if ($("#tool").hidden) return;
  $("#tool").hidden = true;
  TOOL = null;
  if (!fromHistory && history.state?.tool) history.back();
}
window.addEventListener("popstate", () => closeTool(true));

function renderTool() {
  if (!TOOL) return;
  $("#tool-body").innerHTML = TOOL.kind === "stand" ? standPickHtml() : lotHtml();
  if (TOOL.kind === "lot") { watchCovers($("#tool-body")); updateShares(); }
}

/* ------------------------------------------------------------------ mode stand */
function standPickHtml() {
  const cur = S.settings.stand || "", recent = recentStands().filter((s) => !sameStand(s, cur));
  return `<h2>Stand où tu es</h2>
    <p class="muted small">Prérempli dans tes offres et tes achats. Ce que tu y repères s'affiche en haut de la liste.</p>
    <div class="field-row"><input id="stand-input" placeholder="ex. B12" value="${esc(cur)}" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Stand">
      <button class="btn primary" data-act="stand-set">OK</button></div>
    ${recent.length ? `<span class="eyebrow">Stands récents</span><div class="stand-recent">${recent.map((s) => `<button class="chip" data-stand="${esc(s)}">${esc(s)}</button>`).join("")}</div>` : ""}
    ${cur ? `<button class="btn ghost block" data-act="stand-leave">Quitter le stand ${esc(cur)}</button>` : ""}`;
}
async function setStand(v) {
  v = String(v || "").trim().toUpperCase();
  await saveSettings(v ? { stand: v, lastStand: v } : { stand: null });
  closeTool();
  toast(v ? `📍 Tu es au stand ${v}` : "Mode stand quitté");
  refreshAll();
}

// Puce du haut de l'écran et carte « ce que j'ai repéré sur ce stand » en haut de la liste
function renderStand() {
  const stand = S.settings.stand;
  $("#stand-name").textContent = stand || "Stand";
  $("#stand-chip").classList.toggle("on", !!stand);
  const card = $("#stand-card");
  card.hidden = !stand || !!S.assoc;
  if (card.hidden) return;
  const { offers, bought } = standActivity(stand);
  const open = offers.filter(({ g }) => !wishOf(g)?.bought);
  const tile = (g, price, cls) => `<button class="st-cov" data-k="${g.k}" title="${esc(g.t)}">${coverHtml(g)}<span class="price-tag ${cls}">${euro(price)}</span></button>`;
  card.innerHTML = `<div class="stand-head">
      <span class="stand-pin">📍</span>
      <span class="stand-txt"><b>Stand ${esc(stand)}</b><small>${[open.length && `${open.length} offre${open.length > 1 ? "s" : ""}`, bought.length && `${bought.length} acheté${bought.length > 1 ? "s" : ""}`].filter(Boolean).join(" · ") || "rien de noté ici"}</small></span>
      ${open.length > 1 ? `<button class="btn" data-act="stand-lot">Lot</button>` : ""}
      <button class="icon-btn" data-act="stand-change" aria-label="Changer de stand">✎</button></div>
    ${open.length || bought.length ? `<div class="stand-strip">${open.map(({ g, o }) => tile(g, o.price, priceClass(o.price, g, undefined, o.c))).join("")}${
      bought.map(({ g, e }) => tile(g, e.price_paid, "good bought")).join("")}</div>`
    : `<p class="muted small">Scanne les boîtes du stand : tes offres et achats d'ici apparaîtront ici.</p>`}`;
  watchCovers(card);
}

$("#stand-chip").addEventListener("click", () => {
  openTool({ kind: "stand" });
  if (!S.settings.stand) setTimeout(() => $("#stand-input")?.focus(), 50);
});
$("#stand-card").addEventListener("click", (e) => {
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "stand-change") return openTool({ kind: "stand" });
  if (act === "stand-lot") {
    const seen = new Set();
    const items = standActivity(S.settings.stand).offers.filter(({ g }) => !wishOf(g)?.bought && !seen.has(g.k) && seen.add(g.k))
      .map(({ g }) => ({ g, on: true }));
    return openLot(items);
  }
  const b = e.target.closest("[data-k]");
  if (b) openSheet(S.byKey.get(b.dataset.k));
});

/* ------------------------------------------------------------------ lot */
function openLot(items) {
  if (!items.length) return toast("Aucun jeu à mettre dans le lot", { error: true });
  openTool({ kind: "lot", items });
}
function lotHtml() {
  return `<h2>Acheter en lot</h2>
    <p class="muted small">Un prix pour plusieurs jeux : il est réparti selon la cote de chacun. Touche un jeu pour l'enlever du lot.</p>
    <label class="field"><span>Prix du lot</span><input class="big" id="lot-total" inputmode="decimal" placeholder="€" autocomplete="off"></label>
    <div class="lot-list">${TOOL.items.map(({ g, on }, i) => {
      const w = wishOf(g), ref = refPrice(g, w);
      return `<button class="lot-item ${on ? "on" : ""}" data-i="${i}">${coverHtml(g)}
        <span class="g-main"><span class="g-title">${esc(g.t)}</span>
          <span class="g-meta"><span class="con">${esc(edLabel(g))}</span>${regionBadge(wantRegion(g, w))}<span>${COND[wantCond(w)]}</span>${ref ? `<span>cote ${euro(ref.v)}</span>` : ""}</span></span>
        <span class="lot-share" data-share="${i}">—</span></button>`;
    }).join("")}</div>
    <label class="field"><span>Stand</span><input id="lot-stand" value="${esc(standOrLast())}" autocomplete="off"></label>
    <p class="legend">État acheté : celui que tu cherches pour chaque jeu, le premier s'il y en a plusieurs (modifiable ensuite dans sa fiche).</p>
    <button class="btn ok block big-act" data-act="lot-buy" id="lot-buy">✓ Acheter</button>`;
}
// Parts recalculées pendant la frappe, sans redessiner (le clavier reste ouvert)
function updateShares() {
  if (TOOL?.kind !== "lot") return;
  const total = num($("#lot-total")?.value), sel = TOOL.items.map((x, i) => [x, i]).filter(([x]) => x.on);
  const parts = total != null && sel.length ? splitLot(sel.map(([x]) => x.g), total) : [];
  $$("[data-share]").forEach((el) => (el.textContent = "—"));
  sel.forEach(([, i], j) => { if (parts.length) $(`[data-share="${i}"]`).textContent = euro(parts[j]); });
  $("#lot-buy").textContent = `✓ Acheter ${sel.length} jeu${sel.length > 1 ? "x" : ""}${total != null ? ` pour ${euro(total)}` : ""}`;
  $("#lot-buy").disabled = !sel.length;
}

async function lotBuy() {
  const total = num($("#lot-total").value);
  if (total == null) return toast("Tape le prix du lot", { error: true });
  const sel = TOOL.items.filter((x) => x.on).map((x) => x.g);
  if (!sel.length) return toast("Choisis au moins un jeu", { error: true });
  const parts = splitLot(sel, total), stand = $("#lot-stand").value.trim() || null, at = Date.now() / 1000;
  const befores = [];
  for (let i = 0; i < sel.length; i++) {
    const g = sel[i], w = wishOf(g);
    befores.push([g, await putEdit(g, { ...(w ? {} : wantAgain(g)), bought: 1, bought_at: at, price_paid: parts[i],
      bought_condition: condFields(wantCond(w)).condition, no_manual: condFields(wantCond(w)).no_manual, repro: condFields(wantCond(w)).repro,
      want_no_manual: w?.no_manual ? 1 : 0, want_repro: w?.repro ? 1 : 0, bought_region: wantRegion(g, w), stand,
      note: `lot de ${sel.length} jeux : ${euro(total)}` })]);
  }
  if (stand) await saveSettings({ lastStand: stand });
  closeTool();
  lastUndo = async () => { for (const [g, before] of befores) await restoreEdit(g, before); refreshAll(); };
  toast(`✓ Lot de ${sel.length} jeux acheté ${euro(total)}`, { undo: lastUndo });
  if (navigator.vibrate) navigator.vibrate(40);
  refreshAll();
}

$("#tool").addEventListener("click", async (e) => {
  if (e.target.closest("[data-close]")) return closeTool();
  if (!TOOL) return;
  const st = e.target.closest("[data-stand]");
  if (st) return setStand(st.dataset.stand);
  const item = e.target.closest(".lot-item");
  if (item) {
    const x = TOOL.items[+item.dataset.i];
    x.on = !x.on;
    item.classList.toggle("on", x.on);
    return updateShares();
  }
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "stand-set") return setStand($("#stand-input").value);
  if (act === "stand-leave") return setStand("");
  if (act === "lot-buy") return lotBuy();
});
$("#tool").addEventListener("input", (e) => { if (e.target.id === "lot-total") updateShares(); });
$("#tool").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.id === "stand-input") setStand(e.target.value);
});
