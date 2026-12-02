# -*- coding: utf-8 -*-
"""style_sheet.py — 生成六张风格卡：同一段内容在六套风格下的样子，给用户挑风格用。

  python scripts/style_sheet.py            写到 assets/style_<id>.jpg（3 帧拼一张）
  python scripts/style_sheet.py --one iron 只出一套

每张卡是一行三帧：片名卡 / 数字 / 引文——正好是这类片子的三种基本镜头。
"""
import json, subprocess, sys, tempfile, shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENGINE = ROOT / 'engine'
STYLES = [('iron', '铁血', '军史史诗'), ('diagram', '图解', '硬核拆解'), ('lyric', '夜曲', '诗意思辨'),
          ('paper', '旧纸', '古典叙事'), ('stele', '碑刻', '人物志'), ('neo', '霓虹', '现代动效')]

SPEC = {
    "meta": {"title": "风格卡", "topic": "", "series": ""},
    "aspect": "9:16", "fps": 30, "dur": 12,
    "style": "iron", "tone": "悲壮",
    "hud": {"series": "STYLE SAMPLE", "right": "01 / 06"},
    "scenes": [
        {"t": 0, "d": 4, "type": "title", "kicker": "公元前 119 年 · 漠北", "title": "倾国之马",
         "sub": "十四万匹，推上草原", "size": 150, "cy": 720,
         "cam": {"from": {"s": 1.05}, "to": {"s": 1.0}}},
        {"t": 4, "d": 4, "type": "stat", "label": "元狩四年 · 两路出塞", "value": "14", "unit": "万匹",
         "from": "00", "note": "官马私马，尽数征发", "bar": 1.0, "cy": 700},
        {"t": 8, "d": 4, "type": "quote", "text": "匈奴远遁，而幕南无王庭。", "by": "司马迁",
         "src": "《史记 · 匈奴列传》", "mark": True, "cy": 800}
    ],
    "subs": [{"t": 0.6, "d": 2.4, "text": "十四万匹{!马}，全数北调"}],
    "audio": {"enabled": False},
    "cover": {"title": "倾国之马", "series": "STYLE"}
}


def main():
    only = sys.argv[sys.argv.index('--one') + 1] if '--one' in args() else None
    tmp = Path(tempfile.mkdtemp(prefix='vv_style_'))
    shutil.copy(ENGINE / 'index.html', tmp / 'index.html')
    (tmp / 'film.js').write_text("VV.load('spec.json');\n", encoding='utf-8')
    out_dir = ROOT / 'assets'; out_dir.mkdir(exist_ok=True)
    from PIL import Image, ImageDraw, ImageFont
    try:
        for sid, name, desc in STYLES:
            if only and sid != only:
                continue
            spec = json.loads(json.dumps(SPEC))
            spec['style'] = sid
            spec['tone'] = '悲壮' if sid in ('paper', 'lyric', 'stele') else '燃'
            (tmp / 'spec.json').write_text(json.dumps(spec, ensure_ascii=False), encoding='utf-8')
            subprocess.run([sys.executable, str(ENGINE / 'render.py'), str(tmp), '--stills', '1.8', '6.4', '10.6',
                            '--size', '640'], check=True, capture_output=True)
            frames = [tmp / 'review' / f's_{t:07.2f}.png' for t in (1.8, 6.4, 10.6)]
            ims = [Image.open(f).convert('RGB') for f in frames]
            pad, lab, h = 16, 86, ims[0].height
            W = sum(i.width for i in ims) + pad * 4
            card = Image.new('RGB', (W, h + lab + pad * 2), (14, 14, 16))
            xx = pad
            for im in ims:
                card.paste(im, (xx, lab + pad)); xx += im.width + pad
            d = ImageDraw.Draw(card)
            try:
                f1 = ImageFont.truetype(str(ENGINE / 'fonts/NotoSansSC-VF.ttf'), 44)
                f2 = ImageFont.truetype(str(ENGINE / 'fonts/NotoSansSC-VF.ttf'), 22)
                f3 = ImageFont.truetype(str(ENGINE / 'fonts/JetBrainsMono.ttf'), 20)
            except Exception:
                f1 = f2 = f3 = ImageFont.load_default()
            d.text((pad, 18), f'{name}', font=f1, fill=(240, 235, 226))
            d.text((pad + 130, 34), f'{desc}   ·   {sid}', font=f2, fill=(150, 145, 136))
            d.text((W - pad - 120, 34), 'VIBE VIDEO', font=f3, fill=(120, 115, 108))
            out = out_dir / f'style_{sid}.jpg'
            card.save(out, quality=92)
            print('风格卡:', out, card.size)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def args():
    return sys.argv[1:]


if __name__ == '__main__':
    main()
