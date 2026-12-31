"use strict";
// Navigation entre onglets et démarrage (hors ligne : service worker)

function show(view) {
  if (view === "search") { show("list"); $("#q").focus(); return; }
  if (S.view === "scan" && view !== "scan") stopScan();
  S.view = view;
  $$(".tab").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + view));
  $("#searchbar").hidden = view !== "list";
  if (view === "list") renderList();
  if (view === "scan") { $("#scan-result").innerHTML = ""; SC.last = null; startScan(); }
  if (view === "bought") renderBought();
  if (view === "settings") renderSettings();
}
$$(".tab").forEach((b) => b.addEventListener("click", () => show(b.dataset.view)));
document.addEventListener("click", (e) => {
  const g = e.target.closest("[data-goto]");
  if (g) show(g.dataset.goto);
});

// Après une modification : vue courante, fiche ouverte et budget
function refreshAll() {
  renderBudget();
  renderStand();
  if (S.view === "list") {
    const y = window.scrollY, shown = L.shown;
    renderList();
    while (L.shown < Math.min(shown, L.rows.length)) appendRows();
    window.scrollTo({ top: y });
  }
  if (S.view === "bought") renderBought();
  if (S.view === "settings") renderSettings();
  if (S.view === "scan") renderBatch();
  renderSheet();
}

(async function boot() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
    navigator.serviceWorker.addEventListener("message", (e) => {
      if (e.data?.type === "updated") toast("Nouvelle version de l'appli", { undo: () => location.reload(), label: "Recharger", duration: 15000 });
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") navigator.serviceWorker.controller?.postMessage({ type: "check" });
    });
  }
  // Achats et offres notés au salon : à protéger de l'effacement automatique d'Android dès le démarrage
  try { await navigator.storage?.persist?.(); } catch (e) {}
  await loadAll();
  $("#event").textContent = S.pack?.event?.replace("Pixel Days ", "") || "2027";
  restoreListPrefs();
  renderBudget();
  renderStand();
  applyWake();
  // Raccourcis de l'icône (appui long) : ?go=scan ou ?go=search
  const go = new URLSearchParams(location.search).get("go");
  if (go) history.replaceState(null, "", location.pathname);
  show(!S.pack ? "settings" : go === "scan" || go === "search" ? go : "list");
  startAutoSync();
  // Rappel d'export : au démarrage, au retour dans l'appli, et toutes les 10 min
  setTimeout(remindExport, 4000);
  setInterval(remindExport, 10 * 60000);
  document.addEventListener("visibilitychange", () => setTimeout(remindExport, 1500));
})();
