# behind 原型 · v23 网页 2D 重构

4 回合捉迷藏：公主 + 小猫，练 behind（后面）。按 `../rebuild-plan-v23.md` 与 `../scene-play-design-v22.md` 做。

## 运行

```bash
cd v23-prototype/behind
python3 -m http.server 8931
# 打开 http://127.0.0.1:8931/
```

部署目标是 `https://xueluo.loc.cc/v23-behind/`，全站只用相对路径，可直接放进子目录。

## 玩法流程

1. 点“开始玩”（同时解锁 iOS 音频并预热全部 MP3）
2. 每回合：公主打招呼（`Hi, little cat! Let's play hide-and-seek!`）→ 小猫跑开藏到树后面——整只猫被树挡住，树干左边探出整对耳朵（两只耳朵＋头顶），树干右边中段探出一条弯尾巴，会轻轻脉动；点耳朵、尾巴或点树都能找到 → `There you are! The cat is behind the tree!` + `Behind!` + 表扬 + 星星；发现句横幅一直挂到庆祝结束，星星＋彩带同时爆开
3. 第 1–3 回合是“找一找”，树的位置每回合换（池塘边 / 花丛边 / 房子边）；找的时候树会发光（全场唯一发光的东西）。第 4 回合是“拖一拖”：孩子把小猫拖到树后面（直接教 behind 的动作），从回合一开始小猫就发光（带一点放大脉动，截图里也能看见）；拖到了小猫就藏到树后面（耳朵＋尾巴），发现句响起时它还藏在树后，画面和句子对得上，表扬时才跳出来
4. 4 回合结束：庆祝 + behind 贴纸 + 再玩一次；右上角 4 颗星是实心金星，庆祝卡片上也是实心金星

规则：没有选词屏、没有考试界面、没有失败（点错只说 Try again，小猫一直看得见）；同一时刻只亮一样东西（找一找时树发光，拖一拖时小猫发光）；5 秒不动公主温柔再提示一次并亮出箭头；点按目标都够大；点对的瞬间立刻有叮声 + 星光 + 彩带 + 发现句横幅，四件事同时到；家长设置没有可见图标，左上角按住 3 秒打开（里面有声音开关和重播当前句子），孩子误触打不开。

## 美术

- `images/scene.jpg`：水彩岛屿全景（图片工具生成，1600px）
- `images/tree.png`：水彩苹果树，已用 PIL 去白底（透明底，860×900），`images/_source/` 里是原图
- 小猫与公主：手绘 inline SVG（见 `index.html` 里的 `#catArt` / `#princessArt`）。原因：图片工具在生成这两张时上游连续失败（upstream unavailable，重试 3 次未果），按指示未再重复请求；先用 SVG 顶上，风格一致（姜黄小猫绿眼睛、彩虹裙公主），且 SVG 自带透明、可做动画。之后如需换成生成图，把同名 PNG 放进 `images/` 并把 `<use>` 换成 `<img>` 即可。

## 音频（全部预录 MP3，不用手机 TTS）

`audio/` 共 13 个，全部复用 v21（`~/workspace/unity-publish/pages/assets/audio/`）：

intro / greet-cat / invite-behind / hide-cat / count / where-cat / disc-cat-behind-tree /
word-behind / praise / yay / tryagain / finish / helpme

- 叮声是 WebAudio 合成的短音（UI 音效，不是语音），0 延迟。
- 缺音频的台词（没有对应 MP3）：拖一拖回合的指令句 `Put the cat behind the tree!`（现用 `helpme` + `word-behind` 顶替，配发光的树和箭头提示）；其余台词全部有录音。

## 已验证

- `node --check game.js` 通过
- 本地 `python3 -m http.server` + curl：index.html / style.css / game.js / 两张图 / 12 个引用 MP3 全部 200（`audio/yay.mp3` 未被引用，是遗留文件）
- `node smoke-test.mjs`：178 项全过（DOM stub + 手动触发音频 `ended`）。全程跑完 4 回合，验证了：每回合 peek 位置（left/bottom/width）与 `peekGeometry()` 一致；小猫在发现句 + `Behind!` 全程保持藏起来的状态、只在表扬时跳出来；星星在发现瞬间同步点亮；结束 4/4 金星；乱点不卡死、拖错滑回原位、5 秒不动公主会提示；第 4 回合拖拽时小猫发光、抓起后发光去掉、拖错滑回后重新发光。
- peek 定位（round 5，机制已换，见下）：按逐行实测的树干定位，不按单一方框——`tree.png` 逐行 alpha 实测：树冠挂到 row ~749（行 700–739 宽 L 160–235 / R 600–648），干净细树干只在 rows 750–850（L 360–373，R 500–543），850 行以下树干基部又张开（L 328，R 537）。旧版用的单一方框 x 329–537 其实是基部张开处，不是 peek 所在行的树干。现改为：peek 以 row 810 为中心（干净树干带 rows 770–830 的保守边 L 366 / R 509 为基准），耳朵 div 右缘离树干左缘 70 树-px、尾巴 div 左缘离树干右缘 70 树-px，中间留出肉眼可见的空隙，绝不贴着树干。
- **peek 机制（round 5 重做，不再用 clip-path）**：前四轮用 `clip-path: url(#catEarsClip)` / `url(#catTailClip)` 裁整只猫的办法，在真浏览器里四次都翻车（只露一只耳、尾巴变方块、每轮表现还不一样），而 headless 的像素数每次都说通过——两者渲染不一致，数值验证不可信。现已彻底换掉：`#peekEarsArt`（两只耳朵＋头顶，一个 200×70 的独立图形）和 `#peekTailArt`（一条弯尾巴，一个 120×120 的独立图形）都是从头手绘的简单 SVG，透明底、无裁剪、无 `<use>` 套娃；定位是普通绝对定位 div，脉动只有透明度＋轻微缩放（不再左右平移，绝不会把图形摆向树干）。发光回归修了：第 4 回合小猫从回合开始就发光（之前只在指令音频播完后才加，截图早了就看不到），抓起时去掉发光（免得和拖拽的放大冲突），拖错滑回后重新发光。
- **像素验证（round 5）**：用本地 headless Chromium（Playwright 缓存的 chrome-headless-shell）真实渲染隐藏态并截图，再用 PIL 数像素。4 回合 × 脉动两端相位（最大 600ms、最小 0ms）全部通过：每回合耳朵橙色像素、尾巴橙色像素、两只粉内耳各自成簇，均在保守树干边（L 360 / R 537）之外。验证脚本在当前目录（pixel_verify.py、pixel_verify_wiggle.py、pixel_check.py、pixel_check_wiggle.py），截图在 /tmp/peek-verify-r5/ 与 /tmp/peek-pulse-r5/。
- **诚实声明**：headless 的像素数之前四次都和真浏览器不一致，所以它只是辅助证据——真正的验收是云端浏览器复测（父级负责）。DOM stub 测试同样只能证明逻辑，不能证明渲染。

## 已知待确认

- 小猫/公主是 SVG 手绘，未在浏览器里看过实际效果，先看截图再定要不要换生成图
- 拖一拖的指令句缺录音（见上）
- 第 4 回合拖拽在真机触屏上的手感待实测

- 2026-12-06：发光 keyframes（catGlow、treeGlow）去掉了 transform: scale 脉动，只剩 drop-shadow 光晕呼吸——树和猫发光时不再变大变小、位置不动。
