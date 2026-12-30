"use strict";
{
const { store, drive, engine: E, presets: P } = LP, $ = id => document.getElementById(id);
const TRIAL = !!LP.config.trial; // Testfassung innerhalb von Claude, dort ist keine Drive-Anmeldung möglich
const h = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const k in props) k.startsWith("aria") || k === "role" ? e.setAttribute(k, props[k]) : e[k] = props[k]; e.append(...kids.filter(x => x != null)); return e; };
const icon = n => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), u = document.createElementNS("http://www.w3.org/2000/svg", "use"); u.setAttribute("href", "#i-" + n); s.append(u); s.setAttribute("aria-hidden", "true"); return s; };
const items = new Map(); let userPresets = [], thumbs = new Map();
const wide = matchMedia("(min-width:900px)"), json = (k, d) => { try { return JSON.parse(drive.ls.get(k)) ?? d; } catch { return d; } };

/* ---------- Meldungen und Dialoge ---------- */
let toastT; function toast(t, ms = 3500) { const x = $("toast"), d = $("dlg"); (d.open ? d : document.body).append(x); x.textContent = t; x.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => x.hidden = true, ms); }
const fail = e => { console.error(e); toast(e.message || String(e), 7000); };
const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { fail(e); } };
/* acts: [Beschriftung, Funktion?, primär?]. Funktion, die false liefert, hält den Dialog offen. */
function dialog(title, body, acts, big) {
  const d = $("dlg"); d.className = big ? "wide" : ""; d.querySelector("h2").textContent = title;
  d.querySelector(".body").replaceChildren(...body);
  d.querySelector(".acts").replaceChildren(...acts.map(([t, f, prim]) => h("button", { type: "button", textContent: t, className: prim ? "primary" : "", onclick: guard(async () => { if (f && await f() === false) return; d.close(); }) })));
  if (!d.open) d.showModal(); return d;
}
$("dlg").addEventListener("close", () => document.body.append($("toast")));
const para = t => h("p", { textContent: t });
/* Auswahlmenü: [Beschriftung, Funktion, gefährlich?] */
const menu = (title, list) => dialog(title, [h("div", { className: "menu" }, ...list.filter(Boolean).map(([t, f, red]) => h("button", { type: "button", textContent: t, className: red ? "danger" : "", onclick: guard(async () => { $("dlg").close(); await f(); }) })))], [["Schließen"]]);
/* Fünf Sterne. get liefert den Wert, set bekommt den angetippten, ein zweites Tippen setzt auf 0. */
function starBar(box, label, get, set) {
  box.replaceChildren(...[1, 2, 3, 4, 5].map(n => h("button", { type: "button", "aria-label": label(n), onclick: () => { set(get() === n ? 0 : n); } }, icon("star"))));
  const show = () => [...box.children].forEach((b, i) => { b.classList.toggle("on", i < get()); b.setAttribute("aria-pressed", String(i + 1 === get())); }); show(); return show;
}

/* ---------- Übersicht ---------- */
let selecting = false, cur = null, view = "photos"; const sel = new Set(), flt = { fav: false, min: 0 }; // cur: null = alle, "" = ohne Ordner, sonst Ordnername
const isDirty = i => ["orig", "thumb", "edit", "recipe"].some(t => i.dirty?.[t]);
const tag = i => i.draft ? "Entwurf" : !TRIAL && drive.clientId() && isDirty(i) ? "Upload offen" : i.hasEdit ? i.recipe?.preset?.name || "Bearbeitet" : "";
/* Ordner ergeben sich aus den Fotos. Noch leere Ordner merkt sich nur dieses Gerät. */
const emptyFolders = () => json("folders", []), setEmpty = l => drive.ls.set("folders", l.length ? JSON.stringify(l) : null);
const folderList = () => [...new Set([...[...items.values()].map(i => i.folder).filter(Boolean), ...emptyFolders()])].sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
const inFolder = v => [...items.values()].filter(i => v === null || (i.folder || "") === v);
const visible = () => inFolder(cur).filter(i => (!flt.fav || i.fav) && (i.rating || 0) >= flt.min).sort((a, b) => b.taken - a.taken);
function showSel() {
  $("libHead").hidden = selecting; $("selHead").hidden = $("selTools").hidden = !selecting; $("dock").hidden = selecting; $("grid").classList.toggle("selecting", selecting); document.body.classList.toggle("selmode", selecting);
  $("folders").hidden = selecting || !items.size;
  $("selCount").textContent = sel.size ? sel.size + (sel.size === 1 ? " Foto ausgewählt" : " Fotos ausgewählt") : "Fotos antippen";
  for (const b of ["selPreset", "selDelete", "selFolder", "selFav"]) $(b).disabled = !sel.size; $("selPaste").disabled = !sel.size || !json("clip");
  $("selAll").textContent = sel.size && sel.size === visible().length ? "Auswahl aufheben" : "Alle auswählen";
  for (const t of $("grid").children) { const on = sel.has(t.dataset.key); t.classList.toggle("sel", on); selecting ? t.setAttribute("aria-pressed", on) : t.removeAttribute("aria-pressed"); }
}
const endSelect = () => { selecting = false; sel.clear(); };
const go = (v, f = cur, fav = false) => { view = v; cur = f; flt.fav = fav; if (v !== "photos" || !fav) flt.min = 0; endSelect(); if (ed) closeEditor(); else renderGrid(); scrollTo(0, 0); };
function renderSide() {
  const b = (ic, t, n, on, fn) => h("button", { ...(on && { "aria-current": "page" }), onclick: fn }, icon(ic), h("span", { textContent: t }), n === "" ? null : h("em", { textContent: n })), ph = view === "photos" && !ed, fl = folderList();
  $("sideList").replaceChildren(b("photo", "Alle Fotos", items.size, ph && cur === null && !flt.fav, () => go("photos", null)), b("heart", "Favoriten", inFolder(null).filter(i => i.fav).length, ph && cur === null && flt.fav, () => go("photos", null, true)),
    h("h3", { textContent: "Ordner" }), ...fl.map(f => b("folder", f, inFolder(f).length, ph && cur === f, () => go("photos", f))), ...(fl.length && inFolder("").length ? [b("folder", "Ohne Ordner", inFolder("").length, ph && cur === "", () => go("photos", ""))] : []), b("plus", "Neuer Ordner", "", false, newFolder),
    h("h3", { textContent: "Werkzeuge" }), b("preset", "Presets", userPresets.filter(p => !p.kind).length || "", view === "presets" && !ed, () => go("presets")), b("gear", "Einstellungen", "", false, settings));
}
function renderGrid() {
  const fl = folderList(); if (cur && !fl.includes(cur)) { cur = null; sel.clear(); }
  if (cur === "" && !fl.length) cur = null;
  for (const v of ["photos", "folders", "presets"]) $("view-" + v).hidden = v !== view;
  for (const b of $("bar").children) b.dataset.view === view ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  $("libTitle").textContent = view === "presets" ? "Presets" : view === "folders" ? "Ordner" : cur === null ? "Fotos" : cur || "Ohne Ordner";
  if (view === "folders") renderFolders(); if (view === "presets") $("view-presets").replaceChildren(...presetBody());
  const list = visible(), chip = (t, v) => h("button", { textContent: t, "aria-pressed": String(cur === v), onclick: () => { cur = v; sel.clear(); renderGrid(); } });
  $("selectBtn").hidden = view !== "photos" || !list.length; $("empty").hidden = items.size > 0; $("filter").hidden = !items.size;
  $("noHits").hidden = !items.size || list.length > 0; $("noHits").textContent = flt.fav || flt.min ? "Kein Foto passt zu diesem Filter." : "Dieser Ordner ist leer. Neue Fotos, die du hier hinzufügst, landen direkt darin.";
  $("fltFav").setAttribute("aria-pressed", String(flt.fav)); showFlt();
  const left = $("folders").scrollLeft;
  $("folders").replaceChildren(chip("Alle", null), ...fl.map(f => chip(f, f)), ...(fl.length && inFolder("").length ? [chip("Ohne Ordner", "")] : []), h("button", { textContent: "Neuer Ordner", onclick: newFolder }));
  $("folders").scrollLeft = left;
  $("grid").replaceChildren(...list.map(i => {
    const img = h("img", { alt: "", decoding: "async", draggable: false }), t = tag(i); let timer, held = false, at;
    thumbUrl(i).then(u => { if (u) img.src = u; }, () => {});
    const toggle = () => { sel.has(i.key) ? sel.delete(i.key) : sel.add(i.key); showSel(); };
    const mk = i.fav || i.rating ? h("span", { className: "mk" }) : null; if (i.fav) { const x = icon("heart"); x.setAttribute("class", "he"); mk.append(x); } if (i.rating) { const x = icon("star"); x.setAttribute("class", "st"); mk.append(x, String(i.rating)); }
    const el = h("button", { className: "tile", title: i.name, "aria-label": i.name + (i.fav ? ", Favorit" : "") + (i.rating ? `, ${i.rating} Sterne` : ""),
      onclick: () => { if (held) { held = false; return; } selecting ? toggle() : openEditor(i.key); },
      // Gedrückt halten startet die Auswahl
      onpointerdown: e => { held = false; at = [e.clientX, e.clientY]; clearTimeout(timer); if (!selecting) timer = setTimeout(() => { held = true; selecting = true; toggle(); }, 450); },
      onpointermove: e => { if (at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 8) clearTimeout(timer); },
      onpointerup: () => clearTimeout(timer), onpointercancel: () => clearTimeout(timer), onpointerleave: () => clearTimeout(timer),
      oncontextmenu: e => { if (e.pointerType !== "mouse") e.preventDefault(); } }, img, t ? h("span", { className: "tag", textContent: t }) : null, mk);
    el.dataset.key = i.key; return el;
  }));
  showSel(); renderSide();
}
const showFlt = starBar($("fltStars"), n => `Ab ${n} ${n === 1 ? "Stern" : "Sternen"} zeigen`, () => flt.min, n => { flt.min = n; sel.clear(); renderGrid(); });
$("fltFav").onclick = () => { flt.fav = !flt.fav; sel.clear(); renderGrid(); };
const setMeta = async (i, o) => { Object.assign(i, o); touch(i, "recipe"); await saveItem(i); };

