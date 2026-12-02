/* styles.js — 六套风格包 + 六种情绪。风格决定"长什么样"，情绪决定"怎么动、怎么切、怎么响"。
 *
 *   S = VV_STYLES[id]  →  pal / bg(fr,t,W,H,F) / sub / type / bloom / grain / chroma / vignette / orn
 *   T = VV_TONE[name]  →  camEase / shake / sub 的逐字手感 / music / cut / pause
 */
(function (G) {
'use strict';
const { rgba, mix, hash, rng, noise1, noise2, ss, clamp, lerp, E, vignette, dustMotes, stars, gridLines } = G.VV;

/* ============================== 风格包 ============================== */
const STYLES = {};

/* ---------- 铁血：军史、战争、国运、牺牲 ---------- */
STYLES.iron = {
  id: 'iron', name: '铁血', desc: '军史史诗 · 战争与牺牲',
  pal: { ink: '#ECE7DD', dim: '#A8A29A', mute: '#6E6A66', accent: '#C0272D', hot: '#E8443A', accent2: '#C8A24A', hi: '#F2D9A0', line: '#4A4A4E', paper: '#DCD6CB' },
  type: { title: 126, impact: 132, quote: 62, num: 200, label: 26 },
  bloom: .40, grain: .10, chroma: .35, scan: 0, vignette: .84, vignetteTint: '6,4,4',
  sub: { font: 'sans', size: 54, track: .05, lh: 1.42, y: 0, maxW: 0, color: '#F4F1EA', stagger: .018, perChar: true, blurIn: 5, shadow: .95, shadowBlur: 26, shadowY: 3 },
  bg(fr, t, W, H) {
    const x = fr.x, p = this.pal;
    x.fillStyle = '#08080A'; x.fillRect(0, 0, W, H);
    /* 冷光池 */
    let g = x.createRadialGradient(W * .5, H * .42, 0, W * .5, H * .42, Math.max(W, H) * .72);
    g.addColorStop(0, 'rgba(46,50,58,.55)'); g.addColorStop(.45, 'rgba(24,26,31,.35)'); g.addColorStop(1, 'rgba(8,8,10,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    /* 烟：三层横向缓慢流动的低频噪声 */
    x.save(); x.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) {
      const yb = H * (.30 + k * .22) + Math.sin(t * .11 + k) * 26;
      const gg = x.createLinearGradient(0, yb - H * .16, 0, yb + H * .16);
      gg.addColorStop(0, 'rgba(120,124,134,0)'); gg.addColorStop(.5, `rgba(120,124,134,${.045 - k * .01})`); gg.addColorStop(1, 'rgba(120,124,134,0)');
      x.fillStyle = gg; x.fillRect(0, yb - H * .16, W, H * .32);
    }
    x.restore();
    /* 底部一线火色 */
    g = x.createRadialGradient(W * .5, H * 1.04, 0, W * .5, H * 1.04, Math.max(W, H) * .5);
    g.addColorStop(0, 'rgba(120,26,18,.30)'); g.addColorStop(.5, 'rgba(70,14,10,.13)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    /* 胶片划痕：两三道极细的亮线，慢慢漂 */
    x.save(); x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const px = ((hash(i + 41) * W + Math.sin(t * .07 + i * 3) * 26) % W + W) % W;
      const a = .022 * (.5 + .5 * Math.sin(t * .8 + i * 2));
      const gg = x.createLinearGradient(0, 0, 0, H);
      gg.addColorStop(0, 'rgba(230,220,200,0)'); gg.addColorStop(.35, `rgba(230,220,200,${a})`); gg.addColorStop(.8, `rgba(230,220,200,${a * .4})`); gg.addColorStop(1, 'rgba(230,220,200,0)');
      x.fillStyle = gg; x.fillRect(px, 0, 1 + hash(i) * 1.4, H);
    }
    x.restore();
    /* 左上漏光 */
    x.save(); x.globalCompositeOperation = 'lighter';
    const lk = x.createRadialGradient(W * .06, H * .1, 0, W * .06, H * .1, Math.max(W, H) * .5);
    lk.addColorStop(0, 'rgba(140,90,50,.13)'); lk.addColorStop(.5, 'rgba(90,56,30,.05)'); lk.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = lk; x.fillRect(0, 0, W, H); x.restore();
    dustMotes(x, t, W, H, 54, '#D8CFC0', .9, -2.2);
    vignette(x, W, H, .88, '4,3,3');
  },
  orn: { rule: .08, corners: false, tickLen: 26 },
};

/* ---------- 图解：硬核知识、机关原理、数据 ---------- */
STYLES.diagram = {
  id: 'diagram', name: '图解', desc: '硬核拆解 · 机制与数据',
  pal: { ink: '#F4F1E9', dim: '#9DA6A6', mute: '#5E6A6C', accent: '#E8A33D', hot: '#FF6B4A', accent2: '#4FD1C5', hi: '#FFD79A', line: '#2C3A3E', paper: '#16211F' },
  type: { title: 96, impact: 104, quote: 54, num: 176, label: 24 },
  bloom: .26, grain: .05, chroma: .18, scan: .05, vignette: .58, vignetteTint: '4,8,8',
  sub: { font: 'sansm', size: 48, track: .04, lh: 1.44, color: '#EDEFEA', stagger: .014, perChar: false, blurIn: 0, shadow: .85, shadowBlur: 18, shadowY: 3 },
  bg(fr, t, W, H) {
    const x = fr.x;
    x.fillStyle = '#080C0E'; x.fillRect(0, 0, W, H);
    let g = x.createRadialGradient(W * .5, H * .16, 0, W * .5, H * .16, Math.max(W, H) * .9);
    g.addColorStop(0, 'rgba(22,42,42,.85)'); g.addColorStop(.5, 'rgba(12,22,24,.5)'); g.addColorStop(1, 'rgba(6,9,11,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    g = x.createRadialGradient(W * .5, H * .96, 0, W * .5, H * .96, W * .85);
    g.addColorStop(0, 'rgba(232,163,61,.13)'); g.addColorStop(1, 'rgba(232,163,61,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    gridLines(x, t, W, H, '#4FD1C5', .035, Math.round(W / 9));
    dustMotes(x, t, W, H, 16, '#8FD9CE', .3, -1);
    vignette(x, W, H, .62, '3,6,6');
  },
  orn: { rule: .06, corners: true, tickLen: 18 },
};

/* ---------- 夜曲：哲思、命运、留白 ---------- */
STYLES.lyric = {
  id: 'lyric', name: '夜曲', desc: '诗意思辨 · 命运与时间',
  pal: { ink: '#F6F7F6', dim: '#C6CBD2', mute: '#6F7884', accent: '#F0C97A', hot: '#FF8A6B', accent2: '#64E3F6', hi: '#FFE3AE', line: '#2A3340', paper: '#E9E4D8' },
  type: { title: 104, impact: 112, quote: 58, num: 168, label: 22 },
  bloom: .75, grain: .055, chroma: .1, scan: 0, vignette: .7, vignetteTint: '2,4,10',
  sub: { font: 'serifr', size: 48, track: .1, lh: 1.62, color: '#E3E6E6', stagger: .05, perChar: false, blurIn: 3, shadow: .7, shadowBlur: 26, shadowY: 2, glow: 8, glowColor: '#9BC8FF', glowA: .18 },
  bg(fr, t, W, H) {
    const x = fr.x;
    x.fillStyle = '#02030A'; x.fillRect(0, 0, W, H);
    let g = x.createRadialGradient(W * .5, H * .44, 0, W * .5, H * .44, Math.max(W, H) * .62);
    g.addColorStop(0, 'rgba(20,42,84,.75)'); g.addColorStop(.45, 'rgba(10,20,44,.42)'); g.addColorStop(1, 'rgba(2,3,10,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    /* 极慢的星云漂移 */
    x.save(); x.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) {
      const px = W * (.28 + .22 * k) + Math.sin(t * .05 + k * 2) * W * .1, py = H * (.36 + .12 * k) + Math.cos(t * .04 + k) * H * .05;
      const rr = Math.max(W, H) * (.22 + .06 * k);
      const gg = x.createRadialGradient(px, py, 0, px, py, rr);
      const col = k === 1 ? '90,140,255' : k === 2 ? '180,120,255' : '120,200,220';
      gg.addColorStop(0, `rgba(${col},.055)`); gg.addColorStop(.6, `rgba(${col},.02)`); gg.addColorStop(1, `rgba(${col},0)`);
      x.fillStyle = gg; x.fillRect(px - rr, py - rr, rr * 2, rr * 2);
    }
    x.restore();
    stars(x, t, W, H, 380, 1);
    dustMotes(x, t, W, H, 26, '#BFD6FF', .5, -1);
    vignette(x, W, H, .72, '1,2,8');
  },
  orn: { rule: .05, corners: false, tickLen: 14 },
};

/* ---------- 旧纸：古典叙事、人物、悲剧 ---------- */
STYLES.paper = {
  id: 'paper', name: '旧纸', desc: '古典叙事 · 人事与悲欢',
  pal: { ink: '#1A130C', dim: '#4A3A28', mute: '#78644E', accent: '#A6321F', accent2: '#2F5D50', hi: '#8C2B18', line: '#C4B49A', paper: '#E7DCC6' },
  type: { title: 106, impact: 112, quote: 54, num: 156, label: 24 },
  bloom: .14, grain: .09, chroma: .1, scan: 0, vignette: .46, vignetteTint: '46,30,14',
  sub: { font: 'serifm', size: 48, track: .08, lh: 1.62, color: '#2A2015', stagger: .038, perChar: false, blurIn: 0, shadow: 0, shadowBlur: 0, shadowY: 0 },
  bg(fr, t, W, H, F) {
    const x = fr.x;
    x.fillStyle = '#F0E7D3'; x.fillRect(0, 0, W, H);
    /* 纸纹：中性灰的皱纸，multiply 上去只压三成 */
    x.save(); x.globalCompositeOperation = 'multiply'; x.globalAlpha = .62; x.drawImage(F.paper, 0, 0, W, H); x.restore();
    /* 上下压深，模拟旧纸边缘 */
    let g = x.createLinearGradient(0, 0, 0, H * .22);
    g.addColorStop(0, 'rgba(96,74,46,.30)'); g.addColorStop(1, 'rgba(96,74,46,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H * .22);
    g = x.createLinearGradient(0, H, 0, H * .74);
    g.addColorStop(0, 'rgba(70,52,30,.26)'); g.addColorStop(1, 'rgba(70,52,30,0)');
    x.fillStyle = g; x.fillRect(0, H * .74, W, H * .26);
    /* 一抹墨 */
    x.save(); x.globalCompositeOperation = 'multiply'; x.globalAlpha = .10;
    const gg = x.createRadialGradient(W * .5, H * .5, 0, W * .5, H * .5, Math.max(W, H) * .55);
    gg.addColorStop(0, 'rgba(60,48,34,0)'); gg.addColorStop(1, 'rgba(60,48,34,.9)');
    x.fillStyle = gg; x.fillRect(0, 0, W, H); x.restore();
    /* 落灰 */
    dustMotes(x, t, W, H, 20, '#8A7355', .35, 1.2);
  },
  orn: { rule: .1, corners: true, tickLen: 22 },
};

/* ---------- 碑刻：人物志、翻案、功过 ---------- */
STYLES.stele = {
  id: 'stele', name: '碑刻', desc: '人物志 · 功过与翻案',
  pal: { ink: '#E9E5DC', dim: '#9E968A', mute: '#6A6359', accent: '#B5342A', hot: '#DE4A38', accent2: '#C9A227', hi: '#EFD9A8', line: '#3C3833', paper: '#D9D3C6' },
  type: { title: 118, impact: 126, quote: 58, num: 186, label: 24 },
  bloom: .34, grain: .1, chroma: .3, scan: 0, vignette: .78, vignetteTint: '8,6,4',
  sub: { font: 'serif', size: 52, track: .07, lh: 1.44, color: '#EFE9DD', stagger: .02, perChar: true, blurIn: 4, shadow: .9, shadowBlur: 20, shadowY: 3 },
  bg(fr, t, W, H) {
    const x = fr.x;
    x.fillStyle = '#0B0A09'; x.fillRect(0, 0, W, H);
    /* 石面：低频噪声块 + 斜向光 */
    x.save(); x.globalAlpha = .5;
    const cw = 12;
    for (let py = 0; py < H; py += cw) for (let px = 0; px < W; px += cw) {
      const n = noise2(px / 160, py / 160) * .5 + noise2(px / 44, py / 44) * .5;
      x.fillStyle = `rgba(${28 + n * 26 | 0},${26 + n * 24 | 0},${24 + n * 22 | 0},.85)`;
      x.fillRect(px, py, cw, cw);
    }
    x.restore();
    let g = x.createLinearGradient(0, 0, W * .9, H);
    g.addColorStop(0, 'rgba(120,112,98,.16)'); g.addColorStop(.42, 'rgba(40,38,34,0)'); g.addColorStop(1, 'rgba(0,0,0,.35)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    g = x.createRadialGradient(W * .5, H * .34, 0, W * .5, H * .34, Math.max(W, H) * .55);
    g.addColorStop(0, 'rgba(90,84,72,.30)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    dustMotes(x, t, W, H, 26, '#CFC6B4', .5, -1.4);
    vignette(x, W, H, .8, '6,5,4');
  },
  orn: { rule: .07, corners: true, tickLen: 30 },
};

/* ---------- 霓虹：科技、产品、现代动效 ---------- */
STYLES.neo = {
  id: 'neo', name: '霓虹', desc: '现代动效 · 科技与产品',
  pal: { ink: '#F5F7FA', dim: '#A9B4C4', mute: '#6B7789', accent: '#38E1C8', accent2: '#FF4D8D', hi: '#BFE9FF', line: '#26313F', paper: '#0B0F16' },
  type: { title: 94, impact: 100, quote: 52, num: 168, label: 24 },
  bloom: .66, grain: .035, chroma: .5, scan: .04, vignette: .62, vignetteTint: '2,4,12',
  sub: { font: 'sansm', size: 46, track: .02, lh: 1.44, color: '#EEF3F8', stagger: .012, perChar: false, blurIn: 2, shadow: .8, shadowBlur: 16, shadowY: 2 },
  bg(fr, t, W, H) {
    const x = fr.x;
    x.fillStyle = '#05070D'; x.fillRect(0, 0, W, H);
    x.save(); x.globalCompositeOperation = 'lighter';
    const blobs = [[.22, .28, '56,225,200'], [.8, .32, '255,77,141'], [.5, .82, '90,120,255']];
    blobs.forEach(([bx, by, col], i) => {
      const px = W * bx + Math.sin(t * .16 + i * 2) * W * .06, py = H * by + Math.cos(t * .13 + i) * H * .04, r = Math.max(W, H) * (.30 + .05 * i);
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `rgba(${col},.13)`); g.addColorStop(.5, `rgba(${col},.045)`); g.addColorStop(1, `rgba(${col},0)`);
      x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2);
    });
    x.restore();
    gridLines(x, t, W, H, '#7FD8E8', .022, Math.round(W / 12));
    dustMotes(x, t, W, H, 18, '#9FE8FF', .25, -1.6);
    vignette(x, W, H, .66, '2,4,12');
  },
  orn: { rule: .06, corners: true, tickLen: 16 },
};

/* ============================== 情绪 ============================== */
const TONE = {
  '燃': {
    name: '燃', camEase: 'outExpo', shake: 1, shakeDecay: 3.2, subStagger: .016, perChar: true,
    music: { bpm: 112, mode: 'minor', energy: .95, layers: ['drone', 'taiko', 'strings', 'arp', 'brass'], drums: 'war' },
    cut: 'hard', beatLock: true, pauseRatio: .04,
  },
  '悲壮': {
    name: '悲壮', camEase: 'io3', shake: .35, shakeDecay: 1.6,
    music: { bpm: 72, mode: 'minor', energy: .62, layers: ['drone', 'strings', 'choir', 'timpani'], drums: 'slow' },
    cut: 'slow', beatLock: true, pauseRatio: .16,
  },
  '平铺直叙': {
    name: '平铺直叙', camEase: 'io3', shake: .1, shakeDecay: 1,
    music: { bpm: 96, mode: 'dorian', energy: .5, layers: ['pulse', 'pluck', 'pad'], drums: 'tick' },
    cut: 'even', beatLock: true, pauseRatio: .08,
  },
  '冷峻': {
    name: '冷峻', camEase: 'out3', shake: .3, shakeDecay: 2.4,
    music: { bpm: 84, mode: 'phrygian', energy: .55, layers: ['drone', 'pulse', 'metal'], drums: 'industrial' },
    cut: 'hard', beatLock: false, pauseRatio: .1,
  },
  '温柔': {
    name: '温柔', camEase: 'io3', shake: 0, shakeDecay: 1,
    music: { bpm: 64, mode: 'major', energy: .34, layers: ['pad', 'piano', 'bell'], drums: 'none' },
    cut: 'soft', beatLock: false, pauseRatio: .2,
  },
  '讥诮': {
    name: '讥诮', camEase: 'outBack', shake: .5, shakeDecay: 2.6,
    music: { bpm: 104, mode: 'mixolydian', energy: .6, layers: ['pluck', 'bass', 'metal'], drums: 'snap' },
    cut: 'hard', beatLock: false, pauseRatio: .07,
  },
};

G.VV_STYLES = STYLES; G.VV_TONE = TONE;
})(window);
