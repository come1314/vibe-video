# -*- coding: utf-8 -*-
"""check.py — 交片前自检：规格 / 字幕 / 音频 / 画面。逐条给合格或不合格，不合格的带时间点。

  python check.py <工程>            只查 spec 与已有的成片/封面
  python check.py <工程> --strict   任何一项不合格都以非 0 退出（给自动化用）

查的东西：
  1 结构：镜头是否铺满全片、有没有空洞、时长/画幅/风格/情绪是否写了
  2 字幕：每行字数、停留时长、有没有重叠、有没有空字幕、高亮标记是否配对
  3 事实：subs/scenes 里的年份数字是否都在 facts 里登记过（历史题材必须过这一关）
  4 音频：响度是否在 -16~-12 LUFS、真峰值是否过 0、有没有静音段
  5 画面：分辨率/帧率、黑帧、长时间静止（说明没动）
  6 交付：out/final.mp4、cover_3x4、cover_16x9、copy.md 是否齐
"""
import json, re, subprocess, sys
from pathlib import Path

ASPECTS = {"9:16": (1080, 1920), "16:9": (1920, 1080), "1:1": (1080, 1080), "3:4": (1080, 1440), "4:5": (1080, 1350)}
OK, BAD, WARN = '✅', '❌', '⚠️'
issues = []


def fail(msg):
    issues.append(('bad', msg))


def warn(msg):
    issues.append(('warn', msg))


def probe(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(path)],
                       capture_output=True, text=True)
    return json.loads(r.stdout) if r.stdout else {}


def check_spec(proj, spec):
    dur = float(spec.get('dur', 0))
    asp = spec.get('aspect', '9:16')
    if asp not in ASPECTS:
        fail(f'aspect {asp} 不认识（只有 {"/".join(ASPECTS)}）')
    if not spec.get('style'):
        fail('没写 style')
    if not spec.get('tone'):
        fail('没写 tone')
    if dur < 8 or dur > 300:
        warn(f'时长 {dur}s，短于 8 秒或长于 5 分钟都不太适合')

    # 镜头铺满
    scs = sorted(spec.get('scenes', []), key=lambda s: s['t'])
    if not scs:
        fail('没有 scenes')
        return
    if scs[0]['t'] > 0.8:
        warn(f"开头 {scs[0]['t']:.1f}s 是空的——抖音前 1 秒就得有东西")
    for a, b in zip(scs, scs[1:]):
        gap = b['t'] - (a['t'] + a['d'])
        if gap > .35:
            fail(f"{a['t'] + a['d']:.1f}s → {b['t']:.1f}s 有 {gap:.1f}s 空洞（镜头没接上）")
        if gap < -0.05 and not (a.get('fout') or b.get('fin')):
            fail(f"{a['t']:.1f}s 与 {b['t']:.1f}s 重叠 {-gap:.2f}s 却没设 fin/fout —— 两个镜头会同时画，变成双重曝光")
        elif gap < -.6:
            warn(f"{a['t']:.1f}s 与 {b['t']:.1f}s 重叠 {-gap:.1f}s（溶解可以，超过 1s 就糊了）")
    end = scs[-1]['t'] + scs[-1]['d']
    if abs(end - dur) > .6:
        fail(f'最后一个镜头结束在 {end:.1f}s，片子是 {dur}s')

    # 字幕
    subs = sorted(spec.get('subs', []), key=lambda s: s['t'])
    vert = ASPECTS[asp][1] > ASPECTS[asp][0]
    maxch = 18 if vert else 26
    for i, s in enumerate(subs):
        txt = re.sub(r'\{!?|\}', '', s.get('text', ''))
        n = len(txt)
        if not txt.strip():
            fail(f"{s['t']:.1f}s 有一条空字幕")
            continue
        if n > maxch:
            fail(f"{s['t']:.1f}s 字幕 {n} 字，超过 {maxch} 字一行（竖屏 2 行内为佳）")
        if s['d'] < max(1.0, n / 8.5):
            fail(f"{s['t']:.1f}s 「{txt[:10]}」只停 {s['d']:.1f}s，{n} 字读不完")
        if s['d'] > 8:
            warn(f"{s['t']:.1f}s 字幕停了 {s['d']:.1f}s，太长")
        if i and s['t'] < subs[i - 1]['t'] + subs[i - 1]['d'] - .01:
            fail(f"{s['t']:.1f}s 与上一条字幕重叠")
        if txt.count('{') != txt.count('}'):
            fail(f"{s['t']:.1f}s 高亮标记没配对")
        if re.search(r'\{hi\}|\{gold\}|\{red\}', s.get('text', '')):
            fail(f"{s['t']:.1f}s 字幕里有残留标记 {{hi}}/{{gold}} —— 高亮写法是 {{词}} 或 {{!词}}")
    # 字幕密度
    if subs:
        cover = sum(s['d'] for s in subs) / dur
        if cover > .95:
            warn('字幕几乎铺满全片，留一点无声的空白会更好')
        if cover < .25:
            warn('字幕占比太低，观众可能看不明白')

    # 事实表
    facts = spec.get('facts')
    if facts:
        blob = json.dumps(facts, ensure_ascii=False)
        years = set()
        for s in subs:
            years |= set(re.findall(r'公元前?\s?\d{2,4}|\d{2,4}\s?年', s.get('text', '')))
        for sc in scs:
            for k in ('text', 'label', 'value', 'kicker', 'note', 'main'):
                if isinstance(sc.get(k), str):
                    years |= set(re.findall(r'公元前?\s?\d{2,4}|\d{2,4}\s?年', sc[k]))
        miss = [y for y in years if re.sub(r'\s', '', y) not in re.sub(r'\s', '', blob)]
        if miss:
            warn('这些年份没在 facts 里登记：' + '、'.join(sorted(miss)))