/* ---------- Ordner ---------- */
function renderFolders() {
  const card = (t, v) => { const l = inFolder(v).sort((a, b) => b.taken - a.taken), c = h("span"); if (l[0]) thumbUrl(l[0]).then(u => { if (u) c.replaceChildren(h("img", { src: u, alt: "" })); }, () => {}); else c.append(icon("folder")); return h("button", { className: "card", onclick: () => go("photos", v) }, c, t, h("small", { textContent: l.length === 1 ? "1 Foto" : l.length + " Fotos" })); };
  const fl = folderList();
  $("view-folders").replaceChildren(h("div", { className: "cards" }, ...fl.map(f => card(f, f)), ...(fl.length && inFolder("").length ? [card("Ohne Ordner", "")] : []), h("button", { className: "card", onclick: newFolder }, h("span", {}, icon("plus")), "Neuer Ordner")));
}
const nameField = v => h("input", { type: "text", value: v || "", maxLength: 40, placeholder: "Name des Ordners", "aria-label": "Name des Ordners", autocomplete: "off" });
function folderName(field) { // geprüfter Name oder null; vorhandene Ordner unabhängig von Groß- und Kleinschreibung wiederverwenden
  const v = field.value.trim().replace(/\s+/g, " ");
  if (!v) { toast("Bitte einen Namen eingeben."); return null; }
  if (new TextEncoder().encode(v).length > 80) { toast("Der Name ist zu lang."); return null; }
  return folderList().find(f => f.toLowerCase() === v.toLowerCase()) || v;
}
/* Eingabetaste löst die Hauptaktion aus, statt den Dialog nur zu schließen */
const onEnter = f => { f.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); $("dlg").querySelector(".acts .primary").click(); } }; return f; };
function newFolder() {
  const f = onEnter(nameField());
  dialog("Neuer Ordner", [f], [["Abbrechen"], ["Anlegen", () => { const n = folderName(f); if (!n) return false; if (!folderList().includes(n)) setEmpty([...emptyFolders(), n]); view = "photos"; cur = n; flt.fav = false; flt.min = 0; endSelect(); if (ed) closeEditor(); else renderGrid(); }, true]]); f.focus();
}
async function moveTo(keys, name) {
  for (const k of keys) { const i = items.get(k); if (!i || (i.folder || "") === name) continue; i.folder = name; touch(i, "recipe"); await saveItem(i); }
  setEmpty(emptyFolders().filter(f => f !== name));
}
$("selFolder").onclick = () => {
  const keys = [...sel], f = onEnter(nameField()), n = keys.length, put = async name => { await moveTo(keys, name); endSelect(); renderGrid(); sync(); toast((n === 1 ? "1 Foto" : n + " Fotos") + (name ? " in „" + name + "“ verschoben" : " aus dem Ordner genommen")); };
  const opt = (t, v) => h("button", { type: "button", textContent: t, onclick: guard(async () => { $("dlg").close(); await put(v); }) });
  dialog(n === 1 ? "1 Foto verschieben" : n + " Fotos verschieben", [
    h("div", { className: "pick" }, ...folderList().filter(x => x !== cur).map(x => opt(x, x)), ...(keys.some(k => items.get(k)?.folder) ? [opt("Aus dem Ordner nehmen", "")] : [])),
    h("label", { className: "f" }, h("span", { textContent: folderList().some(x => x !== cur) ? "Oder in einen neuen Ordner" : "Name des neuen Ordners" }), f)],
    [["Abbrechen"], ["Verschieben", async () => { const v = folderName(f); if (!v) return false; await put(v); }, true]]);
};
const renameFolder = () => {
  const from = cur, f = onEnter(nameField(from));
  dialog("Ordner umbenennen", [f], [["Abbrechen"], ["Umbenennen", async () => {
    let to = folderName(f); if (!to) return false; if (to === from) to = f.value.trim().replace(/\s+/g, " "); if (to === from) return;
    await moveTo([...items.values()].filter(i => i.folder === from).map(i => i.key), to);
    const e = emptyFolders(); if (e.includes(from)) setEmpty([...new Set(e.map(x => x === from ? to : x))]);
    if (!TRIAL) drive.ls.set("frename", JSON.stringify([...JSON.parse(drive.ls.get("frename") || "[]"), [from, to]]));
    cur = to; renderGrid(); sync();
  }, true]]); f.focus(); f.select();
};
const deleteFolder = () => {
  const name = cur, keys = [...items.values()].filter(i => i.folder === name).map(i => i.key);
  dialog("Ordner „" + name + "“ löschen?", [para(keys.length ? "Die Fotos darin bleiben erhalten und stehen danach unter „Ohne Ordner“." : "Der Ordner ist leer.")], [["Abbrechen"], ["Ordner löschen", async () => { await moveTo(keys, ""); setEmpty(emptyFolders().filter(f => f !== name)); cur = null; renderGrid(); sync(); }, true]]);
};
$("selAll").onclick = () => { const v = visible(); if (sel.size === v.length) sel.clear(); else for (const i of v) sel.add(i.key); showSel(); };

async function thumbUrl(i) {
  if (thumbs.has(i.key)) return thumbs.get(i.key);
  const b = await store.get("blobs", i.key + ":thumb"); if (!b) return null;
  if (!thumbs.has(i.key)) thumbs.set(i.key, URL.createObjectURL(b)); return thumbs.get(i.key);
}
async function setThumb(i, blob) { await store.put("blobs", blob, i.key + ":thumb"); if (thumbs.has(i.key)) URL.revokeObjectURL(thumbs.get(i.key)); thumbs.delete(i.key); }
const saveItem = i => store.put("items", i);
const touch = (i, ...types) => { i.dirty ||= {}; for (const t of types) i.dirty[t] = (i.dirty[t] || 0) + 1; };

async function addPhotos(files) {
  let n = 0, last; const into = view === "photos" ? cur : null; view = "photos"; // in den gerade geöffneten Ordner
  for (const f of files) {
    toast(`Foto ${++n} von ${files.length} wird eingelesen`, 60000);
    try {
      const bmp = await E.decode(f), ex = await E.exifOf(f).catch(() => null), key = crypto.randomUUID();
      const small = E.resize(bmp, 480); let c = small;
      if (small === bmp) { c = h("canvas", { width: bmp.width, height: bmp.height }); c.getContext("2d", { colorSpace: bmp.space }).drawImage(bmp, 0, 0); }
      const i = { key, name: f.name, type: f.type || "image/jpeg", w: bmp.width, h: bmp.height, taken: ex?.date || f.lastModified || Date.now(), added: Date.now(), remote: {}, used: Date.now(), recipe: null };
      touch(i, "orig", "thumb"); if (into) { i.folder = into; touch(i, "recipe"); }
      await setThumb(i, await E.toBlob(c, .82)); bmp.close();
      await store.put("blobs", new Blob([await f.arrayBuffer()], { type: i.type }), key + ":orig");
      await saveItem(i); items.set(key, i); last = i;
    } catch (e) { fail(new Error(f.name + ": " + e.message)); await new Promise(r => setTimeout(r, 2500)); }
  }
  navigator.storage?.persist?.().catch(() => {});
  if (last) toast(files.length === 1 ? "Foto hinzugefügt" : "Fotos hinzugefügt");
  renderGrid(); sync();
}
async function origBlob(i) {
  const id = i.key + ":orig"; let b = await store.get("blobs", id);
  if (!b) {
    if (!i.remote.orig) throw new Error("Das Original liegt nur auf dem Gerät, auf dem es hinzugefügt wurde, und ist noch nicht hochgeladen.");
    if (!drive.valid()) throw new Error("Zum Laden des Originals bitte zuerst bei Google anmelden.");
    b = await drive.download(i.remote.orig.id); await store.put("blobs", b, id);
  }
  i.used = Date.now(); await saveItem(i); return b;
}
/* Lokale Kopien hochgeladener Originale begrenzen, damit der Gerätespeicher nicht vollläuft */
async function prune() {
  const have = new Set(await store.keys("blobs"));
  const old = [...items.values()].filter(i => i.remote.orig && !isDirty(i) && have.has(i.key + ":orig")).sort((a, b) => b.used - a.used).slice(15);
  for (const i of old) if (!ed || ed.item !== i) await store.del("blobs", i.key + ":orig");
}
async function removeItems(keys) {
  for (const k of keys) {
    const i = items.get(k); if (!i) continue;
    const ids = Object.values(i.remote).filter(Boolean);
    if (ids.length && !drive.valid()) throw new Error("Zum Löschen hochgeladener Fotos bitte zuerst bei Google anmelden.");
    for (const r of ids) await drive.trash(r.id);
    await dropLocal(i);
  }
}
async function dropLocal(i) { items.delete(i.key); await store.del("items", i.key); for (const t of ["orig", "thumb", "edit"]) await store.del("blobs", i.key + ":" + t); thumbs.delete(i.key); sel.delete(i.key); }

