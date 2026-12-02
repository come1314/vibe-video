# -*- coding: utf-8 -*-
"""new_project.py — 建一个空工程：index.html + film.js + spec.json 骨架。

  python new_project.py <目录> --style iron --tone 燃 --title "倾国之马" --dur 45
  python new_project.py <目录> --style paper --tone 悲壮 --aspect 16:9

建完就去做第 3 步（写 spec.json 的 scenes/subs），别急着渲。
"""
import json, shutil, sys
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent / 'engine'
STYLES = ['iron', 'diagram', 'lyric', 'paper', 'stele', 'neo']
TONES = ['燃', '悲壮', '平铺直叙', '冷峻', '温柔', '讥诮']
ASPECTS = ['9:16', '16:9', '1:1', '3:4']

SKELETON = {
    "meta": {"title": "", "topic": "", "series": ""},
    "aspect": "9:16", "fps": 30, "dur": 12,
    "style": "iron", "tone": "燃",
    "hud": {"series": "", "right": "01 / 12", "source": {"text": "", "t": 0.6}},
    "facts": [],
    "scenes": [
        {"t": 0, "d": 4.5, "type": "impact", "kicker": "一行小字 · 年代或出处",
         "text": "标题", "sub": "一句副题，把话说明白",
         "cam": {"from": {"s": 1.14}, "to": {"s": 1.0}, "ease": "outExpo"}, "shake": 1, "flash": 0.3},
        {"t": 4.5, "d": 4.5, "type": "stat", "label": "这里写这一屏的标签",
         "value": "0", "unit": "", "from": "0", "note": "数字下面那句说明，最多两行",
         "bar": 0.6, "cam": {"from": {"s": 1.0}, "to": {"s": 1.06}}},
        {"t": 9.0, "d": 3.0, "type": "ending", "text": "一句收尾",
         "sub": "回到开头那句话", "series": ""}
    ],
    "subs": [
        {"t": 0.8, "d": 2.4, "text": "第一句字幕，一件事一句话"},
        {"t": 3.6, "d": 1.8, "text": "关键词用{!红色}，次要用{金色}"},
        {"t": 5.6, "d": 2.2, "text": "数字出来的时候，给它一句解释"},
        {"t": 9.4, "d": 2.0, "text": "最后一句收住，别拖"}
    ],
    "audio": {"enabled": True, "bpm": 108, "key": 0,
              "energy": [[0, 0.4], [3, 0.7], [9, 0.9], [12, 0.3]],
              "cues": [{"t": 0.05, "name": "impact"}, {"t": 4.5, "name": "whoosh"}, {"t": 9.0, "name": "bell"}]},
    "voice": {"on": False, "voice": "zh-CN-YunjianNeural", "rate": "+4%", "text": ""},
    "cover": {"title": "标题|副题说清楚", "kicker": "年代或一句话", "sub": "封面上那句补充信息",
              "tags": ["信息点一", "信息点二"], "series": "", "no": "01", "big": "", "seal": ""},
}


def main():
    a = sys.argv[1:]
    if not a:
        sys.exit(__doc__)
    proj = Path(a[0]).resolve()

    def opt(k, d=None):
        return a[a.index(k) + 1] if k in a else d

    style = opt('--style', 'iron')
    if style not in STYLES:
        sys.exit(f'style 只能是 {STYLES}')
    tone = opt('--tone', '燃')
    if tone not in TONES:
        sys.exit(f'tone 只能是 {TONES}')
    aspect = opt('--aspect', '9:16')
    if aspect not in ASPECTS:
        sys.exit(f'aspect 只能是 {ASPECTS}')

    proj.mkdir(parents=True, exist_ok=True)
    for d in ('renders', 'review', 'audio', 'covers', 'out', 'deliver'):
        (proj / d).mkdir(exist_ok=True)
    shutil.copy(ENGINE / 'index.html', proj / 'index.html')
    (proj / 'film.js').write_text(
        "/* 内容全在 spec.json；特殊镜头在下面挂 window.CUSTOM.<name>，spec 里写 \"draw\": \"<name>\" */\nVV.load('spec.json');\n",
        encoding='utf-8')

    spec = json.loads(json.dumps(SKELETON))
    spec['style'] = style
    spec['tone'] = tone
    spec['aspect'] = aspect
    want = float(opt('--dur', 12))
    spec['dur'] = want
    k = want / SKELETON['dur']
    if abs(k - 1) > .01:   # 时长变了，镜头和字幕按比例拉长，骨架照样首尾相接
        for sc in spec['scenes']:
            sc['t'] = round(sc['t'] * k, 2); sc['d'] = round(sc['d'] * k, 2)
        subs = spec['subs']
        for sb in subs:
            sb['t'] = round(sb['t'] * k, 2)     # 只挪位置，不拉长：字幕时长由字数决定
        for i, sb in enumerate(subs):
            nxt = subs[i + 1]['t'] - .15 if i + 1 < len(subs) else want - sb['t'] - .4
            sb['d'] = round(max(1.2, min(sb['d'], nxt)), 2)
        spec['audio']['energy'] = [[round(t * k, 2), v] for t, v in spec['audio']['energy']]
        spec['audio']['cues'] = [dict(c, t=round(c['t'] * k, 2)) for c in spec['audio']['cues']]
    t = opt('--title', '')
    if t:
        spec['meta']['title'] = t
        spec['scenes'][0]['text'] = t
        spec['cover']['title'] = t + '|'
    if '--bpm' in a:
        spec['audio']['bpm'] = int(opt('--bpm'))
    (proj / 'spec.json').write_text(json.dumps(spec, ensure_ascii=False, indent=2), encoding='utf-8')

    print(f'工程: {proj}')
    print(f'  {style} · {tone} · {aspect} · {spec["dur"]}s')
    print('接下来:')
    print('  1) 改 spec.json 的 meta / facts / scenes / subs（先写事实表，再写镜头）')
    print(f'  2) python engine/render.py "{proj}" --stills 2 6 10   看静帧')
    print(f'  3) python engine/audio.py "{proj}"                     出配乐')
    print(f'  4) python engine/covers.py "{proj}"                    出封面')


if __name__ == '__main__':
    main()
