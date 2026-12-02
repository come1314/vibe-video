# -*- coding: utf-8 -*-
"""逐帧 seek → 截图 → 管道进 ffmpeg。画面是 t 的纯函数，所以能只渲一段、只截几帧、乱序截。

  python render.py <工程>                          全片 → renders/raw.mp4（无声）
  python render.py <工程> --jobs 4                 全片分 4 段并行渲再无损拼起来
  python render.py <工程> --stills 2.5 8.5 21      截几帧 → review/s_0002.50.png
  python render.py <工程> --sheet 16               全片均匀取 16 帧拼一张 → review/sheet.jpg
  python render.py <工程> --sheet 3.5 9 21.5       指定时刻拼一张
  python render.py <工程> --motion 8.2 10.6        一段时间里取 12 帧拼一张（看转场）
  python render.py <工程> --clip 0 12 [名字]       只渲一段 → renders/<名字>_clip.mp4
  python render.py <工程> --det                    确定性自检
  python render.py <工程> --safe                   出图时叠安全区参考线
  python render.py <工程> --serve                  浏览器预览 http://127.0.0.1:8765/?play
  python render.py <工程> --size 720               小样：按比例缩小长边（720 = 720×1280）

工程目录里只要 index.html + film.js（+ spec.json）。引擎与字体留在本目录，由内置服务器挂到 /engine/。
"""
import functools, hashlib, http.server, io, json, random, subprocess, sys, threading, time
from pathlib import Path

ENGINE = Path(__file__).resolve().parent
ASPECTS = {"9:16": (1080, 1920), "16:9": (1920, 1080), "1:1": (1080, 1080), "3:4": (1080, 1440), "4:5": (1080, 1350)}


class Handler(http.server.SimpleHTTPRequestHandler):
    proj = None
    def translate_path(self, path):
        p = path.split("?", 1)[0].split("#", 1)[0]
        if p.startswith("/engine/"):
            return str(ENGINE / p[len("/engine/"):])
        return str(self.proj / p.lstrip("/")) if p != "/" else str(self.proj / "index.html")
    def do_GET(self):
        if self.path.startswith("/favicon"):
            self.send_response(204); self.end_headers(); return
        super().do_GET()
    def end_headers(self):
        self.send_header("Cache-Control", "no-store"); super().end_headers()
    def log_message(self, *a): pass


def serve(proj, port=0):
    h = type("H", (Handler,), {"proj": proj})
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/"


def spec_of(proj):
    return json.load(open(proj / "spec.json", encoding="utf-8"))


CHROME_ARGS = ["--disable-lcd-text", "--run-all-compositor-stages-before-draw",
               "--force-color-profile=srgb", "--hide-scrollbars"]


def launch(p):
    """优先用本机 Chrome（渲染最快），没有就用 playwright 自带的 chromium，再没有就 Edge。"""
    for kw in ({"channel": "chrome"}, {}, {"channel": "msedge"}):
        try:
            return p.chromium.launch(args=CHROME_ARGS, **kw)
        except Exception:
            continue
    raise RuntimeError("找不到可用的浏览器：跑 python -m playwright install chromium")


def open_page(p, url, size=None):
    w, h = size or (1080, 1920)
    b = launch(p)
    pg = b.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
    pg.on("console", lambda m: m.type in ("error", "warning") and print("[page]", m.text))
    pg.on("pageerror", lambda e: print("[pageerror]", e))
    pg.goto(url)
    pg.wait_for_function("window.READY === true", timeout=180000)
    return b, pg


def shot(pg, t):
    pg.evaluate(f"seek({t})")
    return pg.screenshot(type="png")


def with_page(proj, fn, size=None, safe=False, tries=2):
    """开一个页面跑 fn。机器忙的时候偶发字体加载超时，重试一次再报错。"""
    from playwright.sync_api import sync_playwright
    spec = spec_of(proj)
    w, h = size or ASPECTS.get(spec.get("aspect", "9:16"), (1080, 1920))
    srv, url = serve(proj)
    try:
        for k in range(tries):
            try:
                with sync_playwright() as p:
                    b, pg = open_page(p, url + ("?safe=1" if safe else ""), (w, h))
                    try:
                        return fn(pg)
                    finally:
                        b.close()
            except Exception as e:
                if k == tries - 1:
                    raise
                print("  页面没起来，重试一次：", type(e).__name__, flush=True)
                time.sleep(1.5)
    finally:
        srv.shutdown()


def stills(proj, ts, size=None, safe=False):
    (proj / "review").mkdir(exist_ok=True)
    def go(pg):
        for t in ts:
            (proj / f"review/s_{t:07.2f}.png").write_bytes(shot(pg, t))
    with_page(proj, go, size, safe)
    print("stills:", len(ts), "→", proj / "review")


