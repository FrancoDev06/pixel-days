// Tests sans dépendance : node --test tests/
// Les scripts de l'appli sont chargés tels quels dans un contexte isolé (pas de DOM : seules les fonctions sont testées).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deflateRawSync, crc32 } from "node:zlib";
import vm from "node:vm";

function load(...files) {
  const ctx = vm.createContext({ Blob, Response, DecompressionStream, TextDecoder, console, Date, navigator: {}, setTimeout: () => 0, clearTimeout: () => {} });
  if (files.includes("data.js")) files.splice(files.indexOf("data.js") + 1, 0, "sync.js");
  for (const f of files) vm.runInContext(readFileSync(new URL(`../js/${f}`, import.meta.url), "utf8"), ctx, { filename: f });
  return (expr) => vm.runInContext(expr, ctx);
}

/* ------------------------------------------------------------------ lecture du pack (zip) */
// Petit zip : un fichier stocké (comme les jaquettes) et un fichier compressé (comme data.json)
function makeZip(files) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const { name, data, deflate } of files) {
    const raw = Buffer.from(data), body = deflate ? deflateRawSync(raw) : raw, nm = Buffer.from(name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(deflate ? 8 : 0, 8);
    head.writeUInt32LE(crc32(raw), 14); head.writeUInt32LE(body.length, 18); head.writeUInt32LE(raw.length, 22);
    head.writeUInt16LE(nm.length, 26);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(deflate ? 8 : 0, 10);
    cd.writeUInt32LE(crc32(raw), 16); cd.writeUInt32LE(body.length, 20); cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(nm.length, 28); cd.writeUInt32LE(offset, 42);
    locals.push(head, nm, body);
    centrals.push(cd, nm);
    offset += 30 + nm.length + body.length;
  }
  const cdBuf = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(offset, 16);
  return new Blob([Buffer.concat([...locals, cdBuf, end])]);
}

test("le zip du pack se lit, fichier stocké et fichier compressé", async () => {
  const run = load("zip.js");
  const json = JSON.stringify({ app: "pixel-days", games: Array.from({ length: 200 }, (_, i) => ({ t: "Jeu " + i })) });
  const file = makeZip([{ name: "data.json", data: json, deflate: true }, { name: "covers/15/1.webp", data: "RIFFwebp" }]);
  const Zip = run("Zip"), zip = await Zip.open(file);
  assert.equal(await Zip.text(zip, "data.json"), json);
  const cover = await Zip.blob(zip, zip.entries.get("covers/15/1.webp"), "image/webp");
  assert.equal(await cover.text(), "RIFFwebp");
  await assert.rejects(Zip.open(new Blob(["pas un zip du tout, vraiment pas"])), /pas un zip/);
});

/* ------------------------------------------------------------------ données */
const PACK = {
  app: "pixel-days", version: 1, preferred: "EU",
  platforms: [
    { id: 100153, name: "Super Nintendo (PAL)", moby: "SNES" },
    { id: 100151, name: "Super Famicom (JAP)", moby: "SNES" },
    { id: 9, name: "Saturn", moby: "SEGA Saturn" },
  ],
  games: [
    { p: 100153, g: 7, t: "Mega Man X", w: { region: "EU", priority: 1 } },
    { p: 100151, g: -8, t: "Rockman X", fa: 7, w: { region: "JP" } },   // même jeu, autre numéro : réuni par fa
    { p: 100151, g: 12, t: "Final Fantasy VII" },
    { p: 9, g: 3, t: "Panzer Dragoon", r: ["JP", "EU"], w: { region: "JP", condition: "complet" } },
  ],
};
function withPack() {
  const run = load("core.js", "data.js");
  run("S").edits = new Map();
  run("setPack")(structuredClone(PACK));
  return run;
}

test("recherche : chiffres romains, accents et & ramenés à une forme simple", () => {
  const run = load("core.js", "data.js");
  assert.equal(run("norm")("Final Fantasy VII"), "final fantasy 7");
  assert.equal(run("norm")("Pokémon Rouge & Bleu"), "pokemon rouge and bleu");
});

test("les éditions d'un même jeu sont réunies grâce à la clé du PC", () => {
  const run = withPack(), S = run("S");
  const mmx = S.byKey.get("100153/7"), rockman = S.byKey.get("100151/-8");
  assert.equal(mmx.f, rockman.f);
  assert.equal(run("familyOf")(mmx).length, 2);
  assert.notEqual(S.byKey.get("100151/12").f, mmx.f);
});

