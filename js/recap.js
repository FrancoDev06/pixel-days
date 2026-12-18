"use strict";
// Bilan du salon : une image (1080 × 1350, format des réseaux) dessinée à partir des achats,
// à garder ou à partager (feuille de partage d'Android, sinon téléchargement)

const RC = { blob: null, url: null };
const RW = 1080, RH = 1350, PAD = 60;

function recapStats() {
  const list = purchases();
  const spent = list.reduce((a, x) => a + (x.e.price_paid || 0), 0);
  const withRef = list.filter((x) => x.saved != null);
  const saved = withRef.reduce((a, x) => a + x.saved, 0);
  const deal = withRef.filter((x) => x.saved > 0).sort((a, b) => b.saved - a.saved)[0] || null;
  const count = (key) => {
    const m = new Map();
    for (const x of list) { const k = key(x); if (k) m.set(k, (m.get(k) || 0) + 1); }
    return [...m].sort((a, b) => b[1] - a[1]);
  };
  const cons = count((x) => S.byKey.has(x.g.k) ? consoleName(x.g) : platName(x.g.p));
  const stands = count((x) => x.e.stand);
  const p1 = list.filter((x) => prioOf(wishOf(x.g)) === 1).length;
  return { list, spent, saved, withRef: withRef.length, deal, cons, stands, p1 };
}

// Texte coupé à la largeur, « … » au bout
function fit(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  while (text && ctx.measureText(text + "…").width > max) text = text.slice(0, -1);
  return text + "…";
}
function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
async function coverImage(k) {
  const blob = await DB.get("covers", k);
  if (!blob) return null;
  try { return await createImageBitmap(blob); } catch (e) { return null; }
}

