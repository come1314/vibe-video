/* stage.js — Vibe 短片引擎：每帧都是 t 的纯函数，可乱序 seek、可只渲一段。
 *
 *   VV.film(spec)   →  window.seek(t) / window.END / window.FPS / window.events()
 *   spec = { dur, fps, aspect, style, tone, scenes:[…], subs:[…], hud:{…}, post:{…} }
 *
 * 分层：底（风格背景）→ 内容（受运镜影响）→ 辉光/后期 → 字幕/HUD（不受运镜影响，保证可读）
 * 没有任何状态跨帧保留：随机数按种子取，模拟按 t 重算。
 */
(function (G) {
'use strict';

/* ---------- 画幅 ---------- */
const ASPECTS = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '3:4': [1080, 1440], '4:5': [1080, 1350] };

/* ---------- 数学 ---------- */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const seg = (t, a, b) => clamp((t - a) / (b - a || 1e-6));
const smooth = x => x * x * (3 - 2 * x);
const ss = (t, a, b) => smooth(seg(t, a, b));
const E = {
  lin: x => x,
  in2: x => x * x, out2: x => 1 - (1 - x) * (1 - x),
  in3: x => x * x * x, out3: x => 1 - Math.pow(1 - x, 3),
  io3: x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2,
  out5: x => 1 - Math.pow(1 - x, 5),
  inOut5: x => x < .5 ? 16 * x ** 5 : 1 - Math.pow(-2 * x + 2, 5) / 2,
  outExpo: x => x >= 1 ? 1 : 1 - Math.pow(2, -10 * x),
  inExpo: x => x <= 0 ? 0 : Math.pow(2, 10 * x - 10),
  outBack: (x, s = 1.4) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2),
  outElastic: x => x === 0 ? 0 : x === 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - .75) * (2 * Math.PI / 3)) + 1,
};
const fade = (t, a, b, fin = .5, fout = .5) => Math.max(0, Math.min(ss(t, a, a + fin), 1 - ss(t, b - fout, b)));
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const rng = seed => { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const noise1 = x => { const i = Math.floor(x), f = x - i; return lerp(hash(i), hash(i + 1), smooth(f)) * 2 - 1; };
const noise2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), fx = smooth(x - i), fy = smooth(y - j); const n = (a, b) => hash(a * 57.3 + b * 131.7); return lerp(lerp(n(i, j), n(i + 1, j), fx), lerp(n(i, j + 1), n(i + 1, j + 1), fx), fy); };

/* ---------- 颜色 ---------- */
const hex = h => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
const rgba = (c, a = 1) => { if (Array.isArray(c)) return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`; if (typeof c !== 'string') return c; if (c[0] !== '#') return c; const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${a})`; };
const mix = (c1, c2, k) => { const a = hex(c1), b = hex(c2); return '#' + [0, 1, 2].map(i => Math.round(lerp(a[i], b[i], k)).toString(16).padStart(2, '0')).join(''); };

/* ---------- 字体 ---------- */
const FONTS = {
  serifh: ['900', '"VV Serif"'], serif: ['700', '"VV Serif"'], serifm: ['500', '"VV Serif"'], serifr: ['400', '"VV Serif"'], serifl: ['300', '"VV Serif"'], serifx: ['200', '"VV Serif"'],
  sansh: ['900', '"VV Sans"'], sans: ['700', '"VV Sans"'], sansm: ['500', '"VV Sans"'], sansr: ['400', '"VV Sans"'], sansl: ['300', '"VV Sans"'],
  latin: ['400', '"VV Latin","VV Serif"'], latinl: ['300', '"VV Latin","VV Serif"'], latinm: ['600', '"VV Latin","VV Serif"'],
  latini: ['italic 400', '"VV Latin","VV Serif"'], latinim: ['italic 500', '"VV Latin","VV Serif"'],
  lora: ['400', '"VV Lora"'], lorai: ['italic 400', '"VV Lora"'],
  mono: ['400', '"VV Mono"'], monob: ['700', '"VV Mono"'], type: ['400', '"VV Type"'],
};
const fontOf = (key, size) => { const f = FONTS[key] || FONTS.serif; return `${f[0]} ${size}px ${f[1]}`; };

/* 不要把标点顶到行首 */
const NO_HEAD = '，。、；：？！）》」』”’】…—·,.;:?!)%';
const NO_TAIL = '（《「『“‘【';

/* ---------- 一帧 ---------- */
class Frame {
  constructor(film) {
    this.film = film; this.c = film.C; this.x = film.C.getContext('2d');
    this.w = film.W; this.h = film.H; this.t = 0; this.env = {};
  }
  g(o, fn) {
    const x = this.x; x.save();
    if (o.a != null) x.globalAlpha *= clamp(o.a);
    if (o.add) x.globalCompositeOperation = 'lighter';
    if (o.blend) x.globalCompositeOperation = o.blend;
    if (o.at) x.translate(o.at[0], o.at[1]);
    if (o.rot) x.rotate(o.rot);
    if (o.s != null) { const s = Array.isArray(o.s) ? o.s : [o.s, o.s]; x.scale(s[0], s[1]); }
    if (o.blur) x.filter = `blur(${o.blur}px)`;
    if (o.clip) { x.beginPath(); x.rect(...o.clip); x.clip(); }
    fn(); x.restore();
  }
  layer(o, fn) {
    const f = this.film, S = f.tmp(), sx = S.getContext('2d'), keep = this.x;
    sx.setTransform(1, 0, 0, 1, 0, 0); sx.clearRect(0, 0, this.w, this.h);
    this.x = sx; fn(); this.x = keep;
    const x = this.x; x.save();
    x.globalAlpha *= clamp(o.a == null ? 1 : o.a);
    if (o.add) x.globalCompositeOperation = 'lighter';
    if (o.blur) x.filter = `blur(${o.blur}px)`;
    if (o.s != null || o.at || o.rot) {
      const cx = o.cx == null ? this.w / 2 : o.cx, cy = o.cy == null ? this.h / 2 : o.cy;
      x.translate(cx + (o.at ? o.at[0] : 0), cy + (o.at ? o.at[1] : 0));
      if (o.rot) x.rotate(o.rot);
      if (o.s != null) x.scale(o.s, o.s);
      x.translate(-cx, -cy);
    }
    x.drawImage(S, 0, 0); x.restore(); f.untmp(S);
  }