test("console d'une seule région : l'édition est celle de la console", () => {
  const run = withPack(), S = run("S"), wantRegion = run("wantRegion");
  const g = S.byKey.get("100153/7");
  assert.equal(wantRegion(g, { region: "JP" }), "EU");          // ancien choix JAP sur une SNES PAL : ignoré
  assert.equal(wantRegion(S.byKey.get("9/3"), { region: "JP" }), "JP");   // Saturn : le choix reste libre
});

test("je n'en veux plus : hors de ma liste, puis exporté comme retiré", () => {
  const run = withPack(), S = run("S");
  const g = S.byKey.get("9/3");
  S.edits.set(g.k, { p: 9, g: 3, title: g.t, priority: 1, removed: 1, changed_at: 5 });
  assert.equal(run("wishOf")(g), null);
  const items = run("exportPayload")().items;
  assert.deepEqual(JSON.parse(JSON.stringify(items)), [{ p: 9, g: 3, title: "Panzer Dragoon", removed: 1 }]);
  // Je le veux de nouveau : il revient tel que dans le pack, sans « ajouté au salon »
  Object.assign(S.edits.get(g.k), run("wantAgain")(g));
  assert.equal(run("wishOf")(g).condition, "complet");
  assert.equal(run("exportPayload")().items[0].removed, undefined);
});

test("changements pas encore exportés", () => {
  const run = withPack(), S = run("S");
  S.edits.set("9/3", { p: 9, g: 3, bought: 1, changed_at: 100 });
  S.offers.push({ p: 9, g: 3, price: 20, at: 200 }, { p: 9, g: 3, price: 25, at: 50, fromPack: true });
  assert.equal(run("unsavedCount")(), 2);
  S.settings.exported_at = 150;
  assert.equal(run("unsavedCount")(), 1);
});

test("pack refusé s'il n'est pas un pack Pixel Days ou s'il est plus récent que l'appli", () => {
  const check = load("core.js", "data.js")("checkPack");
  assert.doesNotThrow(() => check({ app: "pixel-days", version: 1 }));
  assert.throws(() => check({ app: "autre" }), /pas un pack/);
  assert.throws(() => check({ app: "pixel-days", version: 2 }), /plus récent/);
});

test("synchro Wi-Fi : adresse complétée, code envoyé, erreur du PC lisible", async () => {
  const run = load("core.js", "data.js");
  const base = run("wifiBase");
  assert.equal(base("192.168.1.20"), "http://192.168.1.20:8766");
  assert.equal(base(" http://192.168.1.20:9000/ "), "http://192.168.1.20:9000");
  assert.equal(base("192,168,1,12 : 8766"), "http://192.168.1.12:8766");
  assert.equal(base("192.168.1.12;8766"), "http://192.168.1.12:8766");
  assert.throws(() => base(""), /adresse/);
  assert.throws(() => base("192.168.1"), /mal écrite/);
  const calls = [];
  run("globalThis").fetch = async (url, init) => {
    calls.push([url, init]);
    return init.headers["X-Pixel-Days-Key"] === "AB12CD34"
      ? new Response("{}") : new Response('{"error": "code de synchro incorrect"}', { status: 401 });
  };
  const wf = run("wifiFetch");
  await wf("http://pc:8766", " ab12cd34 ", "/pixeldays/hello");
  assert.equal(calls[0][0], "http://pc:8766/pixeldays/hello");
  assert.equal(calls[0][1].targetAddressSpace, "local");
  await assert.rejects(wf("http://pc:8766", "faux", "/pixeldays/hello"), /code de synchro incorrect/);
  run("globalThis").fetch = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(wf("http://pc:8766", "x", "/pixeldays/hello"), /injoignable/);
});

test("ordre alphabétique : X-Men reste à la lettre X, les chiffres sous #", () => {
  const run = load("core.js", "data.js");
  assert.equal(run("sortKey")("X-Men: Mutant Apocalypse"), "x men mutant apocalypse");
  assert.equal(run("letterOf")({ s: run("sortKey")("X-Men") }), "X");
  assert.equal(run("letterOf")({ s: run("sortKey")("10,000 Bullets") }), "#");
  assert.equal(run("letterOf")({ s: run("sortKey")("Ōkami") }), "O");
});

