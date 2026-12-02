/* cover.js — 封面合成。一套风格出三种画幅：3:4（抖音主页）、16:9（横版）、9:16（首帧）。
 *
 *   VV.cover(spec, W, H)   画到 #stage，READY 后由 covers.py 截图
 *   spec.cover = { title, sub, kicker, tags:[…], series, no, big, seal, motif }
 */
(function (G) {
'use strict';
const { ss, seg, clamp, lerp, E, hash, rgba, rng, mix } = G.VV;
const VV = G.VV;

function fontsOf(S) {
  return S.id === 'paper' ? { title: 'serifh', sub: 'serif', num: 'serifh', latin: 'latin' }
    : S.id === 'lyric' ? { title: 'serifh', sub: 'serifr', num: 'serifh', latin: 'latini' }
      : S.id === 'diagram' ? { title: 'sansh', sub: 'sansm', num: 'mono', latin: 'latin' }
        : { title: 'sansh', sub: 'sans', num: 'mono', latin: 'latin' };
}
const GC = [[0, '#F6E2B4'], [.42, '#DFBE79'], [.8, '#BB8F4C'], [1, '#8E6A32']];

function txt(fr, s, x, y, o) { return fr.text(s, x, y, o); }

function fitLines(fr, str, maxW, o, maxLines, minSize) {
  let size = o.size;
  while (size > (minSize || 24)) {
    const lines = fr.wrap(str, maxW, Object.assign({}, o, { size }));
    if (lines.length <= maxLines) return { size, lines };
    size -= 3;
  }
  return { size, lines: fr.wrap(str, maxW, Object.assign({}, o, { size })) };
}

/* 大数字/年份：半透明压在画面里，海报感就靠它 */
function bigNumber(fr, str, x, y, size, color, a, align) {
  fr.text(str, x, y, { font: 'sansh', size, color, a, align: align || 'l', track: -size * .02 });
}

function dustLayer(fr, W, H, n, color, a, seedP) {
  const r = rng(seedP || 7);
  for (let i = 0; i < n; i++) {
    const px = r() * W, py = r() * H, rr = 1 + r() * (W > 1200 ? 5 : 3);
    const al = (.06 + r() * .2) * a;
    const g = fr.x.createRadialGradient(px, py, 0, px, py, rr * 4);
    g.addColorStop(0, rgba(color, al)); g.addColorStop(1, rgba(color, 0));
    fr.x.fillStyle = g; fr.x.fillRect(px - rr * 4, py - rr * 4, rr * 8, rr * 8);
  }
}

function cover(spec, W, H) {
  const STY = G.VV_STYLES;
  const S = Object.assign({}, STY[spec.style] || STY.iron);
  const f = fontsOf(S);
  const cv = document.getElementById('stage');
  cv.width = W; cv.height = H;
  const out = cv.getContext('2d');
  const C = document.createElement('canvas'); C.width = W; C.height = H;
  const filmLike = { C, W, H, tmp: () => document.createElement('canvas'), paper: null };
  C.width = W; C.height = H;
  C.getContext('2d');
  const paper = G.VV.makePaper(W, H, 4477);
  const fr = new VV.Frame({ C, W, H, tmp: () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; }, untmp: () => { } });
  fr.paper = paper; fr.w = W; fr.h = H;
  const x = fr.x;
  const c = spec.cover || {};
  const portrait = H >= W * 1.1;
  const t = 1.4;   /* 固定的"呼吸"时刻，让背景有点活气 */

  /* ---- 底 ---- */
  S.bg(fr, t, W, H, { paper });

  /* ---- 变体 ---- */
  const variant = c.variant || (S.id === 'paper' ? 'paper' : S.id === 'lyric' ? 'lyric' : 'poster');
  const M = Math.round(Math.min(W, H) * (portrait ? .078 : .062));
  const inkGrad = (S.id === 'iron' || S.id === 'stele') ? GC : null;

  if (variant === 'paper') {
    /* 水墨：右下角一团浓墨，标题压在留白处 */
    x.save(); x.globalCompositeOperation = 'multiply';
    const g = x.createRadialGradient(W * .88, H * .96, 0, W * .88, H * .96, Math.min(W, H) * .78);
    g.addColorStop(0, 'rgba(28,22,16,.86)'); g.addColorStop(.45, 'rgba(50,40,28,.35)'); g.addColorStop(1, 'rgba(50,40,28,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H); x.restore();
    /* 远山：三道淡墨 */
    x.save(); x.globalAlpha = .16;
    for (let k = 0; k < 3; k++) {
      const y0 = H * (.62 + k * .07), amp = H * (.03 + k * .012);
      const pts = []; for (let i = 0; i <= 24; i++) { const u = i / 24; pts.push([u * W, y0 - Math.sin(u * 6 + k * 2) * amp - Math.sin(u * 13 + k) * amp * .4]); }
      fr.poly(pts, { color: '#2A2118', w: 2 + k });
    }
    x.restore();
  }

  /* ---- 光 ---- */
  fr.g({ add: true }, () => {
    const lg = fr.rgrad(portrait ? W * .2 : W * .3, portrait ? H * .18 : H * .1, 0, Math.max(W, H) * .85,
      [[0, S.pal.accent2, .16], [.45, S.pal.accent2, .05], [1, S.pal.accent2, 0]]);
    fr.rect(0, 0, W, H, { fill: lg });
  });
  dustLayer(fr, W, H, portrait ? 60 : 40, S.pal.ink, .5, 11);

  /* ---- 文字区（从底部往上排，块高算好再落位） ---- */
  const titleRaw = c.title || spec.meta?.title || '';
  const colW = portrait ? W - M * 2 : Math.round(W * .60) - M;
  const maxW = colW;
  /* 先按上限字号把每行折好；行太多再收字号，别把一句压成蚂蚁 */
  let lines = String(titleRaw).split(/[|｜\n]/).filter(Boolean).slice(0, 3);

  /* 字号：先按两行装得下取上限，再保证不超过画幅比例 */
  const cap = portrait ? Math.min(W * .175, H * .125) : Math.min(H * .155, W * .072);
  /* 用户给的断行原样保留：字号取"最长一行刚好放下"的值 */
  /* 从上限往下试，取"正好塞进 3 行（横版 2 行）"的最大字号——设计师就是这么排的 */
  const maxLines = portrait ? 3 : 2;
  let size = cap, L = [];
  for (; size >= 40; size -= 2) {
    L = lines.flatMap(ln => fr.wrap(ln, maxW, { font: f.title, size, track: .02 * size }).map(o => o.s));
    if (L.length <= maxLines) break;
  }
  lines = L.map(l => l.replace(/[，。、；：,.;:]$/, ''));
  const lh = size * 1.12;
  const titleH = lines.length * lh;

  const subSize = Math.max(20, Math.round(size * .235));
  const subLines = c.sub ? fr.wrap(c.sub, maxW, { font: f.sub, size: subSize, track: .01 * subSize }) : [];
  const subH = subLines.length * subSize * 1.5;
  const tagH = (c.tags && c.tags.length) ? Math.max(18, size * .2) * 2.1 : 0;

  const gapK = size * .46, gapS = size * .30, gapT = size * .18;
  const blockH2 = (c.kicker ? gapK : 0) + titleH + (subLines.length ? gapS + subH : 0) + (tagH ? gapT + tagH : 0);
  const baseY = portrait ? H - M * 1.25 : H * .5 + blockH2 / 2 - size * .05;
  let cursor = baseY - blockH2;

  if (c.kicker) {
    const ky = cursor + gapK * .45;
    fr.line(M, ky, M + size * .22, ky, { w: 3, color: S.pal.accent, a: .95 });
    fr.text(c.kicker, M + size * .34, ky + 1, { font: f.sub, size: Math.max(18, size * .21), track: size * .055, color: S.pal.dim, align: 'l', a: .95 });
    cursor += gapK;
  }
  /* 主标题 */
  const inkGrad2 = (S.id === 'iron' || S.id === 'stele') ? GC : null;
  if (inkGrad2) {
    fr.layer({}, () => {
      lines.forEach((ln, i) => fr.text(ln, M, cursor + lh * (.5 + i), Object.assign({}, { font: f.title, size, track: .02 * size, align: 'l', color: '#fff', shadow: 0 })));
      const cx = fr.x; cx.save(); cx.globalCompositeOperation = 'source-atop';
      cx.fillStyle = fr.grad(0, cursor - size * .4, 0, cursor + titleH + size * .4, inkGrad2);
      cx.fillRect(0, 0, W, H); cx.restore();
    });
  } else {
    lines.forEach((ln, i) => fr.text(ln, M, cursor + lh * (.5 + i),
      { font: f.title, size, track: .02 * size, align: 'l', color: S.pal.ink, shadow: S.id === 'paper' ? 0 : .95, shadowBlur: 34, shadowY: 4 }));
  }
  cursor += titleH;
  if (subLines.length) {
    cursor += gapS;
    subLines.forEach((l, i) => fr.text(l.s, M, cursor + subSize * (.55 + i * 1.5),
      { font: f.sub, size: subSize, track: .01 * subSize, color: S.pal.dim, align: 'l', a: .96 }));
    cursor += subH;
  }
  if (tagH) {
    cursor += gapT;
    let tx = M; const fs = Math.max(17, size * .2);
    (c.tags || []).forEach(tg => {
      const w = fr.measure(tg, { font: f.sub, size: fs, track: 2 }) + fs * 1.3;
      if (tx + w > M + maxW) return;
      fr.rect(tx, cursor + fs * .15, w, fs * 1.9, { r: 2, color: S.pal.accent, a: .5, w: 1.2 });
      fr.text(tg, tx + w / 2, cursor + fs * 1.1 + 1, { font: f.sub, size: fs, color: S.pal.ink, a: .95, track: 2 });
      tx += w + fs * .55;
    });
  }

  /* 大数字底纹：竖版压右下，横版压右侧 */
  if (c.big) {
    const bs = portrait ? W * .52 : H * .64;
    const bx = portrait ? W - M * .6 : W - M * .2;
    const by = portrait ? M * 2.2 : H * .70;
    if (!portrait) fr.g({ clip: [Math.round(W * .56), 0, Math.round(W * .44), H] }, () => {
      fr.text(c.big, bx, by, { font: 'sansh', size: bs, color: S.pal.ink, a: .045, align: 'r', track: -bs * .03 });
    });
    /* 竖细线，压住右侧的空白 */
    for (let i = 0; i < (portrait ? 2 : 3); i++) {
      const lx = (portrait ? W * .78 : W * .72) + i * (portrait ? W * .06 : W * .07);
      fr.line(lx, M * 1.6, lx, H - M * 1.6, { w: 1, color: S.pal.dim, a: .12 });
    }
  }

  if (portrait) {
    const vtx = W - M * .48;
    fr.g({ at: [vtx, H * .52], rot: Math.PI / 2 }, () => {
      fr.text((c.series || '') + (c.kicker ? ' · ' + c.kicker : ''), 0, 0, { font: f.sub, size: Math.max(15, size * .13), track: 8, color: S.pal.dim, a: .38, align: 'c' });
    });
    fr.line(vtx - size * .12, H * .30, vtx - size * .12, H * .70, { w: 1, color: S.pal.dim, a: .16 });
  }
  /* 系列标 / 期号 */
  if (c.series) fr.text(c.series, M, M * .85, { font: f.sub, size: Math.max(18, size * .16), track: 6, color: S.pal.dim, align: 'l', a: .85 });
  if (c.no) fr.text(c.no, W - M, M * .85, { font: 'mono', size: Math.max(18, size * .18), track: 3, color: S.pal.mute, align: 'r', a: .85 });

  /* 印：标题块右上 */
  if (c.seal) {
    const hw = Math.max(24, size * .3);
    fr.g({ at: [W - M - hw, M * 1.9 + hw], rot: .04 }, () => {
      fr.rect(-hw, -hw, hw * 2, hw * 2, { r: hw * .12, fill: S.pal.accent, a: .92 });
      fr.rect(-hw + 3, -hw + 3, hw * 2 - 6, hw * 2 - 6, { color: '#F6E4D5', w: 1.1, a: .5 });
      fr.text(c.seal, 0, 0, { font: 'serifh', size: hw * 1.05, color: '#FBEBDD' });
    });
  }

  /* ---- 合成 + 后期 ---- */
  out.setTransform(1, 0, 0, 1, 0, 0);
  out.filter = 'none';
  out.drawImage(C, 0, 0);
  /* 辉光 */
  const small = document.createElement('canvas'); small.width = W / 4; small.height = H / 4;
  const sx = small.getContext('2d');
  sx.filter = 'blur(4px)'; sx.drawImage(C, 0, 0, W / 4, H / 4); sx.filter = 'none';
  out.globalCompositeOperation = 'lighter'; out.globalAlpha = .28 * (S.bloom || .4); out.drawImage(small, 0, 0, W, H);
  out.globalCompositeOperation = 'source-over'; out.globalAlpha = 1;
  /* 暗角 */
  const vg = out.createRadialGradient(W / 2, H * .46, Math.min(W, H) * .3, W / 2, H * .46, Math.max(W, H) * .78);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(.6, `rgba(0,0,0,${(S.vignette || .7) * .35})`); vg.addColorStop(1, `rgba(0,0,0,${S.vignette || .7})`);
  out.fillStyle = vg; out.fillRect(0, 0, W, H);
  /* 颗粒 */
  if (S.grain > 0) {
    const gn = document.createElement('canvas'); gn.width = 300; gn.height = Math.round(300 * H / W);
    const gx = gn.getContext('2d'), im = gx.createImageData(gn.width, gn.height), r = rng(99);
    for (let i = 0; i < im.data.length; i += 4) { const v = 128 + (r() - .5) * 230; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    gx.putImageData(im, 0, 0);
    out.globalCompositeOperation = 'overlay'; out.globalAlpha = S.grain * .9; out.drawImage(gn, 0, 0, W, H);
    out.globalCompositeOperation = 'source-over'; out.globalAlpha = 1;
  }
  window.READY = true;
}

G.VV.cover = cover;
})(window);
