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
2. 每回合：公主打招呼（`Hi, little cat! Let's play hide-and-seek!`）→ 小猫跑开藏到树后面——整只猫被树挡住，树干左边探出整对耳朵（两只耳朵＋头顶），树干右边中段探出尾巴尖，会扭动；点耳朵、尾巴尖或点树都能找到 → `There you are! The cat is behind the tree!` + `Behind!` + 表扬 + 星星；发现句横幅一直挂到庆祝结束，星星＋彩带同时爆开
3. 第 1–3 回合是“找一找”，树的位置每回合换（池塘边 / 花丛边 / 房子边）；找的时候树会发光（全场唯一发光的东西）。第 4 回合是“拖一拖”：孩子把小猫拖到树后面（直接教 behind 的动作），拖的时候小猫发光；拖到了小猫就藏到树后面（耳朵＋尾巴尖），发现句响起时它还藏在树后，画面和句子对得上，表扬时才跳出来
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
- `node smoke-test.mjs`：122 项全过（DOM stub + 手动触发音频 `ended`）。全程跑完 4 回合，验证了：每回合 peek 位置与 `peekGeometry()` 一致；小猫在发现句 + `Behind!` 全程保持藏起来的状态、只在表扬时跳出来；星星在发现瞬间同步点亮；结束 4/4 金星；乱点不卡死、拖错滑回原位、5 秒不动公主会提示。
- peek 定位（round 3 修后）：按树干定位，不按树图边缘——`tree.png` 树干为 x 329–537（共 860）、树冠与树干交界在 row ~700（共 900）；耳朵是整段剪贴（两只耳朵＋头顶），其右缘刚好在树干左缘内 0.3%，整段探到树干左边；尾巴尖中心在树干右缘外 1.7%，高度在树干中段（mid-trunk），明显高于字幕条顶沿，不会被字幕条盖住；字幕条已收窄（横屏两行小字、竖屏只剩一行英文），第 2 轮的树也抬高了一点（bottom 6 → 9），保证 4 回合 × 横/竖屏数值验证全部通过（见 `smoke-test.mjs` 输出）。
- 逐条核对了 8 条孩子测试的设计实现（见父级报告），但**未用真浏览器跑过**：实际渲染、拖拽手感、iOS 音频、SVG 人物长相都需在浏览器里看截图验收。

## 已知待确认

- 小猫/公主是 SVG 手绘，未在浏览器里看过实际效果，先看截图再定要不要换生成图
- 拖一拖的指令句缺录音（见上）
- 第 4 回合拖拽在真机触屏上的手感待实测