test("je l'ai déjà ? acheté au salon, dans ma collection, recherché, pas recherché", () => {
  const run = withPack(), S = run("S"), statusOf = run("statusOf");
  const mmx = S.byKey.get("100153/7"), rockman = S.byKey.get("100151/-8"), ff7 = S.byKey.get("100151/12");
  assert.equal(statusOf(ff7).k, "no");
  assert.equal(statusOf(mmx).k, "want");
  assert.equal(statusOf(rockman).prio, 1);                  // l'édition la plus voulue de la famille compte
  // Édition JAP dans ma collection depuis longtemps : déjà à moi, l'édition PAL reste recherchée
  S.byKey.get("100151/-8").w.bought = 1;
  S.byKey.get("100151/-8").w.bought_at = 1e9;
  let st = statusOf(mmx);
  assert.equal(st.k, "own");
  assert.equal(st.wanted, mmx);
  // Achetée au salon avec le téléphone
  S.edits.set(mmx.k, { p: 100153, g: 7, bought: 1, bought_at: Date.now() / 1000 });
  st = statusOf(rockman);
  assert.equal(st.k, "today");
  assert.equal(st.g, mmx);
});

test("il me reste à trouver : un exemplaire par jeu, au prix max sinon à la cote", () => {
  const run = withPack(), S = run("S");
  S.byKey.get("100153/7").w.price_max = 40;
  S.byKey.get("9/3").e = { JP: { complet: [55, 3, 0] } };
  const left = run("remaining")();
  assert.equal(left[1].n, 1);                 // Mega Man X et Rockman X : un seul jeu
  assert.equal(left[1].sum, 40);
  assert.equal(left[2].n, 0);                 // sans priorité n'est pas « envie »
  assert.equal(left[4].n, 1);                 // Panzer Dragoon, sans priorité, à la cote eBay du complet JAP
  assert.equal(left[4].sum, 55);
  S.edits.set("9/3", { p: 9, g: 3, bought: 1, bought_at: 1 });
  assert.equal(run("remaining")()[4].n, 0);
  assert.equal(run("remaining")((g) => g.p === 9)[1].n, 0);
});

test("trier un par un : sans priorité, tout revoir, ajouter, les mieux notés d'abord", () => {
  const run = withPack(), S = run("S");
  // Pas de page : juste de quoi charger tri.js
  run(`var document = { querySelector: () => ({ addEventListener() {} }), querySelectorAll: () => [], addEventListener() {} };
       var window = { addEventListener() {} };`);
  run(readFileSync(new URL("../js/tri.js", import.meta.url), "utf8"));
  const TR = run("TR"), queue = () => [...run("triQueue()")];
  const snes = S.byKey.get("100153/7").f, saturn = S.byKey.get("9/3").f, ff7 = S.byKey.get("100151/12").f;
  TR.mode = "new";
  assert.deepEqual(queue(), [saturn]);           // Mega Man X a déjà une priorité
  TR.mode = "all";
  assert.deepEqual(queue(), [snes, saturn]);     // A–Z sans note
  S.byKey.get("9/3").sc = 8.4;
  assert.deepEqual(queue(), [saturn, snes]);     // mieux noté d'abord
  S.settings.tri_seen = [saturn];
  assert.deepEqual(queue(), [snes]);             // déjà revu : la reprise continue après
  TR.mode = "add";
  assert.deepEqual(queue(), [ff7]);
  assert.equal(run("triLead")(S.families.get(ff7)).t, "Final Fantasy VII");
  S.edits.set("100151/12", { p: 100151, g: 12, skipped: 1 });
  assert.deepEqual(queue(), []);                 // écarté sur le téléphone : n'est plus proposé…
  TR.skipped = true;
  assert.deepEqual(queue(), [ff7]);              // … sauf si je demande à revoir les écartés
  TR.skipped = false;
  S.edits.delete("100151/12");
  S.byKey.get("100151/12").skip = 1;
  assert.deepEqual(queue(), []);                 // écarté sur le PC (« Pas pour l'instant »)
  S.edits.set("100151/12", { p: 100151, g: 12, skipped: 1 });
  assert.equal(run("exportPayload")().items.find((i) => i.g === 12).skipped, 1);   // le PC l'écarte aussi
  TR.mode = "all"; TR.c = "9"; S.settings.tri_seen = [];
  assert.deepEqual(queue(), [saturn]);           // une seule console
  // Édition voulue montrée en premier : Mega Man X (indispensable) plutôt que Rockman X
  assert.equal(run("triLead")(S.families.get(snes)).t, "Mega Man X");
});

