# -*- coding: utf-8 -*-
"""check_env.py — 开工前跑一次，缺什么它会告诉你装什么。

  python engine/check_env.py
"""
import importlib
import shutil
import subprocess
import sys
from pathlib import Path

OK, BAD, WARN = '✅', '❌', '⚠️'
ENGINE = Path(__file__).resolve().parent
problems = []


def line(mark, name, detail=''):
    print(f'  {mark} {name:14s} {detail}')
    if mark == BAD:
        problems.append(name)


def pyver():
    v = sys.version_info
    line(OK if v >= (3, 9) else BAD, 'python', f'{v.major}.{v.minor}.{v.micro}' + ('' if v >= (3, 9) else '  需要 3.9+'))


def mod(name, hint, optional=False):
    try:
        m = importlib.import_module(name)
        ver = getattr(m, '__version__', '')
        line(OK, name, ver)
    except Exception:
        line(WARN if optional else BAD, name, '缺 → ' + hint)


def exe(name, hint):
    p = shutil.which(name)
    if p:
        try:
            out = subprocess.run([name, '-version'], capture_output=True, text=True, timeout=10).stdout.splitlines()[0]
        except Exception:
            out = p
        line(OK, name, out[:56])
    else:
        line(BAD, name, '缺 → ' + hint)


def browser():
    try:
        from playwright.sync_api import sync_playwright
    except Exception:
        line(BAD, 'playwright', '缺 → pip install playwright')
        return
    try:
        with sync_playwright() as p:
            for kw in ({'channel': 'chrome'}, {'channel': 'msedge'}, {}):
                try:
                    b = p.chromium.launch(**kw)
                    b.close()
                    line(OK, 'chromium', ('channel=' + kw['channel']) if kw else 'bundled')
                    return
                except Exception:
                    continue
        line(BAD, 'chromium', '缺 → python -m playwright install chromium')
    except Exception as e:
        line(BAD, 'chromium', f'{type(e).__name__}: {e}')


def fonts():
    need = ['NotoSansSC-VF.ttf', 'NotoSerifSC-VF.ttf', 'CormorantGaramond.ttf', 'Lora.ttf', 'JetBrainsMono.ttf', 'CourierPrime-Regular.ttf']
    miss = [f for f in need if not (ENGINE / 'fonts' / f).exists()]
    line(OK if not miss else BAD, 'fonts', f'{len(need) - len(miss)}/{len(need)}' + (f'  缺 {", ".join(miss)}' if miss else ''))


def net():
    """配音要走网络；没有就明确说只能用字幕。"""
    try:
        import edge_tts  # noqa: F401
        import asyncio

        async def _t():
            import edge_tts as e
            c = e.Communicate('测', 'zh-CN-YunjianNeural')
            agen = c.stream()
            try:
                async for ch in agen:
                    return True
            finally:
                await agen.aclose()
            return False
        ok = asyncio.run(_t())
        line(OK if ok else WARN, 'edge-tts', '可用' if ok else '连不上，配音会失败（可以只做字幕）')
    except Exception as e:
        line(WARN, 'edge-tts', f'{type(e).__name__}（配音不可用，其余照常）')


if __name__ == '__main__':
    print('vibe-video 环境检查')
    pyver()
    exe('ffmpeg', 'https://ffmpeg.org/download.html 或 choco install ffmpeg')
    exe('ffprobe', '随 ffmpeg 一起装')
    mod('numpy', 'pip install numpy')
    mod('scipy', 'pip install scipy')
    mod('PIL', 'pip install pillow')
    mod('playwright', 'pip install playwright')
    mod('edge_tts', 'pip install edge-tts', optional=True)
    browser()
    fonts()
    net()
    print()
    if problems:
        print(f'{BAD} 缺 {len(problems)} 项：{", ".join(problems)}')
        print('   装完再跑一次这个脚本。')
        sys.exit(1)
    print(f'{OK} 可以开工。')
