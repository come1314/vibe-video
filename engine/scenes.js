/* scenes.js — 14 类镜头。每一类都按竖屏优先设计，横屏自动改布局。
 *
 *   fn(fr, t, sc, env)   env: {lt 本地时间, a 包络, S 风格, T 情绪, L 布局, W, H, spec}
 *   sc:  { t, d, type, …参数, cam, fin, fout }
 *
 * 画面里所有"多出来的东西"都要有理由：刻度、引线、注、印、编号——它们是让画面精致的细节，
 * 但每一个都必须指向内容，不能当装饰乱撒。
 */
(function (G) {
'use strict';
const { ss, seg, fade, clamp, lerp, E, hash, rng, noise1, rgba, mix, ss2, dustMotes, stars } = Object.assign({ ss2: null }, G.VV);
const VV = G.VV;

/* ---------- 字族选择 ---------- */
const FONTSET = {};
function fontsOf(S) {
  if (FONTSET[S.id]) return FONTSET[S.id];
  const f = S.id === 'paper' ? { title: 'serifh', sub: 'serif', num: 'serifh', body: 'serifm', latin: 'latin', quote: 'serifm' }
    : S.id === 'lyric' ? { title: 'serifl', sub: 'serifr', num: 'serifl', body: 'serifr', latin: 'latini', quote: 'serifr' }
      : S.id === 'diagram' ? { title: 'sansh', sub: 'sansm', num: 'mono', body: 'sansm', latin: 'latin', quote: 'serifm' }
        : { title: 'sansh', sub: 'sans', num: 'mono', body: 'sans', latin: 'latin', quote: 'serif' };
  FONTSET[S.id] = f; return f;
}
const GC = [[0, '#F2DCA8'], [.40, '#DDBB74'], [.78, '#B98C48'], [1, '#8A6630']];   /* 金字渐变：顶亮底沉，别烧白 */
function titleFill(S) { return (S.id === 'iron' || S.id === 'stele') ? { grad: GC } : { color: S.pal.ink }; }
function Dof(T) { return T.name === '燃' ? .024 : T.name === '悲壮' ? .048 : T.name === '温柔' ? .05 : .02; }

/* ---------- 小件 ---------- */
function fitSize(fr, str, maxW, o, min) {
  let size = o.size;
  while (size > (min || 30) && fr.measure(str, Object.assign({}, o, { size, track: (o.track || 0) / (o.size || 1) * size })) > maxW) size -= 2;
  return size;
}
function label(fr, str, px, py, o = {}) {
  return fr.text(str, px, py, Object.assign({ font: o.font || 'sansm', size: o.size || 22, track: o.track == null ? 6 : o.track, color: o.color || '#8A8A8A', align: o.align || 'c' }, o));
}
function rule(fr, px, py, w, k, o = {}) {
  if (k <= 0) return; fr.line(px, py, px + w * k, py, { w: o.w || 1, color: o.color || '#fff', a: (o.a == null ? .5 : o.a) });
  if (o.tick) { fr.line(px, py - 7, px, py + 7, { w: o.w || 1, color: o.color || '#fff', a: (o.a == null ? .5 : o.a) }); fr.line(px + w * k, py - 7, px + w * k, py + 7, { w: o.w || 1, color: o.color || '#fff', a: (o.a == null ? .5 : o.a) * k }); }
}
function corners(fr, L, S, a, len) {
  if (!S.orn.corners || a <= 0) return;
  const m = L.margin, t = L.top * .52, b = L.H - L.H * .10, l = len || 26;
  const c = S.pal.dim; const o = { w: 1, color: c, a: .32 * a };
  [[m, t, 1, 1], [L.W - m, t, -1, 1], [m, b, 1, -1], [L.W - m, b, -1, -1]].forEach(([x, y, dx, dy]) => {
    fr.line(x, y, x + l * dx, y, o); fr.line(x, y, x, y + l * dy, o);
  });
}
function seal(fr, cx, cy, hw, chs, a = 1, o = {}) {
  if (a <= .01) return;
  fr.g({ at: [cx, cy], rot: o.rot == null ? .03 : o.rot, a, s: o.s == null ? 1 : o.s }, () => {
    const n = chs.length, hh = hw * (n > 1 ? .62 * n : 1);
    fr.rect(-hw, -hh, hw * 2, hh * 2, { r: hw * .16, fill: o.fill || '#A6321F' });
    fr.rect(-hw + 2.5, -hh + 2.5, hw * 2 - 5, hh * 2 - 5, { r: hw * .12, color: '#F6E4D5', w: 1.1, a: .5 });
    chs.forEach((ch, i) => fr.text(ch, 0, (i - (n - 1) / 2) * hw * .95, { font: 'serifh', size: hw * 1.02, color: '#FBEBDD', a: .96 }));
  });
}
function scrim(fr, cx, cy, rx, ry, a, color = '#000') {
  if (a <= 0) return; const x = fr.x; x.save();
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, rx);
  g.addColorStop(0, rgba(color, a)); g.addColorStop(.55, rgba(color, a * .55)); g.addColorStop(1, rgba(color, 0));
  x.translate(cx, cy); x.scale(1, ry / rx); x.translate(-cx, -cy);
  x.fillStyle = g; x.fillRect(cx - rx, cy - rx, rx * 2, rx * 2); x.restore();
}
/* 多行大字：逐字起，带微升、模糊、缩放 */
function bigLines(fr, str, px, py, o, lt, D, mode) {
  const lines = fr.wrap(String(str), o.maxW, o), lh = o.size * (o.lh || 1.2);
  const n = lines.length, y0 = py - (n - 1) * lh / 2;
  let idx = 0;
  lines.forEach((ln, li) => {
    const lay = fr.layout(ln.s, px, o);
    lay.forEach(c => {
      const d = .04 + idx * D, k = ss(lt, d, d + (mode === 'rise' ? .46 : .34));
      const a = o.a == null ? 1 : o.a;
      if (k <= .002) { idx++; return; }
      const yy = y0 + li * lh + (1 - E.out3(k)) * o.size * (mode === 'rise' ? .22 : .06);
      fr.text(c.ch, c.x + c.w / 2, yy, Object.assign({}, o, {
        align: 'c', a: a * (mode === 'fade' ? k : 1),
        blur: o.blurIn ? (1 - k) * o.blurIn : 0,
        color: o.grad ? null : o.color,
        s: o.grad ? 1 : 1,
      }));
      if (o.grad) { /* 逐字也要渐变：改用 layer 统一上色 */ }
      idx++;
    });
  });
  return { y0, lh, n };
}
/* 多行大字：逐字起，带微升、模糊；有 o.grad 时整块上金渐变（跨行不断色） */
function gradTitle(fr, str, px, py, o, lt, D, mode) {
  const lines = fr.wrap(String(str), o.maxW, o), lh = o.size * (o.lh || 1.2);
  const n = lines.length, y0 = py - (n - 1) * lh / 2;
  const paint = (color, shadowOK) => {
    let idx = 0;
    lines.forEach((ln, li) => {
      const lay = fr.layout(ln.s, px, o);
      lay.forEach(c => {
        const d = .04 + idx * D, k = ss(lt, d, d + (mode === 'rise' ? .46 : .34));
        if (k > .002) fr.text(c.ch, c.x + c.w / 2, y0 + li * lh + (1 - E.out3(k)) * o.size * (mode === 'rise' ? .22 : .06),
          Object.assign({}, o, { align: 'c', a: (o.a == null ? 1 : o.a) * k, blur: o.blurIn ? (1 - k) * o.blurIn : 0, color, grad: null, shadow: shadowOK ? o.shadow : 0 }));
        idx++;
      });
    });
  };
  if (!o.grad) paint(o.color || '#fff', true);
  else fr.layer({ a: o.a == null ? 1 : o.a }, () => {
    /* 渐变层里不能带黑色投影：source-atop 会把投影一起染成金色，字边就重了 */
    paint('#ffffff', false);
    const x = fr.x; x.save(); x.globalCompositeOperation = 'source-atop';
    x.fillStyle = fr.grad(0, y0 - o.size, 0, y0 + (n - 1) * lh + o.size, o.grad);
    x.fillRect(0, 0, fr.w, fr.h); x.restore();
  });
  return { y0, lh, n };
}
function arrow(fr, p0, p1, curve, k, o = {}) {
  if (k <= .002) return;
  const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L, off = (curve == null ? .18 : curve) * L;
  const cx = mx + nx * off, cy = my + ny * off;
  const pts = []; for (let i = 0; i <= 24; i++) { const u = i / 24, v = 1 - u; pts.push([v * v * p0[0] + 2 * v * u * cx + u * u * p1[0], v * v * p0[1] + 2 * v * u * cy + u * u * p1[1]]); }
  const cut = Math.max(1, Math.round(k * 24));
  fr.poly(pts.slice(0, cut + 1), { color: o.color, w: o.w || 3, a: o.a == null ? 1 : o.a, glow: o.glow });
  if (k > .82) {
    const [ex, ey, ang] = fr.along(pts, 1), s = (o.head || 16) * clamp((k - .82) / .18);
    fr.poly_shape([[ex + Math.cos(ang) * s, ey + Math.sin(ang) * s], [ex + Math.cos(ang + 2.5) * s * .82, ey + Math.sin(ang + 2.5) * s * .82], [ex + Math.cos(ang - 2.5) * s * .82, ey + Math.sin(ang - 2.5) * s * .82]], { fill: o.color, a: o.a == null ? 1 : o.a });
  }
}
/* 等高线地形：一张"示意图"的地，干净、有质感、不假装是真地图 */
function terrain(fr, t, W, H, S, a, o = {}) {
  if (a <= .01) return;
  const rings = o.rings || 13, col = o.color || S.pal.line;
  for (let k = 0; k < rings; k++) {
    const cx = W * (.5 + (hash(k * 3.3) - .5) * .9), cy = H * (.48 + (hash(k * 7.7 + 2) - .5) * .55);
    const base = Math.min(W, H) * (.07 + hash(k * 11.1) * .22), pts = [];
    for (let i = 0; i < 72; i++) {
      const ang = i / 72 * Math.PI * 2;
      const rr = base * (1 + .24 * noise1(i * .7 + k * 13) + .12 * Math.sin(ang * 3 + k));
      pts.push([cx + Math.cos(ang) * rr * 1.25, cy + Math.sin(ang) * rr * .85]);
    }
    fr.poly(pts, { color: col, a: .16 * a * (1 - k / rings * .5), w: 1, close: true });
  }
}

/* ============================== 1. 片名卡 ============================== */
function title(fr, t, sc, env) {
  const { lt, S, T, L, W, H } = env, f = fontsOf(S), a = env.a;
  const cxm = L.cx, cy = sc.cy || L.H * .40;
  const size0 = () => sc.size || S.type.title;
  const D = Dof(T) * (sc.fast ? .5 : 1);
  const maxW = L.w;
  const k0 = ss(lt, 0, .5);
  topLight(fr, L, S, ss(lt, 0, 1.2));
  /* 上：kicker（年代 / 出处 / 章节） */
  if (sc.kicker) {
    const kw = label(fr, sc.kicker, cxm, cy - (sc.size || S.type.title) * (sc.lines || 1) * .78 - 78, { size: 24, track: 9, color: S.pal.dim, a: k0 * .9 });
    rule(fr, cxm - kw / 2 - 44, cy - (sc.size || S.type.title) * (sc.lines || 1) * .78 - 78, 32, k0, { color: S.pal.accent2, a: .55 });
  }
  /* 主标题 */
  const size = sc.size || S.type.title;
  const o = Object.assign({ font: sc.font || f.title, size, track: sc.track == null ? .04 * size : sc.track, maxW, lh: sc.lh || 1.16, blurIn: T.name === '燃' ? 14 : 6, shadow: S.id === 'paper' ? 0 : .85, shadowBlur: 26, shadowY: 4 }, titleFill(S));
  const gr = gradTitle(fr, sc.title, cxm, cy, o, lt, D, T.name === '燃' ? 'rise' : 'fade');
  /* 副题 */
  let yy = gr.y0 + (gr.n - 1) * gr.lh + gr.lh * .72;
  if (sc.sub) {
    rule(fr, cxm - 26, yy - size * .34, 52, ss(lt, .5, 1.1), { color: S.pal.accent2, a: .7, tick: true, w: 1.2 });
    fr.block(sc.sub, cxm, yy + size * .18, { font: f.sub, size: Math.round(size * .27), color: S.pal.dim, maxW: L.w * .86, lh: 1.6, track: .9, a: ss(lt, .55, 1.2) });
  }
  if (sc.en) label(fr, sc.en, cxm, yy + (sc.sub ? size * .74 : size * .3), { font: f.latin, size: 22, track: 5, color: S.pal.mute, a: ss(lt, .7, 1.4) * .8 });
  /* 母题图形：一道极细的光，从标题后穿过 */
  if (sc.motif !== false) {
    const gk = ss(lt, .1, 1.4);
    fr.g({ add: true, a: .5 }, () => {
      fr.beam(cxm - W * .5 * gk, cy - 40, cxm + W * .5 * gk, cy - 40, 90, S.pal.accent2, .035);
    });
  }
  corners(fr, L, S, ss(lt, .3, 1.2));
}

/* ============================== 2. 冲击句 ============================== */
function impact(fr, t, sc, env) {
  const { lt, S, T, L, W, H } = env, f = fontsOf(S);
  const cy = sc.cy || L.H * .46;
  const size = sc.size || S.type.impact;
  const D = Dof(T) * (T.name === '燃' ? .7 : 1.1);
  /* 底：把中间压暗，句子才压得住 */
  scrim(fr, L.cx, cy, Math.max(W, H) * .62, Math.max(W, H) * .5, .55);
  topLight(fr, L, S, ss(lt, 0, 1.0) * .8, W * .5);
  const o = Object.assign({ font: sc.font || f.title, size, track: .05 * size, maxW: sc.maxW || L.w * .94, lh: 1.12, blurIn: T.name === '燃' ? 18 : 8, shadow: S.id === 'paper' ? 0 : .9, shadowBlur: 30, shadowY: 4 }, titleFill(S));
  const gr = gradTitle(fr, sc.text, L.cx, cy, o, lt, D);
  if (sc.kicker) {
    label(fr, sc.kicker, L.cx, gr.y0 - size * .82, { size: 23, track: 10, color: S.pal.accent2, a: ss(lt, .18, .7) * .95 });
  }
  if (sc.sub) {
    const yy = gr.y0 + (gr.n - 1) * gr.lh + gr.lh * .95;
    fr.block(sc.sub, L.cx, yy, { font: f.sub, size: Math.round(size * .26), color: S.pal.dim, maxW: L.w * .84, lh: 1.55, track: .8, a: ss(lt, .5, 1.1) * .95 });
  }
  /* 上下两条细线，像匾额 */
  if (sc.frame !== false) {
    const kk = ss(lt, .12, .9), hw = L.w * .5 * kk;
    rule(fr, L.cx - hw, gr.y0 - size * (sc.kicker ? 1.15 : .9), hw * 2, 1, { color: S.pal.accent2, a: .28 });
    rule(fr, L.cx - hw, gr.y0 + (gr.n - 1) * gr.lh + (sc.sub ? gr.lh * 1.8 : gr.lh * .9), hw * 2, 1, { color: S.pal.accent2, a: .18 });
  }
}

/* ============================== 3. 数字 / 年份 ============================== */
function stat(fr, t, sc, env) {
  const { lt, S, T, L, W, H } = env, f = fontsOf(S);
  const cy = sc.cy || L.H * .36;
  const size = sc.size || S.type.num;
  const to = String(sc.value), from = String(sc.from == null ? '' : sc.from).padStart(to.length, '0');
  const k = E.out3(seg(lt, .05, sc.dur == null ? 1 : Math.min(1.1, sc.dur * .5)));
  /* 上方标签 */
  if (sc.label) label(fr, sc.label, L.cx, cy - size * .78, { size: 24, track: 8, color: S.pal.dim, a: ss(lt, 0, .5) });
  /* 数字：等宽滚动 */
  const isNum = /^[\d.]+$/.test(to);
  if (isNum && size > 100) {
    const dw = fr.measure('0', { font: f.num, size }) * .96, total = dw * to.length;
    let px0 = L.cx - total / 2;
    for (let i = 0; i < to.length; i++) {
      const ch = to[i];
      if (!/\d/.test(ch)) { fr.text(ch, px0 + dw / 2, cy, { font: f.num, size, color: S.pal.ink, a: k }); px0 += dw; continue; }
      const b = +ch, a0 = +from[i] || 0, cur = a0 + ((b - a0) % 10 + 10) % 10 * k, d0 = Math.floor(cur) % 10, fr0 = cur - Math.floor(cur);
      const cx = px0 + dw / 2;
      fr.g({ clip: [cx - dw, cy - size * .56, dw * 2, size * 1.12] }, () => {
        [[d0, -fr0], [(d0 + 1) % 10, 1 - fr0]].forEach(([d, off]) => {
          const al = 1 - Math.min(1, Math.abs(off) * 1.3); if (al <= .02) return;
          fr.text(String(d), cx, cy + off * size * .98, Object.assign({ font: f.num, size, a: al * k, color: S.pal.ink, blur: Math.abs(off) > .02 ? 2 : 0 }, S.id === 'iron' || S.id === 'stele' ? { grad: GC } : {}));
        });
      });
      px0 += dw;
    }
    if (sc.unit) fr.text(sc.unit, px0 + 12, cy + size * .28, { font: f.sub, size: size * .28, color: S.pal.accent, align: 'l', a: k });
  } else {
    fr.text(to, L.cx, cy, Object.assign({ font: sc.font || f.num, size, track: .02 * size, a: k, color: S.pal.ink }, (S.id === 'iron' || S.id === 'stele') ? { grad: GC } : {}));
  }
  /* 下：说明 + 刻度条 */
  const by = cy + size * .62;
  if (sc.note) fr.block(sc.note, L.cx, by + (sc.unit ? 54 : 20), { font: f.sub, size: Math.round(size * .19), color: S.pal.dim, maxW: L.w * .8, lh: 1.6, track: .8, a: ss(lt, .45, 1.1) });
  if (sc.bar != null) {
    const bw = L.w * .62, bx = L.cx - bw / 2, bk = ss(lt, .3, 1.2) * clamp(sc.bar);
    rule(fr, bx, by + (sc.note ? 132 : 60), bw, 1, { color: S.pal.line, a: .6 });
    rule(fr, bx, by + (sc.note ? 132 : 60), bw * bk, 1, { color: S.pal.accent, a: .95, w: 3 });
  }
  if (sc.tag) label(fr, sc.tag, L.cx, L.top + 20, { size: 20, track: 7, color: S.pal.mute, a: .8 });
}

/* ============================== 4. 引文 ============================== */
function quote(fr, t, sc, env) {
  const { lt, S, T, L, W, H } = env, f = fontsOf(S);
  const vert = sc.vert || S.id === 'paper';
  const size = sc.size || Math.round(S.type.quote * 1.12);
  const D = Dof(T) * 1.15;
  if (vert) {
    /* 竖排：从右往左。换列优先落在标点上——"不饮/酒"这种断法一眼就露怯 */
    const cs = Array.from(sc.text);
    const lh = size * 1.30, top = L.H * .215, x0 = L.W - L.margin - size * .8;
    const maxRows = Math.floor((L.H * .48) / lh);
    const PUNCT = '，。；、！？：,;:!?';
    const cols = []; let line = [];
    for (const ch of cs) {
      if (ch === '\n') { cols.push(line); line = []; continue; }
      line.push(ch);
      const nearEnd = line.length >= maxRows - 3;
      if (line.length >= maxRows || (nearEnd && PUNCT.includes(ch))) { cols.push(line); line = []; }
    }
    if (line.length) cols.push(line);
    /* 只剩标点的尾巴并回上一列，别让一个句号独占一列 */
    const onlyPunct = arr => arr.every(c => PUNCT.includes(c));
    while (cols.length > 1 && onlyPunct(cols[cols.length - 1])) cols[cols.length - 2] = cols[cols.length - 2].concat(cols.pop());
    let idx = 0;
    cols.forEach((col, ci) => {
      col.forEach((ch, ri) => {
        const i = idx++;
        const k = ss(lt, .12 + i * D, .12 + i * D + .4);
        fr.text(ch, x0 - ci * size * 1.85, top + ri * lh, { font: f.quote, size, color: S.pal.ink, a: k, blur: (1 - k) * 3 });
      });
    });
    /* 落款压在最左一列的末尾（传统位置），印章在落款下面 */
    const last = cols[cols.length - 1] || [];
    const bx = x0 - Math.min(cols.length - 1, 9) * size * 1.85;
    const by = Math.min(top + last.length * lh + size * .55, L.subY - size * 3.1);
    if (sc.by) {
      const k = ss(lt, .12 + cs.length * D, .12 + cs.length * D + .5);
      fr.text(sc.by, bx, by, { font: f.sub, size: size * .58, color: S.pal.dim, a: k, align: 'c', track: 3 });
      if (sc.src) fr.text(sc.src, bx, by + size * .72, { font: f.sub, size: size * .34, color: S.pal.mute, a: k * .9, align: 'c' });
      seal(fr, bx, by + size * 2.05, size * .32, sc.sealText || ['史', '鉴'], k, {});
    }
    return;
  }
  const cy = sc.cy || L.H * .42;
  const qmaxW = L.w * .90;
  const qsize = fitSize(fr, sc.text.replace(/\n/g, ''), qmaxW, { font: f.quote, size, track: .05 * size }, Math.round(size * .62));
  const o = { font: f.quote, size: qsize, track: .05 * qsize, maxW: qmaxW, lh: 1.62, color: S.pal.ink, a: 1 };
  topLight(fr, L, S, ss(lt, 0, 1.2) * .6, L.w * .5);
  if (sc.mark) {
    fr.text('“', L.cx, cy - size * 1.15, { font: 'serifl', size: size * 2.6, color: S.pal.accent, a: .22 * ss(lt, 0, .6) });
  }
  const lines = fr.wrap(sc.text, o.maxW, o);
  const lh = qsize * o.lh, y0 = cy - (lines.length - 1) * lh / 2;
  let idx = 0;
  lines.forEach((ln, li) => {
    const lay = fr.layout(ln.s, L.cx, o);
    lay.forEach(c => {
      const k = ss(lt, .1 + idx * D, .1 + idx * D + .42);
      fr.text(c.ch, c.x + c.w / 2, y0 + li * lh + (1 - E.out3(k)) * size * .12, { font: f.quote, size, color: S.pal.ink, a: k, align: 'c' });
      idx++;
    });
  });
  let yy = y0 + (lines.length - 1) * lh + lh * .72;
  if (sc.by) {
    const k = ss(lt, .1 + idx * D, .1 + idx * D + .5);
    rule(fr, L.cx - 20, yy - size * .5, 40, k, { color: S.pal.accent2, a: .6 });
    fr.text(sc.by, L.cx, yy + size * .18, { font: f.sub, size: size * .5, color: S.pal.dim, a: k, track: 3 });
    if (sc.src) fr.text(sc.src, L.cx, yy + size * .82, { font: f.sub, size: size * .34, color: S.pal.mute, a: k * .85 });
  }
}

/* ============================== 5. 逐条 ============================== */
function list(fr, t, sc, env) {
  const { lt, S, T, L, W, H } = env, f = fontsOf(S);
  const items = sc.items || [], n = items.length;
  const size = sc.size || Math.min(48, S.type.sub || 46);
  const gap = Math.min(L.H * .105, (L.H * .5) / Math.max(4, n));
  const y0 = (sc.cy || L.H * .44) - (n - 1) * gap / 2;
  if (sc.title) {
    label(fr, sc.title, L.cx, y0 - gap * 1.05, { size: 24, track: 8, color: S.pal.dim, a: ss(lt, 0, .5) });
  }
  items.forEach((it, i) => {
    const st = (sc.at || .28) * i + .1, k = ss(lt, st, st + .5);
    if (k <= .002) return;
    const yy = y0 + i * gap;
    const txt = typeof it === 'string' ? it : it.text;
    const note = typeof it === 'string' ? null : it.note;
    const num = it.no || String(i + 1).padStart(2, '0');
    const x0 = L.margin + 6;
    const fadeA = k;
    /* 编号 */
    fr.text(num, x0, yy, { font: 'mono', size: size * .48, color: S.pal.accent, align: 'l', a: fadeA * .95, track: 1 });
    /* 行线 */
    rule(fr, x0, yy + size * .72, L.w * .9 * k, 1, { color: S.pal.line, a: .35 });
    /* 正文 */
    const tx = x0 + size * 1.25;
    fr.text(txt, tx, yy - (1 - E.out3(k)) * 12, { font: f.sub, size, color: S.pal.ink, align: 'l', a: fadeA, track: 1 });
    if (note) fr.text(note, L.W - L.margin - 6, yy + size * .66, { font: f.body, size: size * .46, color: S.pal.dim, align: 'r', a: fadeA * .75 });
  });
}

/* ============================== 6. 对比 ============================== */
function compare(fr, t, sc, env) {
  const { lt, S, T, L, W, H } = env, f = fontsOf(S);
  const vert = H > W;
  const half = vert ? L.w : L.w / 2 - 30;
  const c1 = vert ? [L.cx, L.H * .30] : [L.margin + half / 2, L.H * .42];
  const c2 = vert ? [L.cx, L.H * .60] : [L.W - L.margin - half / 2, L.H * .42];
  const barW = vert ? L.w * .72 : L.w * .34;
  [[sc.left, c1, 0], [sc.right, c2, .35]].forEach(([side, c, dly]) => {
    if (!side) return;
    const k = ss(lt, dly + .05, dly + .7);
    const s = c[0], cy = c[1];
    if (side.label) label(fr, side.label, s, cy - 96, { size: 22, track: 7, color: S.pal.dim, a: k });
    fr.text(side.value || '', s, cy - 8, Object.assign({ font: f.num, size: side.size || sc.valueSize || (vert ? 88 : 104), a: k, color: side.hot ? S.pal.accent : S.pal.ink, align: 'c', track: 2 }, side.hot ? {} : {}));
    if (side.note) fr.text(side.note, s, cy + 62, { font: f.sub, size: vert ? 34 : 30, color: S.pal.dim, a: k * .95, align: 'c', track: 1 });
    /* 条 */
    const bw = barW, bx = s - bw / 2, by = cy + (vert ? 112 : 96);
    rule(fr, bx, by, bw, 1, { color: S.pal.line, a: .45 });
    rule(fr, bx, by, bw * (side.bar == null ? .5 : clamp(side.bar)) * ss(lt, dly + .3, dly + 1.2), 1, { color: side.hot ? S.pal.hot : S.pal.accent2, a: .95, w: 6 });
  });
  /* 中间分隔 */
  if (vert) {
    const gk = ss(lt, .1, .8);
    rule(fr, L.margin + L.w * .12, L.H * .45, L.w * .76, gk, { color: S.pal.line, a: .45 });
    fr.circle(L.cx, L.H * .45, 4, { fill: S.pal.dim, a: .7 * gk });
  } else {
    fr.line(L.cx, L.H * .24, L.cx, L.H * .24 + L.H * .38 * ss(lt, .1, .9), { w: 1, color: S.pal.line, a: .4 });
  }
  if (sc.title) label(fr, sc.title, L.cx, L.H * .17, { size: 24, track: 8, color: S.pal.dim, a: ss(lt, 0, .5) });
  if (sc.note) fr.block(sc.note, L.cx, vert ? L.H * .72 : L.H * .66, { font: f.sub, size: 30, color: S.pal.mute, maxW: L.w * .82, lh: 1.6, track: .8, a: ss(lt, .7, 1.3) });
}

/* ============================== 7. 地图与推进 ============================== */
/* 大字水印：给空画面一点"底下还压着东西"的厚度 */
function watermark(fr, ch, cx, cy, size, color, a) {
  if (!ch || a <= .002) return;
  fr.text(ch, cx, cy, { font: 'serifh', size, color, a: a * .022, track: 0 });
}
/* 顶上打下来的一片软光：椭圆 + 竖向渐变，边缘不能有硬边 */
function topLight(fr, L, S, a, w) {
  if (a <= .002) return;
  const ww = w || L.W * .5;
  fr.g({ add: true }, () => {
    fr.g({ at: [L.cx, L.H * .02], s: [1, 2.1] }, () => {
      const g = fr.rgrad(0, 0, 0, ww * .5, [[0, S.pal.accent2, .10 * a], [.45, S.pal.accent2, .035 * a], [1, S.pal.accent2, 0]]);
      fr.circle(0, 0, ww * .5, { fill: g });
    });
  });
}

/* 沿点列的箭头：k 控制生长，末端带一个走到哪长到哪的箭头 */
function pathArrow(fr, pts, k, o = {}) {
  if (k <= .002 || !pts || pts.length < 2) return;
  const segs = pts.length - 1, ff = clamp(k) * segs, i = Math.floor(ff), r = ff - i;
  const out = pts.slice(0, i + 1).map(q => [q[0], q[1]]);
  if (i < segs) out.push([lerp(pts[i][0], pts[i + 1][0], r), lerp(pts[i][1], pts[i + 1][1], r)]);
  if (out.length < 2) return;
  fr.poly(out, { color: o.color, w: o.w || 4, a: o.a == null ? 1 : o.a, glow: o.glow, cap: 'round', dash: o.dash || null });
  const [ex, ey, ang] = fr.along(out, 1), s = (o.head || 20) * (o.hot ? 1 : .95);
  fr.poly_shape([[ex + Math.cos(ang) * s, ey + Math.sin(ang) * s],
    [ex + Math.cos(ang + 2.55) * s * .8, ey + Math.sin(ang + 2.55) * s * .8],
    [ex + Math.cos(ang - 2.55) * s * .8, ey + Math.sin(ang - 2.55) * s * .8]], { fill: o.color, a: o.a == null ? 1 : o.a });
  if (o.spark !== false) fr.spark(ex, ey, s * .16, o.color, (o.a == null ? 1 : o.a) * .8);
}

/* ============================== 7. 地图与推进 ============================== */
function map(fr, t, sc, env) {
  const { lt, S, T, L, W, H } = env, f = fontsOf(S);
  /* 底：地形等高线 + 顶部光 */
  terrain(fr, t, W, H, S, .75 * ss(lt, 0, 1.2));
  fr.save && 0;
  fr.g({ add: true, a: .9 }, () => {
    fr.rgrad && 0;
    const g = fr.rgrad(L.cx, H * .22, 0, Math.max(W, H) * .8, [[0, S.pal.accent2, .10], [.5, S.pal.accent2, .03], [1, S.pal.accent2, 0]]);
    fr.rect(0, 0, W, H, { fill: g });
  });
  scrim(fr, L.cx, H * .45, Math.max(W, H) * .62, Math.max(W, H) * .5, .30);
  /* 经纬网：极淡，读作"一张图" */
  {
    const gk = ss(lt, 0, 1.4);
    for (let i = 0; i < 3; i++) {
      const yy = H * (.22 + i * .22);
      fr.line(L.margin * .4, yy, L.margin * .4 + (W - L.margin * .8) * gk, yy, { w: 1, color: S.pal.line, a: .10, dash: [3, 12] });
    }
    for (let i = 0; i < 2; i++) {
      const xx = W * (.3 + i * .4);
      fr.line(xx, H * .16, xx, H * .16 + H * .6 * gk, { w: 1, color: S.pal.line, a: .08, dash: [3, 12] });
    }
  }
  /* 界：阴山一线 */
  if (sc.border !== false) {
    const bk = ss(lt, .1, 1.3), y0 = H * (sc.borderY || .55);
    const pts = []; for (let i = 0; i <= 40; i++) { const u = i / 40; pts.push([L.margin * .5 + u * (W - L.margin), y0 + Math.sin(u * 5.2) * H * .028 + Math.sin(u * 2.1 + 1) * H * .018]); }
    const cut = pts.slice(0, Math.max(2, Math.round(bk * 41)));
    fr.poly(cut, { color: S.pal.line, w: 1.6, a: .55, dash: [14, 12] });
    if (bk > .55) {
      fr.text(sc.borderName || '阴 山', pts[Math.round(pts.length * (sc.borderNameX || .30))][0], y0 + 38, { font: f.sub, size: 22, track: 5, color: S.pal.mute, a: ss(lt, .9, 1.5) * .85 });
      fr.text(sc.borderTop || '匈 奴', L.cx, y0 - H * .12, { font: f.sub, size: 26, track: 14, color: S.pal.mute, a: ss(lt, .8, 1.4) * .5 });
      fr.text(sc.borderBottom || '汉', L.cx, y0 + H * .11, { font: f.sub, size: 26, track: 14, color: S.pal.mute, a: ss(lt, .8, 1.4) * .5 });
    }
  }
  /* 路线 */
  (sc.paths || []).forEach((p, i) => {
    const at = p.at == null ? .5 + i * .5 : p.at, k = ss(lt, at, at + (p.dur || 1.1));
    if (k <= 0) return;
    pathArrow(fr, p.pts, k, { color: p.color || S.pal.accent, w: p.w || 4.5, glow: 16, head: p.head || 22, dash: p.dash, spark: true });
    if (p.label && k > .6) {
      const e = p.pts[p.pts.length - 1];
      fr.text(p.label, e[0] + (p.lx || 0), e[1] + (p.ly || 46), { font: f.sub, size: 26, track: 3, color: p.color || S.pal.accent, a: ss(lt, at + .5, at + 1.1), align: 'c', shadow: .8 });
    }
  });
  /* 地名 */
  (sc.labels || []).forEach((l, i) => {
    const at = l.at == null ? .3 + i * .25 : l.at, k = ss(lt, at, at + .6);
    if (k <= 0) return;
    const px = l.x * W, py = l.y * H;
    if (l.dot !== false) {
      fr.circle(px, py, 4.5, { fill: S.pal.ink, a: k * .95 });
      fr.circle(px, py, 13 + 6 * (1 - k), { color: S.pal.ink, a: k * .3, w: 1 });
    }
    const big = l.big ? 1 : 0;
    fr.text(l.text, px + (l.dx || 0), py + (l.dy || -30), { font: l.big ? f.title : f.sub, size: l.big ? 44 : 28, track: 3, color: S.pal.ink, a: k, align: 'c', shadow: .85, shadowBlur: 16 });
    if (l.sub) fr.text(l.sub, px + (l.dx || 0), py + (l.dy || -30) + 34 + big * 10, { font: 'mono', size: 16, track: 2, color: S.pal.mute, a: k * .8 });
  });
  /* 角上的注 */
  if (sc.title) {
    label(fr, sc.title, L.margin, L.top - 4, { align: 'l', size: 21, track: 6, color: S.pal.dim, a: ss(lt, 0, .5) });
    rule(fr, L.margin, L.top + 20, 120 * ss(lt, .1, .9), 1, { color: S.pal.dim, a: .35 });
  }
  if (sc.note) fr.text(sc.note, L.W - L.margin, L.top - 4, { align: 'r', size: 17, color: S.pal.mute, a: ss(lt, .3, .9) * .7, font: f.body, track: 1 });
  /* 图例 */
  (sc.legend || []).forEach((lg, i) => {
    const kk = ss(lt, 1.0 + i * .15, 1.5 + i * .15);
    if (kk <= 0) return;
    const lx = L.margin, ly = L.top + 58 + i * 36;
    fr.line(lx, ly, lx + 34, ly, { w: 4, color: lg.color || S.pal.accent, a: kk });
    fr.text(lg.text, lx + 46, ly + 1, { font: f.body, size: 21, track: 2, color: S.pal.dim, align: 'l', a: kk * .95 });
  });
  /* 指北 + 比例尺 */
  const nk = ss(lt, .9, 1.6);
  if (nk > 0 && sc.compass !== false) {
    const nx = L.W - L.margin - 18, ny = L.top + 96;
    fr.poly_shape([[nx, ny - 26], [nx + 8, ny + 5], [nx, ny - 2], [nx - 8, ny + 5]], { fill: S.pal.ink, a: .55 * nk });
    fr.text('北', nx, ny + 24, { font: f.sub, size: 15, track: 3, color: S.pal.mute, a: .6 * nk });
  }
}

/* ============================== 8. 阵型 / 兵力 ============================== */
function formation(fr, t, sc, env) {
  const { lt, S, T, L, W, H } = env, f = fontsOf(S);
  const rows = sc.rows || 7, cols = sc.cols || 9;
  const cw = sc.cw || L.w * (sc.spread || .78), ch = sc.ch || L.H * (sc.tall || .26);
  const cx = L.cx, cy = sc.cy || L.H * .43;
  const dot = sc.dot || 6;
  const k = ss(lt, .05, .9);
  /* 车环：一圈小方块 + 虚线 */
  if (sc.ring) {
    const rx = cw / 2 + 42, ry = ch / 2 + 42, n = sc.ringN || 22, rk = ss(lt, .1, 1.1);
    const pts = [];
    for (let i = 0; i < n; i++) { const ang = i / n * Math.PI * 2 - Math.PI / 2; pts.push([cx + Math.cos(ang) * rx, cy + Math.sin(ang) * ry * .92]); }
    for (let i = 0; i < Math.floor(n * rk); i++) {
      const p = pts[i];
      fr.g({ at: [p[0], p[1]], rot: Math.atan2(p[1] - cy, p[0] - cx) + Math.PI / 2 }, () => fr.rect(-11, -6, 22, 12, { r: 2, color: S.pal.accent2, a: .55, w: 1.4 }));
    }
    if (rk > .8) fr.poly(pts.concat([pts[0]]), { color: S.pal.accent2, a: .18, w: 1, dash: [5, 9] });
    if (sc.ringLabel) fr.text(sc.ringLabel, cx, cy + ry + 56, { font: f.body, size: 22, track: 5, color: S.pal.mute, a: ss(lt, 1.1, 1.7) * .9 });
  }
  /* 兵：点阵 */
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const jx = (hash(r * 31 + c * 7) - .5) * dot * 1.4, jy = (hash(r * 13 + c * 29) - .5) * dot * 1.4;
    const px = cx - cw / 2 + (c + .5) * cw / cols + jx, py = cy - ch / 2 + (r + .5) * ch / rows + jy;
    const kk = ss(lt, .05 + (r * .06 + c * .014), .05 + (r * .06 + c * .014) + .5);
    if (kk <= .01) continue;
    fr.circle(px, py, dot * (.5 + .5 * kk), { fill: sc.color || S.pal.ink, a: .8 * kk * k });
  }
  /* 旗 */
  (sc.flags || []).forEach((fl, i) => {
    const px = cx + fl.dx * (cw / 2 + 50), py = cy + fl.dy * (ch / 2 + 40), kk = ss(lt, .5 + i * .12, 1.05 + i * .12);
    if (kk <= .01) return;
    const hgt = (fl.h || 118) * kk;
    fr.line(px, py, px, py - hgt, { w: 2.2, color: S.pal.dim, a: .85 });
    const wv = Math.sin(t * 2.2 + i) * 5;
    fr.poly_shape([[px, py - hgt], [px + 54, py - hgt + 10 + wv], [px + 44, py - hgt * .72], [px, py - hgt * .62]], { fill: fl.color || S.pal.accent, a: .92 * kk });
  });
  /* 箭头 */
  (sc.arrows || []).forEach((ar, i) => {
    const at = ar.at == null ? .6 + i * .3 : ar.at, kk = ss(lt, at, at + .8);
    pathArrow(fr, ar.pts.map(q => [cx + q[0] * (cw / 2 + 70), cy + q[1] * (ch / 2 + 60)]), kk,
      { color: ar.color || S.pal.accent2, w: 3.6, glow: 12, head: 17 });
    if (ar.label && kk > .7) {
      const e = ar.pts[ar.pts.length - 1];
      fr.text(ar.label, cx + e[0] * (cw / 2 + 70) + (ar.lx || 0), cy + e[1] * (ch / 2 + 60) + (ar.ly || 0), { font: f.body, size: 22, track: 3, color: ar.color || S.pal.accent2, a: ss(lt, at + .6, at + 1.1) * .95 });
    }
  });
  if (sc.attack) fr.text(sc.attack, cx, cy - ch / 2 - (sc.ring ? 190 : 140), { font: f.sub, size: 24, track: 12, color: S.pal.mute, a: ss(lt, .6, 1.2) * .9 });
  if (sc.main) fr.text(sc.main, cx, cy - ch / 2 - (sc.ring ? 122 : 62), { font: f.sub, size: 30, track: 9, color: S.pal.dim, a: ss(lt, .2, .8) });
  if (sc.side) {
    const sd = sc.side, sy = cy + ch / 2 + (sc.ring ? 200 : 84);
    fr.text(sd.value, cx, sy, { font: f.num, size: 46, color: S.pal.accent, a: ss(lt, .7, 1.2), track: 2 });
    if (sd.label) fr.text(sd.label, cx, sy + 42, { font: f.body, size: 23, color: S.pal.mute, a: ss(lt, .8, 1.3), track: 3 });
  }
}