test("ajouter un par un : voulu sans priorité, annulable, compté sur sa console, exporté tel quel", async () => {
  const run = withPack(), S = run("S");
  run(`var document = { querySelector: () => ({ addEventListener() {} }), querySelectorAll: () => [], addEventListener() {} };
       var window = { addEventListener() {} };
       var DB = { put: async () => {}, del: async () => {} };`);
  run(readFileSync(new URL("../js/tri.js", import.meta.url), "utf8"));
  const list = readFileSync(new URL("../js/list.js", import.meta.url), "utf8");
  run(/function leftByConsole[\s\S]*?\n}/.exec(list)[0]);
  const ff7 = S.byKey.get("100151/12"), count = () => run("leftByConsole()").get("100151") || 0;
  assert.equal(count(), 1);                      // Rockman X, sur Super Famicom
  const step = await run("applyAct")(ff7.f, "want", "add");
  assert.equal(run("wishOf")(ff7).priority, null);
  assert.equal(run("prioOf")(run("wishOf")(ff7)), 4);
  assert.equal(run("statusOf")(ff7).label, "Recherché");
  assert.equal(count(), 2);
  const item = run("exportPayload")().items[0];
  assert.equal(item.priority, null);
  assert.equal(item.removed, undefined);
  await run("revertStep")(step);
  assert.equal(run("wishOf")(ff7), null);
  assert.equal(count(), 1);
});

test("consoles par région : SNES PAL et Super Famicom ont chacune leur liste et leur nombre", async () => {
  const run = withPack(), S = run("S");
  run(`var document = { querySelector: () => ({ addEventListener() {} }), querySelectorAll: () => [], addEventListener() {} };
       var window = { addEventListener() {} };
       var DB = { put: async () => {}, del: async () => {} };`);
  run(readFileSync(new URL("../js/tri.js", import.meta.url), "utf8"));
  run(/function leftByConsole[\s\S]*?\n}/.exec(readFileSync(new URL("../js/list.js", import.meta.url), "utf8"))[0]);
  const TR = run("TR"), PAL = "100153", SFC = "100151", mmx = S.byKey.get("100153/7"), rock = S.byKey.get("100151/-8");
  const queue = (c) => { TR.c = c; return [...run("triQueue()")]; };
  assert.deepEqual([...S.plats.values()], ["Saturn", "SNES PAL", "Super Famicom JAP"]);
  // Le même jeu voulu en PAL et en JAP : un sur chaque console, un seul au total
  const n = run("leftByConsole()");
  assert.deepEqual([n.get(PAL), n.get(SFC), n.get("9"), n.total], [1, 1, 1, 2]);
  // Non sur Super Famicom : l'édition PAL reste voulue, et le jeu n'est reproposé nulle part sans raison
  await run("applyAct")(rock.f, "no", "new", null, SFC);
  assert.equal(run("wishOf")(rock), null);
  assert.equal(run("wishOf")(mmx).priority, 1);
  TR.mode = "add";
  assert.deepEqual(queue(PAL), []);
  assert.deepEqual(queue(SFC), [S.byKey.get("100151/12").f]);   // Rockman X écarté
  TR.skipped = true;
  assert.equal(queue(SFC).length, 2);
  // Je le veux sur Super Famicom : seulement cette édition
  await run("applyAct")(rock.f, "want", "add", "loose", SFC);
  assert.ok(run("wishOf")(rock));
  assert.equal(S.edits.has(mmx.k), false);
  // Revu sur PAL : encore à revoir sur Super Famicom
  TR.mode = "all";
  S.settings.tri_seen = [];
  await run("applyAct")(mmx.f, "skip", "all", null, PAL);
  assert.deepEqual(queue(PAL), []);
  assert.ok(queue(SFC).includes(rock.f));
});

