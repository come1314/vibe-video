# -*- coding: utf-8 -*-
"""audio.py — 程序化配乐 + 音效 + 人声混音。不用任何外部素材，没有版权问题。

  python audio.py <工程>                读 spec.json → audio/music.wav, audio/sfx.wav, audio/mix.wav
  python audio.py <工程> --mux          再把 renders/raw.mp4 与 audio/mix.wav 合成 out/final.mp4
  python audio.py <工程> --listen-bgm   只写一段 12 秒试听 audio/preview_<tone>.wav

spec.json 的 audio 段：
  { "enabled": true, "bpm": 112, "key": 0, "energy": [[t,0..1],…],
    "cues": [{"t":1.2,"name":"impact"},…], "bgm": "自己的音乐.mp3", "voice": "audio/voice.wav" }

情绪决定编曲：燃=战鼓+弦乐+铜管推进；悲壮=慢鼓+弦乐+人声长音；平铺=脉冲+拨弦；
冷峻=工业金属+drone；温柔=钢琴+铃；讥诮=拨弦+拍手。
"""
import json, math, subprocess, sys, wave
from pathlib import Path

import numpy as np

SR = 48000

# ---------------------------------------------------------------- 基础合成
def _t(dur):
    return np.arange(int(dur * SR)) / SR


def env_ad(n, a, d, curve=2.6):
    """attack-decay 包络；a/d 秒"""
    a = max(1, int(a * SR)); d = max(1, int(d * SR))
    e = np.ones(n)
    e[:min(a, n)] = np.linspace(0, 1, min(a, n)) ** .6
    m = min(d, n)
    e[:m] *= np.linspace(1, 0, m) ** (1 / curve)
    if m < n:
        e[m:] = 0
    return e


def env_adsr(n, a, d, s, r):
    a = max(1, int(a * SR)); d = max(1, int(d * SR)); r = max(1, int(r * SR))
    e = np.zeros(n)
    i0 = min(a, n); e[:i0] = np.linspace(0, 1, i0) ** .7
    i1 = min(a + d, n); e[i0:i1] = np.linspace(1, s, i1 - i0)
    e[i1:max(i1, n - r)] = s
    i2 = max(i1, n - r)
    if n - i2 > 0:
        e[i2:] = np.linspace(s, 0, n - i2) ** 1.4
    return e


def osc_saw(f, dur, detune=0.0, harm=9):
    t = _t(dur)
    out = np.zeros_like(t)
    for k in range(1, harm + 1):
        out += np.sin(2 * math.pi * f * k * (1 + detune) * t) / (k ** 1.15)
    return out


def osc_sine(f, dur, vib=0.0, vibf=5.0):
    t = _t(dur)
    ph = 2 * math.pi * f * t
    if vib:
        ph += vib * np.sin(2 * math.pi * vibf * t)
    return np.sin(ph)


def osc_fm(f, dur, ratio=2.01, index=3.0, idecay=6.0):
    t = _t(dur)
    I = index * np.exp(-t * idecay)
    return np.sin(2 * math.pi * f * t + I * np.sin(2 * math.pi * f * ratio * t))


def noise(dur, seed=0):
    rng = np.random.default_rng(seed)
    return rng.standard_normal(int(dur * SR)) * .5


def lowpass(x, cutoff, order=2):
    from scipy.signal import butter, lfilter
    b, a = butter(order, min(.99, cutoff / (SR / 2)), btype='low')
    return lfilter(b, a, x)


def highpass(x, cutoff, order=2):
    from scipy.signal import butter, lfilter
    b, a = butter(order, min(.99, cutoff / (SR / 2)), btype='high')
    return lfilter(b, a, x)


def bandpass(x, lo, hi, order=2):
    from scipy.signal import butter, lfilter
    b, a = butter(order, [max(.005, lo / (SR / 2)), min(.99, hi / (SR / 2))], btype='band')
    return lfilter(b, a, x)


