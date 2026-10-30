"use strict";
// Lecture d'un zip sans le charger en mémoire : on ne lit que le répertoire central puis chaque fichier à la demande
// (File.slice). Gère le ZIP64 (plus de 65 535 fichiers) ; fichiers stockés ou compressés (deflate).

const Zip = {
  async open(file) {
    const tailLen = Math.min(file.size, 65557 + 20 + 56);
    const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
    let eocd = -1;
    for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error("ce fichier n'est pas un zip");
    let count = tail.getUint16(eocd + 10, true), cdSize = tail.getUint32(eocd + 12, true), cdOff = tail.getUint32(eocd + 16, true);
    if (count === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) {   // ZIP64
      const loc = eocd - 20;
      if (loc < 0 || tail.getUint32(loc, true) !== 0x07064b50) throw new Error("zip64 illisible");
      const z64off = Number(tail.getBigUint64(loc + 8, true));
      const z = new DataView(await file.slice(z64off, z64off + 56).arrayBuffer());
      count = Number(z.getBigUint64(32, true));
      cdSize = Number(z.getBigUint64(40, true));
      cdOff = Number(z.getBigUint64(48, true));
    }
    const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
    const dec = new TextDecoder();
    const entries = new Map();
    for (let p = 0, n = 0; n < count && p < cd.byteLength; n++) {
      if (cd.getUint32(p, true) !== 0x02014b50) throw new Error("zip abîmé");
      const method = cd.getUint16(p + 10, true);
      let comp = cd.getUint32(p + 20, true), size = cd.getUint32(p + 24, true), off = cd.getUint32(p + 42, true);
      const nameLen = cd.getUint16(p + 28, true), extraLen = cd.getUint16(p + 30, true), commentLen = cd.getUint16(p + 32, true);
      const name = dec.decode(new Uint8Array(cd.buffer, p + 46, nameLen));
      // Champ extra ZIP64 : seules les valeurs à 0xFFFFFFFF y sont, dans cet ordre
      for (let e = p + 46 + nameLen, end = e + extraLen; e + 4 <= end;) {
        const id = cd.getUint16(e, true), len = cd.getUint16(e + 2, true);
        if (id === 1) {
          let q = e + 4;
          if (size === 0xffffffff) { size = Number(cd.getBigUint64(q, true)); q += 8; }
          if (comp === 0xffffffff) { comp = Number(cd.getBigUint64(q, true)); q += 8; }
          if (off === 0xffffffff) { off = Number(cd.getBigUint64(q, true)); }
        }
        e += 4 + len;
      }
      entries.set(name, { name, method, comp, size, off });
      p += 46 + nameLen + extraLen + commentLen;
    }
    return { file, entries };
  },
  async _data(zip, entry) {
    const h = new DataView(await zip.file.slice(entry.off, entry.off + 30).arrayBuffer());
    const start = entry.off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    return zip.file.slice(start, start + entry.comp);
  },
  // Blob du fichier (sans copie s'il est stocké sans compression)
  async blob(zip, entry, type = "") {
    const raw = await this._data(zip, entry);
    if (entry.method === 0) return new Blob([raw], { type });
    if (entry.method !== 8) throw new Error(`compression ${entry.method} non gérée`);
    return new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw")), { headers: { "Content-Type": type } }).blob();
  },
  async text(zip, name) {
    const entry = zip.entries.get(name);
    if (!entry) throw new Error(`${name} absent du pack`);
    return (await this.blob(zip, entry)).text();
  },
};