test("ajouter par région et par état : seulement les cases touchées, chacune dans son état", async () => {
  const run = withPack(), S = run("S"), TR = (run(`var document = { querySelector: () => ({ addEventListener() {} }), querySelectorAll: () => [], addEventListener() {} };
       var window = { addEventListener() {} };
       var DB = { put: async () => {}, del: async () => {} };`), run(readFileSync(new URL("../js/tri.js", import.meta.url), "utf8")), run("TR"));
  run(/function leftByConsole[\s\S]*?\n}/.exec(readFileSync(new URL("../js/list.js", import.meta.url), "utf8"))[0]);
  const mmx = S.byKey.get("100153/7"), rock = S.byKey.get("100151/-8"), wishOf = run("wishOf"), wantCond = run("wantCond");
  assert.equal(S.fams.get("m:SNES"), "SNES · toutes régions");
  assert.deepEqual([...run("consoleChoices()")].map(([c]) => c), ["9", "m:SNES", "100153", "100151"]);
  assert.equal(run("leftByConsole()").get("m:SNES"), 1);      // PAL et JAP : un seul jeu
  for (const g of [mmx, rock]) await run("putEdit")(g, { removed: 1 });
  Object.assign(TR, { mode: "add", c: "m:SNES" });
  assert.ok([...run("triQueue()")].includes(mmx.f));
  assert.equal([...run("triFam")(mmx.f)].length, 2);
  // PAL complet et JAP cartmod
  const step = await run("applyAct")(mmx.f, "want", "add", run(`new Map([["100153/7", new Map([["complet", "12,50"]])], ["100151/-8", new Map([["cartmod", ""]])]])`), "m:SNES");
  assert.deepEqual([wantCond(wishOf(mmx)), wantCond(wishOf(rock))], ["complet", "cartmod"]);
  assert.equal(wishOf(mmx).price_max, 12.5);                  // mon prix, tapé sur la grille
  assert.equal(run("exportPayload")().items.find((i) => i.g === 7).price_max, 12.5);
  assert.equal(S.edits.get("100151/-8").price_max, undefined);
  await run("revertStep")(step);
  // PAL seul : l'édition JAP n'est pas voulue
  await run("applyAct")(mmx.f, "want", "add", run(`new Map([["100153/7", new Map([["boxed", ""]])]])`), "m:SNES");
  assert.equal(wantCond(wishOf(mmx)), "boxed");
  assert.equal(wishOf(rock), null);
  assert.ok(![...run("triQueue()")].includes(mmx.f));
});

test("plusieurs choix pour un jeu : loose à 60 € ou complet à 130 €", async () => {
  const run = withPack(), S = run("S"), g = S.byKey.get("100153/7"), wishOf = run("wishOf");
  run(`var document = { querySelector: () => ({ addEventListener() {} }), querySelectorAll: () => [], addEventListener() {} };
       var window = { addEventListener() {} };
       var DB = { put: async () => {}, del: async () => {} };`);
  run(readFileSync(new URL("../js/tri.js", import.meta.url), "utf8"));
  const wants = () => run("wantsOf")(wishOf(g)).map((x) => `${x.c} ${x.price}`).join(", ");
  await run("putEdit")(g, { removed: 1 });
  // Cases touchées dans le désordre : rangées, le premier choix au format du PC
  await run("applyAct")(g.f, "want", "add", run(`new Map([["100153/7", new Map([["complet", "130"], ["loose", "60"]])]])`), "100153");
  assert.equal(wants(), "loose 60, complet 130");
  const item = run("exportPayload")().items.find((i) => i.g === 7);
  assert.equal(JSON.stringify([item.condition, item.price_max, item.alts]), '["loose",60,[{"c":"complet","price":130}]]');
  assert.equal(run("condText")(wishOf(g)), "Loose ou Complet");
  // Un prix demandé se juge dans l'état de l'exemplaire
  const cls = (p, c) => run("priceClass")(p, g, undefined, c);
  assert.deepEqual([cls(100, "loose"), cls(100, "complet"), cls(100), cls(55)], ["bad", "good", "bad", "good"]);
  S.offers = [{ p: g.p, g: g.g, price: 70, at: 1, c: "loose" }, { p: g.p, g: g.g, price: 100, at: 2, c: "complet" }];
  assert.equal(run("bestOffer")(g).price, 100);
  assert.deepEqual(["loose", "complet"].map((c) => { const h = run("haggle")(g, undefined, c); return [h.asked, h.top].join("/"); }), ["70/60", "100/130"]);
  // Autres états : le prix de ceux que je garde ne change pas, le premier passe à la suite
  await run("applyAct")(g.f, "2", "new", ["complet", "cartmod"], "100153");
  assert.equal(wants(), "complet 130, cartmod null");
  // Un seul état : plus d'autre choix
  await run("applyAct")(g.f, "2", "new", "complet", "100153");
  assert.equal(wants(), "complet 130");
  assert.equal(S.edits.get(g.k).alts, null);
  // Revenu du PC : texte JSON ; acheté : seul compte l'exemplaire
  assert.equal(run("wantsOf")({ condition: "loose", alts: '[{"c":"boxed","price":80}]' }).length, 2);
  assert.equal(run("wantsOf")({ condition: "loose", bought: 1, alts: [{ c: "boxed", price: 80 }] }).length, 1);
});

