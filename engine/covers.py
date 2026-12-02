# -*- coding: utf-8 -*-
"""covers.py — 出封面：3:4（抖音主页）、16:9（横版）、9:16（首帧/竖版）。

  python covers.py <工程>                 三个尺寸都出 → covers/cover_3x4.jpg …，另拼一张 covers/all.jpg
  python covers.py <工程> --only 3x4      只出一个
  python covers.py <工程> --title "第一行|第二行"   临时覆盖标题（用 | 断行）

封面内容写在 spec.json 的 cover 段：
  { "title": "第一行|第二行", "kicker": "公元前 119 年", "sub": "…",
    "tags": ["十四万匹马", "幕南无王庭"], "series": "汉匈百年", "no": "04", "big": "119", "seal": "汗青" }
"""
import base64, json, subprocess, sys
from pathlib import Path

SIZES = {'3x4': (1080, 1440), '16x9': (1920, 1080), '9x16': (1080, 1920)}


def main():
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    proj = Path(args[0]).resolve()
    spec = json.load(open(proj / 'spec.json', encoding='utf-8'))
    if '--title' in args:
        spec.setdefault('cover', {})['title'] = args[args.index('--title') + 1]
    if not spec.get('cover'):
        sys.exit('spec.json 里没有 cover 段')
    only = args[args.index('--only') + 1] if '--only' in args else None
    (proj / 'covers').mkdir(exist_ok=True)

    import render as R
    from playwright.sync_api import sync_playwright

    data = base64.urlsafe_b64encode(json.dumps(spec, ensure_ascii=False).encode('utf-8')).decode('ascii').rstrip('=')
    srv, url = R.serve(proj)
    made = []
    try:
        with sync_playwright() as p:
            b = R.launch(p)
            for name, (W, H) in SIZES.items():
                if only and name != only:
                    continue
                pg = b.new_page(viewport={'width': W, 'height': H}, device_scale_factor=1)
                pg.goto(f"{url}engine/cover.html?w={W}&h={H}&d={data}")
                pg.wait_for_function("window.READY === true", timeout=120000)
                png = proj / f'covers/_c_{name}.png'
                pg.screenshot(path=str(png))
                jpg = proj / f'covers/cover_{name}.jpg'
                subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(png), '-q:v', '2', str(jpg)], check=True)
                png.unlink(missing_ok=True)
                made.append(jpg)
                print('封面:', jpg, f'{W}×{H}')
                pg.close()
            b.close()
    finally:
        srv.shutdown()

    if len(made) >= 2:
        from PIL import Image
        ims = [Image.open(p).convert('RGB') for p in made]
        h = 520
        thumbs = [im.resize((int(im.width * h / im.height), h), Image.LANCZOS) for im in ims]
        W = sum(t.width for t in thumbs) + 20 * (len(thumbs) + 1)
        out = Image.new('RGB', (W, h + 40), (16, 16, 18))
        xx = 20
        for t in thumbs:
            out.paste(t, (xx, 20)); xx += t.width + 20
        out.save(proj / 'covers/all.jpg', quality=92)
        print('总览:', proj / 'covers/all.jpg')


if __name__ == '__main__':
    main()