/* ---------- Abgleich mit Google Drive ---------- */
let syncing = false, again = false, syncErr = "";
function status(t, warn) { for (const b of [$("sync"), $("syncSide")]) { b.textContent = t; b.classList.toggle("warn", !!warn); } }
function showStatus() {
  if (TRIAL) return status("Testversion ohne Google Drive");
  if (!drive.clientId()) return status("Google Drive einrichten", true);
  if (!drive.valid()) return status(drive.ls.get("mail") ? "Bei Google anmelden" : "Mit Google Drive verbinden", true);
  if (syncErr) return status(syncErr, true);
  status(syncing ? "Wird abgeglichen" : "In Google Drive gesichert");
}
async function sync() {
  if (TRIAL || !drive.clientId() || !drive.valid()) return showStatus();
  if (syncing) { again = true; return; }
  syncing = true; syncErr = ""; showStatus();
  try { do { again = false; await syncOnce(); } while (again); await prune(); }
  catch (e) { console.error(e); syncErr = e.status === 401 ? "" : e.status === 0 ? "Keine Verbindung, wird später gesichert" : e.message; }
  syncing = false; showStatus(); if (!$("library").hidden) renderGrid();
}
/* Lieblings-Presets: je Preset gilt die jüngste Änderung, egal auf welchem Gerät */
const prefs = () => json("prefs", {});
async function syncPrefs(files) {
  const f = files.filter(x => x.appProperties.lpType === "prefs").pop(), rev = f && (f.md5Checksum || f.modifiedTime); let mine = prefs(), up = !f && Object.keys(mine).length > 0;
  if (f && (rev !== drive.ls.get("prefsRev") || drive.ls.get("prefsDirty"))) {
    const theirs = JSON.parse(await (await drive.download(f.id)).text()).fav || {}; mine = prefs();
    for (const k in theirs) if (!mine[k] || mine[k][1] < theirs[k][1]) mine[k] = theirs[k];
    drive.ls.set("prefs", JSON.stringify(mine)); up = Object.keys(mine).some(k => mine[k][1] !== theirs[k]?.[1]); drive.ls.set("prefsRev", rev);
  }
  if (up) { drive.ls.set("prefsDirty", null); drive.ls.set("prefsRev", (await drive.upload("prefs", "main", "favoriten.json", new Blob([JSON.stringify({ fav: mine })], { type: "application/json" }), f?.id)).rev); }
}
async function syncOnce() {
  const files = await drive.list(), photo = new Map(), pre = new Map();
  for (const f of files.sort((a, b) => a.modifiedTime < b.modifiedTime ? -1 : 1)) { // bei Dubletten gilt die neueste Datei
    const { lpType: t, lpKey: k } = f.appProperties, r = { id: f.id, rev: f.md5Checksum || f.modifiedTime, name: f.name, created: f.createdTime, parent: f.parents?.[0] };
    if (t === "preset") pre.set(k, r); else if (["orig", "thumb", "edit", "recipe"].includes(t)) (photo.get(k) || photo.set(k, {}).get(k))[t] = r;
  }
  // Umbenannte Ordner
  for (const q = JSON.parse(drive.ls.get("frename") || "[]"); q.length;) { await drive.renameSub(...q[0]); q.shift(); drive.ls.set("frename", q.length ? JSON.stringify(q) : null); }
  // Presets. Der Dateiname in Drive ist maßgeblich, umbenennen geht also in der App und in Drive.
  const stem = n => n.replace(/\.json$/i, "").trim() || n;
  const hidden = JSON.parse(drive.ls.get("trash") || "[]");
  for (const id of hidden) if (pre.has(id)) { await drive.trash(pre.get(id).id); pre.delete(id); }
  if (hidden.length) drive.ls.set("trash", null);
  for (const [id, r] of pre) if (!userPresets.some(p => p.id === id)) {
    const p = JSON.parse(await (await drive.download(r.id)).text()); if (!(p.params || p.table) || p.id !== id) continue;
    p.name = stem(r.name); P.tidy(p); p.remote = r.id; p.rev = r.rev; if (p.name !== stem(r.name)) p.dirty = 1;
    userPresets.push(p); await store.put("presets", p);
  }
  for (const p of [...userPresets]) if (!pre.has(p.id)) {
    if (p.remote && await drive.gone(p.remote)) { userPresets = userPresets.filter(x => x !== p); await store.del("presets", p.id); continue; }
    if (!p.remote) p.dirty ||= 1;
  } else if (!p.dirty) {
    const n = stem(pre.get(p.id).name), was = p.name; p.remote = pre.get(p.id).id; p.name = P.cleanName(n); if (p.name !== n) p.dirty = 1;
    if (p.name !== was || p.dirty) await store.put("presets", p);
  } else p.remote = pre.get(p.id).id;
  for (const p of userPresets.filter(p => p.dirty)) {
    const stamp = p.dirty, { remote, rev, dirty, ...data } = p;
    const res = await drive.upload("preset", p.id, p.name + ".json", new Blob([JSON.stringify(data)], { type: "application/json" }), remote);
    if (!userPresets.includes(p)) { await drive.trash(res.id); continue; } // währenddessen entfernt
    p.remote = res.id; if (p.dirty === stamp) delete p.dirty; else again = true; await store.put("presets", p);
  }
  await loadLooks(); await syncPrefs(files);
  // Neues und Geändertes von anderen Geräten
  for (const [key, r] of photo) {
    let i = items.get(key);
    if (!i) {
      if (!r.orig) continue; // Reste eines unvollständigen Uploads
      i = { key, name: r.orig.name, type: "image/jpeg", taken: +new Date(r.orig.created), remote: {}, used: 0, recipe: null };
    }
    const d = i.dirty || {}; let changed = !items.has(key);
    if (r.orig) { if (d.orig) delete d.orig; i.remote.orig = r.orig; }
    if (r.edit) { i.remote.edit = i.remote.edit && d.edit ? { ...i.remote.edit, id: r.edit.id, parent: r.edit.parent } : r.edit; i.hasEdit = true; }
    if (r.recipe && !d.recipe && i.remote.recipe?.rev !== r.recipe.rev) {
      const j = JSON.parse(await (await drive.download(r.recipe.id)).text());
      Object.assign(i, { w: j.w, h: j.h, taken: j.taken || i.taken, name: j.name || i.name, folder: j.folder || "", fav: !!j.fav, rating: j.rating || 0 }); if (!i.draft && !(ed && ed.item === i)) i.recipe = j.recipe; i.remote.recipe = r.recipe; changed = true;
    } else if (r.recipe) i.remote.recipe = { ...r.recipe, rev: d.recipe ? r.recipe.rev : i.remote.recipe?.rev };
    if (r.thumb && !d.thumb && i.remote.thumb?.rev !== r.thumb.rev) { await setThumb(i, await drive.download(r.thumb.id)); i.remote.thumb = r.thumb; changed = true; }
    else if (r.thumb) i.remote.thumb = { ...i.remote.thumb, id: r.thumb.id };
    items.set(key, i); await saveItem(i);
    if (changed && !$("library").hidden) renderGrid();
  }
  // Woanders gelöschte Fotos entfernen, zur Sicherheit einzeln nachgeprüft
  for (const i of [...items.values()]) if (i.remote.orig && !photo.get(i.key)?.orig && !(ed && ed.item === i) && await drive.gone(i.remote.orig.id)) await dropLocal(i);
  // Eigene Änderungen hochladen
  const todo = [...items.values()].filter(isDirty); let n = 0;
  for (const i of todo) {
    status(`Sichert Foto ${++n} von ${todo.length}`);
    for (const t of ["orig", "edit", "thumb", "recipe"]) {
      const stamp = i.dirty[t]; if (!stamp) continue;
      const stem = i.name.replace(/\.[^.]+$/, "");
      const blob = t === "recipe" ? new Blob([JSON.stringify({ v: 1, name: i.name, w: i.w, h: i.h, taken: i.taken, folder: i.folder || "", fav: !!i.fav, rating: i.rating || 0, recipe: i.recipe })], { type: "application/json" }) : await store.get("blobs", i.key + ":" + t);
      if (!blob) { delete i.dirty[t]; continue; }
      const name = t === "orig" ? i.name : t === "edit" ? stem + " (bearbeitet).jpg" : i.key + (t === "thumb" ? ".jpg" : ".json");
      const res = await drive.upload(t, i.key, name, blob, t === "orig" ? undefined : i.remote[t]?.id, t === "orig" || t === "edit" ? i.folder : undefined);
      if (!items.has(i.key)) { await drive.trash(res.id); break; } // währenddessen gelöscht
      i.remote[t] = { ...res, parent: res.parent || i.remote[t]?.parent }; if (i.dirty[t] === stamp) delete i.dirty[t]; else again = true;
      if (t === "edit" && !i.dirty.edit) await store.del("blobs", i.key + ":edit");
      await saveItem(i);
    }
  }
  // Ordner in Drive nachziehen. Dateien, die jemand dort selbst woanders hingelegt hat, bleiben unangetastet.
  for (const i of [...items.values()]) for (const t of ["orig", "edit"]) {
    const r = i.remote[t]; if (!r?.id || !r.parent || !drive.isOwn(r.parent)) continue;
    const want = await drive.place(t, i.folder); if (want === r.parent) continue;
    status("Ordner werden abgeglichen"); await drive.move(r.id, want, r.parent); r.parent = want; await saveItem(i);
  }
}
const connect = guard(async () => {
  if (TRIAL) return dialog("Testversion", [para("Diese Fassung läuft innerhalb von Claude. Fotos bleiben nur in diesem Browser. Die Verbindung mit Google Drive funktioniert in der Version, die du selbst bei GitHub Pages ablegst.")], [["Schließen"]]);
  if (!drive.clientId()) return settings();
  if (drive.valid()) return sync();
  const r = await drive.login();
  if (r.changed) toast("Anderes Google-Konto als zuletzt: " + r.mail, 6000);
  await sync();
});