def add(buf, sig, start, gain=1.0, pan=0.0):
    """把单声道 sig 叠到立体声 buf（n,2）"""
    i = int(start * SR)
    if i >= len(buf):
        return
    n = min(len(sig), len(buf) - i)
    if n <= 0:
        return
    l = math.sqrt((1 - pan) / 2) * 1.414
    r = math.sqrt((1 + pan) / 2) * 1.414
    buf[i:i + n, 0] += sig[:n] * gain * l
    buf[i:i + n, 1] += sig[:n] * gain * r


def reverb(buf, wet=0.28, decay=2.2, seed=3):
    from scipy.signal import fftconvolve
    n = int(decay * SR)
    rng = np.random.default_rng(seed)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / (n / 4.5))
    ir = lowpass(ir, 5200)
    ir /= np.max(np.abs(ir)) + 1e-9
    out = np.zeros_like(buf)
    for c in range(2):
        w = fftconvolve(buf[:, c], ir)[:len(buf)]
        out[:, c] = buf[:, c] * (1 - wet) + w * wet * .55
    return out


# ---------------------------------------------------------------- 乐器
NOTE = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6,
        'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}


def hz(semi, base=110.0):
    return base * (2 ** (semi / 12.0))


def inst_taiko(pitch=0, amp=1.0, dur=1.2):
    f0 = hz(-24 + pitch, 82)
    t = _t(dur)
    body = np.sin(2 * math.pi * f0 * t * (1 + .35 * np.exp(-t * 18)))
    body += .35 * np.sin(2 * math.pi * f0 * 1.6 * t) * np.exp(-t * 12)
    skin = lowpass(noise(dur, 11), 1400) * np.exp(-t * 22) * .5
    return (body * np.exp(-t * 3.4) + skin) * amp


def inst_kick(amp=1.0, dur=.65):
    t = _t(dur)
    f = 52 * (1 + 2.2 * np.exp(-t * 26))
    body = np.sin(2 * math.pi * np.cumsum(f) / SR)
    click = highpass(noise(dur, 5), 1800) * np.exp(-t * 90) * .35
    return (body * np.exp(-t * 7.5) + click) * amp


def inst_snare(amp=1.0, dur=.35):
    t = _t(dur)
    n = bandpass(noise(dur, 7), 900, 5200) * np.exp(-t * 20)
    tone = np.sin(2 * math.pi * 190 * t) * np.exp(-t * 28) * .3
    return (n + tone) * amp


def inst_hat(amp=1.0, dur=.09):
    t = _t(dur)
    return highpass(noise(dur, 9), 6500) * np.exp(-t * 55) * amp


def inst_metal(amp=1.0, dur=1.6):
    t = _t(dur)
    s = np.zeros_like(t)
    for i, f in enumerate([420, 631, 1074, 1580, 2310]):
        s += np.sin(2 * math.pi * f * t + i) * np.exp(-t * (5 + i * 1.6)) / (i + 1.6)
    return (s * .5 + highpass(noise(dur, 13), 3800) * np.exp(-t * 30) * .2) * amp


def inst_pad(freqs, dur, amp=1.0, cut=1800, att=.7):
    n = int(dur * SR)
    out = np.zeros(n)
    for i, f in enumerate(freqs):
        for d in (-.004, 0, .005):
            out += osc_saw(f * (1 + d), dur, harm=7)[:n] * (.5 if d == 0 else .3)
    out = lowpass(out, cut) * env_adsr(n, att, .3, .85, .5)
    return out * amp / max(1, len(freqs))


def inst_strings(freqs, dur, amp=1.0, cut=2600):
    n = int(dur * SR)
    out = np.zeros(n)
    for f in freqs:
        v = osc_saw(f, dur, detune=.003, harm=10)[:n]
        v += osc_saw(f, dur, detune=-.0025, harm=10)[:n] * .8
        vib = 1 + .004 * np.sin(2 * math.pi * 5.2 * _t(dur))[:n]
        out += v * vib
    out = lowpass(out, cut) * env_adsr(n, .28, .2, .9, .55)
    return out * amp / max(1, len(freqs))


