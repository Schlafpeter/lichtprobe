"use strict";
/* Bildverarbeitung auf der Grafikkarte (WebGL 2). Alle Berechnungen laufen im Gerät. */
{
const VS = `#version 300 es
in vec2 p; uniform vec4 u_tile; out vec2 o;
void main(){ o=u_tile.xy+p*u_tile.zw; gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0,1); }`;
// Hilfspass: verkleinern und weichzeichnen
const FB = `#version 300 es
precision highp float; in vec2 o; uniform sampler2D u_src; uniform vec2 u_d; out vec4 f;
void main(){ vec3 s=vec3(0); float w=0.; for(int i=-10;i<=10;i++){ float x=float(i), g=exp(-x*x/50.); s+=texture(u_src,o+u_d*x).rgb*g; w+=g; } f=vec4(s/w,1); }`;
const FS = `#version 300 es
precision highp float;
in vec2 o; out vec4 f;
precision highp sampler3D;
uniform sampler2D u_src,u_blur,u_lut; uniform sampler3D u_look; uniform float u_lookAmt,u_lookN,u_lookG; uniform mat3 u_toT,u_fromT;
uniform mat3 u_geo;          // Ausgabe (0..1) nach Quellbild (0..1)
uniform vec2 u_px;           // Abstand eines Detailpixels im Quellbild
uniform vec2 u_out;          // Größe des Ausschnitts relativ zur langen Seite
uniform float u_ev,u_con,u_hi,u_sh,u_wh,u_bl,u_tex,u_cla,u_deh,u_vib,u_sat,u_gray,u_sharp,u_grain,u_gsize,u_grough,u_bal,u_blend,u_on,u_ctint;
uniform vec3 u_wb; uniform vec4 u_vig; uniform vec3 u_hsl[8]; uniform float u_gm[8]; uniform vec2 u_cal[3]; uniform vec4 u_gr[4];
const vec3 W=vec3(.2126,.7152,.0722);
vec3 lin(vec3 c){ return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)); }
vec3 gam(vec3 c){ c=clamp(c,0.,1.); return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); }
vec3 gain(vec3 x,float g){ return g>1.? x*g/(1.+x*(g-1.)) : x*g; }
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p),u=fract(p); u=u*u*(3.-2.*u); return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y); }
vec3 toHsl(vec3 c){ float M=max(c.r,max(c.g,c.b)),m=min(c.r,min(c.g,c.b)),d=M-m,l=(M+m)*.5,h=0.;
  if(d>1e-5){ if(M==c.r)h=mod((c.g-c.b)/d,6.); else if(M==c.g)h=(c.b-c.r)/d+2.; else h=(c.r-c.g)/d+4.; }
  return vec3(h*60.,d>1e-5? d/(1.-abs(2.*l-1.)+1e-5):0.,l); }
vec3 fromHsl(vec3 v){ float c=(1.-abs(2.*v.z-1.))*clamp(v.y,0.,1.); vec3 k=abs(mod(v.x/60.+vec3(0,4,2),6.)-3.)-1.; return v.z+c*(clamp(k,0.,1.)-.5); }
const float H[9]=float[9](0.,30.,60.,120.,180.,240.,270.,300.,360.);
vec3 base(vec3 g){ return gain(lin(g)*u_wb,u_ev); }
void main(){
  vec3 pq=u_geo*vec3(o,1); vec2 uv=pq.xy/pq.z;
  if(any(lessThan(uv,vec2(-1e-4)))||any(greaterThan(uv,vec2(1.0001)))){ f=vec4(0); return; }
  vec3 s=texture(u_src,uv).rgb;
  if(u_on<.5){ f=vec4(s,1); return; }
  if(u_tex!=0.||u_sharp!=0.){
    vec3 n=vec3(0),q=vec3(0);
    for(int i=0;i<8;i++){ float a=float(i)*.7854; vec2 d=vec2(cos(a),sin(a))*u_px; n+=texture(u_src,uv+d).rgb; q+=texture(u_src,uv+d*3.).rgb; }
    float L=dot(s,W);
    s+=(L-dot(n/8.,W))*u_sharp + (L-dot((n+q)/16.,W))*u_tex*1.4;
    s=clamp(s,0.,1.);
  }
  if(u_lookAmt>0.){ // Farbprofil (RGB-Tabelle) auf das Ausgangsbild anwenden
    vec3 t=clamp(u_toT*lin(s),0.,1.); t=u_lookG==1.?gam(t):pow(t,vec3(1./u_lookG));
    t=clamp(t+(texture(u_look,(t*(u_lookN-1.)+.5)/u_lookN).rgb-t)*u_lookAmt,0.,1.);
    s=gam(u_fromT*(u_lookG==1.?lin(t):pow(t,vec3(u_lookG)))); }
  vec3 x=base(s), b=base(texture(u_blur,uv).rgb);
  float Lb=dot(gam(b),W), Lp=dot(gam(x),W), Lm=mix(Lb,Lp,.4);
  if(u_deh>0.){ float a=u_deh*(.04+.3*min(b.r,min(b.g,b.b))); x=max((x-a)/(1.-a),0.); }
  else if(u_deh<0.) x=mix(x,vec3(.62),-u_deh*.4);
  float hm=smoothstep(.35,1.,Lm), sm=1.-smoothstep(0.,.62,Lm);
  x=gain(x,exp2(u_hi*hm*1.1)); x=gain(x,exp2(u_sh*sm*1.5));
  vec3 c=gam(x);
  c+=u_wh*.22*c*c*c; c+=u_bl*.16*pow(1.-clamp(c,0.,1.),vec3(5));
  c=clamp(c,0.,1.);
  if(u_cla!=0.) { float L=dot(c,W); c+=u_cla*.7*(Lp-Lb)*4.*L*(1.-L); }
  c=clamp(c,0.,1.);
  c+=u_con*.85*(c*c*(3.-2.*c)-c);
  vec3 t=(clamp(c,0.,1.)*1023.+.5)/1024.;
  c=vec3(texture(u_lut,vec2(t.r,.5)).r,texture(u_lut,vec2(t.g,.5)).g,texture(u_lut,vec2(t.b,.5)).b);
  // Farbmischer
  vec3 h=toHsl(c); float M=max(c.r,max(c.g,c.b)),ch=M>0.?(M-min(c.r,min(c.g,c.b)))/M:0.;
  float cw=smoothstep(.02,.25,ch); vec3 mixv=vec3(0); float gm=0.;
  for(int i=0;i<8;i++) if(h.x>=H[i]&&h.x<=H[i+1]){ float k=(h.x-H[i])/(H[i+1]-H[i]); int j=(i+1)%8; mixv=mix(u_hsl[i],u_hsl[j],k); gm=mix(u_gm[i],u_gm[j],k); break; }
  for(int i=0;i<3;i++){ float d=abs(mod(h.x-float(i)*120.+180.,360.)-180.); float k=max(0.,1.-d/120.); mixv.xy+=u_cal[i]*vec2(1.,.7)*k; }
  if(any(notEqual(mixv,vec3(0)))){
    float L=dot(c,W); vec3 r=fromHsl(vec3(mod(h.x+mixv.x*30.*cw+360.,360.),h.y*(1.+mixv.y*cw),h.z));
    float L2=dot(r,W); r+=(L-L2)*.7; c=r*exp2(mixv.z*.9*cw); }
  c.g-=u_ctint*.06*(1.-smoothstep(0.,.5,dot(c,W)));
  float Y=dot(c,W);
  float skin=1.-.5*smoothstep(0.,15.,h.x)*(1.-smoothstep(45.,60.,h.x))*step(0.,u_vib);
  c=Y+(c-Y)*max(0.,1.+u_vib*(1.-ch)*skin)*(1.+u_sat);
  c=mix(c,vec3(Y*exp2(gm*1.1*cw)),u_gray);
  // Color Grading
  float G=pow(clamp(dot(c,W),0.,1.),exp2(-u_bal)), e=mix(.25,.75,u_blend);
  float ws=1.-smoothstep(.5-e*.5,.5+e*.5,G+.12), wh=smoothstep(.5-e*.5,.5+e*.5,G-.12), wm=max(0.,1.-ws-wh);
  vec4 gr=u_gr[0]*ws+u_gr[1]*wm+u_gr[2]*wh+u_gr[3];
  float env=.35+2.6*G*(1.-G);
  c+=gr.rgb*.42*env+gr.a*.22*env;
  c=clamp(c,0.,1.);
  if(u_vig.x!=0.){
    vec2 q=(o-.5)*2.; vec2 as=u_out/max(u_out.x,u_out.y); float r=mix(length(q)/1.4142,length(q*as)/length(as),clamp(u_vig.w,0.,1.));
    float w=smoothstep(u_vig.y-u_vig.z,u_vig.y+u_vig.z,r);
    c=u_vig.x<0.? gam(lin(c)*exp2(u_vig.x*3.*w)) : mix(c,vec3(1),u_vig.x*w*.9);
  }
  if(u_grain>0.){ vec2 g=o*u_out*u_gsize; float n=noise(g)-.5, n2=noise(g*2.1+17.)-.5; float l=dot(c,W); c+=(n+n2*u_grough)*u_grain*.34*(.3+2.8*l*(1.-l)); }
  c+=(hash(gl_FragCoord.xy)-.5)/255.;
  f=vec4(clamp(c,0.,1.),1);
}`;

let gl, cv, prog, blurProg, loc, bloc, lutTex, noLook, maxTex, wideOk = null;
const looks = new Map(); // Kennung des Farbprofils -> {n, data, prim, gamma, tex}
/* Kann der Browser den größeren Farbraum Display P3 durchgängig verarbeiten? */
function p3() {
  if (wideOk === null) { try { const c = document.createElement("canvas"); c.width = c.height = 1; wideOk = c.getContext("2d", { colorSpace: "display-p3" }).getContextAttributes().colorSpace === "display-p3" && "drawingBufferColorSpace" in WebGL2RenderingContext.prototype && "unpackColorSpace" in WebGL2RenderingContext.prototype; } catch { wideOk = false; } }
  return wideOk;
}
const screenSpace = () => ({ colorSpace: p3() ? "display-p3" : "srgb" });
function compile(vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(p, sh);
  }
  gl.bindAttribLocation(p, 0, "p"); gl.linkProgram(p);
  const l = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i).name; l[u.replace("[0]", "")] = gl.getUniformLocation(p, u); }
  return [p, l];
}
function init() {
  if (gl && !gl.isContextLost()) return;
  cv = document.createElement("canvas");
  gl = cv.getContext("webgl2", { antialias: false, premultipliedAlpha: true, alpha: true });
  if (!gl) throw new Error("Dieser Browser unterstützt WebGL 2 nicht.");
  [prog, loc] = compile(VS, FS); [blurProg, bloc] = compile(VS, FB);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  noLook = tex3(1, new Float32Array(4)); for (const l of looks.values()) l.tex = null;
  lutTex = gl.createTexture(); maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
}
const lost = () => gl && gl.isContextLost();
function tex(filter = gl.LINEAR) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return t;
}
function tex3(n, data) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.FLOAT, data); return t;
}
/* Umrechnung zwischen Farbräumen, jeweils linear, zeilenweise */
const P3S = [1.2249402, -.2249402, 0, -.042057, 1.042057, 0, -.0196376, -.0786361, 1.0982736], ONE = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const FROM_SRGB = { 0: ONE, 1: [.7151626, .2848374, 0, 0, 1, 0, 0, .0411619, .9588381], 2: [.5292969, .3300781, .140625, .0983366, .873461, .0282025, .0168752, .1176591, .8654657], 3: null };
const mul = (a, b) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[j + 3] + a[i * 3 + 2] * b[j + 6]); return o; };
const inv = m => { const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C; return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(x => x / D); };
FROM_SRGB[3] = inv(P3S);
const cols = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
function resize(src, max) {
  const w = src.width, h = src.height, k = Math.min(1, max / Math.max(w, h));
  if (k === 1) return src;
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  c.space = src.space; const x = c.getContext("2d", { colorSpace: src.space || "srgb" }); x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, c.width, c.height); return c;
}
/* Quelle auf die Grafikkarte laden. full: Größe des Originals, damit Schärfe und Korn in Vorschau und Export gleich wirken */
function load(img, max, mip = true) {
  init();
  const full = Math.max(img.width, img.height), pic = resize(img, Math.min(max || maxTex, maxTex));
  const space = img.space || "srgb"; if (p3()) gl.unpackColorSpace = space;
  const t = tex(mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, pic);
  if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  // Weichgezeichnete Fassung in kleiner Größe für Lichter, Tiefen, Klarheit und Dunst
  const small = resize(img, 384), sw = small.width, sh = small.height;
  const t0 = tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, small);
  const mk = () => { const x = tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); return x; };
  const a = mk(), blur = mk(), fb = gl.createFramebuffer();
  gl.useProgram(blurProg); gl.uniform1i(bloc.u_src, 0); gl.activeTexture(gl.TEXTURE0); gl.viewport(0, 0, sw, sh);
  // Framebuffer sind auf dem Kopf, zwei Durchgänge heben das wieder auf
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  for (const [from, to, dx, dy] of [[t0, a, 1 / sw, 0], [a, blur, 0, 1 / sh]]) {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to, 0);
    gl.bindTexture(gl.TEXTURE_2D, from); gl.uniform2f(bloc.u_d, dx, dy); gl.uniform4f(bloc.u_tile, 0, 0, 1, 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(t0); gl.deleteTexture(a);
  return { tex: t, blur, w: img.width, h: img.height, tw: pic.width, th: pic.height, full, space };
}
function free(s) { if (s && !lost()) { gl.deleteTexture(s.tex); gl.deleteTexture(s.blur); } }