/* ---------- Einstellungen ---------- */
const exportMax = () => +(drive.ls.get("max") || 0);
function settings() {
  const id = h("input", { type: "text", value: drive.clientId(), placeholder: "….apps.googleusercontent.com", disabled: !!LP.config.clientId.trim(), autocomplete: "off", spellcheck: false });
  const size = h("select", {}, ...[[0, "Volle Auflösung"], [4032, "Bis 4032 Pixel (12 Megapixel)"], [2560, "Bis 2560 Pixel, kleine Dateien"]].map(([v, t]) => h("option", { value: v, textContent: t, selected: v === exportMax() })));
  const mail = drive.ls.get("mail"), link = drive.rootLink();
  const g = TRIAL ? [para("Testversion ohne Google Drive. Fotos bleiben nur in diesem Browser.")] : [
    h("label", { className: "f" }, h("span", { textContent: "Google Client-ID" }), id),
    h("p", {}, "Diese Adresse in der Google-Konsole als JavaScript-Quelle eintragen: ", h("code", { textContent: location.protocol === "file:" ? "erst nach dem Hochladen verfügbar" : location.origin })),
    ...(mail ? [para("Zuletzt verbunden mit " + mail)] : []), ...(link ? [h("p", {}, h("a", { href: link, target: "_blank", rel: "noopener", textContent: "Ordner in Google Drive öffnen" }))] : []),
  ];
  const apply = () => {
    drive.ls.set("max", size.value); if (TRIAL || LP.config.clientId.trim()) return true;
    const v = id.value.trim(); if (v && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(v)) { toast("Die Client-ID muss auf .apps.googleusercontent.com enden."); return false; }
    drive.ls.set("client", v || null); if (v) drive.preload().catch(() => {}); showStatus(); return true;
  };
  dialog("Einstellungen", [h("label", { className: "f" }, h("span", { textContent: "Größe beim Speichern" }), size), ...g],
    [...(drive.valid() ? [["Von Google trennen", () => { drive.logout(); showStatus(); }]] : []), ["Fertig", apply, true]]);
}

/* ---------- Presets verwalten ---------- */
const looksOf = () => userPresets.filter(p => p.kind === "profile"), allPresets = () => [...userPresets.filter(p => !p.kind), ...P.builtin];
const isFav = p => !!prefs()[p.id]?.[0], lacks = p => [...(p.missing || []).filter(m => !(p.params?.look && m.startsWith("Profil"))), ...(p.params?.look && !E.looks.has(p.params.look) ? [`Farbprofil „${p.lookName || "unbekannt"}“`] : [])];
/* Farbprofile für die Bildberechnung bereitstellen */
async function loadLooks() {
  const l = looksOf(); for (const id of [...E.looks.keys()]) if (!l.some(p => p.uuid === id)) E.looks.delete(id);
  for (const p of l) if (!E.looks.has(p.uuid)) try { E.looks.set(p.uuid, await P.decodeTable(p.table)); } catch (e) { console.error(e); }
}
async function importPresets(files) {
  let ok = 0, dup = 0, prof = 0, upd = 0; const notes = [], fresh = [];
  for (const f of files) try {
    const p = await P.importFile(f), old = userPresets.find(x => x.id === p.id);
    if (old && p.params?.look && !old.params.look) { Object.assign(old, { params: p.params, lookName: p.lookName, missing: p.missing, dirty: (old.dirty || 0) + 1 }); await store.put("presets", old); upd++; fresh.push(old); continue; }
    if (old) { dup++; if (!old.kind && String(old.missing) !== String(p.missing)) { old.missing = p.missing; old.dirty = (old.dirty || 0) + 1; await store.put("presets", old); } continue; }
    userPresets.push(p); await store.put("presets", p); p.kind ? prof++ : ok++; fresh.push(p);
    const tr = json("trash", []).filter(x => x !== p.id); drive.ls.set("trash", tr.length ? JSON.stringify(tr) : null);
  } catch (e) { notes.push(`${f.name}: ${e.message}`); }
  await loadLooks(); for (const p of fresh) { const m = lacks(p); if (m.length) notes.push(`${p.name}: ohne ${m.join(", ")}`); }
  sync(); if (ed) { buildPresets(); paint(); }
  const num = (n, a, b) => n ? `${n} ${n === 1 ? a : b}` : "", head = [num(ok, "Preset importiert", "Presets importiert"), num(prof, "Farbprofil importiert", "Farbprofile importiert"), num(upd, "Preset ergänzt", "Presets ergänzt"), num(dup, "bereits vorhanden", "bereits vorhanden")].filter(Boolean).join(", ") || "Nichts importiert";
  presetManager(head, notes);
}
const removePreset = async p => { userPresets = userPresets.filter(x => x !== p); await store.del("presets", p.id); if (p.remote) { drive.ls.set("trash", JSON.stringify([...json("trash", []), p.id])); sync(); } await loadLooks(); if (ed) { buildPresets(); paint(); } renderSide(); };
function presetBody(head, notes = []) {
  const input = h("input", { type: "file", className: "vh", multiple: true, onchange: e => importPresets([...e.target.files]) }); // ohne accept, da iOS .xmp sonst ausgraut
  const rename = p => {
    const name = h("b", { textContent: p.name }), field = h("input", { type: "text", value: p.name, hidden: true, maxLength: 80, "aria-label": "Neuer Name" }), btn = h("button", { type: "button", textContent: "Umbenennen" });
    const done = guard(async save => {
      const v = field.value.trim(); field.hidden = true; name.hidden = false; btn.textContent = "Umbenennen";
      if (!save || !v || v === p.name) { field.value = p.name; return; }
      p.name = name.textContent = v; p.dirty = (p.dirty || 0) + 1; await store.put("presets", p); if (ed) buildPresets(); sync();
    });
    btn.onclick = () => { if (!field.hidden) return done(true); field.hidden = false; name.hidden = true; btn.textContent = "Übernehmen"; field.focus(); field.select(); };
    field.onkeydown = e => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(e.key === "Enter"); } };
    return [name, field, btn];
  };
  const row = p => { const [name, field, btn] = rename(p), m = p.kind ? [] : lacks(p); return h("div", { className: "item" }, h("div", {}, name, field, h("small", { textContent: p.kind ? "Wird von passenden Presets automatisch verwendet" : p.group + (m.length ? ", ohne " + m.join(", ") : p.params.look ? ", mit Farbprofil" : "") })),
    p.kind ? null : btn, h("button", { type: "button", className: "danger", textContent: "Entfernen", onclick: guard(async e => { const it = e.target.closest(".item"); await removePreset(p); it.remove(); }) })); };
  const by = l => [...l].sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name, "de", { numeric: true })), a = by(userPresets.filter(p => !p.kind)), b = by(looksOf());
  return [para("Lightroom-Presets als .xmp oder .dng importieren, auch mehrere auf einmal. Passende Farbprofile (.xmp) gleich mit auswählen."), h("label", { className: "btn primary" }, "Dateien auswählen", input),
    ...(head ? [h("h3", { textContent: head })] : []), ...notes.map(para),
    h("h3", { textContent: a.length ? "Deine Presets" : "Noch keine eigenen Presets" }), ...(a.length ? [h("div", { className: "list" }, ...a.map(row))] : []),
    ...(b.length ? [h("h3", { textContent: "Farbprofile" }), h("div", { className: "list" }, ...b.map(row))] : [])];
}
function presetManager(head, notes) { if (!ed && view === "presets") { if ($("dlg").open) $("dlg").close(); $("view-presets").replaceChildren(...presetBody(head, notes)); renderSide(); } else dialog("Presets verwalten", presetBody(head, notes), [["Schließen"]]); }

