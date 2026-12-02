# -*- coding: utf-8 -*-
"""voice.py — 可选配音：edge-tts 合成 + 逐句时间轴 + 自动排字幕。

  python voice.py --list                          看可选音色
  python voice.py <工程> --voice zh-CN-YunjianNeural --rate +6%    合成 → audio/voice.wav + audio/voice_timing.json
  python voice.py <工程> --voice ... --apply      合成完成后按真实停顿重排 spec.json 的 subs 和音频时长
  python voice.py <工程> --say "试一句"            试听一句（存 audio/audition.mp3）

spec.json 的 voice 段：
  { "on": true, "voice": "zh-CN-YunjianNeural", "rate": "+6%", "pitch": "-2Hz",
    "text": "第一句。第二句。……", "gap": 0.28, "lead": 0.35 }
text 里用 "。" "！" "？" "；" 或换行断句，一句一条字幕。
"""
import asyncio, json, re, subprocess, sys, wave
from pathlib import Path

import numpy as np

SR = 48000
VOICES = [
    ('zh-CN-YunjianNeural', '男 · 沉稳有劲', '燃、军史、人物志'),
    ('zh-CN-YunyangNeural', '男 · 新闻播报', '平铺直叙、说明'),
    ('zh-CN-YunxiNeural', '男 · 年轻清亮', '轻快、科技、科普'),
    ('zh-CN-YunzeNeural', '男 · 中年厚重', '悲壮、纪录片'),
    ('zh-CN-YunxiaNeural', '男 · 少年', '故事、少年感'),
    ('zh-CN-XiaoxiaoNeural', '女 · 温柔', '温柔、抒情'),
    ('zh-CN-XiaoyiNeural', '女 · 明亮', '活泼、口播'),
    ('zh-CN-XiaochenNeural', '女 · 娓娓', '夜曲、哲思'),
]


def split_sentences(text):
    parts = re.split(r'[。！？；\n]+', text)
    return [p.strip(' ，、,.') for p in parts if p and p.strip(' ，、,.')]


async def tts_one(text, voice, rate, pitch, out_mp3):
    import edge_tts
    kw = dict(voice=voice, rate=rate or '+0%', pitch=pitch or '+0Hz')
    comm = edge_tts.Communicate(text, **kw)
    words = []
    with open(out_mp3, 'wb') as f:
        async for chunk in comm.stream():
            if chunk['type'] == 'audio':
                f.write(chunk['data'])
            elif chunk['type'] == 'WordBoundary':
                words.append({'t': chunk['offset'] / 1e7, 'd': chunk['duration'] / 1e7, 'w': chunk['text']})
    return words


def mp3_to_wav(mp3, wav):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(mp3), '-ac', '1', '-ar', str(SR), '-f', 'wav', str(wav)], check=True)


def read_mono(path):
    with wave.open(str(path), 'rb') as w:
        n = w.getnframes()
        d = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float64) / 32768
    return d


def trim(d, thr=0.006):
    idx = np.where(np.abs(d) > thr)[0]
    if len(idx) == 0:
        return d
    a = max(0, idx[0] - int(.03 * SR)); b = min(len(d), idx[-1] + int(.06 * SR))
    return d[a:b]


def main():
    args = sys.argv[1:]
    if not args or '--list' in args:
        print('音色：')
        for v, d, u in VOICES:
            print(f'  {v:28s} {d:8s} {u}')
        return
    proj = Path(args[0]).resolve()
    spec = json.load(open(proj / 'spec.json', encoding='utf-8'))
    vc = spec.get('voice') or {}

    def opt(name, default=None):
        return args[args.index(name) + 1] if name in args else default

    if '--say' in args:
        text = opt('--say')
        mp3 = proj / 'audio' / 'audition.mp3'
        (proj / 'audio').mkdir(exist_ok=True)
        asyncio.run(tts_one(text, opt('--voice', vc.get('voice', 'zh-CN-YunjianNeural')), opt('--rate', vc.get('rate', '+0%')), opt('--pitch', vc.get('pitch', '+0Hz')), mp3))
        print('试听:', mp3); return

    voices = opt('--voice', vc.get('voice', 'zh-CN-YunjianNeural'))
    rate = opt('--rate', vc.get('rate', '+0%'))
    pitch = opt('--pitch', vc.get('pitch', '+0Hz'))
    text = vc.get('text') or ''
    if not text:
        sys.exit('spec.json 里没有 voice.text；要配音就先写好口播稿')
    sents = split_sentences(text)
    (proj / 'audio').mkdir(exist_ok=True)
    tmp = proj / 'audio' / '_seg'
    tmp.mkdir(exist_ok=True)

    gap = float(vc.get('gap', .26))
    lead = float(vc.get('lead', .3))
    cursor = lead
    total = int((spec['dur'] + 1.5) * SR)
    buf = np.zeros(total)
    timing = []
    for i, s in enumerate(sents):
        mp3 = tmp / f'{i:03d}.mp3'
        wav = tmp / f'{i:03d}.wav'
        words = asyncio.run(tts_one(s, voices, rate, pitch, mp3))
        mp3_to_wav(mp3, wav)
        d = trim(read_mono(wav))
        dur = len(d) / SR
        i0 = int(cursor * SR)
        n = min(len(d), total - i0)
        buf[i0:i0 + n] += d[:n]
        timing.append({'i': i, 'text': s, 't': round(cursor, 3), 'd': round(dur, 3),
                       'words': [{'t': round(cursor + w['t'], 3), 'w': w['w']} for w in words]})
        cursor += dur + gap
        print(f'  [{i + 1}/{len(sents)}] {dur:5.2f}s  {s[:24]}')
        mp3.unlink(missing_ok=True)
    tmp.rmdir()

    # 归一
    pk = np.max(np.abs(buf)) + 1e-9
    buf = buf / pk * .82
    out = proj / 'audio/voice.wav'
    with wave.open(str(out), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(np.clip(buf * 32767, -32768, 32767).astype(np.int16).tobytes())
    json.dump({'total': round(cursor, 3), 'sentences': timing}, open(proj / 'audio/voice_timing.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print(f'人声: {out}  共 {cursor:.1f}s / {len(sents)} 句')

    a = spec.setdefault('audio', {})
    a['voice'] = 'audio/voice.wav'
    a['musicGain'] = a.get('musicGain', .42)
    a['voiceGain'] = a.get('voiceGain', 1.0)

    if '--apply' in args:
        # 用真实停顿重排字幕：一句一条，间隔留 0.12s
        subs = []
        for s in timing:
            subs.append({'t': round(max(0, s['t'] - .06), 2), 'd': round(s['d'] + (gap - .12), 2), 'text': s['text']})
        spec['subs'] = subs
        # 片子至少要比人声长 1.2 秒
        if timing[-1]['t'] + timing[-1]['d'] + 1.2 > spec['dur']:
            spec['dur'] = round(timing[-1]['t'] + timing[-1]['d'] + 1.2, 1)
            print(f'时长顺延到 {spec["dur"]}s（人声比片子长）')
        json.dump(spec, open(proj / 'spec.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
        print('已按人声重排 subs：', len(subs), '条')
    else:
        json.dump(spec, open(proj / 'spec.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)


if __name__ == '__main__':
    main()