/* ============================== 9. 机制图解 ============================== */
function diagram(fr, t, sc, env) {
  const { lt, S, T, L, W, H } = env, f = fontsOf(S);
  const P = n => [L.margin + n.x * L.w, (sc.top || L.H * .26) + n.y * (sc.height || L.H * .38)];
  const nodes = sc.nodes || [];
  /* 连线先长出来 */
  (sc.links || []).forEach((ln, i) => {
    const [ai, bi] = ln, A = P(nodes[ai]), B = P(nodes[bi]);
    const k = ss(lt, .15 + i * .09, .15 + i * .09 + .55);
    if (k <= 0) return;
    const mx = (A[0] + B[0]) / 2 + (ln.bend || 0) * 40, my = (A[1] + B[1]) / 2;
    const pts = []; for (let q = 0; q <= 20; q++) { const u = q / 20, v = 1 - u; pts.push([v * v * A[0] + 2 * v * u * mx + u * u * B[0], v * v * A[1] + 2 * v * u * my + u * u * B[1]]); }
    fr.poly(pts.slice(0, Math.max(2, Math.round(k * 21))), { color: ln.color || S.pal.line, w: ln.w || 2, a: .8, dash: ln.dash ? [8, 7] : null });
    if (ln.label && k > .6) fr.text(ln.label, mx, my - 16, { font: f.body, size: 22, color: S.pal.mute, a: ss(lt, .15 + i * .09 + .5, .15 + i * .09 + .9) });
  });
  /* 节点 */
  nodes.forEach((n, i) => {
    const [px, py] = P(n), k = ss(lt, .05 + i * .1, .4 + i * .1);
    if (k <= .01) return;
    const r = (n.r || 46) * (.8 + .2 * E.out3(k));
    if (n.shape === 'box') {
      fr.rect(px - r * 1.3, py - r * .62, r * 2.6, r * 1.24, { r: 8, color: S.pal.accent2, a: .5 * k, w: 1.6 });
    } else if (n.shape === 'diamond') {
      fr.poly_shape([[px, py - r * .8], [px + r * .8, py], [px, py + r * .8], [px - r * .8, py]], { color: S.pal.accent2, a: .55 * k, w: 1.6 });
    } else {
      fr.circle(px, py, r, { color: n.hot ? S.pal.accent : S.pal.ink, a: .55 * k, w: 1.6 });
      fr.circle(px, py, r * 1.5, { color: n.hot ? S.pal.accent : S.pal.ink, a: .12 * k, w: 1 });
    }
    if (n.icon === 'dot') fr.circle(px, py, r * .3, { fill: n.hot ? S.pal.accent : S.pal.ink, a: .9 * k });
    if (n.value) fr.text(n.value, px, py, { font: f.num, size: n.vsize || r * .82, color: n.hot ? S.pal.accent : S.pal.ink, a: k });
    if (n.text) fr.text(n.text, px, py + r + 34, { font: f.sub, size: n.size || 27, color: S.pal.ink, a: k * .95, align: 'c', track: 1, maxW: 200 });
  });
  if (sc.title) label(fr, sc.title, L.cx, (sc.top || L.H * .26) - 62, { size: 23, track: 7, color: S.pal.dim, a: ss(lt, 0, .5) });
}