/* ---------- Tonwertkurven ---------- */
function spline(pts) { // monotone kubische Interpolation, erzeugt keine Überschwinger
  const n = pts.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / Math.max(1e-6, pts[i + 1][0] - pts[i][0]));
  m.push(d[0]); for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])); m.push(d[n - 2]);
  return x => {
    if (x <= pts[0][0]) return pts[0][1]; if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, a = t * t, b = a * t;
    return (2 * b - 3 * a + 1) * pts[i][1] + (b - 2 * a + t) * h * m[i] + (3 * a - 2 * b) * pts[i + 1][1] + (b - a) * h * m[i + 1];
  };
}
function lut(p) {
  const N = 1024, out = new Float32Array(N * 4), id = x => x;
  const f = k => { if (!p[k]) return id; const s = spline(p[k].map(q => [q[0] / 255, q[1] / 255])); return s; };
  const c = f("curve"), rgb = [f("curveR"), f("curveG"), f("curveB")];
  const s = [0, p.split1 / 100, p.split2 / 100, p.split3 / 100, 1], amt = [p.pShadows, p.pDarks, p.pLights, p.pHighlights].map(v => (v || 0) / 100);
  let last = 0;
  for (let i = 0; i < N; i++) {
    const x = i / (N - 1); let y = x;
    if (amt.some(Boolean)) {
      for (let z = 0; z < 4; z++) { const d = Math.abs(x - (s[z] + s[z + 1]) / 2) / .3; if (d < 1) y += amt[z] * .16 * Math.cos(d * Math.PI / 2) ** 2 * Math.min(1, 6 * x, 6 * (1 - x)); }
      y = last = Math.max(last, y);
    }
    y = Math.min(1, Math.max(0, c(Math.min(1, y))));
    for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.min(1, Math.max(0, rgb[k](y)));
    out[i * 4 + 3] = 1;
  }
  return out;
}
function tint(h, s, l) {
  const k = [0, 4, 2].map(o => Math.min(1, Math.max(0, Math.abs(((h / 60 + o) % 6) - 3) - 1))), y = .2126 * k[0] + .7152 * k[1] + .0722 * k[2];
  return [...k.map(v => (v - y) * (s || 0) / 100), (l || 0) / 100];
}