  /* --- 光 --- */
  glow(px, py, r, color = '#fff', a = 1) {
    if (a <= .002 || r <= 0) return; const x = this.x; x.save(); x.globalCompositeOperation = 'lighter';
    const gr = x.createRadialGradient(px, py, 0, px, py, r);
    gr.addColorStop(0, rgba(color, a)); gr.addColorStop(.28, rgba(color, a * .5)); gr.addColorStop(.62, rgba(color, a * .11)); gr.addColorStop(1, rgba(color, 0));
    x.fillStyle = gr; x.fillRect(px - r, py - r, r * 2, r * 2); x.restore();
  }
  spark(px, py, r, color = '#F8D893', a = 1) { this.glow(px, py, r * 5, color, a * .3); this.glow(px, py, r * 1.8, color, a * .75); this.glow(px, py, r * .85, '#ffffff', a); }
  comet(px, py, len, r, color = '#DCEBFF', a = 1, ang = 0) {
    const x = this.x; x.save(); x.globalCompositeOperation = 'lighter'; x.translate(px, py); x.rotate(ang);
    const gr = x.createLinearGradient(-len, 0, 0, 0); gr.addColorStop(0, rgba(color, 0)); gr.addColorStop(.72, rgba(color, a * .3)); gr.addColorStop(1, rgba('#ffffff', a));
    x.strokeStyle = gr; x.lineWidth = Math.max(.6, r * .55); x.lineCap = 'round'; x.beginPath(); x.moveTo(-len, 0); x.lineTo(0, 0); x.stroke(); x.restore();
    this.spark(px, py, r, color, a);
  }
  flash(a, color = '#F2E2B8') { if (a <= .002) return; const x = this.x; x.save(); x.globalCompositeOperation = 'lighter'; x.fillStyle = rgba(color, a); x.fillRect(0, 0, this.w, this.h); x.restore(); }
  /* 一束光柱：从 (x0,y0) 打到 (x1,y1)，宽度 w 渐收 */
  beam(x0, y0, x1, y1, w, color = '#fff', a = .1) {
    const x = this.x; x.save(); x.globalCompositeOperation = 'lighter';
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
    const g = x.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, rgba(color, a)); g.addColorStop(.6, rgba(color, a * .35)); g.addColorStop(1, rgba(color, 0));
    x.fillStyle = g; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1 + nx * w, y1 + ny * w); x.lineTo(x1 - nx * w, y1 - ny * w); x.closePath(); x.fill(); x.restore();
  }

  /* --- 线与形 --- */
  _stroke(o) { const x = this.x; x.lineWidth = o.w == null ? 2 : o.w; x.strokeStyle = rgba(o.color || '#fff', o.a == null ? 1 : o.a); x.lineCap = o.cap || 'round'; x.lineJoin = 'round'; x.setLineDash(o.dash || []); if (o.dashOff) x.lineDashOffset = o.dashOff; if (o.glow) { x.shadowColor = rgba(o.glowColor || o.color || '#fff', o.glowA == null ? .9 : o.glowA); x.shadowBlur = o.glow; } x.stroke(); x.setLineDash([]); }
  _fill(o) { const x = this.x; x.fillStyle = typeof o.fill === 'string' ? rgba(o.fill, o.fa == null ? (o.a == null ? 1 : o.a) : o.fa) : o.fill; if (o.glow && !o.stroke) { x.shadowColor = rgba(o.glowColor || o.fill, .9); x.shadowBlur = o.glow; } x.fill(); }
  _paint(o) { const x = this.x; if (o.fill) { x.save(); this._fill(o); x.restore(); } if (o.color || o.stroke) { x.save(); this._stroke(Object.assign({}, o, { color: o.color || o.stroke })); x.restore(); } }
  line(x1, y1, x2, y2, o = {}) { const x = this.x; x.save(); if (o.add) x.globalCompositeOperation = 'lighter'; x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); this._stroke(o); x.restore(); }
  poly(pts, o = {}) {
    if (!pts || pts.length < 2) return; const x = this.x; x.save(); if (o.add) x.globalCompositeOperation = 'lighter';
    let n = pts.length; x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
    if (o.k != null && o.k < 1) {
      const f = clamp(o.k) * (n - 1), i = Math.floor(f), r = f - i;
      for (let j = 1; j <= i; j++) x.lineTo(pts[j][0], pts[j][1]);
      if (i < n - 1) x.lineTo(lerp(pts[i][0], pts[i + 1][0], r), lerp(pts[i][1], pts[i + 1][1], r));
    } else { for (let j = 1; j < n; j++) x.lineTo(pts[j][0], pts[j][1]); if (o.close) x.closePath(); }
    this._paint(o); x.restore();
  }
  along(pts, k) { const f = clamp(k) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), r = f - i; return [lerp(pts[i][0], pts[i + 1][0], r), lerp(pts[i][1], pts[i + 1][1], r), Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0])]; }
  path(d, o = {}) { const x = this.x; x.save(); if (o.add) x.globalCompositeOperation = 'lighter'; if (o.at) x.translate(o.at[0], o.at[1]); if (o.rot) x.rotate(o.rot); if (o.s != null) x.scale(o.s, o.s); const p = new Path2D(d); if (o.fill) { x.fillStyle = typeof o.fill === 'string' ? rgba(o.fill, o.a == null ? 1 : o.a) : o.fill; x.fill(p); } if (o.color) { x.lineWidth = o.w == null ? 2 : o.w; x.strokeStyle = rgba(o.color, o.a == null ? 1 : o.a); x.lineJoin = 'round'; x.lineCap = 'round'; if (o.glow) { x.shadowColor = rgba(o.color, .9); x.shadowBlur = o.glow; } x.stroke(p); } x.restore(); }
  circle(cx, cy, r, o = {}) { this.ellipse(cx, cy, r, r, o); }
  ellipse(cx, cy, rx, ry, o = {}) { if (rx <= 0 || ry <= 0) return; const x = this.x; x.save(); if (o.add) x.globalCompositeOperation = 'lighter'; x.beginPath(); x.ellipse(cx, cy, rx, ry, o.rot || 0, o.a0 == null ? 0 : o.a0, o.a1 == null ? Math.PI * 2 : o.a1); this._paint(o); x.restore(); }
  arc(cx, cy, r, a0, a1, o = {}) { this.ellipse(cx, cy, r, r, Object.assign({}, o, { a0, a1 })); }
  rect(px, py, w, h, o = {}) { const x = this.x; x.save(); if (o.add) x.globalCompositeOperation = 'lighter'; if (o.rot) { x.translate(px + w / 2, py + h / 2); x.rotate(o.rot); x.translate(-(px + w / 2), -(py + h / 2)); } x.beginPath(); if (o.r) x.roundRect(px, py, w, h, o.r); else x.rect(px, py, w, h); this._paint(o); x.restore(); }
  poly_shape(pts, o = {}) { const x = this.x; x.save(); if (o.add) x.globalCompositeOperation = 'lighter'; x.beginPath(); x.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) x.lineTo(pts[i][0], pts[i][1]); x.closePath(); this._paint(o); x.restore(); }
  grad(x0, y0, x1, y1, stops) { const g = this.x.createLinearGradient(x0, y0, x1, y1); stops.forEach(s => g.addColorStop(s[0], rgba(s[1], s[2] == null ? 1 : s[2]))); return g; }
  rgrad(cx, cy, r0, r1, stops) { const g = this.x.createRadialGradient(cx, cy, r0, cx, cy, r1); stops.forEach(s => g.addColorStop(s[0], rgba(s[1], s[2] == null ? 1 : s[2]))); return g; }

  /* --- 字 --- */
  _font(o) { const x = this.x; x.font = fontOf(o.font || 'serif', o.size || 48); x.letterSpacing = (o.track || 0) + 'px'; x.textBaseline = o.base || 'middle'; x.fontKerning = 'normal'; }
  measure(str, o = {}) { const x = this.x; x.save(); this._font(o); const w = x.measureText(str).width - (o.track || 0); x.restore(); return w; }
  text(str, px, py, o = {}) {
    const a = o.a == null ? 1 : o.a; if (a <= .002 || str == null || str === '') return 0;
    str = String(str); const x = this.x; x.save(); this._font(o);
    const w = x.measureText(str).width - (o.track || 0), al = o.align || 'c';
    const lx = al === 'c' ? px - w / 2 : al === 'r' ? px - w : px;
    x.textAlign = 'left'; x.globalAlpha *= clamp(a); if (o.add) x.globalCompositeOperation = 'lighter';
    if (o.blur) x.filter = `blur(${o.blur}px)`;
    if (o.glow) { x.shadowColor = rgba(o.glowColor || o.color || '#fff', o.glowA == null ? .85 : o.glowA); x.shadowBlur = o.glow; }
    if (o.shadow) { x.shadowColor = rgba(o.shadowColor || '#000', o.shadow); x.shadowBlur = o.shadowBlur || 16; x.shadowOffsetY = o.shadowY || 3; }
    const s = o.size || 48;
    x.fillStyle = o.grad ? this.grad(0, py - s * .55, 0, py + s * .55, o.grad) : rgba(o.color || '#fff', 1);
    x.fillText(str, lx, py);
    if (o.stroke) { x.shadowBlur = 0; x.lineWidth = o.strokeW || 2; x.strokeStyle = rgba(o.stroke, 1); x.lineJoin = 'round'; x.strokeText(str, lx, py); }
    if (o.underline) { x.shadowBlur = 0; x.lineWidth = o.underlineW || Math.max(2, s * .05); x.strokeStyle = rgba(o.underlineColor || o.color || '#fff', o.underlineA == null ? 1 : o.underlineA); const yy = py + s * .5 + (o.underlineDy || 10); x.beginPath(); x.moveTo(lx, yy); x.lineTo(lx + w * (o.underlineK == null ? 1 : o.underlineK), yy); x.stroke(); }
    x.restore(); return w;
  }
  layout(str, px, o = {}) {
    const x = this.x; x.save(); this._font(Object.assign({}, o, { track: 0 })); x.letterSpacing = '0px'; const tr = o.track || 0, cs = Array.from(str);
    const ws = cs.map(ch => x.measureText(ch).width); x.restore();
    const total = ws.reduce((a, b) => a + b, 0) + tr * (cs.length - 1), al = o.align || 'c';
    let cur = al === 'c' ? px - total / 2 : al === 'r' ? px - total : px; const out = [];
    cs.forEach((ch, i) => { out.push({ ch, x: cur, w: ws[i], cx: cur + ws[i] / 2, i }); cur += ws[i] + tr; });
    out.total = total; out.w = total; return out;
  }
  chars(str, px, py, o, per) {
    const lay = this.layout(str, px, o), x = this.x;
    lay.forEach(c => {
      const p = (per && per(c.i, c)) || {}; const a = (p.a == null ? 1 : p.a) * (o.a == null ? 1 : o.a); if (a <= .004) return;
      x.save(); this._font(Object.assign({}, o, { track: 0 })); x.textAlign = 'left'; x.globalAlpha *= clamp(a);
      if (p.blur) x.filter = `blur(${p.blur}px)`;
      const col = p.color || o.color || '#fff'; const gl = p.glow == null ? o.glow : p.glow;
      if (gl) { x.shadowColor = rgba(p.glowColor || col, o.glowA == null ? .85 : o.glowA); x.shadowBlur = gl; }
      else if (o.shadow) { x.shadowColor = rgba(o.shadowColor || '#000', o.shadow); x.shadowBlur = o.shadowBlur || 16; x.shadowOffsetY = o.shadowY || 3; }
      const s = o.size || 48; x.fillStyle = (o.grad && !p.color) ? this.grad(0, py - s * .55, 0, py + s * .55, o.grad) : rgba(col, 1);
      if (p.s != null && p.s !== 1) { x.translate(c.cx, py); x.scale(p.s, p.s); x.translate(-c.cx, -py); }
      if (p.rot) { x.translate(c.cx, py); x.rotate(p.rot); x.translate(-c.cx, -py); }
      x.fillText(c.ch, c.x, py + (p.dy || 0));
      if (o.stroke) { x.shadowBlur = 0; x.lineWidth = o.strokeW || 2; x.strokeStyle = rgba(o.stroke, 1); x.strokeText(c.ch, c.x, py + (p.dy || 0)); }
      x.restore();
    });
    return lay;
  }
  /* CJK/拉丁混排换行：按宽度断，避开行首标点；返回 [{s, w}] */
  wrap(str, maxW, o = {}) {
    const cs = Array.from(String(str)), lines = []; let cur = '', cw = 0;
    const wOf = ch => this.measure(ch, Object.assign({}, o, { track: 0 }));
    for (let i = 0; i < cs.length; i++) {
      const ch = cs[i], w = wOf(ch);
      if (ch === '\n') { lines.push(cur); cur = ''; cw = 0; continue; }
      if (cw + w > maxW && cur) {
        let brk = cur.length, carry = '';
        if (NO_HEAD.includes(ch)) { const tail = cur.slice(-1); if (cur.length > 1 && !NO_TAIL.includes(tail)) { carry = tail; brk = cur.length - 1; } }
        lines.push(cur.slice(0, brk)); cur = carry + ch; cw = wOf(carry) + w;
      } else { cur += ch; cw += w; }
    }
    if (cur) lines.push(cur);
    return lines.map(s => ({ s, w: this.measure(s, Object.assign({}, o, { track: 0 })) + (o.track || 0) * Math.max(0, Array.from(s).length - 1) }));
  }
  /* 一段多行文字：返回总高，用于垂直居中 */
  block(str, px, py, o = {}) {
    const lines = this.wrap(str, o.maxW || this.w * .8, o), lh = o.size * (o.lh || 1.5);
    const n = lines.length, y0 = py - (n - 1) * lh / 2;
    lines.forEach((l, i) => {
      const al = o.align || 'c', x = al === 'c' ? px : al === 'r' ? px : px;
      this.text(l.s, x, y0 + i * lh, Object.assign({}, o, { a: (o.a == null ? 1 : o.a) }));
    });
    return { h: n * lh, y0, lines };
  }
}

