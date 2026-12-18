"use strict";
// Onglet Achats et jauge de budget : dépensé, restant, économies par rapport à eBay, offres repérées

function renderBudget() {
  const list = purchases();
  const spent = list.reduce((a, x) => a + (x.e.price_paid || 0), 0);
  const budget = S.settings.budget;
  $("#b-spent").textContent = euro(spent);
  $("#b-left").textContent = budget ? (spent <= budget ? `reste ${euro(budget - spent)}` : `+${euro(spent - budget)}`) : `${list.length} achat${list.length > 1 ? "s" : ""}`;
  const bar = $("#b-bar");
  bar.style.width = budget ? Math.min(100, (spent / budget) * 100) + "%" : "0";
  bar.parentElement.classList.toggle("over", !!budget && spent > budget);
  const nb = $("#nav-bought");
  nb.hidden = !list.length;
  nb.textContent = list.length;
  const un = unsavedCount(), nu = $("#nav-unsaved");
  nu.hidden = !un;
  nu.textContent = un;
  return { list, spent, budget };
}

function renderBought() {
  const { list, spent, budget } = renderBudget();
  const withRef = list.filter((x) => x.saved != null);
  const saved = withRef.reduce((a, x) => a + x.saved, 0);
  $("#t-n").textContent = fmt(list.length);
  const plats = new Set(list.map((x) => x.g.p)).size;
  $("#t-n-sub").textContent = list.length ? `sur ${plats} console${plats > 1 ? "s" : ""}` : " ";
  $("#t-spent").textContent = euro(spent);
  $("#t-left").textContent = budget ? (spent <= budget ? `reste ${euro(budget - spent)} sur ${euro(budget)}` : `${euro(spent - budget)} au-dessus du budget`) : "pas de budget fixé";
  $("#t-saved").textContent = (saved >= 0 ? "" : "−") + euro(Math.abs(saved));
  $("#t-saved").className = saved >= 0 ? "good" : "bad";
  const srcs = [...new Set(withRef.map((x) => x.ref.src.replace(" (annonces)", "")))].join(", ");
  $("#t-saved-sub").textContent = withRef.length ? `sur ${withRef.length} jeu${withRef.length > 1 ? "x" : ""} · cote ${srcs}` : "cote eBay, sinon PriceCharting";

  const shelf = S.settings.boughtView === "shelf" && list.length > 0;
  $$("#bought-view button").forEach((b) => b.classList.toggle("active", b.dataset.v === (shelf ? "shelf" : "list")));
  $("#bought-view").hidden = !list.length;
  $("#recap-open").hidden = !list.length;
  $("#bought-list").className = shelf ? "shelf" : "games";
  // Étagère : les jaquettes debout sur des planches, prix payé sur une étiquette
  if (shelf) $("#bought-list").innerHTML = list.map(({ g, e, saved }) => `<button class="sh-item" data-k="${g.k}" title="${esc(g.t)}">
      ${coverHtml(g)}<span class="price-tag ${saved != null && saved >= 0 ? "good" : ""}">${euro(e.price_paid)}</span></button>`).join("");
  else $("#bought-list").innerHTML = list.length ? list.map(({ g, e, saved }) => `<button class="g-row bought" data-k="${g.k}">
      ${coverHtml(g)}
      <span class="g-main"><span class="g-title">${esc(g.t)}</span>
        <span class="g-meta"><span>${esc(platName(g.p))}</span>${regionBadge(e.bought_region)}<span>${e.bought_condition ? ownCond(e) : ""}</span>${e.stand ? `<span>stand ${esc(e.stand)}</span>` : ""}</span></span>
      <span class="g-prices"><span class="ref">${euro(e.price_paid)}</span>${saved != null ? `<span class="${saved >= 0 ? "good" : "bad"}">${saved >= 0 ? "−" : "+"}${euro(Math.abs(saved))}</span>` : ""}</span>
    </button>`).join("") : `<div class="empty show"><p>Pas encore d'achat. Bonne chasse !</p></div>`;
  watchCovers($("#bought-list"));

  // Offres repérées, jeux pas encore achetés : la meilleure par jeu
  const best = new Map();
  for (const o of S.offers) {
    const g = S.byKey.get(keyOf(o.p, o.g));
    if (!g || wishOf(g)?.bought) continue;
    if (!best.has(g.k) || o.price < best.get(g.k).o.price) best.set(g.k, { g, o });
  }
  const offers = [...best.values()].sort((a, b) => b.o.at - a.o.at);
  $("#offers-n").textContent = offers.length ? `${offers.length} jeu${offers.length > 1 ? "x" : ""}` : "";
  $("#offers-list").innerHTML = `<div class="games">${offers.map(({ g, o }) => `<button class="g-row" data-k="${g.k}">
      ${coverHtml(g)}<span class="g-main"><span class="g-title">${esc(g.t)}</span>
      <span class="g-meta"><span>${esc(platName(g.p))}</span>${o.stand ? `<span>stand ${esc(o.stand)}</span>` : ""}</span></span>
      <span class="g-prices"><span class="ref ${priceClass(o.price, g)}">${euro(o.price)}</span>${wishOf(g)?.price_max != null ? `<span class="max"><span class="lbl">max</span>${euro(wishOf(g).price_max)}</span>` : ""}</span>
    </button>`).join("")}</div>` + (offers.length ? "" : `<p class="muted small">Note le prix d'un jeu sur un stand depuis sa fiche pour comparer plus tard.</p>`);
  watchCovers($("#offers-list"));
}

for (const id of ["#bought-list", "#offers-list"]) {
  $(id).addEventListener("click", (e) => {
    const b = e.target.closest("[data-k]");
    if (b) openSheet(S.byKey.get(b.dataset.k));
  });
}
$("#budget").addEventListener("click", () => show("bought"));
$("#bought-view").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-v]");
  if (!b) return;
  await saveSettings({ boughtView: b.dataset.v });
  renderBought();
});