/* ---------- Geometrie ----------
   geo = {rot: 0..3 Vierteldrehungen im Uhrzeigersinn, flip, angle in Grad, crop:{cx,cy,w,h}}
   crop bezieht sich auf das gedrehte Bild, Mittelpunkt 0/0, Seitenlängen 1. */
const orient = (w, h, g) => g.rot % 2 ? [h, w] : [w, h];
function geoMatrix(sw, sh, g, view) {
  const [W, H] = orient(sw, sh, g), v = view || g.crop;
  return cols(mul(pose(sw, sh, g), [v.w * W, 0, (v.cx - v.w / 2) * W, 0, v.h * H, (v.cy - v.h / 2) * H, 0, 0, 1]));
}
/* Pixel des ausgerichteten Bildes (Mittelpunkt 0/0) nach Quellbild (0..1): Perspektive, Drehung, Spiegelung, Vierteldrehungen */
function pose(sw, sh, g) {
  const [W, H] = orient(sw, sh, g), a = -g.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), L = Math.max(W, H);
  let m = mul([c, -s, 0, s, c, 0, 0, 0, 1], [1, 0, 0, 0, 1, 0, -.006 * (g.ph || 0) / L, -.006 * (g.pv || 0) / L, 1]);
  m = mul([(g.flip ? -1 : 1) / W, 0, 0, 0, 1 / H, 0, 0, 0, 1], m);
  for (let i = 0; i < g.rot; i++) m = mul([0, 1, 0, -1, 0, 0, 0, 0, 1], m);
  return mul([1, 0, .5, 0, 1, .5, 0, 0, 1], m);
}
/* Liegt der Ausschnitt vollständig im gedrehten Bild? */
function inside(sw, sh, g, c) {
  const m = geoMatrix(sw, sh, g, c), e = 1e-6;
  return [[0, 0], [1, 0], [0, 1], [1, 1]].every(([x, y]) => { const z = m[2] * x + m[5] * y + m[8], u = (m[0] * x + m[3] * y + m[6]) / z, v = (m[1] * x + m[4] * y + m[7]) / z; return z > 0 && u >= -e && u <= 1 + e && v >= -e && v <= 1 + e; });
}
/* Ausschnitt so weit wie nötig verkleinern */
function fit(sw, sh, g, c) {
  if (inside(sw, sh, g, c)) return { ...c };
  const at = c.w && inside(sw, sh, g, { ...c, w: 0, h: 0 }) ? k => ({ cx: c.cx, cy: c.cy, w: c.w * k, h: c.h * k }) : k => ({ cx: c.cx * k, cy: c.cy * k, w: c.w * k, h: c.h * k });
  let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; inside(sw, sh, g, at(m)) ? lo = m : hi = m; }
  return at(lo);
}
/* Rahmen, der das ganze gedrehte Bild zeigt (für den Zuschneidemodus) */
function fullView(sw, sh, g) {
  const [W, H] = orient(sw, sh, g), m = inv(pose(sw, sh, g)); let w = 0, h = 0;
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const z = m[6] * x + m[7] * y + m[8]; w = Math.max(w, Math.abs((m[0] * x + m[1] * y + m[2]) / z)); h = Math.max(h, Math.abs((m[3] * x + m[4] * y + m[5]) / z)); }
  return { cx: 0, cy: 0, w: 2 * w / W, h: 2 * h / H };
}
function rotate(g) { // 90 Grad im Uhrzeigersinn, so wie man es auf dem Bildschirm sieht
  const c = g.crop; return { ...g, pv: g.ph || 0, ph: -(g.pv || 0), rot: (g.rot + (g.flip ? 3 : 1)) % 4, crop: { cx: -c.cy, cy: c.cx, w: c.h, h: c.w } };
}
function flipH(g) { return { ...g, flip: !g.flip, angle: -g.angle, ph: -(g.ph || 0), crop: { ...g.crop, cx: -g.crop.cx } }; }
function outSize(sw, sh, g, view, max) {
  const [W, H] = orient(sw, sh, g), v = view || g.crop, w = W * v.w, h = H * v.h, k = Math.min(1, (max || 1e9) / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

/* ---------- Zeichnen ---------- */
function draw(src, target, p, geo, view) {
  init();
  const [W, H] = [target.width, target.height], ctx = target.getContext("2d", screenSpace()), T = 2048, tw = Math.min(T, W), th = Math.min(T, H);
  if (cv.width < tw || cv.height < th) { cv.width = Math.max(cv.width, tw); cv.height = Math.max(cv.height, th); }
  const n = v => (v || 0) / 100, u = (k, v) => gl.uniform1f(loc["u_" + k], v);
  if (p3()) gl.drawingBufferColorSpace = src.space;
  gl.useProgram(prog); gl.uniform1i(loc.u_look, 3); gl.uniform1i(loc.u_src, 0); gl.uniform1i(loc.u_blur, 1); gl.uniform1i(loc.u_lut, 2);
  gl.uniformMatrix3fv(loc.u_geo, false, geoMatrix(src.w, src.h, geo, view));
  u("on", p ? 1 : 0);
  const lk = p && p.lookAmt > 0 ? looks.get(p.look) : null; gl.activeTexture(gl.TEXTURE3);
  if (lk) {
    lk.tex ||= tex3(lk.n, lk.data); const to = mul(FROM_SRGB[lk.prim], src.space === "display-p3" ? P3S : ONE);
    gl.uniformMatrix3fv(loc.u_toT, false, cols(to)); gl.uniformMatrix3fv(loc.u_fromT, false, cols(inv(to))); u("lookN", lk.n); u("lookG", lk.gamma);
  }
  gl.bindTexture(gl.TEXTURE_3D, lk ? lk.tex : noLook); u("lookAmt", lk ? Math.min(2, p.lookAmt / 100) : 0);
  if (p) {
    const d = Math.max(1.1, src.full / 2600); // Detailradius in Originalpixeln
    gl.uniform2f(loc.u_px, d / src.w, d / src.h);
    const [ow, oh] = outSize(src.w, src.h, geo, view), m = Math.max(ow, oh); gl.uniform2f(loc.u_out, ow / m, oh / m);
    const t = n(p.temp), ti = n(p.tint), wb = [2 ** (t * .5 + ti * .12), 2 ** (-ti * .4), 2 ** (-t * .75 + ti * .12)], y = .2126 * wb[0] + .7152 * wb[1] + .0722 * wb[2];
    gl.uniform3f(loc.u_wb, wb[0] / y, wb[1] / y, wb[2] / y);
    u("ev", 2 ** (p.exposure || 0)); u("con", Math.max(-1, Math.min(1, n(p.contrast)))); u("hi", n(p.highlights)); u("sh", n(p.shadows)); u("wh", n(p.whites)); u("bl", n(p.blacks));
    u("tex", n(p.texture)); u("cla", n(p.clarity)); u("deh", Math.max(-1, Math.min(1, n(p.dehaze)))); u("vib", n(p.vibrance)); u("sat", Math.max(-1, n(p.saturation))); u("gray", Math.min(1, n(p.gray))); u("sharp", n(p.sharp) * .8);
    u("grain", n(p.grain)); u("gsize", 1500 / (.5 + p.gSize / 50)); u("grough", n(p.gRough)); u("bal", n(p.balance)); u("blend", n(p.blending)); u("ctint", n(p.calTint));
    const f = .02 + n(p.vFeather) * .55;
    gl.uniform4f(loc.u_vig, view ? 0 : n(p.vignette), .35 + n(p.vMid) * .6, f, .5 + n(p.vRound) * .5);
    const hsl = [], gm = []; for (let i = 0; i < 8; i++) { hsl.push(n(p["h" + i]), n(p["s" + i]), n(p["l" + i])); gm.push(n(p["g" + i])); }
    gl.uniform3fv(loc.u_hsl, hsl); gl.uniform1fv(loc.u_gm, gm);
    gl.uniform2fv(loc.u_cal, [p.calRH, p.calRS, p.calGH, p.calGS, p.calBH, p.calBS].map(n));
    gl.uniform4fv(loc.u_gr, [...tint(p.shHue || 0, p.shSat, p.shLum), ...tint(p.miHue || 0, p.miSat, p.miLum), ...tint(p.hiHue || 0, p.hiSat, p.hiLum), ...tint(p.glHue || 0, p.glSat, p.glLum)]);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, lutTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 1024, 1, 0, gl.RGBA, gl.FLOAT, lut(p));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, src.blur);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex);
  ctx.clearRect(0, 0, W, H);
  for (let y = 0; y < H; y += th) for (let x = 0; x < W; x += tw) {
    const w = Math.min(tw, W - x), h = Math.min(th, H - y);
    gl.viewport(0, cv.height - h, w, h); // Bild liegt oben links in der Zeichenfläche
    gl.uniform4f(loc.u_tile, x / W, y / H, w / W, h / H);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    ctx.drawImage(cv, 0, 0, w, h, x, y, w, h);
  }
}

