# under 原型 · v23 网页 2D 重构

4 回合躲雨游戏：公主 + 小鸟，练 under（下面）。按 `../scene-play-design-v22.md` 的“under · 躲雨”场景做，结构与流程照 `behind/` 模板（`behind/index.html`、`style.css`、`game.js`）。

## 运行

```bash
cd v23-prototype/under
python3 -m http.server 8132
# 打开 http://127.0.0.1:8132/
```

部署目标是 `https://xueluo.loc.cc/v23-under/`，全站只用相对路径，可直接放进子目录。**本次未部署、未 push、未用真浏览器**（任务要求）。

## 玩法流程

1. 点“开始玩”（同时解锁 iOS 音频并预热全部 MP3）
2. 每回合：公主打招呼（`Hi, little bird!`）→ 哎呀下雨啦 → 小鸟跑开躲到伞下面——整只鸟被伞遮住，伞沿下面探出一个小鸟脑袋（头＋喙＋一点身子），会轻轻脉动；点鸟头或点伞都能找到 → `There you are! The bird is under the umbrella!` + `Under!` + 表扬 + 星星；发现句横幅一直挂到庆祝结束，星星＋彩带同时爆开
3. 第 1–3 回合是“找一找”，伞的位置每回合换（池塘边 / 花丛边 / 房子边）；找的时候伞会发光（全场唯一发光的东西）。第 4 回合是“拖一拖”：孩子把小鸟拖到伞下面（直接教 under 的动作），从回合一开始小鸟就发光（带一点放大脉动，截图里也能看见）；拖到了小鸟就躲到伞下面（只露鸟头），发现句响起时它还躲在伞下，画面和句子对得上，表扬时才跳出来
4. 4 回合结束：庆祝 + under 贴纸 + 再玩一次；右上角 4 颗星是实心金星，庆祝卡片上也是实心金星

规则：没有选词屏、没有考试界面、没有失败（点错只说 Try again，小鸟一直看得见）；同一时刻只亮一样东西（找一找时伞发光，拖一拖时小鸟发光）；5 秒不动公主温柔再提示一次并亮出箭头；点按目标都够大；点对的瞬间立刻有叮声 + 星光 + 彩带 + 发现句横幅，四件事同时到；家长设置没有可见图标，左上角按住 3 秒打开（里面有声音开关和重播当前句子），孩子误触打不开。

## 美术

- `images/scene.jpg`：水彩岛屿全景（高山版，任务给定的文件，未改动）
- 伞：手绘 inline SVG（见 `index.html` 里的 `#umbrella`，无图片文件）：四色伞面（红/橙/黄/绿）+ 白边 + 伞尖 + 伞杆 + J 形伞柄；伞面占 div 上部 55%，伞沿在 y=110/200 处
- 小鸟与公主：手绘 inline SVG（见 `index.html` 里的 `#birdArt` / `#princessArt`）。小鸟是蓝色圆身、橙喙、翅膀会扇动；公主与 behind 的 `#princessArt` **一字不改照抄**。原因与 behind 相同：先用 SVG 顶上，风格一致（SVG 自带透明、可做动画）。之后如需换成生成图，把同名 PNG 放进 `images/` 并把 `<use>` 换成 `<img>` 即可。

## 音频（全部预录 MP3，不用手机 TTS）

`audio/` 共 14 个，时长均以 ffprobe 实测：

| 台词 | 文件 | 时长 |
|---|---|---|
| 打招呼 | intro.mp3 | 3.38 |
| Hi, little bird! | greet-bird.mp3 | 1.58 |
| 邀请（下雨啦） | invite-under.mp3 | 2.76 |
| 小鸟藏起来 | hide-bird.mp3 | 3.43 |
| 数数 | count.mp3 | 2.95 |
| Where is the bird? | where-bird.mp3 | 1.73 |
| There you are! The bird is under the umbrella! | disc-bird-under-umbrella.mp3 | 3.60 |
| Under! | word-under.mp3 | 0.94 |
| The bird is under the umbrella!（未播，见下） | sent-under-umbrella.mp3 | 3.11 |
| Great job! | praise.mp3 | 1.37 |
| Try again! | tryagain.mp3 | 1.15 |
| Great job. You did it! | finish.mp3 | 2.47 |
| Can you help me? | helpme.mp3 | 1.37 |

