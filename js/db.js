"use strict";
// Stockage hors ligne (IndexedDB) : pack, jaquettes, modifications, offres, codes-barres, réglages

const DB = {
  name: "pixel-days",
  stores: ["kv", "covers", "edits", "offers", "codes"],
  _db: null,
  open() {
    if (this._db) return Promise.resolve(this._db);
    return new Promise((ok, ko) => {
      const req = indexedDB.open(this.name, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore("kv");          // pack, réglages
        db.createObjectStore("covers");      // "console/jeu" -> Blob
        db.createObjectStore("edits");       // "console/jeu" -> modifications faites sur le téléphone
        db.createObjectStore("offers", { keyPath: "id", autoIncrement: true });
        db.createObjectStore("codes");       // code-barres -> [console, jeu]
      };
      req.onsuccess = () => ok((this._db = req.result));
      req.onerror = () => ko(req.error);
    });
  },
  async tx(store, mode, fn) {
    const db = await this.open();
    return new Promise((ok, ko) => {
      const t = db.transaction(store, mode);
      const res = fn(t.objectStore(store));
      t.oncomplete = () => ok(res && "result" in res ? res.result : res);
      t.onerror = () => ko(t.error);
      t.onabort = () => ko(t.error || new Error("transaction annulée"));
    });
  },
  get: (store, key) => DB.tx(store, "readonly", (s) => s.get(key)),
  put: (store, value, key) => DB.tx(store, "readwrite", (s) => s.put(value, key)),
  del: (store, key) => DB.tx(store, "readwrite", (s) => s.delete(key)),
  clear: (store) => DB.tx(store, "readwrite", (s) => s.clear()),
  count: (store) => DB.tx(store, "readonly", (s) => s.count()),
  async all(store) {   // [[clé, valeur]…]
    const db = await this.open();
    return new Promise((ok, ko) => {
      const out = [];
      const req = db.transaction(store).objectStore(store).openCursor();
      req.onsuccess = () => { const c = req.result; if (c) { out.push([c.key, c.value]); c.continue(); } else ok(out); };
      req.onerror = () => ko(req.error);
    });
  },
  putMany: (store, entries) => DB.tx(store, "readwrite", (s) => { for (const [k, v] of entries) s.put(v, k); }),
};
