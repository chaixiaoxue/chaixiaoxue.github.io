# next to 原型 · v23 网页 2D 重构

4 回合“比一比”：公主 + 小马，练 next to（旁边）。按 `../rebuild-plan-v23.md` 与 `../scene-play-design-v22.md`（“next to · 比一比”一节）做，由 behind 原型改编。

## 运行

```bash
cd v23-prototype/next-to
python3 -m http.server 8134
# 打开 http://127.0.0.1:8134/
```

部署目标是 `https://xueluo.loc.cc/v23-next-to/`（未部署），全站只用相对路径，可直接放进子目录。

## 玩法流程

1. 点“开始玩”（同时解锁 iOS 音频并预热全部 MP3）
2. 每回合：公主打招呼（`Hi, little horse! Stand next to me!`）→ 小马走过去站到大花旁边——**全程完全看得见，不藏**（v22 规则：动物永远看得见；这个词没有 peek、没有 clip-path、没有“gone”状态）→ 公主数数 → `Where is the horse?` → 孩子找：点小马或点花都算找到 → `There you are! The horse is next to the flower!` + `Next to!` + 表扬（小马原地开心蹦一下）+ 星星；发现句横幅一直挂到庆祝结束，星星＋彩带同时爆开
3. 第 1–3 回合是“找一找”，花的位置每回合换（池塘边 / 花丛边 / 房子边 / 空地中部），小马左右轮换着站在花旁边（第 1 回合花右、第 2 回合花左、第 3 回合花右、第 4 回合花左）；找的时候**小马发光**（全场唯一发光的东西，花不发光）。第 4 回合是“拖一拖”：孩子把小马拖到花旁边（直接教 next to 的动作），从回合一开始小马就发光（带一点放大脉动，截图里也能看见）；拖到了小马就滑进花旁边的位置，发现句响起时它就站在花旁边，画面和句子对得上
4. 4 回合结束：庆祝 + next to 贴纸 + 再玩一次；右上角 4 颗星是实心金星，庆祝卡片上也是实心金星

规则：没有选词屏、没有考试界面、没有失败（点错只说 Try again，小马一直看得见）；同一时刻只亮一样东西（找一找和拖一拖时都是小马发光）；5 秒不动公主温柔再提示一次并亮出箭头；点按目标都够大；点对的瞬间立刻有叮声 + 星光 + 彩带 + 发现句横幅，四件事同时到；家长设置没有可见图标，左上角按住 3 秒打开（里面有声音开关和重播当前句子），孩子误触打不开。

## 几何

- `restPosition(flower, horseWidthPct, side)`（`game.js`，纯函数、可测）：小马的站位 = 花的底边同一高度（同一块地面），近边离花的边留 3% 舞台宽度的空隙，绝不重叠。小马 16% 宽（横屏）/ 19% 宽（竖屏），花 14–16% 宽、高窄比 120:220。
- 花的位置（中心点两两相距 ≥15%）：第 1 回合 L14 / 第 2 回合 L42 / 第 3 回合 L58 / 第 4 回合 L74。小马左右轮换 R / L / R / L。
- 竖屏注意（与 behind 不同）：公主在竖屏**不**加宽到 20%（保持 15%），小马竖屏只加宽到 19%（不是 behind 的 21%）——第 2 回合小马竖屏站在 left 20%，20% 宽的公主（占 4–24%）会压到它；第 3 回合小马在花右，80 + 19 = 99% 刚好站得下，21% 就出界了。
- 小马永远面向花：SVG 本身朝右，站在花右边时内层 svg 用 `scaleX(-1)` 翻转（翻转在内层，不和外层的发光/蹦跳/拖拽 transform 打架）。
- 拖拽判定：小马中心落在站位矩形 ±12% 的扩框里算成功（和 behind 的拖拽容差一致），拖错滑回起点、不罚。

## 美术

- `images/scene.jpg`：水彩岛屿全景（高山版，**不要改**，与其他词共用的场景底图逻辑一致）
- 小马与大花：手绘 inline SVG（见 `index.html` 里的 `#horseArt` / `#flowerArt`，占位、风格与 behind 的小猫一致：栗色小马、绿眼睛改成了棕眼睛、笑脸；大花是高茎 + 六片大粉花瓣 + 笑脸黄花心）。公主 `#princessArt` 从 behind 原样复制。之后如需换成生成图，把同名 PNG 放进 `images/` 并把 `<use>` 换成 `<img>` 即可。

