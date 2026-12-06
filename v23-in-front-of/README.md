# in front of 原型 · v23 网页 2D 重构

4 回合敲门游戏：公主 + 小狗，练 in front of（前面）。按 `../rebuild-plan-v23.md` 与 `../scene-play-design-v22.md`（“in front of · 敲门”一节）做，由 behind 原型改来。

## 运行

```bash
cd v23-prototype/in-front-of
python3 -m http.server 8135
# 打开 http://127.0.0.1:8135/
```

部署目标是 `https://xueluo.loc.cc/v23-in-front-of/`（未部署），全站只用相对路径，可直接放进子目录。

## 玩法流程

1. 点“开始玩”（同时解锁 iOS 音频并预热全部 MP3）
2. 每回合：公主打招呼（`Hi, little dog! Knock, knock! Who is there?`）→ 小狗一边说 `Woof! It's me! I'm in front of the house!` 一边走到房子前面站好（全程看得见，**不藏**）→ 公主数数 `One, two, three!` → `Where is the dog?` → 孩子找：点小狗、点房子都算找到，点池塘/花丛只说 Try again → `There you are! The dog is in front of the house!` + `In front of!` + 表扬 + 星星；发现句横幅一直挂到庆祝结束，星星＋彩带同时爆开；表扬时小狗在原地开心蹦一下
3. 第 1–3 回合是“找一找”，小狗每回合站在房子前面不同的位置（左缘 77% / 81% / 83%），出发点也不同（最左 / 中间 / 左边）；找的时候**小狗自己发光**（全场唯一发光的东西——房子不发光）。第 4 回合是“拖一拖”：孩子把小狗拖到房子前面（直接教 in front of 的动作），从回合一开始小狗就发光；拖到了小狗就站到房子前面（snap 到本站位），发现句响起时它就站在房子前面，画面和句子对得上，表扬时才开心蹦
4. 4 回合结束：庆祝 + in front of 贴纸 + 再玩一次；右上角 4 颗星是实心金星，庆祝卡片上也是实心金星

规则：没有选词屏、没有考试界面、没有失败（点错只说 Try again，小狗一直看得见）；同一时刻只亮一样东西（找一找和拖一拖都是小狗发光）；5 秒不动公主温柔再提示一次并亮出箭头（找一找时箭头指小狗，拖一拖时箭头指房子）；点按目标都够大（小狗约 218px、房子区约 230×187px）；点对的瞬间立刻有叮声 + 星光 + 彩带 + 发现句横幅，四件事同时到；家长设置没有可见图标，左上角按住 3 秒打开（里面有声音开关和重播当前句子），孩子误触打不开。

## 美术

- `images/scene.jpg`：水彩岛屿全景（图片工具生成，1920×1280，**不要改**）——房子就在图里，右边的红顶小屋，不另画房子 SVG
- 小狗与公主：手绘 inline SVG（见 `index.html` 里的 `#dogArt` / `#princessArt`，公主与 behind 原型一字不差）。小狗是手绘 SVG 占位（棕黄小狗、垂耳、一只眼上有斑点、吐舌头、尾巴会摇），风格与 behind 的小猫一致（圆润、笑脸、鲜艳、简单形状）。之后如需换成生成图，把同名 PNG 放进 `images/` 并把 `<use>` 换成 `<img>` 即可。

## 几何（`game.js` 里的 `restPosition`，纯函数、可测）

- 房子区 `HOUSE_ZONE` = behind 的 `#zone-house` 盒子：x 76–94%、y 38–64%（stage %），同时也是点房子的有效区
- 小狗本站位：底边贴地（bottom 10%），左缘 77 / 81 / 83 / 79%（4 回合），在 `restPosition` 里按狗宽钳制（`min(左缘, 100 - 狗宽)`），保证整只狗都在台上。任务简报里的 88% 没直接用：17% 宽的狗放在 88% 会伸出台子（88+17=105），所以第 3 回合取 83%（右缘正好 100%）
- 狗宽 17%（竖屏 21%，与 behind 的猫同款比例）：底边 10% 时狗头到 y ~60%，与房子区（y 38–64%）重叠约 4% 台高，狗头/耳朵压在房子下沿上，视觉上就是“站在房子前面”
- 拖拽落点 `DROP_ZONE` = x 74–96%、y 35–90%：房子区横向放宽 12%，**纵向一直延到地面**。原因：站地上的狗中心在 y ~75%（bottom 10% + 半个身高），永远落不进房子盒子本身（y 38–64%）；“房子前面”就是房子那一列地面。狗中心落进这一列就算成功，成功后 snap 到本站位

## 音频（全部预录 MP3，不用手机 TTS）

`audio/` 共 16 个。词内专用的 8 个已用 ffprobe 核过时长、并用 Groq Whisper 听过内容（转录写在 `game.js` 顶部的注释里）：