def inst_brass(freqs, dur, amp=1.0):
    n = int(dur * SR)
    out = np.zeros(n)
    for f in freqs:
        out += osc_saw(f, dur, harm=12)[:n]
    out = lowpass(out, 3200)
    e = env_adsr(n, .05, .12, .75, .3)
    return out * e * amp / max(1, len(freqs))


def inst_choir(freqs, dur, amp=1.0):
    n = int(dur * SR)
    out = np.zeros(n)
    for f in freqs:
        for h in (1, 2, 3, 4):
            out += np.sin(2 * math.pi * f * h * _t(dur)[:n]) / (h ** 1.4) * (.7 + .3 * np.sin(2 * math.pi * (.3 + h * .11) * _t(dur)[:n]))
    e = env_adsr(n, .9, .4, .8, 1.0)
    return lowpass(out, 2400) * e * amp / max(1, len(freqs))


def inst_pluck(f, dur=.5, amp=1.0):
    n = int(dur * SR)
    t = _t(dur)[:n]
    s = osc_saw(f, dur, harm=8)[:n] + .5 * osc_sine(f * 2, dur)[:n]
    return lowpass(s, 3000) * np.exp(-t * 7.5) * amp


def inst_piano(f, dur=1.6, amp=1.0):
    t = _t(dur)
    s = (osc_fm(f, dur, 1.0, 1.6, 4.2) + .4 * np.sin(2 * math.pi * f * 2 * t) * np.exp(-t * 3))
    return s * np.exp(-t * 2.1) * amp


def inst_bell(f, dur=2.4, amp=1.0):
    t = _t(dur)
    s = osc_fm(f, dur, 3.01, 2.4, 2.6) * .8 + np.sin(2 * math.pi * f * 2 * t) * .2
    return s * np.exp(-t * 1.9) * amp


def inst_riser(dur=2.0, amp=1.0):
    # 上滑：分段换截止频率的噪声 + 升调正弦，比时变滤波器省事也够用
    t = _t(dur); n = len(t)
    raw = noise(dur, 21)
    segs = 8
    out = np.zeros(n)
    for k in range(segs):
        i0, i1 = int(n * k / segs), int(n * (k + 1) / segs)
        if i1 <= i0:
            continue
        c = 400 + 6000 * (k / segs) ** 1.5
        out[i0:i1] = lowpass(raw[i0:i1], c)
    sw = np.sin(2 * math.pi * np.cumsum(120 * (1 + 6 * (t / dur) ** 2)) / SR) * .3
    e = np.linspace(0, 1, n) ** 1.8
    return (out * .6 + sw) * e * amp


# ---------------------------------------------------------------- 音效
def sfx(name, spec_):
    if name == 'impact':
        d = 1.8
        t = _t(d)
        s = inst_taiko(-6, 1.0, d)
        s = s + highpass(noise(d, 31), 900) * np.exp(-t * 26) * .45 + np.sin(2 * math.pi * 42 * t) * np.exp(-t * 6) * .5
        return s * .9
    if name == 'whoosh':
        d = 1.1
        t = _t(d)
        n = bandpass(noise(d, 41), 300, 4200)
        e = np.exp(-((t - .45) ** 2) / .012) * .9 + np.exp(-((t - .62) ** 2) / .05) * .25
        return n * e * .55
    if name == 'tick':
        d = .12
        t = _t(d)
        return (highpass(noise(d, 51), 3000) * np.exp(-t * 90) * .5 + np.sin(2 * math.pi * 1600 * t) * np.exp(-t * 60) * .3)
    if name == 'drum':
        return inst_taiko(-2, .9, 1.0)
    if name == 'bell':
        return inst_bell(hz(4, 261.6), 2.6, .5)
    if name == 'stamp':
        t = _t(.9)
        return (lowpass(noise(.9, 61), 900) * np.exp(-t * 24) * .7 + np.sin(2 * math.pi * 90 * t) * np.exp(-t * 16) * .4)
    if name == 'paper':
        d = .55
        t = _t(d)
        return bandpass(noise(d, 71), 1800, 9000) * np.exp(-t * 9) * .35
    if name == 'rise':
        return inst_riser(2.2, .6)
    return np.zeros(int(.3 * SR))