/* ============================== 10. 时间轴 ============================== */
function timeline(fr, t, sc, env) {
  const { lt, S, T, L, W, H } = env, f = fontsOf(S);
  const items = sc.items || [], n = items.length;
  const vert = sc.dir === 'v' || (H > W && sc.dir !== 'h');
  if (vert) {
    const x = L.margin + L.w * .10, y0 = L.H * .24, y1 = y0 + L.H * .42;
    const k = ss(lt, .05, .9);
    fr.line(x, y0, x, lerp(y0, y1, k), { w: 1.6, color: S.pal.line, a: .7 });
    items.forEach((it, i) => {
      const kk = ss(lt, .2 + i * .16, .65 + i * .16);
      const py = y0 + (y1 - y0) * (i / Math.max(1, n - 1));
      fr.circle(x, py, 6, { fill: S.pal.accent, a: kk });
      fr.circle(x, py, 15, { color: S.pal.accent, a: .3 * kk, w: 1 });
      fr.text(it.when || '', x + 34, py - 16, { font: 'mono', size: 24, color: S.pal.accent, align: 'l', a: kk, track: 1 });
      fr.text(it.text, x + 34, py + 18, { font: f.sub, size: 30, color: S.pal.ink, align: 'l', a: kk, track: 1 });
      if (it.note) fr.text(it.note, L.W - L.margin, py + 18, { font: f.body, size: 22, color: S.pal.mute, align: 'r', a: kk * .8 });
    });
  } else {
    const y = sc.cy || L.H * .5, x0 = L.margin + 20, x1 = L.W - L.margin - 20;
    const k = ss(lt, .05, .9);
    fr.line(x0, y, lerp(x0, x1, k), y, { w: 1.6, color: S.pal.line, a: .7 });
    items.forEach((it, i) => {
      const kk = ss(lt, .2 + i * .14, .6 + i * .14);
      const px = x0 + (x1 - x0) * (i / Math.max(1, n - 1));
      fr.circle(px, y, 6, { fill: S.pal.accent, a: kk });
      fr.text(it.when || '', px, y - 40, { font: 'mono', size: 24, color: S.pal.accent, a: kk });
      fr.text(it.text, px, y + 44, { font: f.sub, size: 24, color: S.pal.ink, a: kk, maxW: (x1 - x0) / n });
    });
  }
  if (sc.title) label(fr, sc.title, L.cx, vert ? L.H * .19 : L.H * .24, { size: 23, track: 7, color: S.pal.dim, a: ss(lt, 0, .5) });
}