test("état voulu : loose, boxed ou complet, au format du PC", async () => {
  const run = withPack(), S = run("S"), wantCond = run("wantCond");
  run(`var document = { querySelector: () => ({ addEventListener() {} }), querySelectorAll: () => [], addEventListener() {} };
       var window = { addEventListener() {} };
       var DB = { put: async () => {}, del: async () => {} };`);
  run(readFileSync(new URL("../js/tri.js", import.meta.url), "utf8"));
  const ff7 = S.byKey.get("100151/12"), pd = S.byKey.get("9/3"), apply = run("applyAct");
  for (const c of ["loose", "boxed", "complet", "cartmod"]) {
    const step = await apply(ff7.f, "want", "add", c);
    assert.equal(wantCond(run("wishOf")(ff7)), c);
    const item = run("exportPayload")().items[0];
    assert.deepEqual([item.condition, item.no_manual, item.repro],
      [c === "loose" || c === "cartmod" ? "loose" : "complet", c === "boxed" ? 1 : 0, c === "cartmod" ? 1 : 0]);
    await run("revertStep")(step);
  }
  // Jeu déjà voulu : état gardé si je n'y touche pas, changé même avec « Garder »
  await apply(pd.f, "2", "new");
  assert.equal(wantCond(run("wishOf")(pd)), "complet");
  await apply(pd.f, "skip", "new", "boxed");
  assert.equal(wantCond(run("wishOf")(pd)), "boxed");
  // La cote « complet » n'est jamais montrée pour un boxed
  pd.e = { JP: { complet: [55, 3, 0] } };
  assert.equal(run("refPrice")(pd), null);
  // Acheté sans notice : l'exemplaire est « Boxed »
  assert.equal(run("ownCond")({ condition: "complet", no_manual: 1, bought: 1 }), "Boxed");
  // Cartmod : jamais la cote d'un original, voulu ou possédé
  pd.e = { JP: { loose: [20, 3, 0], complet: [55, 3, 0] } };
  await apply(pd.f, "skip", "new", "cartmod");
  assert.equal(run("refPrice")(pd), null);
  assert.equal(run("ownCond")({ condition: "loose", repro: 1, bought: 1 }), "Cartmod");
  // Jeu déjà à moi, état corrigé sans date d'achat : ni « acheté au salon », ni dans le budget
  await run("putEdit")(pd, { bought: 1, bought_at: null, bought_condition: "loose", repro: 1 });
  assert.equal(run("statusOf")(pd).k, "own");
  assert.equal(run("purchases()").length, 0);
});

test("trier un par un : note minimale, et réinitialiser une console ou tout", () => {
  const run = withPack(), S = run("S");
  run(`var document = { querySelector: () => ({ addEventListener() {} }), querySelectorAll: () => [], addEventListener() {} };
       var window = { addEventListener() {} };`);
  run(readFileSync(new URL("../js/tri.js", import.meta.url), "utf8"));
  const TR = run("TR"), plan = (k, c = "") => JSON.parse(JSON.stringify(run("resetPlan")(k, c).map(([g, ch]) => [g.k, ch])));
  const saturn = S.byKey.get("9/3").f;
  TR.mode = "all";
  S.byKey.get("9/3").sc = 8.4;
  TR.min = 8;
  assert.deepEqual([...run("triQueue()")], [saturn]);   // Mega Man X n'a pas de note : écarté du filtre
  TR.min = 0;

  // Repartir sans priorité : seulement les jeux qui en ont une (Mega Man X du pack)
  assert.deepEqual(plan("blank"), [["100153/7", { priority: null }]]);
  assert.deepEqual(plan("blank", "9"), []);
  // Vider : toutes les éditions voulues ; un jeu ajouté sur le téléphone est simplement oublié
  S.edits.set("100151/12", { p: 100151, g: 12, added: true, priority: 2 });
  assert.deepEqual(plan("empty", "100151"), [["100151/-8", { removed: 1 }], ["100151/12", null]]);
  // Annuler mes choix : ce que le téléphone a noté, sauf les achats
  S.edits.set("9/3", { p: 9, g: 3, bought: 1, bought_at: 1 });
  assert.deepEqual(plan("undo"), [["100151/12", null]]);
  assert.deepEqual(plan("undo", "9"), []);
  assert.deepEqual(plan("empty", "9"), []);   // déjà acheté : jamais touché
  assert.equal(run("planGames")(run("resetPlan")("empty", "")), 2);   // Mega Man X et Rockman X : un seul jeu
});