| 用途 | 文件 | 时长 | 实测内容 |
|---|---|---|---|
| greet | greet-dog.mp3 | 1.63 | Hi, little dog. |
| invite | invite-front.mp3 | 3.34 | Knock, knock. Who is there? |
| action | frontme-dog-house.mp3 | 4.08 | Woof! It's me! I'm in front of the house! |
| where | where-dog.mp3 | 1.90 | Where is the dog? |
| disc | disc-dog-front-house.mp3 | 3.91 | There you are. The dog is in front of the house. |
| word | word-front.mp3 | 1.32 | in front of |
| sent（未播，见下） | sent-front-house.mp3 | 3.44 | **The horse is in front of the house.** ⚠️ 见下 |
| 共享 | intro 3.38 / count 2.95 / finish 2.47 / helpme 1.37 / praise 1.37 / tryagain 1.15 | | 与 behind 相同 |

- 叮声是 WebAudio 合成的短音（UI 音效，不是语音），0 延迟。
- 缺音频的台词（没有对应 MP3）：拖一拖回合的指令句 `Put the dog in front of the house!`（现用 `helpme` + `word-front` 顶替，配发光的小狗和指房子的箭头提示）。
- **两个音频问题，已处理一个、留一个**：
  1. `sent-front-house.mp3` 实际说的是 **"The horse is in front of the house!"**（复用的 v21 旧句，主语是马不是狗）。它本来在第 4 回合拖拽指令里播一次（helpme + word 之后），但孩子会听到“马”却看到狗——**已从流程里拿掉（`game.js` 里不再播 `sent`）**，文件留在 `audio/` 里，等重录一句 "The dog is in front of the house!" 再用。
  2. `hide-dog.mp3`（"Woof! I hide, you find me."，3.38s）**没用**：它的 "hide" 与本词“永远看得见”的规则冲突，小狗从不藏起来，所以没放进流程；文件留在 `audio/` 里未删。`audio/yay.mp3` 同样未被引用，是遗留文件。

## 已验证

- `node --check game.js` 通过
- 本地 `python3 -m http.server 8135` + curl：index.html / style.css / game.js / scene.jpg / 13 个引用 MP3 全部 200（`hide-dog.mp3`、`yay.mp3` 未被引用，但文件也在，同样 200）
- `node smoke-test.mjs`：**123 项全过**（DOM stub + 手动触发音频 `ended`）。全程跑完 4 回合，验证了：每回合狗的本站位（left/bottom）与 `restPosition()` 一致；小狗在发现句 + `In front of!` 全程站在房子前面、看得见，只在表扬时原地开心蹦；星星在发现瞬间同步点亮；结束 4/4 金星；点房子也算找到（第 2 回合与重开后的复测都是点房子）；乱点不卡死、拖错滑回原位、拖拽时小狗发光、抓起后发光去掉、拖错滑回后重新发光、5 秒不动公主会提示；4 回合 × 横竖屏（狗宽 17% / 21%）的数值验证：狗完全在台上、与房子区横向重叠 ≥8%、纵向重叠 ≥2%、狗中心在房子区 x 范围内且在 DROP_ZONE 内
- **像素验证**：用本地 headless Chromium（Playwright 缓存的 chrome-headless-shell，CDP 9235）真实渲染找的状态并截图，再用 PIL 数像素（`pixel_verify.py` + `pixel_check.py`，截图在 `/tmp/infront-verify/`）。4 回合全部通过：与房子区重叠的狗毛像素每回合 1161–1320（≥300）、本站位框内狗毛像素 19238–20064（≥3000）、从出发点消失的狗毛像素 12279–15616（≥1000）。另肉眼看过第 1、3 回合截图：小狗发着金光站在房子前面，公主在左，画面与句子对得上
- **诚实声明**：headless 的像素数之前在 behind 上四次都和真浏览器不一致，所以它只是辅助证据——真正的验收是云端浏览器复测（父级负责），不要只凭 headless 的数字就说这个词做完了。DOM stub 测试同样只能证明逻辑，不能证明渲染。

## 已知待确认

- 小狗/公主是 SVG 手绘，未在浏览器里看过实际效果，先看截图再定要不要换生成图
- 拖一拖的指令句缺录音（见上）；`sent-front-house.mp3` 说的是 horse、不是 dog，已从流程里拿掉，等重录后再用
- 第 4 回合拖拽在真机触屏上的手感待实测
- 竖屏只做了数值验证（狗宽 21% 的公式与横屏同一条代码路径），未在浏览器里看过竖屏渲染

- 2026-12-06：发光 keyframe（dogGlow）去掉了 transform: scale 脉动，只剩 drop-shadow 光晕呼吸——小狗发光时不再变大变小、位置不动（houseGlow 本来就只有背景金色脉动，未改）。