# ---------------------------------------------------------------- 编曲
SCALE = {'minor': [0, 2, 3, 5, 7, 8, 10], 'major': [0, 2, 4, 5, 7, 9, 11],
         'dorian': [0, 2, 3, 5, 7, 9, 10], 'phrygian': [0, 1, 3, 5, 7, 8, 10],
         'mixolydian': [0, 2, 4, 5, 7, 9, 10]}
# 每小节一个和弦：级数（1-based）→ 半音
PROG = {
    'war':   [[1, 6, 3, 7], [1, 6, 3, 7]],
    'elegy': [[1, 6, 4, 5], [1, 6, 3, 7]],
    'walk':  [[1, 4, 6, 5], [1, 5, 6, 4]],
    'cold':  [[1, 2, 1, 7], [1, 2, 1, 7]],
    'soft':  [[1, 5, 6, 4], [1, 4, 5, 1]],
    'dry':   [[1, 7, 6, 7], [1, 2, 1, 7]],
}
TONE_CFG = {
    '燃':      dict(bpm=112, prog='war', layers=['drone', 'taiko', 'strings', 'brass', 'arp'], drums='war', cut=2600, wet=.22),
    '悲壮':    dict(bpm=72, prog='elegy', layers=['drone', 'strings', 'choir', 'timpani'], drums='slow', cut=1900, wet=.36),
    '平铺直叙': dict(bpm=96, prog='walk', layers=['pulse', 'pluck', 'pad'], drums='tick', cut=2400, wet=.18),
    '冷峻':    dict(bpm=84, prog='cold', layers=['drone', 'pulse', 'metal'], drums='industrial', cut=1700, wet=.3),
    '温柔':    dict(bpm=64, prog='soft', layers=['pad', 'piano', 'bell'], drums='none', cut=2100, wet=.4),
    '讥诮':    dict(bpm=104, prog='dry', layers=['pluck', 'bass', 'metal'], drums='snap', cut=2500, wet=.2),
}