/* ---------- Bearbeiten ---------- */
let ed = null, tab = "presets", group = "Alle", mixCol = 5;
const ADJ = { Licht: [["exposure", "Belichtung", -3, 3, .05], ["contrast", "Kontrast"], ["highlights", "Lichter"], ["shadows", "Tiefen"], ["whites", "Weiß"], ["blacks", "Schwarz"]],
  Farbe: [["temp", "Wärme"], ["tint", "Tönung"], ["vibrance", "Dynamik"], ["saturation", "Sättigung"]],
  Mischer: [],
  Effekte: [["texture", "Struktur"], ["clarity", "Klarheit"], ["dehaze", "Dunst"], ["sharp", "Schärfe", 0], ["grain", "Körnung"], ["vignette", "Vignette"]] };
const HUES = [["Rot", "#e5383b"], ["Orange", "#f08a24"], ["Gelb", "#f2c91d"], ["Grün", "#3fa34d"], ["Türkis", "#25b0b0"], ["Blau", "#2f6fdc"], ["Violett", "#7b4fd0"], ["Magenta", "#d0429a"]];
const fresh = () => ({ preset: null, amount: 100, adj: {}, geo: E.neutral(), ratio: "Frei" });
const params = (r, preset = r.preset) => { const p = P.combine(preset?.params, r.amount / 100, r.adj); return preset || Object.values(r.adj).some(Boolean) ? p : null; };
const clone = o => JSON.parse(JSON.stringify(o));
/* Ein im Foto gespeichertes Preset nachträglich um das Farbprofil ergänzen, falls es inzwischen importiert wurde */
const refresh = r => { const p = r.preset && userPresets.find(x => x.id === r.preset.id); if (p?.params?.look && !r.preset.params.look) r.preset.params = p.params; return r; };
let opening = 0;
const openEditor = guard(async key => {
  const item = items.get(key), my = ++opening; $("library").hidden = true; $("editor").hidden = false; document.body.classList.add("editing"); $("edName").textContent = item.name.replace(/\.[^.]+$/, "");
  $("busy").textContent = "Foto wird geladen"; $("busy").hidden = false; for (const b of ["save", "share", "undo", "edMenu"]) $(b).disabled = true;
  const v = $("view"); v.width = v.height = 1; $("presetList").replaceChildren();
  try {
    const bmp = await E.decode(await origBlob(item)); if (my !== opening) return bmp.close();
    item.w = bmp.width; item.h = bmp.height;
    const src = E.load(bmp, 2048), mini = E.load(E.resize(bmp, 420), 420); bmp.close();
    ed = { item, src, mini, r: item.recipe ? refresh(clone(item.recipe)) : fresh(), hist: [], zoom: 1, x: 0, y: 0, changed: false };
    $("busy").hidden = true; for (const b of ["save", "share", "edMenu"]) $(b).disabled = false;
    group = "Alle"; setTab("presets"); buildPresets(); syncUi(); showMeta(); layout(); renderSide();
  } catch (e) { if (my === opening) closeEditor(); throw e; }
});
async function keepDraft() { if (!ed || !ed.changed) return; const { item, r } = ed; item.recipe = clone(r); item.draft = true; await saveItem(item); }
async function closeEditor() {
  opening++; await keepDraft().catch(fail);
  if (ed) { E.free(ed.src); E.free(ed.mini); } ed = null; $("editor").hidden = true; $("library").hidden = false; document.body.classList.remove("editing"); renderGrid(); showStatus();
}
let lastMark = "";
/* Vor jeder Änderung aufrufen. Aufeinanderfolgende Änderungen am selben Regler gelten als ein Schritt. */
function mark(kind) {
  if (kind !== lastMark || !kind) { ed.hist.push(clone(ed.r)); if (ed.hist.length > 60) ed.hist.shift(); }
  lastMark = kind; ed.changed = true; $("undo").disabled = false;
}
addEventListener("change", () => { lastMark = ""; }, true);
const redo = () => { ed.angleBase = null; lastMark = ""; syncUi(); layout(); drawMinis(); };
function undo() { if (!ed?.hist.length) return; ed.r = ed.hist.pop(); ed.changed = true; redo(); }

/* Am Mac stehen Presets und Regler untereinander, auf dem Handy in getrennten Bereichen */
function setTab(t) {
  if (wide.matches && t === "adjust") t = "presets";
  tab = t; for (const b of $("tabs").children) b.setAttribute("aria-selected", b.dataset.tab === t);
  $("tab-presets").hidden = t !== "presets"; $("tab-adjust").hidden = !(t === "adjust" || wide.matches && t === "presets"); $("tab-crop").hidden = t !== "crop"; $("editor").classList.toggle("cropping", t === "crop");
  if (ed) { ed.zoom = 1; ed.x = ed.y = 0; if (t === "presets") drawMinis(); layout(); }
}
wide.addEventListener("change", () => { if (ed) setTab(tab); });

/* Regler: key liefert den Parameternamen, der beim Farbmischer von der gewählten Farbe abhängt */
const SL = [], fill = s => { const f = v => (v - s.min) / (s.max - s.min) * 100, v = f(+s.value), z = f(Math.max(+s.min, Math.min(+s.max, 0))); s.style.setProperty("--a", Math.min(v, z) + "%"); s.style.setProperty("--b", Math.max(v, z) + "%"); };
const num = v => (+v).toLocaleString("de-DE");
function slider(id, name, key, min = -100, max = 100, step = 1) {
  const s = h("input", { type: "range", id, min, max, step, value: 0, oninput: () => { const k = key(); mark(k); ed.r.adj[k] = +s.value; if (!ed.r.adj[k]) delete ed.r.adj[k]; syncUi(); paint(); } });
  const reset = e => { e.preventDefault(); if (!ed.r.adj[key()]) return; mark(""); delete ed.r.adj[key()]; syncUi(); paint(); };
  const out = h("output", { title: "Antippen setzt zurück", onclick: reset }), el = h("label", { className: "slider", ondblclick: reset }, h("span", { textContent: name }), s, out);
  SL.push({ s, out, key, el }); return el;
}
const isGray = () => (P.combine(ed.r.preset?.params, ed.r.amount / 100, ed.r.adj).gray || 0) > 50;
const dots = h("div", { className: "dots", role: "group", "aria-label": "Farbe wählen" }, ...HUES.map(([n, c], i) => { const b = h("button", { type: "button", "aria-label": n, title: n, onclick: () => { mixCol = i; syncUi(); } }, h("i")); b.style.setProperty("--c", c); return b; }));
$("tab-adjust").append(h("div", { className: "chips", id: "adjChips" }, ...Object.keys(ADJ).map(g => h("button", { textContent: g, "aria-pressed": String(g === "Licht"), onclick: e => { $("tab-adjust").dataset.g = g; for (const b of e.target.parentNode.children) b.setAttribute("aria-pressed", String(b === e.target)); } }))),
  h("div", { className: "grps" }, ...Object.entries(ADJ).map(([g, l]) => { const x = h("div", { className: "grp" }, h("h3", { textContent: g === "Mischer" ? "Farbmischer" : g }), ...(g === "Mischer" ? [dots, slider("mix-h", "Farbton", () => "h" + mixCol), slider("mix-s", "Sättigung", () => "s" + mixCol), slider("mix-l", "Helligkeit", () => (isGray() ? "g" : "l") + mixCol)] : l.map(([k, n, ...rest]) => slider("adj-" + k, n, () => k, ...rest)))); x.dataset.g = g; return x; })));