test("vidéo du jeu : recherche YouTube avec le titre et la console", () => {
  const run = withPack(), S = run("S");
  const url = run("videoUrl")(S.byKey.get("100151/-8"));
  assert.equal(url, "https://www.youtube.com/results?search_query=Rockman%20X%20Super%20Nintendo%20gameplay");
});

/* ------------------------------------------------------------------ au stand */
test("titres : une seule passe donne la même recherche et le même tri qu'avant", () => {
  const run = load("core.js", "data.js");
  const keys = run("titleKeys");
  assert.deepEqual([...keys("Final Fantasy VII")], ["final fantasy 7", "final fantasy vii"]);
  assert.deepEqual([...keys("Pokémon Rouge & Bleu")], ["pokemon rouge and bleu", "pokemon rouge bleu"]);
  assert.deepEqual([...keys("X-Men")], ["10 men", "x men"]);
  assert.deepEqual([...keys("")], ["", ""]);
});

test("lot : le total réparti selon la cote, au centime près", () => {
  const run = withPack(), S = run("S");
  S.byKey.get("100153/7").e = { EU: { loose: [30, 4, 0] } };   // Mega Man X : cote 30 €
  S.byKey.get("9/3").e = { JP: { complet: [10, 2, 0] } };       // Panzer Dragoon : cote 10 €
  const split = run("splitLot");
  const parts = split([S.byKey.get("100153/7"), S.byKey.get("9/3")], 20);
  assert.deepEqual([...parts], [15, 5]);
  // Sans cote : la moyenne des autres ; la somme est toujours le total
  const three = split([S.byKey.get("100153/7"), S.byKey.get("9/3"), S.byKey.get("100151/12")], 10);
  assert.equal(Math.round(three.reduce((a, b) => a + b, 0) * 100), 1000);
  assert.ok(three[0] > three[1]);
});

test("prix à proposer : sous la cote, plafonné à mon max, et rien à négocier si l'offre est déjà bonne", () => {
  const run = withPack(), S = run("S");
  const g = S.byKey.get("100153/7");
  g.e = { EU: { loose: [40, 4, 0] } };
  assert.deepEqual({ ...run("haggle")(g) }, { open: 30, top: 40, topSrc: "cote", asked: null, fine: false });
  S.edits.set(g.k, { p: g.p, g: g.g, price_max: 25 });
  const h = run("haggle")(g);
  assert.equal(h.open, 18);
  assert.equal(h.top, 25);
  assert.equal(h.topSrc, "max");
  S.offers.push({ p: g.p, g: g.g, price: 12, at: 1 });
  assert.equal(run("haggle")(g).fine, true);
  assert.equal(run("haggle")(S.byKey.get("100151/12")), null);   // aucun repère
});

test("prix en un appui : offre vue, max, cote, puis des montants ronds autour", () => {
  const run = withPack(), S = run("S");
  const g = S.byKey.get("100153/7");
  g.e = { EU: { loose: [38.4, 4, 0] } };
  S.edits.set(g.k, { p: g.p, g: g.g, price_max: 30 });
  S.offers.push({ p: g.p, g: g.g, price: 35, at: 1 });
  const { named, round } = run("quickPrices")(g);
  assert.deepEqual([...named.map((x) => `${x.l} ${x.v}`)], ["vu 35", "max 30", "cote 38"]);
  assert.equal(round.length, 6);
  assert.ok(round.includes(25) && round.includes(40) && !round.includes(30));
});

test("mode stand : offres et achats du stand, stands récents", () => {
  const run = withPack(), S = run("S");
  S.offers.push({ p: 9, g: 3, price: 20, stand: "b12", at: 10 }, { p: 100153, g: 7, price: 50, stand: "C3", at: 20 });
  S.edits.set("100151/12", { p: 100151, g: 12, bought: 1, bought_at: 30, price_paid: 8, stand: "B12", changed_at: 30 });
  const act = run("standActivity")("B12");
  assert.deepEqual([...act.offers.map((x) => x.g.t)], ["Panzer Dragoon"]);
  assert.deepEqual([...act.bought.map((x) => x.g.t)], ["Final Fantasy VII"]);
  assert.deepEqual([...run("recentStands")()], ["B12", "C3"]);
});