def chord_freqs(deg, root=110.0, scale=None, third=True):
    """级数 → 三音/四音和弦频率"""
    sc = scale or SCALE['minor']
    out = []
    idx = (deg - 1)
    for k in (0, 2, 4, 6):
        if not third and k >= 4:
            break
        semi = sc[(idx + k) % 7] + 12 * ((idx + k) // 7)
        out.append(root * 2 ** (semi / 12))
    return out


def energy_at(pts, t):
    if not pts:
        return .6
    prev = pts[0]
    for p in pts:
        if p[0] >= t:
            if p is pts[0]:
                return p[1]
            span = max(1e-3, p[0] - prev[0])
            return prev[1] + (p[1] - prev[1]) * (t - prev[0]) / span
        prev = p
    return prev[1]


def make_music(spec):
    a = spec.get('audio') or {}
    tone = spec.get('tone', '平铺直叙')
    cfg = dict(TONE_CFG.get(tone, TONE_CFG['平铺直叙']))
    bpm = float(a.get('bpm') or cfg['bpm'])
    key = int(a.get('key') or 0)
    dur = float(spec['dur'])
    energy = a.get('energy') or [[0, .45], [dur * .3, .7], [dur * .75, .9], [dur, .35]]
    beat = 60.0 / bpm
    bar = beat * 4
    nbars = int(math.ceil(dur / bar)) + 1
    buf = np.zeros((int((dur + 1.5) * SR), 2), dtype=np.float64)
    prog = PROG[cfg['prog']][0]
    root = 110.0 * 2 ** (key / 12)

    for b in range(nbars):
        t0 = b * bar
        if t0 > dur:
            break
        e = energy_at(energy, t0) * .6 + energy_at(energy, t0 + bar) * .4
        deg = prog[b % len(prog)]
        ch = chord_freqs(deg, root)
        cut = cfg['cut'] * (.45 + .85 * e)
        loud = .35 + .65 * e
        hi = e > .68
        mid = e > .42

        # drone：整片底
        if 'drone' in cfg['layers'] and e > .15:
            d = min(bar * 1.05, dur - t0 + .6)
            sig = inst_pad([ch[0] / 2, ch[0] / 2 * 1.5], d, .16 * loud, cut=cut * .7, att=.7)
            add(buf, sig, t0, .8, 0)

        # strings：和声铺底，每两小节换一次弓
        if 'strings' in cfg['layers'] and b % 2 == 0 and mid:
            d = min(bar * 2 * .98, dur - t0 + .5)
            sig = inst_strings(ch, d, .17 * loud, cut=cut)
            add(buf, sig, t0, 1.0, -.12)

        # brass：小节头的重音
        if 'brass' in cfg['layers'] and hi and b % 2 == 1:
            sig = inst_brass(ch[:3], min(bar * .5, 1.6), .13 * loud)
            add(buf, sig, t0, 1.0, .16)

        # choir
        if 'choir' in cfg['layers'] and mid:
            sig = inst_choir(ch[:3], min(bar * 1.5, dur - t0 + .4), .13 * loud)
            add(buf, sig, t0, 1.0, 0)

        # pad
        if 'pad' in cfg['layers']:
            sig = inst_pad(ch, min(bar * 1.02, dur - t0 + .4), .16 * loud, cut=cut, att=.55)
            add(buf, sig, t0, 1.0, .1)

        # piano
        if 'piano' in cfg['layers'] and mid:
            for i, f in enumerate(ch[:4]):
                add(buf, inst_piano(f, 1.8, .11 * loud), t0 + i * beat * .25, 1.0, -.2 + .13 * i)

        # bass：根音
        if ('bass' in cfg['layers'] or cfg['drums'] in ('war', 'slow')) and mid:
            f = ch[0] / 2
            for k in range(2):
                add(buf, inst_pad([f], beat * .86, .15 * loud, cut=380, att=.02), t0 + k * beat * 2)

        # 拨弦 / 琶音
        if ('pluck' in cfg['layers'] or 'arp' in cfg['layers']) and mid:
            steps = 8 if e > .6 else 4
            seq = [ch[0], ch[2], ch[1], ch[2], ch[3] if len(ch) > 3 else ch[1], ch[2], ch[0], ch[1]]
            for k in range(steps):
                f = seq[k % len(seq)] * (2 if (k % 4 == 2 and e > .7) else 1)
                g = .085 * loud * (1.15 if k % 4 == 0 else .75)
                add(buf, inst_pluck(f, .55, g), t0 + k * bar / steps, 1.0, -.35 + .9 * (k / max(1, steps - 1)))

        # 脉冲
        if 'pulse' in cfg['layers'] and mid:
            for k in range(8):
                add(buf, inst_pluck(ch[0] * 2, .28, .07 * loud), t0 + k * beat / 2, 1.0, -.3 + .6 * (k % 2))

        # 铃（温柔/尾段）
        if 'bell' in cfg['layers'] and b % 4 == 2 and mid:
            add(buf, inst_bell(ch[2] * 2, 2.6, .10 * loud), t0, 1.0, .25)

        # 金属
        if 'metal' in cfg['layers'] and b % 2 == 1 and mid:
            add(buf, inst_metal(.22 * loud, 1.4), t0 + beat * 2, 1.0, .3)

        # ---- 鼓 ----
        dr = cfg['drums'] if mid else 'none'
        if dr == 'war':
            for k in (0, 2):
                add(buf, inst_kick(.7 * loud), t0 + k * beat, 1.0)
            for k in (0, 1.5, 2, 3.5):
                add(buf, inst_taiko(0, .55 * loud), t0 + k * beat, 1.0, -.08)
            if e > .6:
                add(buf, inst_snare(.35 * loud), t0 + beat * 2, 1.0, .1)
                for k in range(8):
                    add(buf, inst_hat(.14 * loud), t0 + k * beat / 2, 1.0, .3)
            if b % 4 == 3:
                for k in range(4):
                    add(buf, inst_taiko(-3 + k, .3 * loud), t0 + beat * (3 + k * .25), 1.0, .12)
        elif dr == 'slow':
            add(buf, inst_kick(.62 * loud), t0, 1.0)
            add(buf, inst_taiko(-4, .5 * loud, 1.8), t0 + beat * 2, 1.0, 0)
            if e > .5:
                add(buf, inst_metal(.12 * loud, 2.0), t0 + beat * 2.5, 1.0, .25)
        elif dr == 'tick':
            for k in range(4):
                add(buf, inst_hat(.12 * loud), t0 + k * beat, 1.0, .2)
            if b % 2 == 0:
                add(buf, inst_kick(.45 * loud), t0, 1.0)
        elif dr == 'industrial':
            add(buf, inst_metal(.18 * loud, 1.6), t0 + beat * (1 if b % 2 else 0), 1.0, .28)
            add(buf, inst_kick(.5 * loud), t0 + beat * 2, 1.0)
            if b % 4 == 3:
                add(buf, inst_snare(.3 * loud), t0 + beat * 3, 1.0, -.1)
        elif dr == 'snap':
            for k in (1, 3):
                add(buf, inst_snare(.22 * loud), t0 + k * beat, 1.0, .15)
            add(buf, inst_kick(.4 * loud), t0 + beat * 0, 1.0)

        # 每 8 小节一次上滑
        if b % 8 == 7 and hi:
            add(buf, inst_riser(bar * .9, .18 * loud), t0 + bar * .1, 1.0, 0)

    # 结尾淡出，开头淡入
    n = len(buf)
    fade_in = int(min(1.2, dur * .05) * SR)
    buf[:fade_in] *= np.linspace(0, 1, fade_in)[:, None] ** .8
    t = np.arange(n) / SR
    tail = np.clip((dur + 1.0 - t) / 1.6, 0, 1)[:, None]
    buf *= np.clip(tail, 0, 1) ** 1.5
    # 裁到 dur
    buf = buf[:int((dur + .6) * SR)]
    buf = reverb(buf, wet=cfg['wet'])
    pk = np.max(np.abs(buf)) + 1e-9
    buf = buf / pk * .55
    return buf


def make_sfx(spec, dur):
    a = spec.get('audio') or {}
    cues = a.get('cues') or []
    buf = np.zeros((int((dur + 1.5) * SR), 2), dtype=np.float64)
    for c in cues:
        sig = sfx(c.get('name', 'tick'), c)
        g = c.get('gain', 1.0)
        add(buf, sig, float(c['t']), g, c.get('pan', 0))
    return buf[:int((dur + .6) * SR)]


def read_wav(path):
    with wave.open(str(path), 'rb') as w:
        n = w.getnframes(); ch = w.getnchannels(); sr = w.getframerate()
        data = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float64) / 32768
    if ch == 2:
        data = data.reshape(-1, 2)
    else:
        data = np.stack([data, data], 1)
    if sr != SR:
        # 简单线性重采样
        idx = np.linspace(0, len(data) - 1, int(len(data) * SR / sr))
        data = np.stack([np.interp(idx, np.arange(len(data)), data[:, c]) for c in range(2)], 1)
    return data