function syncUi() {
  const r = ed.r, g = r.geo; $("amount").value = r.amount; fill($("amount")); $("amountRow").querySelector("output").textContent = r.amount; $("amountRow").style.visibility = r.preset ? "" : "hidden";
  $("presetFav").setAttribute("aria-pressed", String(!!r.preset && isFav(r.preset)));
  for (const [id, v, u] of [["angle", g.angle, "°"], ["pv", g.pv || 0, ""], ["ph", g.ph || 0, ""]]) { const s = $(id); s.value = v; fill(s); s.nextElementSibling.textContent = v.toLocaleString("de-DE", { maximumFractionDigits: 1 }) + u; }
  const gray = isGray(); for (const { s, out, key, el } of SL) { const k = key(); s.value = r.adj[k] || 0; fill(s); out.textContent = num(s.value); if (s.id === "mix-h" || s.id === "mix-s") el.hidden = gray; }
  [...dots.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === mixCol)));
  for (const b of $("presetList").children) b.setAttribute("aria-pressed", b.dataset.id === (r.preset?.id || ""));
  for (const b of $("ratios").children) b.setAttribute("aria-pressed", b.textContent === r.ratio);
  $("undo").disabled = !ed.hist.length;
}
/* Favorit und Bewertung wirken sofort, ohne Sichern */
const showStars = starBar($("stars"), n => `${n} ${n === 1 ? "Stern" : "Sterne"}`, () => ed?.item.rating || 0, guard(async n => { if (!ed) return; await setMeta(ed.item, { rating: n }); showMeta(); sync(); }));
const showMeta = () => { showStars(); $("fav").setAttribute("aria-pressed", String(!!ed?.item.fav)); };
$("fav").onclick = guard(async () => { if (!ed) return; await setMeta(ed.item, { fav: !ed.item.fav }); showMeta(); sync(); });
$("presetFav").onclick = () => { const p = ed?.r.preset; if (!p) return; drive.ls.set("prefs", JSON.stringify({ ...prefs(), [p.id]: [!isFav(p), Date.now()] })); drive.ls.set("prefsDirty", "1"); syncUi(); buildPresets(); sync(); };

/* Preset-Vorschauen am aktuellen Bild, in kleinen Schritten, damit die Bedienung flüssig bleibt */
let miniRun = 0;
function presetTiles(box, list, src, recipe, pick) {
  const run = ++miniRun, jobs = [];
  box.replaceChildren(...list.map(p => {
    const [w, hh] = E.outSize(src.w, src.h, recipe.geo, null, 300), c = h("canvas", { width: w, height: hh });
    jobs.push([c, p]); const b = h("button", { type: "button", className: "preset", title: p ? p.name : "Original", "aria-pressed": "false", onclick: () => pick(p) }, c, h("span", { textContent: p ? p.name : "Original" }));
    b.dataset.id = p ? p.id : ""; return b;
  }));
  const step = () => { const t = performance.now(); while (jobs.length && run === miniRun && performance.now() - t < 10) { const [c, p] = jobs.shift(); try { E.draw(src, c, params({ ...recipe, amount: 100 }, p), recipe.geo); } catch (e) { return fail(e); } } if (jobs.length && run === miniRun) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function buildPresets() {
  const groups = ["Alle", ...(allPresets().some(isFav) ? ["Favoriten"] : []), ...new Set(allPresets().map(p => p.group))]; if (!groups.includes(group)) group = "Alle";
  $("groups").replaceChildren(...groups.map(g => h("button", { textContent: g, "aria-pressed": String(g === group), onclick: () => { group = g; buildPresets(); } })), h("button", { textContent: "Importieren", onclick: () => presetManager() }));
  drawMinis();
}
function drawMinis() {
  if (!ed || tab !== "presets") return; const box = $("presetList"), left = box.scrollLeft, top = box.scrollTop;
  presetTiles(box, [null, ...allPresets().filter(p => group === "Alle" || (group === "Favoriten" ? isFav(p) : p.group === group))], ed.mini, ed.r, p => {
    mark(""); ed.r.preset = p && { id: p.id, name: p.name, params: p.params }; if (p) ed.r.amount = 100; syncUi(); paint();
  });
  box.scrollLeft = left; box.scrollTop = top; syncUi();
}

/* Hauptansicht */
let raf = 0, before = false, frame = null;
const paint = () => { raf ||= requestAnimationFrame(() => { raf = 0; if (ed) try { redraw(); } catch (e) { fail(e); } }); };
function layout() {
  if (!ed) return; const st = $("stage"), v = $("view"), crop = tab === "crop", pad = crop ? 26 : wide.matches ? 22 : 12, view = crop ? E.fullView(ed.src.w, ed.src.h, ed.r.geo) : null;
  const [ow, oh] = E.outSize(ed.src.w, ed.src.h, ed.r.geo, view), aw = st.clientWidth - pad * 2, ah = st.clientHeight - pad * 2, k = Math.min(aw / ow, ah / oh), w = Math.max(1, ow * k), hh = Math.max(1, oh * k);
  const dpr = Math.min(devicePixelRatio || 1, 3) * (ed.zoom > 1 ? 2 : 1), m = Math.min(dpr, 2048 / Math.max(w, hh));
  frame = { x: (st.clientWidth - w) / 2, y: (st.clientHeight - hh) / 2, w, h: hh, view, k };
  const W = Math.round(w * m), H = Math.round(hh * m); if (v.width !== W || v.height !== H) { v.width = W; v.height = H; }
  Object.assign(v.style, { width: w + "px", height: hh + "px", left: frame.x + "px", top: frame.y + "px" }); place(); redraw();
  $("cropBox").hidden = !crop; $("compare").style.visibility = crop ? "hidden" : ""; if (crop) placeCrop();
}
function place() { $("view").style.transform = ed.zoom > 1 ? `translate(${ed.x}px,${ed.y}px) scale(${ed.zoom})` : ""; }
function redraw() {
  if (E.lost()) { const k = ed.item.key; keepDraft().then(() => { ed = null; openEditor(k); }); return; }
  E.draw(ed.src, $("view"), before ? null : params(ed.r), ed.r.geo, frame.view);
}
function placeCrop() {
  const c = ed.r.geo.crop, v = frame.view, b = $("cropBox").style;
  b.left = frame.x + ((c.cx - c.w / 2) / v.w + .5) * frame.w + "px"; b.top = frame.y + ((c.cy - c.h / 2) / v.h + .5) * frame.h + "px";
  b.width = c.w / v.w * frame.w + "px"; b.height = c.h / v.h * frame.h + "px";
}
new ResizeObserver(() => ed && layout()).observe($("stage"));

/* Zoom und Verschieben */
const pts = new Map(); let lastTap = 0, pinch = null;
function clampPan() { const f = frame, z = ed.zoom, st = $("stage"); const lim = (o, s, p, S) => s * z <= S ? (S - s * z) / 2 - o : Math.min(-o, Math.max(S - s * z - o, p)); ed.x = lim(f.x, f.w, ed.x, st.clientWidth); ed.y = lim(f.y, f.h, ed.y, st.clientHeight); }
function zoomTo(z, cx, cy) { const r = $("stage").getBoundingClientRect(), px = cx - r.left - frame.x, py = cy - r.top - frame.y, q = Math.min(6, Math.max(1, z)), was = ed.zoom; ed.x = px - (px - ed.x) * q / was; ed.y = py - (py - ed.y) * q / was; ed.zoom = q; if (q === 1) ed.x = ed.y = 0; else clampPan(); (was > 1) !== (q > 1) ? layout() : place(); }
$("stage").addEventListener("pointerdown", e => {
  if (!ed || tab === "crop" || e.target.closest("button")) return; $("stage").setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pts.size === 1) { if (e.timeStamp - lastTap < 300) { zoomTo(ed.zoom > 1 ? 1 : 2.5, e.clientX, e.clientY); lastTap = 0; } else lastTap = e.timeStamp; }
  if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: ed.zoom }; }
});
$("stage").addEventListener("pointermove", e => {
  if (!ed || !pts.has(e.pointerId)) return; const o = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (Math.hypot(e.clientX - o[0], e.clientY - o[1]) > 6) lastTap = 0;
  if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()]; zoomTo(pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
  else if (pts.size === 1 && ed.zoom > 1) { ed.x += e.clientX - o[0]; ed.y += e.clientY - o[1]; clampPan(); place(); }
});
for (const n of ["pointerup", "pointercancel"]) $("stage").addEventListener(n, e => { pts.delete(e.pointerId); pinch = null; });
$("stage").addEventListener("wheel", e => { if (!ed || tab === "crop") return; e.preventDefault(); zoomTo(ed.zoom * Math.exp(-e.deltaY * .002), e.clientX, e.clientY); }, { passive: false });
const cmp = on => () => { if (ed && before !== on) { before = on; paint(); } };
$("compare").onpointerdown = e => { $("compare").setPointerCapture(e.pointerId); cmp(true)(); }; for (const n of ["pointerup", "pointercancel", "blur", "keyup"]) $("compare").addEventListener(n, cmp(false));
$("compare").onkeydown = e => { if (e.key === " " || e.key === "Enter") cmp(true)(); }; $("compare").oncontextmenu = e => e.preventDefault();

