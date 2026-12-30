"use strict";
/* Presets: eingebaute Looks, Import von .xmp und .dng, Skalierung der Presetstärke. */
{
const CRS = "http://ns.adobe.com/camera-raw-settings/1.0/";
const RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
const COLORS = ["Red", "Orange", "Yellow", "Green", "Aqua", "Blue", "Purple", "Magenta"];

// Interner Name -> mögliche Lightroom-Namen (der erste vorhandene gilt)
const NUM = {
  exposure: ["Exposure2012", "Exposure"], contrast: ["Contrast2012", "Contrast"],
  highlights: ["Highlights2012"], shadows: ["Shadows2012"], whites: ["Whites2012"], blacks: ["Blacks2012"],
  temp: ["IncrementalTemperature"], tint: ["IncrementalTint"],
  texture: ["Texture"], clarity: ["Clarity2012", "Clarity"], dehaze: ["Dehaze"],
  vibrance: ["Vibrance"], saturation: ["Saturation"],
  pShadows: ["ParametricShadows"], pDarks: ["ParametricDarks"], pLights: ["ParametricLights"], pHighlights: ["ParametricHighlights"],
  shSat: ["SplitToningShadowSaturation"], hiSat: ["SplitToningHighlightSaturation"],
  miSat: ["ColorGradeMidtoneSat"], glSat: ["ColorGradeGlobalSat"],
  shLum: ["ColorGradeShadowLum"], miLum: ["ColorGradeMidtoneLum"], hiLum: ["ColorGradeHighlightLum"], glLum: ["ColorGradeGlobalLum"],
  sharp: ["Sharpness"], vignette: ["PostCropVignetteAmount"], grain: ["GrainAmount"],
  calRH: ["RedHue"], calRS: ["RedSaturation"], calGH: ["GreenHue"], calGS: ["GreenSaturation"], calBH: ["BlueHue"], calBS: ["BlueSaturation"], calTint: ["ShadowTint"],
};
COLORS.forEach((c, i) => {
  NUM["h" + i] = ["HueAdjustment" + c]; NUM["s" + i] = ["SaturationAdjustment" + c];
  NUM["l" + i] = ["LuminanceAdjustment" + c]; NUM["g" + i] = ["GrayMixer" + c];
});
// Werte, die beim Abschwächen eines Presets nicht skaliert werden, mit Standardwert
const FIX = {
  shHue: ["SplitToningShadowHue", 0], hiHue: ["SplitToningHighlightHue", 0], miHue: ["ColorGradeMidtoneHue", 0], glHue: ["ColorGradeGlobalHue", 0],
  balance: ["SplitToningBalance", 0], blending: ["ColorGradeBlending", 50],
  split1: ["ParametricShadowSplit", 25], split2: ["ParametricMidtoneSplit", 50], split3: ["ParametricHighlightSplit", 75],
  vMid: ["PostCropVignetteMidpoint", 50], vFeather: ["PostCropVignetteFeather", 50], vRound: ["PostCropVignetteRoundness", 0],
  gSize: ["GrainSize", 25], gRough: ["GrainFrequency", 50],
};
const CURVES = { curve: ["ToneCurvePV2012", "ToneCurve"], curveR: ["ToneCurvePV2012Red"], curveG: ["ToneCurvePV2012Green"], curveB: ["ToneCurvePV2012Blue"] };

function parseXmp(text, fileName) {
  const start = text.indexOf("<"), clean = text.slice(start).replace(/<\?xpacket[^>]*\?>/g, "").replace(/\0+$/, "").trim();
  const doc = new DOMParser().parseFromString(clean, "text/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("Die Datei enthält kein lesbares XMP.");
  const v = {}, lists = {};
  let nameAlt = "", group = "", look = null, lookId = "", lookAmt = 0, masks = false;
  const text1 = el => (el.getElementsByTagNameNS(RDF, "li")[0] || el).textContent.trim();
  for (const d of doc.getElementsByTagNameNS(RDF, "Description")) {
    // verschachtelte Beschreibungen (Look, Masken) gehören nicht zu den Grundwerten
    let p = d.parentNode, nested = false;
    while (p && p.nodeType === 1) { if (p.namespaceURI === CRS) nested = true; p = p.parentNode; }
    if (nested) continue;
    for (const a of d.attributes) if (a.namespaceURI === CRS) v[a.localName] = a.value;
    for (const e of d.children) {
      if (e.namespaceURI !== CRS) continue;
      const n = e.localName;
      if (n === "Name") nameAlt = text1(e);
      else if (n === "Group") group = text1(e);
      else if (n === "Look") {
        const ld = e.getElementsByTagNameNS(RDF, "Description")[0] || e;
        look = ld.getAttributeNS(CRS, "Name") || e.getAttributeNS(CRS, "Name") || (ld.getElementsByTagNameNS(CRS, "Name")[0] || {}).textContent || null;
        lookId = ld.getAttributeNS(CRS, "UUID") || ""; const am = parseFloat(ld.getAttributeNS(CRS, "Amount")); lookAmt = Number.isFinite(am) ? am * 100 : 100;
      }
      else if (/MaskGroup|GradientBased|PaintBased|CircularGradient/.test(n)) masks = masks || e.getElementsByTagNameNS(RDF, "li").length > 0;
      else if (n.startsWith("ToneCurve")) lists[n] = [...e.getElementsByTagNameNS(RDF, "li")].map(li => li.textContent.split(",").map(Number));
      else if (!e.children.length) v[n] = e.textContent.trim();
    }
  }
  // Farbprofil: eine Tabelle, auf die andere Presets über ihre Kennung verweisen
  if (v.PresetType === "Look" && v.RGBTable && v["Table_" + v.RGBTable]) return { kind: "profile", uuid: v.UUID, name: nameAlt || fileName.replace(/\.[^.]+$/, ""), group: "Farbprofile", table: v["Table_" + v.RGBTable], missing: [] };
  const p = {}, missing = [], num = k => { const x = parseFloat(v[k]); return Number.isFinite(x) ? x : null; };
  for (const k in NUM) for (const n of NUM[k]) { const x = num(n); if (x !== null) { if (x) p[k] = x; break; } }
  for (const k in FIX) { const x = num(FIX[k][0]); if (x !== null && x !== FIX[k][1]) p[k] = x; }
  for (const k in CURVES) for (const n of CURVES[k]) {
    const c = lists[n]; if (!c) continue;
    const ok = c.filter(q => q.length === 2 && q.every(Number.isFinite)).sort((a, b) => a[0] - b[0]);
    if (ok.length > 1 && ok.some(q => q[0] !== q[1])) p[k] = ok;
    break;
  }
  const profile = v.CameraProfile || "";
  if (/^true$/i.test(v.ConvertToGrayscale || "") || v.Treatment === "Black & White" || /mono/i.test(profile)) p.gray = 100;
  // Lightroom schreibt eine Standardschärfung in viele Presets, die für JPEG aus dem iPhone zu stark wäre
  if (p.sharp) p.sharp = Math.max(0, p.sharp - 40) || undefined;
  if (!p.sharp) delete p.sharp;
  const useLook = look && lookAmt > 0 && lookId && !/^(Adobe (Color|Standard|Neutral)|Default Color)$/i.test(look);
  if (look && !useLook && lookAmt > 0 && !/^(Adobe (Color|Standard|Neutral)|Default Color)$/i.test(look)) missing.push("Profil „" + look + "“");
  if (masks || Object.keys(v).some(k => /^Mask/.test(k))) missing.push("Masken");
  if (num("Temperature") !== null && num("IncrementalTemperature") === null && !/^As Shot$/i.test(v.WhiteBalance || "")) missing.push("absoluter Weißabgleich (gilt nur für RAW)");
  if (v.RGBTable || v.LookTable) missing.push("Farbtabelle (LUT)");
  if (!Object.keys(p).length) throw new Error(missing.length ? "Das Preset besteht nur aus nicht unterstützten Teilen: " + missing.join(", ") + "." : "Die Datei enthält keine Entwicklungseinstellungen.");
  return { name: nameAlt || fileName.replace(/\.[^.]+$/, ""), group: group || "Eigene", params: p, missing, ...(useLook && { look: { id: lookId, amt: lookAmt, name: look } }) };
}

/* DNG ist ein TIFF-Container. Die Lightroom-Einstellungen stehen als XMP in Tag 700 des ersten Verzeichnisses. */
async function xmpFromDng(file) {
  const read = async (off, len) => new DataView(await file.slice(off, off + len).arrayBuffer());
  const head = await read(0, 8);
  const le = head.getUint16(0) === 0x4949;
  if (!le && head.getUint16(0) !== 0x4d4d) throw new Error("Keine gültige DNG-Datei.");
  if (head.getUint16(2, le) !== 42) throw new Error("Diese DNG-Variante wird nicht unterstützt.");
  const ifd = head.getUint32(4, le), n = (await read(ifd, 2)).getUint16(0, le), dir = await read(ifd + 2, n * 12);
  for (let i = 0; i < n; i++) if (dir.getUint16(i * 12, le) === 700) {
    const len = dir.getUint32(i * 12 + 4, le), off = dir.getUint32(i * 12 + 8, le);
    if (len > 2e7) break;
    return new TextDecoder().decode(await file.slice(off, off + len).arrayBuffer());
  }
  throw new Error("In der DNG-Datei sind keine Lightroom-Einstellungen gespeichert.");
}

async function importFile(file) {
  const dng = /\.dng$/i.test(file.name);
  if (!dng && !/\.xmp$/i.test(file.name)) throw new Error("Nur .xmp und .dng werden unterstützt.");
  const p = parseXmp(dng ? await xmpFromDng(file) : await file.text(), file.name);
  if (p.kind === "profile") { await decodeTable(p.table); p.id = "p" + p.uuid; return p; }
  if (dng && p.group === "Eigene") p.group = "DNG";
  p.id = "u" + hash(JSON.stringify([p.name, p.params])); // aus dem Originalnamen, damit Dubletten auch nach dem Umbenennen erkannt werden
  if (p.look) { p.params.look = p.look.id; p.params.lookAmt = p.look.amt; p.lookName = p.look.name; delete p.look; } // erst nach der Kennung, damit früher importierte Presets wiedererkannt werden
  return tidy(p);
}
/* Adobes Textform einer Farbtabelle: Basis 85, zlib, danach 16-Bit-Abweichungen von der neutralen Tabelle */
async function decodeTable(text) {
  const D = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?`'|()[]{}@%$#", at = new Map([...D].map((c, i) => [c, i])), bad = new Error("Die Farbtabelle dieses Profils kann nicht gelesen werden.");
  const raw = new Uint8Array(Math.ceil(text.length / 5) * 4); let q = 0;
  for (let i = 0; i < text.length; i += 5) { const n = Math.min(5, text.length - i); let v = 0, f = 1; for (let k = 0; k < n; k++) { const d = at.get(text[i + k]); if (d === undefined) throw bad; v += d * f; f *= 85; } for (let k = 0; k < (n < 5 ? n - 1 : 4); k++) { raw[q++] = v % 256; v = Math.floor(v / 256); } }
  let d; try { d = new DataView(await new Response(new Blob([raw.subarray(4, q)]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer()); } catch { throw bad; }
  const n = d.getUint32(12, true), end = 16 + n ** 3 * 6;
  if (d.getUint32(0, true) !== 1 || d.getUint32(8, true) !== 3 || n < 2 || n > 64 || d.byteLength < end + 12) throw bad;
  const prim = d.getUint32(end, true), g = d.getUint32(end + 4, true), gamma = { 0: 1.0001, 1: 1, 2: 1.8, 3: 2.2 }[g]; if (prim > 3 || !gamma) throw bad;
  const data = new Float32Array(n ** 3 * 4), nop = [...Array(n)].map((_, i) => Math.floor((i * 65535 + (n >> 1)) / (n - 1)));
  let o = 16; for (let r = 0; r < n; r++) for (let gr = 0; gr < n; gr++) for (let b = 0; b < n; b++) { const t = ((b * n + gr) * n + r) * 4, w = [r, gr, b]; for (let k = 0; k < 3; k++, o += 2) data[t + k] = ((d.getUint16(o, true) + nop[w[k]]) & 65535) / 65535; data[t + 3] = 1; }
  return { n, data, prim, gamma };
}
/* Herstellername aus dem Presetnamen entfernen und dessen Einzelgruppen zusammenfassen */
const cleanName = n => n.replace(/^\s*presetpro\s*[-_:]\s*/i, "").trim() || n;
function tidy(p) { if (p.kind) return p; if (/presetpro/i.test(p.group)) p.group = "Presetpro"; p.name = cleanName(p.name); return p; }
function hash(s) { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = a * 33 ^ c; b = b * 31 ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }

/* Preset mit Stärke a (0..1) und manuelle Regler zu einem Parametersatz verrechnen */
function combine(preset, a, adj) {
  const out = {};
  for (const k in FIX) out[k] = FIX[k][1];
  if (preset) for (const k in preset) {
    if (k in CURVES) out[k] = preset[k].map(([x, y]) => [x, x + (y - x) * a]);
    else out[k] = k in FIX || k === "look" ? preset[k] : preset[k] * a;
  }
  for (const k in adj || {}) out[k] = (out[k] || 0) + adj[k];
  return out;
}

/* Aktuelle Bearbeitung (Preset, Stärke und Regler) in einen einzelnen Parametersatz umrechnen, um sie als eigenes Preset zu sichern */
function bake(r) {
  const out = combine(r.preset?.params, r.amount / 100, r.adj);
  for (const k in out) if (k in FIX ? out[k] === FIX[k][1] : !(k in CURVES) && !out[k]) delete out[k]; else if (typeof out[k] === "number") out[k] = Math.round(out[k] * 100) / 100;
  return out;
}

const B = (id, name, group, params) => ({ id: "b-" + id, name, group, params, missing: [], builtin: true });
const builtin = [
  B("klar", "Klar", "Natürlich", { contrast: 12, highlights: -25, shadows: 22, clarity: 10, vibrance: 14 }),
  B("offen", "Offen", "Natürlich", { exposure: .3, highlights: -45, shadows: 40, blacks: 8, vibrance: 8 }),
  B("abend", "Abendsonne", "Natürlich", { temp: 22, tint: 4, highlights: -30, shadows: 14, vibrance: 14, hiHue: 42, hiSat: 14 }),
  B("nordlicht", "Nordlicht", "Natürlich", { temp: -18, contrast: 8, highlights: -15, saturation: -12, shHue: 215, shSat: 12, l5: -10 }),
  B("negativ", "Negativfilm", "Film", { curve: [[0, 18], [60, 58], [128, 132], [200, 207], [255, 244]], saturation: -8, s3: -25, h3: 18, shHue: 190, shSat: 10, hiHue: 45, hiSat: 12, grain: 18 }),
  B("dia", "Diafilm", "Film", { contrast: 28, blacks: -12, vibrance: 28, h5: -6, s5: 18, l5: -15, s0: 8, clarity: 8 }),
  B("sofort", "Sofortbild", "Film", { curve: [[0, 38], [70, 78], [150, 162], [255, 234]], temp: 8, saturation: -22, shHue: 170, shSat: 18, hiHue: 52, hiSat: 20, vignette: -14, grain: 12 }),
  B("cross", "Crossentwicklung", "Film", { contrast: 18, curveR: [[0, 0], [70, 56], [185, 205], [255, 255]], curveG: [[0, 0], [64, 58], [190, 200], [255, 255]], curveB: [[0, 34], [255, 220]] }),
  B("matt", "Matt", "Stimmung", { curve: [[0, 30], [64, 68], [190, 188], [255, 238]], contrast: -6, saturation: -18, vibrance: 8 }),
  B("petrol", "Petrol und Orange", "Stimmung", { contrast: 14, shHue: 195, shSat: 30, hiHue: 35, hiSat: 24, h5: -22, h4: 15, s3: -35, vibrance: 10 }),
  B("wald", "Waldboden", "Stimmung", { exposure: -.15, contrast: 10, h3: 28, s3: -40, l3: -18, h2: -18, s2: -20, temp: 6, shHue: 150, shSat: 8, vignette: -12 }),
  B("nacht", "Nachtblau", "Stimmung", { exposure: -.35, temp: -24, contrast: 16, highlights: -20, shHue: 228, shSat: 28, hiHue: 48, hiSat: 14, vignette: -18 }),
  B("silber", "Silber", "Schwarzweiß", { gray: 100, contrast: 12, clarity: 12, g0: 8, g1: 14, g5: -18, grain: 10 }),
  B("hart", "Harter Kontrast", "Schwarzweiß", { gray: 100, contrast: 55, blacks: -20, whites: 14, clarity: 22, g5: -45, g4: -30, g1: 12, grain: 26, vignette: -16 }),
  B("weich", "Weiches Grau", "Schwarzweiß", { gray: 100, contrast: -18, highlights: -20, shadows: 28, g0: 18, g1: 22, curve: [[0, 22], [128, 134], [255, 242]] }),
  B("sepia", "Sepia", "Schwarzweiß", { gray: 100, contrast: 6, shHue: 32, shSat: 48, hiHue: 42, hiSat: 40, curve: [[0, 14], [128, 132], [255, 244]], vignette: -10 }),
];
LP.presets = { builtin, cleanName, tidy, importFile, parseXmp, xmpFromDng, combine, bake, decodeTable };
}