/* ---------- 纹理 ---------- */
function makeGrain(n, seed) {
  const out = []; const r = rng(seed);
  for (let k = 0; k < n; k++) {
    const c = document.createElement('canvas'); c.width = 540; c.height = 960;
    const g = c.getContext('2d'), im = g.createImageData(540, 960);
    for (let i = 0; i < im.data.length; i += 4) { const v = 128 + (r() - .5) * 2 * 118; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0); out.push(c);
  }
  return out;
}
function makePaper(W, H, seed) {
  /* 纸纹要"中性"：底是中灰，纤维有明有暗。底如果是黑的，multiply 上去整张就糊成灰雾 */
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), r = rng(seed);
  x.fillStyle = '#D6D0C4'; x.fillRect(0, 0, W, H);
  /* 纤维 */
  for (let i = 0; i < 2400; i++) {
    const px = r() * W, py = r() * H, len = 6 + r() * 52, ang = (r() - .5) * .5, a = .03 + r() * .09;
    const light = r() > .45;
    x.strokeStyle = light ? `rgba(255,252,244,${a})` : `rgba(120,100,72,${a * .85})`;
    x.lineWidth = .6 + r() * 1.2; x.beginPath(); x.moveTo(px, py);
    x.quadraticCurveTo(px + Math.cos(ang) * len * .5 + (r() - .5) * 8, py + Math.sin(ang) * len * .5 + (r() - .5) * 8, px + Math.cos(ang) * len, py + Math.sin(ang) * len);
    x.stroke();
  }
  /* 云斑：有亮有暗，才像纸不像布 */
  for (let i = 0; i < 70; i++) {
    const px = r() * W, py = r() * H, rr = 50 + r() * 220, dark = r() > .5;
    const g = x.createRadialGradient(px, py, 0, px, py, rr);
    g.addColorStop(0, dark ? `rgba(120,100,74,${.03 + r() * .04})` : `rgba(255,253,246,${.04 + r() * .06})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(px - rr, py - rr, rr * 2, rr * 2);
  }
  return c;
}

/* ---------- 底：每套风格自己的空气 ---------- */
function vignette(x, W, H, k, tint) {
  const g = x.createRadialGradient(W / 2, H * .48, Math.min(W, H) * .28, W / 2, H * .48, Math.max(W, H) * .78);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.62, `rgba(0,0,0,${k * .35})`); g.addColorStop(1, `rgba(${tint || '0,0,0'},${k})`);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
}
function dustMotes(x, t, W, H, n, color, k, up = -3) {
  if (k <= 0) return; x.save(); x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const r0 = hash(i * 3.1 + 7), big = r0 > .84, r = big ? 8 + hash(i + 40) * 10 : 1.6 + hash(i + 40) * 3.2;
    const sp = 5 + hash(i + 90) * 14, dir = hash(i + 5) * Math.PI * 2;
    const px = ((hash(i + 11) * W + Math.cos(dir) * sp * t + Math.sin(t * .21 + i) * 12) % W + W) % W;
    const py = ((hash(i + 23) * H + Math.sin(dir) * sp * t * .6 + up * t + Math.cos(t * .17 + i * 2) * 9) % H + H) % H;
    const a = (big ? .035 : .1) * (.55 + .45 * Math.sin(t * (.35 + hash(i + 60)) + i * 1.7)) * k;
    const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, rgba(color, a)); g.addColorStop(.5, rgba(color, a * .45)); g.addColorStop(1, rgba(color, 0));
    x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2);
  }
  x.restore();
}
function stars(x, t, W, H, n, k) {
  if (k <= 0) return; x.save(); x.globalCompositeOperation = 'lighter';
  const m = Math.round(n * Math.min(1.6, k));
  for (let i = 0; i < m; i++) {
    const px = hash(i * 1.37 + 3) * W, py = hash(i * 2.11 + 9) * H, s = hash(i + 77);
    const a = (.08 + .38 * s * s) * (.7 + .3 * Math.sin(t * (.5 + s * 1.3) + i)) * Math.min(1, k);
    const r = s > .94 ? 1.7 : s > .6 ? 1.05 : .7;
    x.fillStyle = rgba(s > .8 ? '#CFE0FF' : '#9FB0C8', a); x.beginPath(); x.arc(px, py, r, 0, 6.2832); x.fill();
  }
  x.restore();
}
function gridLines(x, t, W, H, color, a, step) {
  x.save(); x.strokeStyle = rgba(color, a); x.lineWidth = 1;
  const st = step || 90, off = (t * 6) % st;
  for (let px = -st + off; px < W + st; px += st) { x.beginPath(); x.moveTo(px, 0); x.lineTo(px, H); x.stroke(); }
  for (let py = -st + off; py < H + st; py += st) { x.beginPath(); x.moveTo(0, py); x.lineTo(W, py); x.stroke(); }
  x.restore();
}

/* ---------- 后期 ---------- */
function applyPost(out, src, look, W, H, t, small, sx, grains, frame) {
  out.setTransform(1, 0, 0, 1, 0, 0); out.globalCompositeOperation = 'source-over'; out.globalAlpha = 1; out.filter = 'none';
  if (look.blur > .1) out.filter = `blur(${look.blur}px)`;
  out.drawImage(src, 0, 0);
  out.filter = 'none';
  if (look.bloom > 0) {
    const sw = small.width, sh = small.height;
    sx.setTransform(1, 0, 0, 1, 0, 0); sx.clearRect(0, 0, sw, sh); sx.filter = 'blur(3px)'; sx.drawImage(src, 0, 0, sw, sh); sx.filter = 'none';
    out.globalCompositeOperation = 'lighter'; out.globalAlpha = .40 * look.bloom; out.drawImage(small, 0, 0, W, H);
    sx.clearRect(0, 0, sw, sh); sx.filter = 'blur(10px)'; sx.drawImage(src, 0, 0, sw, sh); sx.filter = 'none';
    out.globalAlpha = .30 * look.bloom; out.drawImage(small, 0, 0, W, H);
    out.globalCompositeOperation = 'source-over'; out.globalAlpha = 1;
  }
  if (look.chroma > 0) {   /* 色差：红蓝各偏一像素 */
    const d = look.chroma * 2.2;
    out.globalCompositeOperation = 'screen'; out.globalAlpha = .16 * look.chroma;
    out.globalCompositeOperation = 'source-over'; out.globalAlpha = 1;
    out.save(); out.translate(-d, 0); out.globalCompositeOperation = 'lighter'; out.globalAlpha = .10 * look.chroma; out.drawImage(src, 0, 0); out.restore();
    out.save(); out.translate(d, 0); out.globalCompositeOperation = 'lighter'; out.globalAlpha = .10 * look.chroma; out.drawImage(src, 0, 0); out.restore();
    out.globalAlpha = 1; out.globalCompositeOperation = 'source-over';
  }
  if (look.scan > 0) {   /* 电子扫描线 */
    out.save(); out.globalAlpha = look.scan; out.globalCompositeOperation = 'multiply'; out.fillStyle = '#000';
    for (let py = 0; py < H; py += 4) out.fillRect(0, py, W, 1.4);
    out.restore();
  }
  if (look.vignette > 0) vignette(out, W, H, look.vignette, look.vignetteTint);
  if (look.flash > .002) { out.save(); out.globalCompositeOperation = 'lighter'; out.fillStyle = rgba(look.flashColor || '#F6E7C4', look.flash); out.fillRect(0, 0, W, H); out.restore(); }
  if (look.grain > 0) {
    out.globalCompositeOperation = 'overlay'; out.globalAlpha = look.grain;
    out.drawImage(grains[frame % grains.length], 0, 0, W, H);
    out.globalCompositeOperation = 'source-over'; out.globalAlpha = 1;
  }
}

/* ---------- 字幕 ---------- */
function parseMarks(s) { const out = []; let tone = null; const cs = Array.from(String(s));
  for (let i = 0; i < cs.length; i++) { const c = cs[i];
    if (c === '{') { tone = cs[i + 1] === '!' ? 'hot' : 'hi'; if (tone === 'hot') i++; }
    else if (c === '}') tone = null; else out.push({ ch: c, tone }); }
  return out; }
const plain = s => parseMarks(s).map(c => c.ch).join('');

function drawSubs(fr, t, subs, S, T, env, x2) {
  const L = fr.env.L || { subY: x2 * .78, subMaxW: x2 * .8 };
  for (const s of subs) {
    if (t < s.t || t > s.t + s.d) continue;
    const lt = t - s.t, cs = parseMarks(s.text), str = cs.map(c => c.ch).join('');
    const st = S.sub, a0 = s.a == null ? 1 : s.a;
    const kIn = ss(lt, 0, T === 'slow' ? .7 : .34) * a0;
    const kOut = 1 - ss(lt, s.d - .16, s.d);
    const a = Math.min(kIn, kOut); if (a <= .004) continue;
    const size = s.size || st.size, y = s.y || L.subY, maxW = st.maxW || L.subMaxW;
    const o = { font: s.font || st.font, size, color: st.color, track: st.track * size, lh: st.lh, maxW, shadow: st.shadow, shadowBlur: st.shadowBlur, shadowY: st.shadowY, glow: st.glow, glowColor: st.glowColor, glowA: st.glowA, stroke: st.stroke, strokeW: st.strokeW, strokeColor: st.strokeColor };
    if (o.stroke && !st.stroke) o.stroke = null;
    /* 竖排：s.vert = true */
    if (s.vert) {
      const lay = fr.layout(str, y, { font: o.font, size, track: 0 });
      /* 竖排按 (s.x 为中心) 从 y 向下逐字 */
      const n = lay.length, lh = size * 1.24, y0 = (s.y != null ? s.y : st.y) - (n - 1) * lh / 2;
      lay.forEach((c, i) => {
        const ka = a * ss(lt, i * .03, i * .03 + .3);
        fr.text(c.ch, s.x || (x2 / 2), y0 + i * lh, Object.assign({}, o, { a: ka, color: cs[i].tone === 'hot' ? (S.pal.hot || S.pal.accent) : cs[i].tone === 'hi' ? S.pal.hi : st.color }));
      });
      continue;
    }
    const lines = fr.wrap(str, maxW, o);
    const lh = size * (st.lh || 1.42), total = lines.length * lh;
    let y0 = y - (lines.length - 1) * lh / 2;
    lines.forEach((ln, li) => {
      const chars = Array.from(ln.s);
      let ci = 0; /* 全局字序 */
      const lay = fr.layout(ln.s, x2 / 2, o);
      lay.forEach((c, i) => {
        const idx = li * 40 + i;   /* 逐字延迟按行内推进 */
        const k = ss(lt, .04 + idx * (st.stagger || .022), .04 + idx * (st.stagger || .022) + .3);
        const tone = (() => { /* 与 cs 对应：按整句字序取 */
          const off = lines.slice(0, li).reduce((a, l) => a + Array.from(l.s).length, 0);
          return cs[off + i] ? cs[off + i].tone : null;
        })();
        const col = tone === 'hot' ? (S.pal.hot || S.pal.accent) : tone === 'hi' ? S.pal.hi : st.color;
        const rise = T === 'punch' ? (1 - k) * -size * .16 : (1 - k) * size * .07;
        fr.text(c.ch, c.x + c.w / 2, y0 + li * lh + rise, Object.assign({}, o, {
          align: 'c', a: a * (st.perChar ? k : 1),
          color: col, blur: st.blurIn ? (1 - k) * st.blurIn : 0,
        }));
      });
    });
    if (s.en) {
      fr.text(s.en, x2 / 2, y0 + (lines.length - 1) * lh + lh * 1.15, { font: 'latini', size: size * .5, color: S.pal.mute, a: a * ss(lt, .2, .7), track: .5 });
    }
  }
}

/* ---------- HUD ---------- */
function drawHud(fr, t, hud, spec, S, T, W, H, L) {
  if (!hud) return;
  const a = 1;
  /* 顶部：系列名 + 线 */
  if (hud.series) {
    const y = L.hudY;
    const k = ss(t, .6, 1.6);
    fr.text(hud.series, L.margin, y, { font: 'sansm', size: 22, track: 6, color: S.pal.mute, align: 'l', a: .85 * k });
    fr.line(L.margin, y + 22, L.margin + (L.w - L.margin * 2) * .28 * k, y + 22, { w: 1, color: S.pal.line, a: .5 * k });
  }
  /* 右上：章节号 / 小注 */
  if (hud.right) {
    const k = ss(t, .8, 1.8);
    fr.text(hud.right, L.W - L.margin, L.hudY, { font: 'mono', size: 19, track: 4, color: S.pal.mute, align: 'r', a: .7 * k });
  }
  (hud.marks || []).forEach(m => {
    const nx = (hud.marks[hud.marks.indexOf(m) + 1] || {}).t || spec.dur;
    const ka = fade(t, m.t, nx, .7, .5) * (m.a == null ? 1 : m.a); if (ka <= 0) return;
    if (m.no) fr.text(m.no, L.margin, m.y || L.markY, { font: 'mono', size: 20, track: 3, color: S.pal.mute, align: 'l', a: ka * .9 });
    if (m.text) fr.text(m.text, L.margin + (m.no ? 46 : 0), m.y || L.markY, { font: 'serifr', size: 26, track: 4, color: S.pal.dim, align: 'l', a: ka * .9 });
    if (m.en) fr.text(m.en, L.margin + (m.no ? 46 : 0) + fr.measure(m.text || '', { font: 'serifr', size: 26, track: 4 }) + 16, (m.y || L.markY) + 1, { font: 'mono', size: 15, track: 4, color: S.pal.mute, align: 'l', a: ka * .55 });
  });
  /* 底部：出处 */
  if (hud.source) {
    const ka = fade(t, hud.source.t || 0, hud.source.until || spec.dur, .8, .6);
    if (ka > 0) fr.text(hud.source.text, W / 2, H - L.srcDy, { font: 'sansr', size: 17, track: 1.6, color: S.pal.mute, align: 'c', a: ka * .6 });
  }
}

/* ---------- 布局 ---------- */
function layoutFor(W, H, aspect) {
  const vert = H > W;
  if (vert) {
    const m = Math.round(W * .066);
    return {
      vert: true, W, H, margin: m, w: W - m * 2,
      cx: W / 2, top: Math.round(H * .16), bottom: Math.round(H * .72),
      cxOk: W * .5, subY: Math.round(H * .785), subMaxW: Math.round(W * .82),
      hudY: Math.round(H * .085), markY: Math.round(H * .128), srcDy: Math.round(H * .035),
      safeR: W - Math.round(W * .16),   /* 右侧按钮栏左边界 */
    };
  }
  const m = Math.round(W * .07);
  return {
    vert: false, W, H, margin: m, w: W - m * 2,
    cx: W / 2, top: Math.round(H * .14), bottom: Math.round(H * .76),
    cxOk: W * .5, subY: Math.round(H * .875), subMaxW: Math.round(W * .62),
    hudY: Math.round(H * .09), markY: Math.round(H * .155), srcDy: Math.round(H * .045),
    safeR: W - m,
  };
}

/* ---------- 影片 ---------- */
function film(spec) {
  const STY = G.VV_STYLES, SCENES = G.VV_SCENES;
  const QA = new URLSearchParams(location.search);
  if (QA.has('safe')) spec.safe = true;
  const [W, H] = ASPECTS[spec.aspect || '9:16'];
  const S = Object.assign({}, STY[spec.style] || STY.lyric);
  const T = G.VV_TONE[spec.tone || '平铺直叙'] || G.VV_TONE['平铺直叙'];
  const L = layoutFor(W, H, spec.aspect);
  S.sub = Object.assign({}, S.sub, { y: L.subY, maxW: L.subMaxW });
  const fps = spec.fps || 30;
  const cv = document.getElementById('stage'); cv.width = W; cv.height = H;
  cv.style.aspectRatio = W + '/' + H;
  const out = cv.getContext('2d');
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const C = mk(W, H), CAM = mk(W, H), tmpPool = [];
  const F = { C, W, H, aspect: spec.aspect, spec, S, T, L, tmp: () => tmpPool.pop() || mk(W, H), untmp: c => tmpPool.push(c) };
  const small = mk(Math.round(W / 4), Math.round(H / 4)); const sx = small.getContext('2d');
  const grains = makeGrain(6, 20261201);
  const paper = makePaper(W, H, 8891);
  F.paper = paper;
  const fr = new Frame(F); F.fr = fr;
  const SFX = []; let collecting = false;
  fr.sfx = (t, name, p) => { if (collecting) SFX.push([+t.toFixed(3), name, p || {}]); };
  fr.core = G.VV;

  const post = Object.assign({ bloom: S.bloom, grain: S.grain, chroma: S.chroma, scan: S.scan || 0, vignette: S.vignette, vignetteTint: S.vignetteTint }, spec.post || {});

  function seek(t) {
    t = Math.max(0, Math.min(spec.dur, t)); fr.t = t; fr.frame = Math.round(t * fps);
    const cx = C.getContext('2d'); cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, W, H); fr.x = cx;
    /* 底 */
    S.bg(fr, t, W, H, F);
    /* 内容 */
    let cam = { s: 1, x: 0, y: 0, rot: 0, blur: 0 };
    let flash = 0, blurIn = 0;
    for (const sc of spec.scenes) {
      const t1 = sc.t + sc.d;
      if (t < sc.t - .001 || t > t1 + .001) continue;
      const lt = t - sc.t, fin = sc.fin == null ? .0 : sc.fin, fout = sc.fout == null ? .0 : sc.fout;
      let a = 1;
      if (fin > 0) a = Math.min(a, ss(lt, 0, fin));
      if (fout > 0) a = Math.min(a, 1 - ss(lt, sc.d - fout, sc.d));
      if (a <= .003) continue;
      /* 运镜：这一镜的相机 = 插值(from → to)，多镜叠加时取第一个有 cam 的 */
      if (sc.cam) {
        const p = E[sc.cam.ease || T.camEase || 'io3'](seg(lt, 0, sc.d));
        const c0 = sc.cam.from || {}, c1 = sc.cam.to || {};
        cam.s = lerp(c0.s == null ? 1 : c0.s, c1.s == null ? 1 : c1.s, p);
        cam.x = lerp(c0.x || 0, c1.x || 0, p); cam.y = lerp(c0.y || 0, c1.y || 0, p); cam.rot = lerp(c0.rot || 0, c1.rot || 0, p);
        /* 抖动：切点后 T.shake 秒内衰减 */
        const shakeAmp = (sc.shake == null ? 0 : sc.shake) * T.shake;
        if (shakeAmp > 0) {
          const dk = Math.exp(-lt * T.shakeDecay);
          cam.x += noise1(t * 34 + 3) * shakeAmp * 26 * dk;
          cam.y += noise1(t * 29 + 11) * shakeAmp * 18 * dk;
          cam.rot += noise1(t * 21 + 7) * shakeAmp * .0035 * dk;
        }
      }
      if (sc.flash) flash = Math.max(flash, sc.flash * Math.exp(-lt * (sc.flashDecay || 7)));
      if (sc.blurIn) blurIn = Math.max(blurIn, sc.blurIn * Math.exp(-lt * 9));
      fr.env = { a, lt, sc, S, T, L, W, H, spec };
      fr.g({ a }, () => {
        const fn = SCENES[sc.type];
        if (fn) fn(fr, t, sc, fr.env);
        else if (sc.draw && typeof G[sc.draw] === 'function') G[sc.draw](fr, t, sc, fr.env);
      });
    }
    /* 合成 + 运镜：先把世界层按镜头推到 CAM，再做后期 */
    const gx = CAM.getContext('2d');
    gx.setTransform(1, 0, 0, 1, 0, 0); gx.globalCompositeOperation = 'source-over'; gx.globalAlpha = 1; gx.filter = 'none';
    gx.clearRect(0, 0, W, H);
    const s = Math.max(1, cam.s), mx = W * (s - 1) / 2, my = H * (s - 1) / 2;
    gx.save();
    gx.translate(W / 2 + clamp(cam.x, -mx, mx), H / 2 + clamp(cam.y, -my, my));
    if (cam.rot) gx.rotate(cam.rot);
    gx.scale(s, s);
    gx.drawImage(C, -W / 2, -H / 2);
    gx.restore();
    /* 辉光 / 后期 */
    applyPost(out, CAM, Object.assign({}, post, { flash, blur: blurIn }), W, H, t, small, sx, grains, fr.frame);
    out.setTransform(1, 0, 0, 1, 0, 0);
    /* 字幕、HUD：屏幕坐标，不跟运镜 */
    fr.x = out;
    drawHud(fr, t, spec.hud, spec, S, T, W, H, L);
    drawSubs(fr, t, spec.subs || [], S, T, fr.env, W);
    if (spec.safe) drawSafe(out, W, H, L);
    fr.x = cx;
  }

  G.seek = seek; G.END = spec.dur; G.FPS = fps; G.events = () => {
    SFX.length = 0; collecting = true; const keep = F.C;
    for (let i = 0; i <= spec.dur * fps; i++) { fr.t = i / fps; fr.frame = i; fr.x = keep.getContext('2d'); try { spec.scenes.forEach(sc => { if (Math.abs(sc.t + sc.d - i / fps) < .02) fr.sfx(i / fps, 'end'); }); } catch (e) { } }
    collecting = false; return SFX;
  };
  G.META = spec.meta || {};
  const ready = () => {
    const fams = [...new Set(Object.values(FONTS).map(f => f[1].split(',')[0].replace(/"/g, '')))];
    Promise.all(fams.map(f => document.fonts.load(`40px "${f}"`, '运A1国0'))).then(() => { G.READY = true; seek(+(new URLSearchParams(location.search).get('t') || 0)); });
  };
  ready();
  const q = new URLSearchParams(location.search);
  if (q.has('play')) { const t0 = performance.now(); const loop = () => { seek(((performance.now() - t0) / 1000) % spec.dur); requestAnimationFrame(loop); }; document.fonts.ready.then(() => requestAnimationFrame(loop)); }
  return F;
}

function drawSafe(x, W, H, L) {
  x.save(); x.strokeStyle = 'rgba(0,255,180,.65)'; x.lineWidth = 3; x.setLineDash([12, 10]);
  x.strokeRect(L.margin, L.top * .5, W - L.margin * 2, H - L.top * .5 - H * .16);
  x.setLineDash([6, 6]); x.strokeStyle = 'rgba(255,80,80,.55)';
  x.beginPath(); x.moveTo(0, L.subY); x.lineTo(W, L.subY); x.stroke();
  x.beginPath(); x.moveTo(L.safeR, 0); x.lineTo(L.safeR, H); x.stroke();
  x.restore();
}

G.VV = { W: 1080, H: 1920, ASPECTS, clamp, lerp, seg, smooth, ss, E, fade, hash, rng, noise1, noise2, hex, rgba, mix, film, Frame, parseMarks, plain, FONTS, fontOf, layoutFor, vignette, dustMotes, stars, gridLines, makePaper, NO_HEAD };
/* film.js 只需要一行：VV.load('spec.json') */
G.VV.load = url => fetch(url, { cache: 'no-store' }).then(r => r.json()).then(s => G.VV.film(s));
})(window);