/* Zuschneiden */
const RATIOS = [["Frei", 0], ["Original", -1], ["1:1", 1], ["4:5", 4 / 5], ["3:4", 3 / 4], ["2:3", 2 / 3], ["9:16", 9 / 16], ["5:4", 5 / 4], ["4:3", 4 / 3], ["3:2", 3 / 2], ["16:9", 16 / 9]];
function ratioNorm() { // gewünschtes w/h in normierten Einheiten
  const v = (RATIOS.find(r => r[0] === ed.r.ratio) || [0, 0])[1], [W, H] = E.orient(ed.src.w, ed.src.h, ed.r.geo); return !v ? 0 : v === -1 ? 1 : v * H / W;
}
const fitTo = c => E.fit(ed.src.w, ed.src.h, ed.r.geo, c);
function maxCrop() { const n = ratioNorm(), c = { cx: 0, cy: 0, w: 1, h: 1 }; if (n) n > 1 ? c.h = 1 / n : c.w = n; return fitTo(c); }
let drag = null;
$("cropBox").addEventListener("pointerdown", e => { e.preventDefault(); $("cropBox").setPointerCapture(e.pointerId); mark(""); drag = { h: e.target.dataset.h || "", x: e.clientX, y: e.clientY, c: { ...ed.r.geo.crop } }; });
$("cropBox").addEventListener("pointermove", e => {
  if (!drag) return; const v = frame.view, dx = (e.clientX - drag.x) / frame.w * v.w, dy = (e.clientY - drag.y) / frame.h * v.h, o = drag.c, min = 40 / frame.w * v.w, minY = 40 / frame.h * v.h, g = ed.r.geo;
  let l = o.cx - o.w / 2, r = o.cx + o.w / 2, t = o.cy - o.h / 2, b = o.cy + o.h / 2; const H = drag.h;
  if (!H) { l += dx; r += dx; t += dy; b += dy; }
  else {
    if (H.includes("w")) l = Math.min(l + dx, r - min); if (H.includes("e")) r = Math.max(r + dx, l + min); if (H.includes("n")) t = Math.min(t + dy, b - minY); if (H.includes("s")) b = Math.max(b + dy, t + minY);
    const n = ratioNorm();
    if (n) {
      let w = r - l, hh = b - t;
      if (H === "n" || H === "s") { w = hh * n; l = o.cx - w / 2; r = o.cx + w / 2; }
      else if (H === "e" || H === "w") { hh = w / n; t = o.cy - hh / 2; b = o.cy + hh / 2; }
      else { if (w / hh > n) hh = w / n; else w = hh * n; if (H.includes("w")) l = r - w; else r = l + w; if (H.includes("n")) t = b - hh; else b = t + hh; }
    }
  }
  // Zwischen letztem gültigen und gewünschtem Rahmen so weit gehen, wie das Bild reicht
  const lerp = (a, z, k) => ({ cx: a.cx + (z.cx - a.cx) * k, cy: a.cy + (z.cy - a.cy) * k, w: a.w + (z.w - a.w) * k, h: a.h + (z.h - a.h) * k }), ok = c => E.inside(ed.src.w, ed.src.h, g, c);
  const reach = (a, z) => { if (ok(z)) return z; let lo = 0, hi = 1; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; ok(lerp(a, z, m)) ? lo = m : hi = m; } return lerp(a, z, lo); };
  const want = { cx: (l + r) / 2, cy: (t + b) / 2, w: r - l, h: b - t };
  let c = o;
  if (ratioNorm() && H) c = reach(o, want);
  else { c = reach(c, { ...c, cx: want.cx, w: want.w }); c = reach(c, { ...c, cy: want.cy, h: want.h }); c = reach(c, want.w === c.w || !H ? { ...c, cx: want.cx } : c); }
  g.crop = c; ed.angleBase = null; placeCrop();
});
for (const n of ["pointerup", "pointercancel"]) $("cropBox").addEventListener(n, () => { drag = null; });
$("angle").oninput = e => {
  mark("angle"); const g = ed.r.geo; ed.angleBase ||= { ...g.crop }; // beim Zurückdrehen wächst der Ausschnitt wieder auf die alte Größe
  g.angle = +e.target.value; if (Math.abs(g.angle) < .25) g.angle = 0; g.crop = fitTo(ed.angleBase); syncUi(); layout();
};
/* Perspektive: stürzende Linien senkrecht (pv) und waagerecht (ph) ausgleichen */
for (const [id, name] of [["pv", "Senkrecht"], ["ph", "Waagerecht"]]) {
  const s = h("input", { type: "range", id, min: -100, max: 100, step: 1, value: 0, oninput: () => { mark(id); const g = ed.r.geo; ed.angleBase ||= { ...g.crop }; g[id] = Math.abs(+s.value) < 2 ? 0 : +s.value; g.crop = fitTo(ed.angleBase); syncUi(); layout(); } });
  const el = h("label", { className: "slider" }, h("span", { textContent: name }), s, h("output", { title: "Antippen setzt zurück", onclick: e => { e.preventDefault(); s.value = 0; s.oninput(); lastMark = ""; } })); $("tab-crop").append(el);
}
const geo = f => () => { mark(""); ed.angleBase = null; const g = f(ed.r.geo); ed.r.geo = g; syncUi(); layout(); };
const swap = f => () => { const n = ed.r.ratio.split(":"); f(); if (n.length === 2 && n[0] !== n[1]) { ed.r.ratio = n[1] + ":" + n[0]; if (!RATIOS.some(r => r[0] === ed.r.ratio)) ed.r.ratio = "Frei"; syncUi(); } };
$("rotR").onclick = swap(geo(E.rotate)); $("rotL").onclick = swap(geo(g => E.rotate(E.rotate(E.rotate(g))))); $("flip").onclick = geo(E.flipH);
$("cropReset").onclick = () => { mark(""); ed.angleBase = null; ed.r.geo = E.neutral(); ed.r.ratio = "Frei"; syncUi(); layout(); };
$("tab-crop").insertBefore($("ratios"), $("tab-crop").children[1]);
$("ratios").append(...RATIOS.map(([n]) => h("button", { textContent: n, "aria-pressed": "false", onclick: () => { mark(""); ed.angleBase = null; ed.r.ratio = n; if (n !== "Frei") ed.r.geo.crop = maxCrop(); syncUi(); placeCrop(); } })));

$("amount").oninput = e => { mark("amount"); ed.r.amount = +e.target.value; syncUi(); paint(); };

/* Bearbeitung kopieren, einfügen, als Preset sichern */
function copyLook() { const { preset, amount, adj, geo, ratio } = ed.r; drive.ls.set("clip", JSON.stringify({ preset, amount, adj, geo, ratio, from: $("edName").textContent })); toast("Kopiert. Wähle in der Übersicht Fotos aus und tippe auf „Einfügen“.", 5500); }
function pasteDialog(title, apply) {
  const c = json("clip"); if (!c) return toast("Kopiere zuerst die Bearbeitung eines Fotos: Foto öffnen, Menü mit den drei Punkten, „Bearbeitung kopieren“.", 7000);
  const box = (t, on) => { const i = h("input", { type: "checkbox", checked: on }); return [i, h("label", { className: "check" }, i, t)]; }, [a, al] = box("Preset und Stärke", true), [b, bl] = box("Regler und Farbmischer", true), [g, gl] = box("Zuschnitt, Drehung und Perspektive", false);
  dialog(title, [para(`Übernommen wird die Bearbeitung von „${c.from}“. Was nicht angehakt ist, bleibt unverändert.`), al, bl, gl], [["Abbrechen"], ["Einfügen", () => {
    if (!a.checked && !b.checked && !g.checked) { toast("Bitte mindestens einen Teil auswählen."); return false; }
    const f = (r, w, hh) => { r = clone(r); if (a.checked) { r.preset = c.preset; r.amount = c.amount; } if (b.checked) r.adj = { ...c.adj }; if (g.checked) { r.geo = clone(c.geo); r.ratio = c.ratio; r.geo.crop = E.fit(w, hh, r.geo, r.geo.crop); } return r; }; setTimeout(() => apply(f), 50);
  }, true]]);
}
function saveAsPreset() {
  if (!params(ed.r)) return toast("Dieses Foto hat noch keinen Look, der sich sichern lässt.");
  const f = onEnter(h("input", { type: "text", maxLength: 60, placeholder: "Name des Presets", "aria-label": "Name des Presets", autocomplete: "off" }));
  dialog("Als Preset sichern", [para("Gesichert werden Preset, Stärke, alle Regler und der Farbmischer. Zuschnitt und Perspektive gehören nicht dazu."), f], [["Abbrechen"], ["Sichern", async () => {
    const name = f.value.trim(); if (!name) { toast("Bitte einen Namen eingeben."); return false; }
    const src = ed.r.preset && userPresets.find(p => p.id === ed.r.preset.id), p = { id: "m" + crypto.randomUUID(), name, group: "Meine Presets", params: P.bake(ed.r), missing: [], ...(src?.lookName && { lookName: src.lookName }) };
    userPresets.push(p); await store.put("presets", p); mark(""); ed.r.preset = { id: p.id, name, params: p.params }; ed.r.amount = 100; ed.r.adj = {}; buildPresets(); syncUi(); paint(); renderSide(); sync(); toast(`„${name}“ steht jetzt unter „Meine Presets“.`);
  }, true]]); f.focus();
}
$("edMenu").onclick = () => menu("Bearbeitung", [["Bearbeitung kopieren", copyLook], json("clip") && ["Bearbeitung einfügen", () => pasteDialog("Bearbeitung einfügen", f => { if (!ed) return; mark(""); ed.r = f(ed.r, ed.src.w, ed.src.h); redo(); })], ["Als Preset sichern", saveAsPreset],
  ["Presets importieren und verwalten", () => presetManager()], ["Teilen oder herunterladen", () => $("share").onclick()], ["Auf Original zurücksetzen", () => { mark(""); ed.r = fresh(); redo(); }, true]]);