async function drawRecap() {
  const st = recapStats();
  await Promise.all(["700 40px 'Space Grotesk'", "600 40px 'Space Grotesk'", "500 30px Inter", "700 30px 'JetBrains Mono'"]
    .map((f) => document.fonts?.load(f).catch(() => {})));
  const cv = document.createElement("canvas");
  cv.width = RW; cv.height = RH;
  const ctx = cv.getContext("2d");
  const DISP = "'Space Grotesk', Inter, sans-serif", MONO = "'JetBrains Mono', monospace";

  // Fond : même ambiance que l'appli (nuit, lueurs violette et cyan)
  ctx.fillStyle = "#0b0d12";
  ctx.fillRect(0, 0, RW, RH);
  for (const [x, y, r, c] of [[RW * .85, -80, 700, "rgba(124,92,255,.35)"], [-100, RH + 60, 650, "rgba(34,211,238,.18)"]]) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, RW, RH);
  }

  // En-tête
  const lg = ctx.createLinearGradient(PAD, 60, PAD + 72, 132);
  lg.addColorStop(0, "#7c5cff"); lg.addColorStop(1, "#22d3ee");
  ctx.fillStyle = lg; rounded(ctx, PAD, 60, 72, 72, 20); ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.save(); ctx.translate(PAD + 12, 72); ctx.scale(3, 3);
  ctx.fill(new Path2D("M3 3h3v1h1v1h2V4h1V3h3v1h1v4h-1v1h-1v1h-1v1h-1v1H9v1H7v-1H6v-1H5v-1H4V9H3V8H2V4h1z"));
  ctx.restore();
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#e8ebf3"; ctx.font = `700 44px ${DISP}`;
  ctx.fillText(S.pack?.event || EVENT, PAD + 96, 106);
  ctx.fillStyle = "#8b93a8"; ctx.font = `500 26px ${MONO}`;
  ctx.fillText("Mon bilan du salon", PAD + 96, 138);

  // Trois chiffres
  const tiles = [[fmt(st.list.length), st.list.length > 1 ? "jeux achetés" : "jeu acheté", "#e8ebf3"],
    [euro(st.spent), "dépensés", "#e8ebf3"],
    [st.withRef ? (st.saved >= 0 ? "+" : "−") + euro(Math.abs(st.saved)) : "—", st.saved >= 0 ? "économisés" : "au-dessus de la cote", st.saved >= 0 ? "#34d399" : "#f87171"]];
  const tw = (RW - PAD * 2 - 2 * 20) / 3;
  tiles.forEach(([v, l, c], i) => {
    const x = PAD + i * (tw + 20), y = 180;
    ctx.fillStyle = "rgba(21,25,34,.9)"; rounded(ctx, x, y, tw, 150, 26); ctx.fill();
    ctx.strokeStyle = "#252b3b"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = c; ctx.font = `700 54px ${DISP}`;
    ctx.fillText(fit(ctx, v, tw - 48), x + 24, y + 80);
    ctx.fillStyle = "#8b93a8"; ctx.font = `500 24px Inter, sans-serif`;
    ctx.fillText(fit(ctx, l, tw - 48), x + 24, y + 120);
  });

  // Mur de jaquettes : 4 colonnes jusqu'à 8 jeux, 6 au-delà (18 au plus, « +N » sur la dernière)
  const cols = st.list.length <= 8 ? 4 : 6, gap = cols === 4 ? 20 : 14;
  const cw = (RW - PAD * 2 - gap * (cols - 1)) / cols, ch = cw * 4 / 3;
  const max = cols * (cols === 4 ? 2 : 3), shown = st.list.slice(0, max), more = st.list.length - shown.length;
  const top = 370;
  const imgs = await Promise.all(shown.map((x) => coverImage(x.g.k)));
  shown.forEach((x, i) => {
    const cx = PAD + (i % cols) * (cw + gap), cy = top + Math.floor(i / cols) * (ch + gap);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10;
    ctx.fillStyle = "#1b2030"; rounded(ctx, cx, cy, cw, ch, 14); ctx.fill();
    ctx.restore();
    ctx.save(); rounded(ctx, cx, cy, cw, ch, 14); ctx.clip();
    const img = imgs[i];
    if (img) {
      const s = Math.max(cw / img.width, ch / img.height);
      ctx.drawImage(img, cx + (cw - img.width * s) / 2, cy + (ch - img.height * s) / 2, img.width * s, img.height * s);
    } else {
      ctx.fillStyle = "#5b6378"; ctx.font = `600 ${cols === 4 ? 24 : 18}px Inter, sans-serif`;
      const words = String(x.g.t).split(" "), lines = [];
      let line = "";
      for (const w of words) { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > cw - 20) { lines.push(line); line = w; } else line = t; }
      lines.push(line);
      lines.slice(0, 5).forEach((l, j) => ctx.fillText(fit(ctx, l, cw - 20), cx + 10, cy + 36 + j * (cols === 4 ? 30 : 23)));
    }
    if (more > 0 && i === shown.length - 1) {
      ctx.fillStyle = "rgba(11,13,18,.78)"; ctx.fillRect(cx, cy, cw, ch);
      ctx.fillStyle = "#fff"; ctx.font = `700 ${cols === 4 ? 56 : 42}px ${DISP}`; ctx.textAlign = "center";
      ctx.fillText(`+${more + 1}`, cx + cw / 2, cy + ch / 2 + 16); ctx.textAlign = "left";
    }
    ctx.restore();
  });
  const rows = Math.ceil(shown.length / cols);
  let y = top + rows * (ch + gap) + 30;

  // En bas : meilleure affaire, consoles, stand préféré
  const lines = [];
  if (st.deal) lines.push(["Meilleure affaire", `${st.deal.g.t} : ${euro(st.deal.e.price_paid)} au lieu de ${euro(st.deal.ref.v)}`]);
  if (st.cons.length) lines.push([st.cons.length > 1 ? `${st.cons.length} consoles` : "Console", st.cons.slice(0, 4).map(([n, c]) => `${n} ×${c}`).join(" · ")]);
  if (st.p1) lines.push(["Indispensables", `${st.p1} trouvé${st.p1 > 1 ? "s" : ""}`]);
  else if (st.stands.length && st.stands[0][1] > 1) lines.push(["Stand préféré", `${st.stands[0][0]} (${st.stands[0][1]} jeux)`]);
  for (const [k, v] of lines) {
    if (y > RH - 110) break;
    ctx.fillStyle = "#8b93a8"; ctx.font = `600 22px ${MONO}`;
    ctx.fillText(k.toUpperCase(), PAD, y);
    ctx.fillStyle = "#e8ebf3"; ctx.font = `600 32px ${DISP}`;
    ctx.fillText(fit(ctx, v, RW - PAD * 2), PAD, y + 42);
    y += 96;
  }
  ctx.fillStyle = "#5b6378"; ctx.font = `500 22px ${MONO}`;
  ctx.fillText(new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) + " · Pixel Days", PAD, RH - 44);

  return new Promise((ok) => cv.toBlob(ok, "image/png"));
}

async function openRecap() {
  if (!purchases().length) return;
  $("#recap-msg").textContent = "Préparation…";
  $("#recap-img").removeAttribute("src");
  $("#recap").hidden = false;
  history.pushState({ recap: true }, "");
  RC.blob = await drawRecap();
  if (RC.url) URL.revokeObjectURL(RC.url);
  RC.url = URL.createObjectURL(RC.blob);
  $("#recap-img").src = RC.url;
  $("#recap-msg").textContent = "";
}
function closeRecap(fromHistory) {
  if ($("#recap").hidden) return;
  $("#recap").hidden = true;
  if (!fromHistory && history.state?.recap) history.back();
}
async function shareRecap() {
  if (!RC.blob) return;
  const name = `pixel-days-bilan-${new Date().toISOString().slice(0, 10)}.png`;
  const file = new File([RC.blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "Mon bilan Pixel Days" }); return; }
    catch (e) { if (e.name === "AbortError") return; }
  }
  const a = document.createElement("a");
  a.href = RC.url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  toast("Image enregistrée dans Téléchargements");
}

$("#recap-open").addEventListener("click", openRecap);
$("#recap-close").addEventListener("click", () => closeRecap());
$("#recap-share").addEventListener("click", shareRecap);
window.addEventListener("popstate", () => closeRecap(true));