test("rappel d'export : seulement pour des achats ou offres pas sauvegardés depuis 2 h", () => {
  const run = withPack(), S = run("S");
  assert.equal(run("exportDue")(10000), 0);
  S.edits.set("9/1", { p: 9, g: 1, added: true, price_max: 60, changed_at: 500 });   // choix de wishlist : jamais de rappel
  assert.equal(run("exportDue")(500 + 9 * 3600), 0);
  S.edits.set("9/3", { p: 9, g: 3, bought: 1, bought_at: 1000, changed_at: 1000 });
  assert.equal(run("exportDue")(1000 + 3600), 0);
  assert.equal(run("exportDue")(1000 + 3 * 3600), 3);
  S.settings.exported_at = 2000;
  assert.equal(run("exportDue")(1000 + 3 * 3600), 0);
});

/* ------------------------------------------------------------------ mêmes choix sur le PC et le téléphone */
// Une copie de l'appli reliée à un faux MobyVault, qui garde la version commune comme pixeldays/share.py
function device(hub) {
  const run = load("core.js", "data.js");
  run(`var refreshAll = () => {}, toast = () => {}, DB = { put: async () => {}, putMany: async () => {}, del: async () => {}, tx: async () => 1 };
       setPack({ preferred: "EU", platforms: [{ id: 9, name: "Mega Drive" }], games: [{ p: 9, g: 3, t: "Sonic", w: { priority: 3 } }, { p: 9, g: 4, t: "Columns", w: {} }] })`);
  run("globalThis").fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    hub.rev++;
    for (const r of body.records) if (!hub.all.has(r.k) || r.at > hub.all.get(r.k).at) hub.all.set(r.k, { ...r, rev: hub.rev });
    const since = body.id === hub.id ? body.rev : 0;
    return new Response(JSON.stringify({ id: hub.id, rev: hub.rev, received: body.records.length, records: [...hub.all.values()].filter((r) => r.rev > since) }));
  };
  const S = run("S");
  return { S, run, game: (g) => S.byKey.get(`9/${g}`), sync: () => run("shareSync")("http://pc", "x") };
}

test("synchro : le téléphone reprend les choix du PC, le plus récent gagne, les siens restent", async () => {
  const hub = { id: "a", rev: 0, all: new Map() }, pc = device(hub), tel = device(hub);
  tel.S.edits.set("9/3", { p: 9, g: 3, priority: 2, changed_at: 100 });
  tel.S.edits.set("9/4", { p: 9, g: 4, priority: 2, changed_at: 100 });
  await pc.run("putEdit")(pc.game(3), { priority: 1 });
  await pc.run("saveSettings")({ budget: 400 });
  await pc.sync(); await tel.sync(); await pc.sync();
  for (const d of [pc, tel]) {
    assert.equal(d.S.edits.get("9/3").priority, 1);
    assert.equal(d.S.edits.get("9/4").priority, 2);
    assert.equal(d.S.settings.budget, 400);
  }
  assert.equal((await tel.sync()).got, 0);
});

test("synchro : une annulation et une offre supprimée le sont aussi sur l'autre appareil", async () => {
  const hub = { id: "a", rev: 0, all: new Map() }, pc = device(hub), tel = device(hub);
  const before = await pc.run("putEdit")(pc.game(3), { removed: 1 });
  await pc.run("addOffer")(pc.game(4), 20, "B12");
  await pc.sync(); await tel.sync();
  assert.equal(tel.run("wishOf")(tel.game(3)), null);
  assert.equal(tel.S.offers.length, 1);
  await pc.run("restoreEdit")(pc.game(3), before);
  await tel.run("removeOffer")(tel.S.offers[0]);
  await pc.sync(); await tel.sync(); await pc.sync();
  assert.equal(tel.run("wishOf")(tel.game(3)).priority, 3);
  assert.equal(pc.S.offers.length, 0);
});

test("synchro : version commune recréée sur le PC, tout est renvoyé", async () => {
  const hub = { id: "a", rev: 0, all: new Map() }, pc = device(hub);
  pc.S.edits.set("9/3", { p: 9, g: 3, priority: 1, changed_at: 100 });
  await pc.sync();
  Object.assign(hub, { id: "b", rev: 0, all: new Map() });
  await pc.sync();
  assert.equal(hub.all.get("9/3").v.priority, 1);
});
