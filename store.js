"use strict";
/* Lokaler Speicher (IndexedDB). Tabellen: items (Fotos), presets (importiert), blobs (Bilddaten) */
{
let db;
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function open() {
  if (db) return db;
  const r = indexedDB.open("lichtprobe", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("items", { keyPath: "key" }); r.result.createObjectStore("presets", { keyPath: "id" }); r.result.createObjectStore("blobs"); };
  db = await req(r); db.onclose = () => { db = null; }; return db;
}
async function run(store, mode, fn) {
  const t = (await open()).transaction(store, mode), done = new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error || new Error("Der lokale Speicher ist voll.")); });
  const r = await req(fn(t.objectStore(store))); await done; return r;
}
LP.store = {
  all: s => run(s, "readonly", o => o.getAll()),
  get: (s, k) => run(s, "readonly", o => o.get(k)),
  put: (s, v, k) => run(s, "readwrite", o => k === undefined ? o.put(v) : o.put(v, k)),
  del: (s, k) => run(s, "readwrite", o => o.delete(k)),
  keys: s => run(s, "readonly", o => o.getAllKeys()),
};
}
