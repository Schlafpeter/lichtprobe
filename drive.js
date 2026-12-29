"use strict";
/* Google Drive. Die App nutzt nur die Berechtigung drive.file und sieht damit
   ausschließlich Dateien, die sie selbst angelegt hat. */
{
const SCOPE = "https://www.googleapis.com/auth/drive.file", API = "https://www.googleapis.com/drive/v3/", UP = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDERS = { orig: "Originale", edit: "Bearbeitet", preset: "Presets", thumb: "Systemdaten", recipe: "Systemdaten" };
const ls = { get: k => { try { return localStorage.getItem("lp-" + k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem("lp-" + k) : localStorage.setItem("lp-" + k, v); } catch {} } };
let token = JSON.parse(ls.get("token") || "null"), folders = null, gis;
const clientId = () => LP.config.clientId.trim() || ls.get("client") || "";
const valid = () => !!token && token.until > Date.now() + 60000;

function loadGis() {
  return gis ||= new Promise((ok, no) => {
    const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client";
    s.onload = ok; s.onerror = () => { gis = null; no(new Error("Die Google-Anmeldung konnte nicht geladen werden. Besteht eine Internetverbindung?")); };
    document.head.append(s);
  });
}
async function login() {
  if (!clientId()) throw new Error("Es ist noch keine Client-ID eingetragen.");
  await loadGis();
  await new Promise((ok, no) => {
    google.accounts.oauth2.initTokenClient({
      client_id: clientId(), scope: SCOPE, login_hint: ls.get("mail") || undefined, prompt: "",
      callback: r => {
        if (r.error) return no(new Error("Google meldet: " + (r.error_description || r.error)));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return no(new Error("Die Berechtigung für Google Drive wurde nicht erteilt. Bitte beim Anmelden das Häkchen setzen."));
        token = { t: r.access_token, until: Date.now() + r.expires_in * 1000 }; ls.set("token", JSON.stringify(token)); ok();
      },
      error_callback: e => no(new Error(e.type === "popup_failed_to_open" ? "Der Browser hat das Anmeldefenster blockiert. Bitte Pop-ups für diese Seite erlauben." : "Die Anmeldung wurde abgebrochen.")),
    }).requestAccessToken();
  });
  const me = (await (await api("about?fields=user(emailAddress)")).json()).user;
  // Anderes Konto: alte Ordnerkennungen gelten nicht mehr
  const before = ls.get("mail"); ls.set("mail", me.emailAddress); folders = null;
  return { mail: me.emailAddress, changed: !!before && before !== me.emailAddress };
}
function logout() { if (token && self.google) google.accounts.oauth2.revoke(token.t, () => {}); token = null; ls.set("token", null); }

class DriveError extends Error { constructor(m, status) { super(m); this.status = status; } }
async function api(url, opt = {}, tries = 0) {
  if (!valid()) throw new DriveError("Die Google-Anmeldung ist abgelaufen.", 401);
  let r;
  try { r = await fetch(url.startsWith("http") ? url : API + url, { ...opt, headers: { ...opt.headers, Authorization: "Bearer " + token.t } }); }
  catch { throw new DriveError("Google Drive ist nicht erreichbar.", 0); }
  if (r.ok) return r;
  const reason = await r.json().then(j => j.error, () => ({})), why = ((reason.errors || [])[0] || {}).reason || "";
  if (r.status === 401) { token = null; ls.set("token", null); throw new DriveError("Die Google-Anmeldung ist abgelaufen.", 401); }
  if ((r.status === 429 || r.status >= 500 || /rateLimit/i.test(why)) && tries < 4) { await new Promise(k => setTimeout(k, 600 * 2 ** tries + Math.random() * 400)); return api(url, opt, tries + 1); }
  if (/storageQuota/i.test(why)) throw new DriveError("Der Google-Speicher ist voll.", r.status);
  if (/accessNotConfigured|SERVICE_DISABLED/i.test(why)) throw new DriveError("Die Google Drive API ist im Google-Projekt noch nicht aktiviert (Anleitung, Schritt 2).", r.status);
  throw new DriveError(reason.message || "Fehler " + r.status + " bei Google Drive.", r.status);
}
/* Alle von der App angelegten Dateien */
async function list() {
  const out = []; let page = "";
  do {
    const q = new URLSearchParams({ q: "trashed=false", pageSize: "1000", fields: "nextPageToken,files(id,name,mimeType,appProperties,modifiedTime,createdTime,md5Checksum)", ...(page && { pageToken: page }) });
    const j = await (await api("files?" + q)).json(); out.push(...j.files); page = j.nextPageToken;
  } while (page);
  const f = {};
  for (const x of out.filter(x => x.appProperties?.lpType === "folder").sort((a, b) => a.createdTime < b.createdTime ? -1 : 1)) f[x.appProperties.lpKey] ||= x.id;
  folders = f;
  return out.filter(x => x.appProperties && x.appProperties.lpType && x.appProperties.lpType !== "folder");
}
async function folder(name) {
  if (!folders) await list();
  if (folders[name]) return folders[name];
  const parents = name === "root" ? undefined : [await folder("root")];
  const r = await api("files?fields=id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name === "root" ? "Lichtprobe" : name, mimeType: "application/vnd.google-apps.folder", parents, appProperties: { lpType: "folder", lpKey: name } }) });
  return folders[name] = (await r.json()).id;
}
/* Datei anlegen oder ersetzen. Gibt {id, rev} zurück. */
async function upload(type, key, name, blob, id) {
  const F = "id,modifiedTime,md5Checksum", make = async () => ({ name, appProperties: { lpType: type, lpKey: key }, ...(!id && { parents: [await folder(FOLDERS[type])] }) });
  const url = UP + (id ? "/" + id : "") + "?fields=" + F, method = id ? "PATCH" : "POST";
  let r;
  try {
    const meta = JSON.stringify(await make());
    if (blob.size > 4e6) {
      const s = await api(url + "&uploadType=resumable", { method, headers: { "Content-Type": "application/json", "X-Upload-Content-Type": blob.type }, body: meta });
      r = await api(s.headers.get("Location"), { method: "PUT", body: blob });
    } else {
      const b = "lp" + crypto.randomUUID();
      r = await api(url + "&uploadType=multipart", { method, headers: { "Content-Type": "multipart/related; boundary=" + b }, body: new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: ${blob.type}\r\n\r\n`, blob, `\r\n--${b}--`]) });
    }
  } catch (e) {
    if (e.status === 404 && id) return upload(type, key, name, blob); // Datei wurde in Drive gelöscht
    if (e.status === 404 && folders) folders = null;
    throw e;
  }
  const j = await r.json(); return { id: j.id, rev: j.md5Checksum || j.modifiedTime };
}
const download = async id => (await api("files/" + id + "?alt=media")).blob();
const trash = id => api("files/" + id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: '{"trashed":true}' }).catch(e => { if (e.status !== 404) throw e; });
const gone = async id => { try { return !!(await (await api("files/" + id + "?fields=trashed")).json()).trashed; } catch (e) { if (e.status === 404) return true; throw e; } };
LP.drive = { clientId, valid, login, logout, list, upload, download, trash, gone, preload: loadGis, ls, rootLink: () => folders?.root ? "https://drive.google.com/drive/folders/" + folders.root : null };
}