/* ============================== 11. 档案框 / 人物剪影 ============================== */
function frame(fr, t, sc, env) {
  const { lt, S, T, L, W, H } = env, f = fontsOf(S);
  const kind = sc.kind || 'silhouette';
  const fw = sc.fw || L.w * .66, fh = sc.fh || fw * (kind === 'photo' ? 1.3 : 1.18);
  const cx = sc.x == null ? L.cx : L.margin + sc.x * L.w, cy = sc.cy || L.H * .40;
  const k = ss(lt, .05, .7);
  if (kind === 'silhouette') {
    /* 人像：肩线 + 头 + 轮廓光。不画脸，靠形与光抓住人 */
    const s = (sc.scale || 1) * (fw / 360);
    fr.g({ at: [cx, cy], s: [s, s], a: k }, () => {
      const g = fr.rgrad(0, -30, 10, 260, [[0, S.pal.accent2, .20], [1, S.pal.accent2, 0]]);
      fr.circle(0, -30, 250, { fill: g });
      /* 肩 */
      fr.path('M -150 250 C -150 120 -78 62 0 62 C 78 62 150 120 150 250 Z', { fill: '#0B0A09', a: .95 });
      /* 头 */
      fr.ellipse(0, -34, 62, 76, { fill: '#0B0A09', a: .97 });
      /* 冠 / 盔 */
      if (sc.head === 'crown') {
        fr.poly_shape([[-64, -84], [-48, -132], [-24, -96], [0, -146], [24, -96], [48, -132], [64, -84]], { fill: '#0B0A09' });
        fr.poly([[ -64, -84], [-48, -132], [-24, -96], [0, -146], [24, -96], [48, -132], [64, -84]], { color: S.pal.accent2, w: 2, a: .5, close: true });
      } else if (sc.head === 'helmet') {
        fr.path('M -66 -50 C -66 -130 66 -130 66 -50 L 66 -40 L -66 -40 Z', { fill: '#0B0A09' });
        fr.line(0, -132, 0, -168, { w: 3, color: S.pal.accent, a: .55 });
      } else if (sc.head === 'hat') {
        fr.ellipse(0, -104, 96, 18, { fill: '#0B0A09' });
        fr.rect(-40, -150, 80, 50, { r: 6, fill: '#0B0A09' });
      }
      /* 轮廓光：左上高光边 */
      fr.g({ add: true, a: .8 }, () => {
        fr.path('M -60 -92 C -96 -46 -96 10 -78 42', { color: S.pal.accent2, w: 2.2, a: .55, glow: 16 });
        fr.path('M -150 250 C -150 130 -80 66 -18 62', { color: S.pal.accent2, w: 2, a: .4, glow: 14 });
      });
    });
    /* 名字 / 生卒 */
    if (sc.name) {
      const nk = ss(lt, .3, .9);
      fr.text(sc.name, cx, cy + fh * .66, { font: f.title, size: sc.nsize || 62, track: .06 * (sc.nsize || 62), color: S.pal.ink, a: nk, align: 'c' });
      if (sc.life) fr.text(sc.life, cx, cy + fh * .66 + (sc.nsize || 62) * .82, { font: 'mono', size: 22, track: 3, color: S.pal.accent2, a: nk * .9 });
      if (sc.tags) fr.text(sc.tags, cx, cy + fh * .66 + (sc.nsize || 62) * .82 + 44, { font: f.body, size: 24, track: 3, color: S.pal.mute, a: nk * .85 });
    }
    return;
  }
  /* 档案框：一张"照片"的框、角标、说明——里面是抽象的影调，不是假照片 */
  const x0 = cx - fw / 2, y0 = cy - fh / 2;
  fr.rect(x0, y0, fw, fh, { fill: '#0A0A0C', a: .55 * k });
  const g = fr.grad(x0, y0, x0, y0 + fh, [[0, S.pal.line, .55], [.55, S.pal.line, .22], [1, '#000', .7]]);
  fr.rect(x0 + 4, y0 + 4, fw - 8, fh - 8, { fill: g, a: .9 });
  /* 影调里的形：地平线 + 三两道竖影 */
  fr.line(x0 + 10, y0 + fh * .68, x0 + fw - 10, y0 + fh * .68, { color: S.pal.dim, a: .18 * k, w: 1 });
  for (let i = 0; i < 4; i++) {
    const px = x0 + fw * (.2 + i * .2), hh = fh * (.12 + hash(i * 7) * .22);
    fr.rect(px, y0 + fh * .68 - hh, fw * .05, hh, { fill: '#000', a: .25 * k });
  }
  fr.rect(x0, y0, fw, fh, { color: S.pal.dim, a: .34 * k, w: 1.2 });
  /* 角标 */
  corners(fr, { margin: x0 - 10, top: y0 * 2, W: x0 + fw + 10, H: y0 + fh + 10 }, S, k, 16);
  if (sc.year) fr.text(sc.year, x0 + fw, y0 - 24, { font: 'mono', size: 20, track: 3, color: S.pal.accent, align: 'r', a: k });
  if (sc.caption) fr.block(sc.caption, cx, y0 + fh + 46, { font: f.body, size: 26, color: S.pal.dim, maxW: fw * .9, lh: 1.5, a: ss(lt, .4, 1) });
}