def load_audio(path, dur):
    p = Path(path)
    if not p.exists():
        return None
    if p.suffix.lower() == '.wav':
        d = read_wav(p)
    else:
        tmp = p.with_suffix('.tmp48.wav')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(p), '-ac', '2', '-ar', str(SR), '-f', 'wav', str(tmp)], check=True)
        d = read_wav(tmp); tmp.unlink(missing_ok=True)
    n = int(dur * SR)
    if len(d) < n:
        d = np.vstack([d, np.zeros((n - len(d), 2))])
    return d[:n]


def duck(music, voice):
    """人声在说话时把配乐压下去（-7dB），带 120ms 起落"""
    if voice is None:
        return music
    env = np.abs(voice).mean(1)
    k = int(.12 * SR)
    kernel = np.ones(k) / k
    env = np.convolve(env, kernel, mode='same')
    thr = np.percentile(env[env > 0], 55) if np.any(env > 0) else 0
    g = 1.0 - .58 * np.clip((env - thr * .8) / (thr + 1e-9), 0, 1)
    g = np.convolve(g, np.ones(k * 2) / (k * 2), mode='same')
    return music * g[:, None]


def write_wav(path, data, peak=.82):
    m = np.max(np.abs(data)) + 1e-9
    if m > peak:
        data = data * (peak / m)
    pcm = np.clip(data * 32767, -32768, 32767).astype(np.int16)
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def loudness(path):
    r = subprocess.run(['ffmpeg', '-v', 'info', '-i', str(path), '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                       capture_output=True, text=True)
    txt = r.stderr
    import re
    I = re.findall(r'I:\s*(-?[\d.]+)\s*LUFS', txt)
    TP = re.findall(r'Peak:\s*(-?[\d.]+)\s*dBFS', txt)
    return (float(I[-1]) if I else None), (float(TP[-1]) if TP else None)


def main():
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    proj = Path(args[0]).resolve()
    spec = json.load(open(proj / 'spec.json', encoding='utf-8'))
    (proj / 'audio').mkdir(exist_ok=True)
    dur = float(spec['dur'])
    a = spec.get('audio') or {}

    if '--listen-bgm' in args:
        buf = make_music(spec)
        out = proj / 'audio' / f"preview_{spec.get('tone','tone')}.wav"
        write_wav(out, buf[:int(12 * SR)])
        print('试听:', out); return

    music = None
    if a.get('bgm'):
        music = load_audio(a['bgm'], dur + .6)
        if music is not None:
            print('配乐：用户提供', a['bgm'])
    if music is None:
        music = make_music(spec)
        print('配乐：程序生成', f"{len(music)/SR:.1f}s")

    voice = None
    if a.get('voice'):
        voice = load_audio(a['voice'], dur + .6)
        print('人声：', a['voice'])

    music = duck(music, voice)
    sfxbuf = make_sfx(spec, dur)
    n = min(len(music), len(sfxbuf))
    if len(sfxbuf) < n:
        sfxbuf = np.vstack([sfxbuf, np.zeros((n - len(sfxbuf), 2))])
    if voice is not None and len(voice) < n:
        voice = np.vstack([voice, np.zeros((n - len(voice), 2))])

    music_g = float(a.get('musicGain', .55 if voice is not None else .8))
    sfx_g = float(a.get('sfxGain', .85))
    voice_g = float(a.get('voiceGain', 1.0))
    mix = music[:n] * music_g + sfxbuf[:n] * sfx_g + (voice[:n] * voice_g if voice is not None else 0)

    # 只在真的会爆的时候才压
    pk = np.max(np.abs(mix)) + 1e-9
    if pk > .92:
        mix = np.tanh(mix / pk * 1.2) * .92
    else:
        mix = mix / pk * .9
    write_wav(proj / 'audio/music.wav', music)
    write_wav(proj / 'audio/sfx.wav', sfxbuf)
    write_wav(proj / 'audio/mix.wav', mix)

    # 统一响度到 -14 LUFS，再限峰到 -1 dBFS（都在 numpy 里做，避免二次编码）
    for _ in range(2):
        I, TP = loudness(proj / 'audio/mix.wav')
        if I is None:
            break
        gain = 10 ** ((-14.0 - I) / 20.0)
        mix = read_wav(proj / 'audio/mix.wav') * gain
        mix = np.tanh(mix * .95) / np.tanh(.95)
        pk = np.max(np.abs(mix)) + 1e-9
        if pk > .78:
            mix = mix / pk * .78
        write_wav(proj / 'audio/mix.wav', mix)
    I, TP = loudness(proj / 'audio/mix.wav')
    print(f"响度: {I:.1f} LUFS / 峰值 {TP:.1f} dBFS" if I is not None else "响度: 未测到")
    print('混音:', proj / 'audio/mix.wav')

    if '--mux' in args:
        raw = proj / 'renders/raw.mp4'
        if not raw.exists():
            sys.exit('还没有 renders/raw.mp4，先渲片')
        (proj / 'out').mkdir(exist_ok=True)
        final = proj / 'out/final.mp4'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(raw), '-i', str(proj / 'audio/mix.wav'),
                        '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest',
                        '-movflags', '+faststart', str(final)], check=True)
        print('成片:', final)


if __name__ == '__main__':
    main()
