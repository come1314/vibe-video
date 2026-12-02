# vibe-video

用代码做抖音类「Vibe 短片」的 Claude/WorkBuddy skill。**不调用生图、生视频模型**：
画面由 Canvas 逐帧绘制，配乐与音效由 numpy 合成，Playwright 截图 + ffmpeg 合成。

A skill that makes short vertical "vibe" videos entirely in code — no image or video models,
no stock footage, no licensed music. Canvas frames → Playwright → ffmpeg.

![六套风格](assets/styles_all.jpg)

## 两条样片

| 铁血 · 燃 · 45s（汉武帝漠北之战） | 旧纸 · 悲壮 · 42s（白门楼 高顺） |
|---|---|
| ![iron](examples/demo-hanwu-mobei/preview.gif) | ![paper](examples/demo-baimenlou-gaoshun/preview.gif) |
| [spec](examples/demo-hanwu-mobei/spec.json) · [封面](examples/demo-hanwu-mobei/covers/cover_3x4.jpg) · [文案](examples/demo-hanwu-mobei/deliver/copy.md) | [spec](examples/demo-baimenlou-gaoshun/spec.json) · [封面](examples/demo-baimenlou-gaoshun/covers/cover_3x4.jpg) · [文案](examples/demo-baimenlou-gaoshun/deliver/copy.md) |

> 仓库里不放成片（体积）。clone 后在工程目录跑 `python engine/render.py <项目> --jobs 6 && python engine/audio.py <项目> --mux`，
> 约 4 分钟重渲一份。

## 四个轴，用户选，模型执行

```
风格（长什么样）× 情绪（怎么动、怎么切、怎么响）× 配音（有/无）× 画幅（9:16 优先）
  6 套风格包          6 种情绪                    edge-tts          9:16 / 16:9 / 1:1
```

| 风格 | 说什么 | 配色 | 适合 |
|---|---|---|---|
| `iron` 铁血 | 军史史诗 | 近黑 / 血红 / 暗金 | 战争、国运、牺牲 |
| `diagram` 图解 | 硬核拆解 | 墨绿 / 琥珀 / 青 | 机制、原理、数据 |
| `lyric` 夜曲 | 诗意思辨 | 深蓝 / 星白 / 暖金 | 命运、时间、可能性 |
| `paper` 旧纸 | 古典叙事 | 宣纸 / 墨 / 朱砂 | 一个具体的人和一件憾事 |
| `stele` 碑刻 | 人物志 | 石黑 / 石白 / 朱红 | 功过、翻案 |
| `neo` 霓虹 | 现代动效 | 夜蓝 / 青 / 洋红 | 产品、AI、技术 |

情绪：`燃` `悲壮` `平铺直叙` `冷峻` `温柔` `讥诮` —— 决定运镜幅度、切点密度、字幕手感、配乐编曲。

## 装

```bash
git clone <repo> ~/.workbuddy/skills/vibe-video     # 或放进 ~/.claude/skills/
cd ~/.workbuddy/skills/vibe-video
pip install -r requirements.txt
python -m playwright install chromium      # 有 Chrome/Edge 的话可以跳过
python engine/check_env.py                 # 逐项检查，缺什么告诉你装什么
```

ffmpeg 需单独装（`choco install ffmpeg` / `brew install ffmpeg` / 官网静态包）。

字体随仓库提供（思源黑/宋、Cormorant、Lora、JetBrains Mono、Courier Prime，均为 OFL），
**不要换成系统字体**，否则不同机器渲出来的片子不一样。

## 用

```bash
# 1 建工程
python scripts/new_project.py D:/proj/我的片子 --style iron --tone 燃 --title "倾国之马"

# 2 写 spec.json（facts / scenes / subs），边写边看
python engine/render.py D:/proj/我的片子 --stills 1.5 6 12
python engine/render.py D:/proj/我的片子 --sheet 12
python engine/render.py D:/proj/我的片子 --serve        # 浏览器实时预览

# 3 声音 + 成片
python engine/audio.py  D:/proj/我的片子
python engine/voice.py  D:/proj/我的片子 --voice zh-CN-YunjianNeural --apply   # 要配音才跑
python engine/render.py D:/proj/我的片子 --jobs 6
python engine/audio.py  D:/proj/我的片子 --mux

# 4 封面 + 自检
python engine/covers.py D:/proj/我的片子
python engine/check.py  D:/proj/我的片子
```

一次出片交付：`out/final.mp4`（1080×1920 / 30fps / -14 LUFS）+ 三张封面（3:4 / 16:9 / 9:16）+ `deliver/copy.md`（3 个标题、简介、话题、封面 A/B）。

## 结构

```
SKILL.md              流程与规矩（agent 读这个）
references/
  styles.md           6 套风格：配色、字体、材质、装饰语汇
  tone.md             6 种情绪：运镜、切点、字幕手感、配乐
  spec.md             spec.json 全字段 + 14 类镜头参数
  script.md           钩子、结构、字幕、标题、简介
  audio.md            配乐生成、音效、混音、配音
  covers.md           封面版式与元素
  platform.md         抖音规格、安全区、导出、合规
  qa.md               交片自检表
engine/
  stage.js            逐帧舞台：绘制工具、运镜、后期、字幕、HUD
  styles.js           风格包 + 情绪数值
  scenes.js           14 类镜头
  render.py           stills / sheet / motion / clip / det / serve / 并行
  audio.py            程序化配乐 + 音效 + 混音 + 响度
  voice.py            edge-tts 配音 + 词级时间戳 + 自动排字幕
  covers.py           三画幅封面
  check.py            规格 / 字幕 / 事实 / 音频 / 画面自检
  check_env.py        环境检查
  fonts/              OFL 字体
scripts/
  new_project.py      建工程
  style_sheet.py      生成风格卡
assets/               风格卡
examples/             两条完整样片（spec / 封面 / 文案 / 预览）
```

## 已知限制

- **画不了写实人物**。人物用剪影造像（`frame` 镜头），不做脸。
- 地图是示意图，不是真实地理数据；史料类内容不标经纬度。
- 配乐是规则生成（和弦进行 + 能量曲线 + 鼓型），托得住情绪，但不是作曲级旋律。
  要更好的音乐请自备并确认授权，填 `spec.audio.bgm`。
- 渲染约 0.4–0.6 秒/帧，60 秒片 6 路并行约 4 分钟；1 分钟以上建议先 `--size 720` 出小样。
- 改画幅后 `map` / `formation` 这类用像素坐标的镜头要重算。
- 16:9 能出片（版式会自动重排），但两条样例只逐镜打磨过竖屏；横屏下字幕偏大、底部略空，
  要正式做横版建议把 `styles.js` 里 `sub.size` 按 `min(W,H)` 缩一档。
- 仓库 50MB，其中 41MB 是思源黑/宋两个可变字体（为了让 clone 下来离线可用）。

## License

代码 MIT。字体 SIL OFL 1.1（见 `engine/fonts/OFL-*.txt`）。程序生成的音视频不含第三方素材。