/* ============================== 12. 声纹 / 音阶 ============================== */
function wave(fr, t, sc, env) {
  const { lt, S, T, L, W, H } = env, f = fontsOf(S);
  const cy = sc.cy || L.H * .42, amp = Math.min(L.w * .3, 180);
  const items = sc.notes || [];
  if (sc.mode === 'scale') {
    /* 五声/七声音阶：一列柱子，被"拨"一下亮起 */
    const n = items.length, bw = L.w * .8 / n, x0 = L.cx - L.w * .4;
    items.forEach((it, i) => {
      const k = ss(lt, .1 + i * .18, .5 + i * .18);
      const bh = (sc.tall || L.H * .22) * (it.h || .5) * k;
      const bx = x0 + i * bw + bw * .22, ww = bw * .56;
      const py = cy + (sc.tall || L.H * .22) * .5;
      fr.rect(bx, py - bh, ww, bh, { fill: i % 2 ? S.pal.accent : S.pal.accent2, a: .85 * k, r: 4 });
      if (it.label) fr.text(it.label, bx + ww / 2, py + 40, { font: f.title, size: 40, color: S.pal.ink, a: k });
      if (it.sub) fr.text(it.sub, bx + ww / 2, py + 78, { font: 'mono', size: 18, color: S.pal.mute, a: k * .8 });
      /* 拨弦瞬间的光 */
      const pop = Math.exp(-Math.max(0, lt - (.1 + i * .18) - .3) * 6);
      if (pop > .05) fr.circle(bx + ww / 2, py - bh, 10, { fill: '#fff', a: .5 * pop });
    });
  } else {
    /* 波形：一列竖线，按包络起伏 */
    const n = sc.bars || 64, bw = Math.min(L.w * .86, 900) / n;
    for (let i = 0; i < n; i++) {
      const px = L.cx - (n * bw) / 2 + i * bw;
      const ph = i * .35;
      const e = Math.abs(noise1(i * .22 + t * 1.6) * .6 + Math.sin(t * 2.2 + ph) * .4);
      const hh = amp * (.12 + e * .88) * ss(lt, i * .006, i * .006 + .4);
      fr.line(px, cy - hh / 2, px, cy + hh / 2, { w: bw * .42, color: i % 7 === 0 ? S.pal.accent : S.pal.ink, a: .55, cap: 'round' });
    }
    fr.line(L.margin, cy, L.W - L.margin, cy, { w: 1, color: S.pal.line, a: .3 });
  }
  if (sc.title) label(fr, sc.title, L.cx, cy - (sc.mode === 'scale' ? (sc.tall || L.H * .22) * .5 + 70 : amp * .5 + 70), { size: 23, track: 7, color: S.pal.dim, a: ss(lt, 0, .5) });
}