/* Speichern */
async function commit(item, recipe) {
  recipe = refresh(recipe); const out = await E.exportJpeg(await origBlob(item), params(recipe), recipe.geo, exportMax());
  await store.put("blobs", out.blob, item.key + ":edit"); await setThumb(item, out.thumb);
  item.recipe = clone(recipe); item.draft = false; item.hasEdit = true; touch(item, "edit", "thumb", "recipe"); await saveItem(item); return out;
}
const busy = t => { $("busy").hidden = !t; $("busy").textContent = t || ""; $("save").disabled = $("share").disabled = $("edMenu").disabled = !!t; };
const pause = () => new Promise(r => setTimeout(r, 40));
$("save").onclick = guard(async () => {
  if (!ed) return; const cur = ed; busy("Wird in voller Qualität berechnet"); await pause();
  try { const o = await commit(cur.item, cur.r); cur.changed = false; toast(`Gesichert, ${o.w} × ${o.h} Pixel` + (drive.valid() ? ". Upload läuft." : TRIAL ? "" : ". Upload nach der Google-Anmeldung."), 4500); sync(); } finally { busy(""); }
});
$("share").onclick = guard(async () => {
  if (!ed) return; busy("Wird in voller Qualität berechnet"); await pause(); let o; const name = ed.item.name.replace(/\.[^.]+$/, "") + " (bearbeitet).jpg";
  try { o = await E.exportJpeg(await origBlob(ed.item), params(ed.r), ed.r.geo, exportMax()); } finally { busy(""); }
  const file = new File([o.blob], name, { type: "image/jpeg" }), acts = [["Schließen"]], url = URL.createObjectURL(o.blob);
  const dl = TRIAL ? await window.claude.use("downloads") : null;
  if (dl) acts.push(["Herunterladen", async () => { await dl.save({ filename: name, data: o.blob }); }, true]);
  else if (!TRIAL) {
    acts.push(["Herunterladen", () => { const a = h("a", { href: url, download: name }); document.body.append(a); a.click(); a.remove(); }]);
    if (navigator.canShare?.({ files: [file] })) acts.push(["Teilen oder in Fotos sichern", async () => { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== "AbortError") throw e; } }, true]);
  }
  const d = dialog("Bild ist fertig", [para(`${o.w} × ${o.h} Pixel, ${(o.blob.size / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`)], acts);
  d.addEventListener("close", () => setTimeout(() => URL.revokeObjectURL(url), 60000), { once: true });
});

/* ---------- Mehrere Fotos auf einmal ---------- */
async function batch(list, change) {
  let n = 0, bad = 0; for (const i of list) {
    toast(`Foto ${++n} von ${list.length} wird berechnet`, 60000); await pause();
    try { if (!i.w) { const b = await E.decode(await origBlob(i)); i.w = b.width; i.h = b.height; b.close(); } await commit(i, change(i.recipe ? clone(i.recipe) : fresh(), i.w, i.h)); } catch (e) { bad++; console.error(e); }
  }
  toast(bad ? `${n - bad} gesichert, ${bad} fehlgeschlagen` : n === 1 ? "Foto gesichert" : "Alle Fotos gesichert"); endSelect(); renderGrid(); sync();
}
const picked = () => [...sel].map(k => items.get(k)).filter(Boolean), many = n => n === 1 ? "1 Foto" : n + " Fotos";
$("selPreset").onclick = guard(async () => {
  const list = picked(), first = list[0]; toast("Vorschau wird geladen", 20000);
  const bmp = await E.decode(await origBlob(first)), src = E.load(E.resize(bmp, 420), 420); bmp.close(); $("toast").hidden = true;
  let chosen = null; const box = h("div", { className: "presets" }), r = first.recipe || fresh(), all = allPresets();
  const d = dialog("Preset für " + many(list.length), [para("Die Vorschau zeigt das zuerst ausgewählte Foto. Zuschnitt und Regler jedes Fotos bleiben erhalten."), box], [["Abbrechen"], ["Anwenden", () => {
    if (!chosen) { toast("Bitte ein Preset auswählen."); return false; } const p = chosen; setTimeout(guard(() => batch(list, r => ({ ...r, preset: { id: p.id, name: p.name, params: p.params }, amount: 100 }))), 50);
  }, true]], true);
  presetTiles(box, [...all.filter(isFav), ...all.filter(p => !isFav(p))], src, r, p => { chosen = p; for (const b of box.children) b.setAttribute("aria-pressed", b.dataset.id === p.id); });
  d.addEventListener("close", () => { miniRun++; E.free(src); }, { once: true });
});
$("selPaste").onclick = () => { const list = picked(); pasteDialog("In " + many(list.length) + " einfügen", guard(f => batch(list, f))); };
$("selFav").onclick = guard(async () => { const l = picked(), on = !l.every(i => i.fav); for (const i of l) await setMeta(i, { fav: on }); endSelect(); renderGrid(); sync(); toast(many(l.length) + (on ? " als Favorit markiert" : " nicht mehr als Favorit markiert")); });
$("selDelete").onclick = () => { const n = sel.size; dialog(many(n) + " löschen?", [para("Hochgeladene Dateien kommen in den Papierkorb von Google Drive. Fotos, die noch nicht hochgeladen sind, werden endgültig aus dieser App entfernt. Deine Fotomediathek bleibt unverändert.")], [["Abbrechen"], ["Löschen", async () => { try { await removeItems([...sel]); endSelect(); } finally { renderGrid(); } }, true]]); };

/* ---------- Start ---------- */
$("pick").onchange = guard(async e => { const f = [...e.target.files]; e.target.value = ""; if (f.length) await addPhotos(f); });
$("selectBtn").onclick = () => { selecting = true; showSel(); }; $("selCancel").onclick = () => { endSelect(); showSel(); };
$("libMenu").onclick = () => menu("Lichtprobe", [view === "photos" && cur && ["Ordner umbenennen", renameFolder], ["Neuer Ordner", newFolder], ["Presets importieren und verwalten", () => go("presets")], ["Einstellungen", settings], view === "photos" && cur && ["Ordner löschen", deleteFolder, true]]);
for (const b of $("bar").children) b.onclick = () => go(b.dataset.view, b.dataset.view === "photos" ? null : cur);
$("sync").onclick = $("syncSide").onclick = connect; $("back").onclick = () => closeEditor(); $("undo").onclick = undo;
for (const b of $("tabs").children) b.onclick = () => setTab(b.dataset.tab);
addEventListener("keydown", e => {
  if (!ed || $("dlg").open || e.target.type === "text") return;
  if ((e.metaKey || e.ctrlKey) && e.key === "z") { e.preventDefault(); undo(); }
  else if (!e.metaKey && !e.ctrlKey && !e.altKey && /^[0-5]$/.test(e.key)) setMeta(ed.item, { rating: +e.key }).then(() => { showMeta(); sync(); }, fail);
});
addEventListener("dragover", e => e.preventDefault());
addEventListener("drop", guard(async e => { e.preventDefault(); const f = [...e.dataTransfer.files], pr = f.filter(x => /\.(xmp|dng)$/i.test(x.name)), im = f.filter(x => /^image\/(jpeg|png|webp)$/.test(x.type)); if (pr.length) await importPresets(pr); if (im.length && !ed) await addPhotos(im); }));
addEventListener("online", () => sync());
document.addEventListener("visibilitychange", () => { if (document.hidden) keepDraft().catch(() => {}); else sync(); });
guard(async () => {
  showStatus();
  for (const i of await store.all("items")) items.set(i.key, i);
  userPresets = (await store.all("presets")).map(P.tidy); await loadLooks(); renderGrid();
  if (!TRIAL && drive.clientId()) drive.preload().catch(() => {}); // vorladen, damit das Anmeldefenster beim Tippen sofort öffnen darf
  if (!TRIAL && "serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  sync();
})();
}