- 叮声是 WebAudio 合成的短音（UI 音效，不是语音），0 延迟。
- `audio/yay.mp3` 未被引用，是遗留文件（与 behind 一样）。
- **缺音频的台词（没有对应 MP3）**：`Quick, little bird! Hide under the umbrella!`——v21 音频源里根本没有 `quick-bird-umbrella.mp3` 这个文件。拖一拖回合用 `helpme` + `word-under` 顶替（与 behind 顶替 `Put the cat behind the tree!` 的做法完全一致），然后直接出拖拽指令字幕 `Put the bird under the umbrella!`。其余台词全部有录音。
- **sent-under-umbrella.mp3 不播**：录音实际说的是 `The horse is under the umbrella!`（复用的 v21 旧句，主语是马不是鸟）。它本来要放在拖一拖回合做 reinforcement，但孩子会听到“马”却看到鸟，所以已从流程里拿掉（`game.js` 里不再播 `sent`），文件留在 `audio/` 里，等重录一句 `The bird is under the umbrella!` 再用。
- invite / hide 两句的字幕逐词是按句意近似写的（音频本身为准，见 `game.js` 里 `LINES` 的 `words`）。

## 躲藏机制（peek）

- 小鸟躲在伞下面时只露一个头：`#peekBirdArt`（鸟头＋喙＋一点身子，一个 200×120 的独立图形）是从头手绘的简单 SVG，透明底、无裁剪、无 `<use>` 套娃；定位是普通绝对定位 div，脉动只有透明度＋轻微缩放（不再平移）。
- 定位由纯函数 `peekBirdGeometry(umbrella, birdWidthPct)` 算出（`game.js`，可单测）：伞沿在伞 div 高度 55% 处；鸟头 div 宽 = 0.55 × 鸟宽，顶部离伞沿 **1.2% 屏高**的可见空隙，绝不贴着伞沿；鸟头中心比伞中心**右偏 0.12 × 伞宽**，这样中间细伞杆从脸旁边过，不会横穿眼睛和喙。
- 拖拽判定：鸟中心落在伞的**下半区**（伞沿以下、地面以上，左右各放宽 12% 伞宽、上下放宽一点）才算拖对；拖错滑回原位，无失败音效。

## 已验证

- `node --check game.js` 通过
- 本地 `python3 -m http.server 8132` + curl：index.html / style.css / game.js / scene.jpg / 13 个引用 MP3 全部 200（`audio/yay.mp3` 未被引用）
- `node smoke-test.mjs`：**145 项全过**（DOM stub + 手动触发音频 `ended`）。全程跑完 4 回合，验证了：每回合 peek 位置（left/bottom/width）与 `peekBirdGeometry()` 一致；小鸟在发现句 + `Under!` 全程保持躲起来的状态、只在表扬时跳出来；星星在发现瞬间同步点亮；结束 4/4 金星；第 4 回合拖拽时小鸟发光、抓起后发光去掉、拖错滑回后重新发光；乱点不卡死、5 秒不动公主会提示
- 数字 peek 验证（`smoke-test.mjs` 后半段，4 回合 × 横屏 16% / 竖屏 21%）：每回合鸟头顶部离伞沿正好 1.2% 屏高、整只鸟头在伞沿之下、左眼离伞杆 1.06–1.69% 屏宽、鸟头底部与眼睛都在字幕条之上
- **像素验证**：用本地 headless Chromium（Playwright 缓存的 chrome-headless-shell）真实渲染隐藏态并截图，再用 PIL 数像素。4 回合全部通过：每回合鸟头蓝色像素 **2626–2715 px** 出现在伞沿之下、伞沿之上 **0 px**、离伞沿最近 **14.6–14.7 px**（含鸟头图形顶部透明边）、喙橙色像素 **70 px**、鸟头中心比伞中心右偏 **29.5–41.8 px**（设计值）。验证脚本在当前目录（pixel_verify.py、pixel_check.py，用 HTTP 8132 / CDP 9232，截图在 /tmp/peek-verify-under/）；另肉眼看过 r0、r1 两张截图：伞面四色、伞杆伞柄、鸟头＋喙＋ gap 都正常，伞杆从鸟脸左侧过。
- **诚实声明**：headless 的像素数在 behind 上四次都和真浏览器不一致，所以它只是辅助证据——真正的验收是云端浏览器复测（父级负责）。DOM stub 测试同样只能证明逻辑，不能证明渲染。**本词未在真浏览器里验证通过，不可宣称已证明。**

## 已知待确认

- 小鸟/公主/伞是 SVG 手绘，未在浏览器里看过实际效果，先看截图再定要不要换生成图
- 拖一拖的指令句缺录音（见上：`Quick, little bird! Hide under the umbrella!` 无 MP3，用 helpme + word-under + sent 顶替）
- 伞面橙色面板较窄（楔形），真机截图上看一眼是否需要加宽
- 第 4 回合拖拽在真机触屏上的手感待实测；竖屏未在浏览器里测过（需真机确认）

- 2026-12-06：发光 keyframes（birdGlow、umbrellaGlow）去掉了 transform: scale 脉动，只剩 drop-shadow 光晕呼吸——小鸟和伞发光时不再变大变小、位置不动。