/* ============================== 13. 氛围 ============================== */
function atmosphere(fr, t, sc, env) {
  const { lt, S, T, L, W, H } = env, f = fontsOf(S);
  const k = ss(lt, .2, 1.4);
  if (sc.kind === 'snow') {
    for (let i = 0; i < 90; i++) {
      const r0 = rng(7000 + i)();
      const px = ((r0 * W + Math.sin(t * .3 + i) * 30) % W + W) % W;
      const py = ((hash(i) * H + t * (26 + hash(i + 3) * 40)) % H);
      fr.circle(px, py, 1.2 + hash(i + 9) * 2.4, { fill: '#fff', a: (.25 + hash(i + 5) * .5) * k });
    }
  } else if (sc.kind === 'ash') {
    for (let i = 0; i < 70; i++) {
      const px = ((hash(i * 3) * W + Math.sin(t * .4 + i) * 40) % W + W) % W;
      const py = ((hash(i * 7) * H - t * (10 + hash(i) * 26) + H) % H);
      fr.circle(px, py, .8 + hash(i + 2) * 2, { fill: '#E8B58A', a: (.2 + hash(i + 4) * .45) * k });
    }
  }
  if (sc.text) {
    fr.block(sc.text, L.cx, sc.cy || L.H * .34, { font: f.sub, size: sc.size || 34, color: S.pal.dim, maxW: L.w * .8, lh: 1.7, track: 2, a: ss(lt, sc.at || .4, (sc.at || .4) + .9) });
  }
}