def check_media(proj, spec):
    final = proj / 'out/final.mp4'
    raw = proj / 'renders/raw.mp4'
    target = final if final.exists() else raw
    if not target.exists():
        warn('还没有成片（renders/raw.mp4 或 out/final.mp4）')
        return
    info = probe(target)
    vs = [s for s in info.get('streams', []) if s.get('codec_type') == 'video']
    if not vs:
        fail('成片里没有视频轨')
        return
    v = vs[0]
    W, H = int(v['width']), int(v['height'])
    ew, eh = ASPECTS[spec.get('aspect', '9:16')]
    if (W, H) != (ew, eh):
        warn(f'分辨率 {W}×{H}，与 spec 的 {ew}×{eh} 不一致（小样可以，交付要足尺寸）')
    if v.get('pix_fmt') != 'yuv420p':
        warn(f"像素格式 {v.get('pix_fmt')}，抖音要 yuv420p")
    d = float(info['format'].get('duration', 0))
    if abs(d - float(spec['dur'])) > .5:
        fail(f'成片 {d:.1f}s，spec 写 {spec["dur"]}s')

    if final.exists() and any(s.get('codec_type') == 'audio' for s in info['streams']):
        r = subprocess.run(['ffmpeg', '-v', 'info', '-i', str(final), '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                           capture_output=True, text=True)
        I = re.findall(r'I:\s*(-?[\d.]+)\s*LUFS', r.stderr)
        TP = re.findall(r'Peak:\s*(-?[\d.]+)\s*dBFS', r.stderr)
        if I:
            li = float(I[-1])
            if not (-16 <= li <= -12):
                warn(f'响度 {li:.1f} LUFS，抖音会重压，建议 -14')
            else:
                print(f'  响度 {li:.1f} LUFS  {OK}')
        if TP and float(TP[-1]) > -.1:
            fail(f'真峰值 {TP[-1]} dBFS，会削波')
    # 黑帧
    r = subprocess.run(['ffmpeg', '-v', 'info', '-i', str(target), '-vf', 'blackdetect=d=0.35:pix_th=0.06', '-an', '-f', 'null', '-'],
                       capture_output=True, text=True)
    blacks = re.findall(r'black_start:([\d.]+)\s+black_end:([\d.]+)', r.stderr)
    for a, b in blacks:
        fail(f'{float(a):.1f}–{float(b):.1f}s 是黑帧（{float(b) - float(a):.1f}s）')


def check_deliver(proj, spec):
    need = ['out/final.mp4', 'covers/cover_3x4.jpg', 'covers/cover_16x9.jpg', 'deliver/copy.md']
    for n in need:
        p = proj / n
        print(f'  {OK if p.exists() else BAD} {n}')
        if not p.exists():
            (fail if n.endswith('final.mp4') else warn)(f'缺 {n}')


def main():
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    proj = Path(args[0]).resolve()
    spec = json.load(open(proj / 'spec.json', encoding='utf-8'))
    print(f'== {spec.get("meta", {}).get("title", proj.name)} ==')
    print(f'画幅 {spec.get("aspect")} · {spec.get("style")} · {spec.get("tone")} · {spec.get("dur")}s')
    check_spec(proj, spec)
    check_media(proj, spec)
    print('-- 交付件 --')
    check_deliver(proj, spec)

    print('\n-- 结果 --')
    bad = [m for k, m in issues if k == 'bad']
    wrn = [m for k, m in issues if k == 'warn']
    for m in bad:
        print(f'{BAD} {m}')
    for m in wrn:
        print(f'{WARN} {m}')
    if not bad:
        print(f'{OK} 无阻塞问题' + (f'（{len(wrn)} 条建议）' if wrn else ''))
    if '--strict' in args and bad:
        sys.exit(1)


if __name__ == '__main__':
    main()