def sheet(proj, args, name="sheet", size=None, safe=False):
    from PIL import Image, ImageDraw, ImageFont
    (proj / "review").mkdir(exist_ok=True)
    def go(pg):
        end = pg.evaluate("END")
        ts = [float(x) for x in args] if len(args) > 1 else [
            round((i + .5) * end / int(args[0] if args else 16), 2) for i in range(int(args[0] if args else 16))]
        cols = 4 if len(ts) > 6 else 2 if len(ts) > 1 else 1
        im0 = Image.open(io.BytesIO(shot(pg, ts[0]))).convert("RGB")
        tw = 480 if im0.width > im0.height else 270
        th = int(tw * im0.height / im0.width)
        out = Image.new("RGB", (cols * tw, -(-len(ts) // cols) * th), (18, 18, 18))
        d = ImageDraw.Draw(out)
        try:
            font = ImageFont.truetype(str(ENGINE / "fonts/JetBrainsMono.ttf"), 16)
        except Exception:
            font = ImageFont.load_default()
        for i, t in enumerate(ts):
            im = Image.open(io.BytesIO(shot(pg, t))).convert("RGB").resize((tw, th), Image.LANCZOS)
            x, y = (i % cols) * tw, (i // cols) * th
            out.paste(im, (x, y))
            d.rectangle([x, y + th - 22, x + 70, y + th], fill=(0, 0, 0))
            d.text((x + 4, y + th - 20), f"{t:.2f}", font=font, fill=(255, 230, 0))
        out.save(proj / f"review/{name}.jpg", quality=90)
        print("sheet:", proj / f"review/{name}.jpg", len(ts))
    with_page(proj, go, size, safe)


def frames(proj, out, a=0.0, b=None, size=None, crf=18):
    def go(pg):
        end, fps = pg.evaluate("END"), pg.evaluate("FPS")
        bb = end if b is None else min(b, end)
        ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "image2pipe", "-framerate", str(fps), "-i", "-",
                               "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", str(crf), "-preset", "medium", "-profile:v", "high", "-tune", "film",
                               "-maxrate", "9M", "-bufsize", "18M",
                               "-movflags", "+faststart", str(out)], stdin=subprocess.PIPE)
        n0, n1 = round(a * fps), round(bb * fps)
        for i in range(n0, n1):
            ff.stdin.write(shot(pg, i / fps))
            if (i - n0) % 120 == 0:
                print(f"  {i - n0}/{n1 - n0}", flush=True)
        ff.stdin.close()
        if ff.wait():
            sys.exit("ffmpeg 失败")
        print("done", out, f"{bb - a:.2f}s")
    with_page(proj, go, size)


def frames_parallel(proj, out, jobs, size=None, crf=18):
    end, fps = with_page(proj, lambda pg: (pg.evaluate("END"), pg.evaluate("FPS")), size)
    total = round(end * fps)
    cuts = [round(total * i / jobs) for i in range(jobs + 1)]
    parts, procs = [], []
    for i in range(jobs):
        name = f"_part{i:02d}"
        parts.append(proj / f"renders/{name}.mp4")
        cmd = [sys.executable, str(Path(__file__).resolve()), str(proj), "--clip", repr(cuts[i] / fps), repr(cuts[i + 1] / fps), name, "--crf", str(crf)]
        if size:
            cmd += ["--size", str(size[0])]
        procs.append(subprocess.Popen(cmd, stdout=subprocess.DEVNULL if i else None))
    if any(p.wait() for p in procs):
        sys.exit("有一段渲染失败了，先单独跑 --clip 看报错")
    lst = proj / "renders/_parts.txt"
    lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in parts), encoding="utf-8")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy",
                    "-movflags", "+faststart", str(out)], check=True)
    for p in parts + [lst]:
        p.unlink()
    print("done", out, f"{end:.2f}s", f"({jobs} 路并行)")


def det(proj, n=12, size=None):
    def go(pg):
        end = pg.evaluate("END")
        r = random.Random(7)
        ts = [round(r.uniform(0, end), 3) for _ in range(n)]
        h1 = {t: hashlib.md5(shot(pg, t)).hexdigest() for t in ts}
        order = ts[:]; r.shuffle(order)
        bad = [t for t in order if hashlib.md5(shot(pg, t)).hexdigest() != h1[t]]
        print("deterministic" if not bad else f"NOT deterministic at {bad} —— 有东西跨帧存状态或用了 Math.random()")
    with_page(proj, go, size)


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a:
        sys.exit(__doc__)
    proj = Path(a[0]).resolve()
    if not (proj / "film.js").exists():
        sys.exit(f"{proj} 里没有 film.js")
    (proj / "renders").mkdir(exist_ok=True)
    size = None
    if "--size" in a:
        i = a.index("--size"); s = int(a[i + 1])
        spec = spec_of(proj); W, H = ASPECTS.get(spec.get("aspect", "9:16"), (1080, 1920))
        k = s / min(W, H)
        size = (round(W * k / 2) * 2, round(H * k / 2) * 2)
    safe = "--safe" in a
    crf = int(a[a.index("--crf") + 1]) if "--crf" in a else 18
    if "--serve" in a:
        srv, url = serve(proj, 8765)
        print("预览:", url + "?play", "（Ctrl+C 结束）")
        try:
            threading.Event().wait()
        except KeyboardInterrupt:
            pass
    elif "--stills" in a:
        stills(proj, [float(x) for x in a[a.index("--stills") + 1:] if not x.startswith("--")], size, safe)
    elif "--sheet" in a:
        sheet(proj, [x for x in a[a.index("--sheet") + 1:] if not x.startswith("--")], "sheet", size, safe)
    elif "--motion" in a:
        i = a.index("--motion"); t0, t1 = float(a[i + 1]), float(a[i + 2]); n = int(a[i + 3]) if len(a) > i + 3 and not a[i + 3].startswith("--") else 12
        sheet(proj, [repr(round(t0 + (t1 - t0) * k / (n - 1), 3)) for k in range(n)], f"motion_{t0:g}-{t1:g}", size, safe)
    elif "--clip" in a:
        i = a.index("--clip"); name = a[i + 3] if len(a) > i + 3 and not a[i + 3].startswith("--") else "_clip"
        frames(proj, proj / f"renders/{name}.mp4", float(a[i + 1]), float(a[i + 2]), size, crf)
    elif "--det" in a:
        det(proj, 12, size)
    elif "--jobs" in a and int(a[a.index("--jobs") + 1]) > 1:
        frames_parallel(proj, proj / "renders/raw.mp4", int(a[a.index("--jobs") + 1]), size, crf)
    else:
        frames(proj, proj / "renders/raw.mp4", size=size, crf=crf)