/* ============================== 14. 收尾 ============================== */
function ending(fr, t, sc, env) {
  const { lt, S, T, L, W, H } = env, f = fontsOf(S);
  const cy = sc.cy || L.H * .42, size = sc.size || Math.round(S.type.title * .74);
  scrim(fr, L.cx, cy, Math.max(W, H) * .55, Math.max(W, H) * .42, .45);
  const o = Object.assign({ font: f.title, size, track: .06 * size, maxW: L.w * .9, lh: 1.34, blurIn: 6, shadow: S.id === 'paper' ? 0 : .85, shadowBlur: 24 }, sc.hot ? { color: S.pal.accent } : titleFill(S));
  const gr = gradTitle(fr, sc.text, L.cx, cy, o, lt, Dof(T) * 1.3);
  let yy = gr.y0 + (gr.n - 1) * gr.lh + gr.lh * .9;
  if (sc.sub) {
    fr.block(sc.sub, L.cx, yy, { font: f.sub, size: Math.round(size * .42), color: S.pal.dim, maxW: L.w * .82, lh: 1.6, track: 1.2, a: ss(lt, .7, 1.4) });
  }
  const kk = ss(lt, 1.0, 1.8);
  if (kk > 0) {
    rule(fr, L.cx - 30, yy + (sc.sub ? size * 1.5 : size * .9), 60, kk, { color: S.pal.accent2, a: .55, tick: true });
    if (sc.series) label(fr, sc.series, L.cx, yy + (sc.sub ? size * 1.5 : size * .9) + 46, { size: 20, track: 8, color: S.pal.mute, a: kk * .8 });
  }
}

G.VV_SCENES = { title, impact, stat, quote, list, compare, map, formation, diagram, timeline, frame, wave, atmosphere, ending };
})(window);