## 音频（全部预录 MP3，不用手机 TTS）

`audio/` 共 15 个（ffprobe 实测时长）：

intro 3.38 / greet-horse 1.73 / invite-nextto 1.94 / hide-horse 4.03（作开场引子）/ standnext 1.58 / count 2.95 / where-horse 1.68 / disc-horse-nextto-flower 3.91 / word-nextto 1.15 / sent-nextto-flower 3.56 / praise 1.37 / tryagain 1.15 / finish 2.47 / helpme 1.37 / yay 0.89（遗留，未被引用）

- 叮声是 WebAudio 合成的短音（UI 音效，不是语音），0 延迟。
- 缺音频的台词（没有对应 MP3）：**拖一拖回合的指令句**（没有 `Put the horse next to the flower!` 的录音）。现用 `helpme` + `word-nextto` 顶替（和 behind 用 `helpme` + `word-behind` 的做法一样），再加 `sent-nextto-flower.mp3`（“The horse is next to the flower!”）作强化，三句连播，配发光的小马、指向花的箭头和字幕提示；其余台词全部有录音。`hide-horse.mp3` 的逐字文本未转录，`game.js` 里 `hide` 行的 words 数组是近似值（只影响逐词高亮，不影响音频）。
- 发现句里读到 `horse` 时小马亮星光、读到 `flower` 时花短暂闪一下金光（仅发现句期间，找一找时花不发光）。

## 已验证

- `node --check game.js` 通过
- 本地 `python3 -m http.server 8134` + curl：index.html / style.css / game.js / scene.jpg / 14 个引用 MP3 全部 200（`audio/yay.mp3` 未被引用，是遗留文件；共 19 个文件）
- `node smoke-test.mjs`：142 项全过（DOM stub + 手动触发音频 `ended`）。全程跑完 4 回合，验证了：每回合小马站位（left/bottom）与 `restPosition()` 一致；小马在找一找时发光且全程可见、点马或点花都算找到、点错只说 Try again；小马在发现句 + `Next to!` 全程站在花旁边、只在表扬时开心蹦一下；星星在发现瞬间同步点亮；结束 4/4 金星；乱点不卡死、拖错滑回原位、5 秒不动公主会提示；第 4 回合拖拽时小马发光、抓起后发光去掉、拖错滑回后重新发光。另有数值验证：4 回合 × {横屏 16%、竖屏 19%} 下小马都在正确一侧、与花留 3% 空隙、与花同地面、完全在舞台内、不压公主；四朵花中心点两两相距 ≥15%。
- **像素验证**：用本地 headless Chromium（Playwright 缓存的 chrome-headless-shell）真实渲染找一找状态并截图，再用 PIL 数像素。4 回合全部通过：小马棕色像素在站位矩形内（每回合约 9,400–10,600 px）、花马之间的 3% 空隙带里 0 px、没有小马像素跑到花的另一边、花本身粉花瓣约 9,000–11,900 px + 黄花心约 2,300–3,100 px。验证脚本在当前目录（pixel_verify.py、pixel_check.py，HTTP 8134 / CDP 9234），截图在 /tmp/nextto-verify/。另有一张发光脉动运行中的实拍 `find_glow_r0.png`，肉眼确认小马发光、花清楚、马朝花站。
- **诚实声明**：headless 的像素数之前在 behind 上四次都和真浏览器不一致，所以它只是辅助证据——真正的验收是云端浏览器复测（父级负责）。DOM stub 测试同样只能证明逻辑，不能证明渲染。**这个词未经真浏览器验证，不能算已证明。**

## 已知待确认

- 小马/大花是 SVG 手绘占位，headless 截图里看着像一只友好的小马和一朵大笑脸花，但真机效果待云端浏览器复测时再看
- 拖一拖的指令句缺录音（见上，用 helpme + word-nextto + sent 顶替）
- 第 4 回合拖拽在真机触屏上的手感待实测
- 竖屏只做了数值验证，未在浏览器里看过（需真机确认）