/* ---------- Dateien ---------- */
async function decode(blob) {
  try { const b = await createImageBitmap(blob, { imageOrientation: "from-image" }); b.space = await spaceOf(blob); return b; }
  catch { throw new Error("Das Bildformat kann in diesem Browser nicht gelesen werden."); }
}
/* iPhone-Fotos tragen ein Farbprofil „Display P3“ */
async function spaceOf(blob) {
  if (!p3()) return "srgb";
  const s = new TextDecoder("latin1").decode(await blob.slice(0, 400000).arrayBuffer());
  return /ICC_PROFILE/.test(s) && /D\0?i\0?s\0?p\0?l\0?a\0?y\0? \0?P\0?3/.test(s) ? "display-p3" : "srgb";
}
/* EXIF-Daten (Aufnahmedatum, Ort, Kamera) aus dem Original übernehmen, Ausrichtung auf normal setzen */
async function exifOf(blob) {
  const d = new DataView(await blob.slice(0, 262144).arrayBuffer());
  if (d.byteLength < 4 || d.getUint16(0) !== 0xffd8) return null;
  for (let o = 2; o + 4 < d.byteLength;) {
    const m = d.getUint16(o), len = d.getUint16(o + 2);
    if ((m & 0xff00) !== 0xff00 || m === 0xffda) return null;
    if (m === 0xffe1 && d.getUint32(o + 4) === 0x45786966 && o + 2 + len <= d.byteLength) {
      const seg = new Uint8Array(d.buffer.slice(o, o + 2 + len)), v = new DataView(seg.buffer), t = 10;
      try {
        const le = v.getUint16(t) === 0x4949, ifd = t + v.getUint32(t + 4, le), n = v.getUint16(ifd, le); let date = null;
        for (let i = 0; i < n; i++) {
          const e = ifd + 2 + i * 12, tag = v.getUint16(e, le);
          if (tag === 0x112) v.setUint16(e + 8, 1, le);
          if (tag === 0x8769) { // Aufnahmedatum
            const x = t + v.getUint32(e + 8, le), c = v.getUint16(x, le);
            for (let j = 0; j < c; j++) if (v.getUint16(x + 2 + j * 12, le) === 0x9003) { const s = t + v.getUint32(x + 10 + j * 12, le); date = String.fromCharCode(...seg.slice(s, s + 19)); }
          }
        }
        v.setUint32(ifd + 2 + n * 12, 0, le); // eingebettetes altes Vorschaubild abhängen
        const q = date && /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(date);
        return { seg, date: q ? +new Date(+q[1], q[2] - 1, +q[3], +q[4], +q[5], +q[6]) : null };
      } catch { return null; }
    }
    o += 2 + len;
  }
  return null;
}
const toBlob = (c, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("Das Bild konnte nicht erzeugt werden.")), "image/jpeg", q));
function sizedCanvas(w, h, space) { // manche iPhones begrenzen die Zeichenfläche, dann schrittweise kleiner
  for (let k = 1; k > .1; k *= .85) {
    const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
    const x = c.getContext("2d", { colorSpace: space });
    if (x) { x.fillRect(c.width - 1, c.height - 1, 1, 1); if (x.getImageData(c.width - 1, c.height - 1, 1, 1).data[3] === 255) return c; }
    c.width = c.height = 0;
  }
  throw new Error("Zu wenig Speicher für den Export.");
}
async function exportJpeg(blob, params, geo, max, q = .92) {
  const bmp = await decode(blob), src = load(bmp, 0, !!max); bmp.close && bmp.close();
  try {
    // Falls die Grafikkarte die Quelle verkleinert hat, nicht künstlich hochrechnen
    const k = src.tw / src.w, [w, h] = outSize(src.w * k, src.h * k, geo, null, max), c = sizedCanvas(w, h, src.space);
    draw(src, c, params, geo);
    if (lost()) throw new Error("Der Grafikspeicher reicht nicht. Bitte in den Einstellungen eine kleinere Exportgröße wählen.");
    const th = document.createElement("canvas"); [th.width, th.height] = outSize(c.width, c.height, neutral(), null, 480);
    const x = th.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(c, 0, 0, th.width, th.height);
    let out = await toBlob(c, q); const size = [c.width, c.height], ex = await exifOf(blob);
    c.width = c.height = 0;
    if (ex) out = new Blob([out.slice(0, 2), ex.seg, out.slice(2)], { type: "image/jpeg" });
    return { blob: out, thumb: await toBlob(th, .82), w: size[0], h: size[1] };
  } finally { free(src); }
}
const neutral = () => ({ rot: 0, flip: false, angle: 0, crop: { cx: 0, cy: 0, w: 1, h: 1 } });
LP.engine = { looks, p3, load, free, draw, decode, exifOf, exportJpeg, neutral, orient, fit, inside, fullView, rotate, flipH, outSize, resize, toBlob, lost };
}
