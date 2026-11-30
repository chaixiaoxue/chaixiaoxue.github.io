/* Node DOM-stub smoke test for the v23 on prototype (dog on the rock).
 *
 * Drives the FULL game through a stubbed DOM + stubbed Audio (manual
 * 'ended' so the test can pause mid-sentence and assert state):
 *  - rest position (left/bottom) for all 4 rounds matches restPosition()
 *    (landscape, cw=16)
 *  - numeric rest verification for all 4 rounds x {landscape 16%, portrait 21%}
 *    using the REAL restPosition from game.js: dog bottom = rock top,
 *    dog centred on the rock, dog inside the stage and above the subtitle bar
 *  - dropHit() unit checks (rest centre / rock centre / rock top edge hit,
 *    far corner / far x / far above miss)
 *  - dog stays ON the rock, fully visible, through disc + word; happy-bounces
 *    only at praise (no position change — it never leaves the rock)
 *  - star lands synchronously at the discovery moment (not at praise)
 *  - star count 4/4 at the end; one glowing target at a time (the DOG in
 *    find rounds, never the rock)
 *  - round 3 rock clearly distinct from round 2
 *  - no hiding anywhere: game.js contains no peek / clip-path / gone logic,
 *    and the dog's z-index is above the rock's in style.css
 *
 * Run:  node smoke-test.mjs        (from this directory)
 * NOTE: portrait positions are verified NUMERICALLY from the same code
 * path (dogWPct() measures live, so a real portrait browser gets cw=21
 * and the same formulas); this is not a browser portrait test. And the
 * DOM stub cannot verify RENDERING — the pixel scripts (pixel_verify.py)
 * do that in a headless Chromium, and the real cloud-browser re-test is
 * the gate: headless counts have disagreed with the real browser before.
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const DIR = dirname(fileURLToPath(import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));

let failures = [];
function check(cond, label) {
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label);
  if (!cond) failures.push(label);
}
function approx(a, b, eps = 0.01) { return Math.abs(a - b) <= eps; }

/* ================= DOM stub ================= */
class ClassList {
  constructor() { this._s = new Set(); }
  add(...c) { c.forEach(x => this._s.add(x)); }
  remove(...c) { c.forEach(x => this._s.delete(x)); }
  contains(c) { return this._s.has(c); }
}
class El {
  constructor(id = '') {
    this.id = id;
    this.style = { setProperty(k, v) { this[k] = v; } };
    this.classList = new ClassList();
    this.children = [];
    this._listeners = {};
    this.textContent = '';
    this._innerHTML = '';
    this._wordSpans = [];
    this.offsetWidth = 0;
    this.offsetHeight = 0;
  }
  addEventListener(t, fn) { (this._listeners[t] ||= []).push(fn); }
  removeEventListener(t, fn) { const a = this._listeners[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
  appendChild(el) { this.children.push(el); return el; }
  remove() {}
  setPointerCapture() {}
  getBoundingClientRect() { return this._rect ? this._rect() : { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }; }
  querySelectorAll(sel) { return sel === '.w' ? this._wordSpans : []; }
  set innerHTML(html) {
    this._innerHTML = html;
    this._wordSpans = [];
    const re = /<span class="([^"]*)">([^<]*)<\/span>/g;
    let m;
    while ((m = re.exec(html))) {
      const s = new El();
      m[1].split(' ').forEach(c => c && s.classList.add(c));
      s.textContent = m[2];
      this._wordSpans.push(s);
    }
  }
  get innerHTML() { return this._innerHTML; }
}
const byId = {};
function mkEl(id) { const e = new El(id); if (id) byId[id] = e; return e; }
const stageEl = mkEl('stage'), rockEl = mkEl('rock'), dogEl = mkEl('dog'),
      princessEl = mkEl('princess'), hintArrow = mkEl('hintArrow'),
      lineEn = mkEl('line-en'), lineZh = mkEl('line-zh'),
      burstBox = mkEl('burst'), starsEl = mkEl('stars'),
      bannerEl = mkEl('discoverBanner');
const sceneEl = mkEl('scene');
const zones = [mkEl('zone-pond'), mkEl('zone-house'), mkEl('zone-bush')];
for (let i = 0; i < 4; i++) { const s = new El(); s.textContent = '☆'; starsEl.children.push(s); }
const extraIds = ['startOverlay', 'celebrateOverlay', 'parentPanel', 'startBtn', 'againBtn',
  'parentZone', 'voiceToggle', 'replayLineBtn', 'restartBtn', 'ppClose'];
extraIds.forEach(id => mkEl(id));

/* stage is 1280x720 (16:9). Rects are computed from the elements' styles,
   exactly as the game positions them. */
function pct(v, total) {
  if (v == null || v === '' || v === 'auto') return null;
  return String(v).endsWith('%') ? parseFloat(v) / 100 * total : parseFloat(v);
}
stageEl._rect = () => ({ left: 0, top: 0, width: 1280, height: 720, right: 1280, bottom: 720 });
stageEl.offsetWidth = 1280; stageEl.offsetHeight = 720;
rockEl._rect = () => {
  const w = pct(rockEl.style.width, 1280) ?? 0;
  const h = w / 1.4; // rock aspect-ratio 1.4
  const l = pct(rockEl.style.left, 1280) ?? 0;
  const b = pct(rockEl.style.bottom, 720) ?? 0;
  return { left: l, top: 720 - b - h, width: w, height: h, right: l + w, bottom: 720 - b };
};
dogEl._rect = () => {
  const w = dogEl.offsetWidth, h = dogEl.offsetHeight;
  const l = pct(dogEl.style.left, 1280) ?? 0;
  let t = pct(dogEl.style.top, 720);
  if (t == null) t = 720 - (pct(dogEl.style.bottom, 720) ?? 0) - h;
  return { left: l, top: t, width: w, height: h, right: l + w, bottom: t + h };
};
dogEl.offsetWidth = 204.8; dogEl.offsetHeight = 204.8; // 16% of 1280, aspect 1
princessEl.offsetWidth = 192;

const documentStub = {
  querySelector(sel) { return sel.startsWith('#') ? (byId[sel.slice(1)] || null) : null; },
  querySelectorAll(sel) { return sel === '.zone' ? zones : []; },
  getElementById(id) { return byId[id] || null; },
  createElement() { return new El(); },
};

/* ================= Audio stub (manual 'ended') ================= */
const audioInstances = [];
let listenSeq = 0; // order in which an 'ended' listener was last ADDED
class AudioStub {
  constructor(file) { this.file = file; this.preload = 'auto'; this.currentTime = 0; this._listeners = {}; this._listenSeq = -1; audioInstances.push(this); }
  addEventListener(t, fn) { (this._listeners[t] ||= []).push(fn); if (t === 'ended') this._listenSeq = ++listenSeq; }
  removeEventListener(t, fn) { const a = this._listeners[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
  load() {}
  play() { return Promise.resolve(); }
  pause() {}
  _fire(t) { [...(this._listeners[t] || [])].forEach(fn => fn()); }
}

/* ================= sandbox + load game.js ================= */
const sandbox = {
  document: documentStub,
  window: {},
  Audio: AudioStub,
  setTimeout, clearTimeout, setInterval, clearInterval,
  requestAnimationFrame: () => 0,
  cancelAnimationFrame: () => {},
  console,
};
vm.createContext(sandbox);
const src = readFileSync(join(DIR, 'game.js'), 'utf8');
const hook = `
;globalThis.__test = {
  restPosition, dropHit, setDogRest, ROUNDS, LINES,
  get phase() { return phase; },
  get round() { return round; },
  get stars() { return stars; },
  stage: document.querySelector('#stage'), rockEl, dogEl, princessEl,
  hintArrow, lineEn, lineZh, burstBox, starsEl, bannerEl,
  startBtn: document.querySelector('#startBtn'),
  againBtn: document.querySelector('#againBtn'),
  celebrateOverlay: document.querySelector('#celebrateOverlay'),
  startOverlay: document.querySelector('#startOverlay'),
};`;
vm.runInContext(src + hook, sandbox, { filename: 'game.js' });
const T = sandbox.__test;

/* ================= driver ================= */
function fire(el, type, ev = {}) {
  const e = { stopPropagation() {}, preventDefault() {}, target: el, pointerId: 1, clientX: 0, clientY: 0, ...ev };
  for (const h of [...(el._listeners[type] || [])]) h(e);
}
function currentAudio() {
  // the audio whose 'ended' listener was added most recently (the line
  // currently playing) — NOT the most recently created instance, so a
  // stale fire-and-forget 'tryagain' can never shadow the current line
  let best = null, bestSeq = -1;
  for (const a of audioInstances) {
    if (a._listeners.ended && a._listeners.ended.length > 0 && a._listenSeq > bestSeq) {
      best = a; bestSeq = a._listenSeq;
    }
  }
  return best;
}
async function waitFor(cond, timeoutMs, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (cond()) return;
    const a = currentAudio();
    if (a) a._fire('ended');
    await sleep(25);
  }
  throw new Error('TIMEOUT waiting for: ' + label + ' (phase=' + T.phase + ', round=' + T.round + ')');
}
function dogStyle() {
  return { left: parseFloat(dogEl.style.left), bottom: parseFloat(dogEl.style.bottom) };
}
/* the dog is at its rest position ON the rock, fully visible */
function dogOnRock() {
  const cfg = T.ROUNDS[T.round];
  const rp = T.restPosition(cfg.rock, 16);
  const st = dogStyle();
  return approx(st.left, rp.left) && approx(st.bottom, rp.bottom)
    && !dogEl.classList.contains('gone') && dogEl.style.opacity !== '0';
}
function dogHappyOnRock() {
  return dogOnRock() && dogEl.classList.contains('happy');
}
async function endCurrentLine(label) {
  // fire 'ended' until the current line's audio changes / is consumed
  const before = currentAudio();
  if (before) before._fire('ended');
  await sleep(40);
  if (label && currentAudio() === before && before) { before._fire('ended'); await sleep(40); }
}

/* ================= full game run ================= */
console.log('=== v23 on smoke test (dog on the rock, no hiding) ===\n');

/* --- static no-hiding checks --- */
const css = readFileSync(join(DIR, 'style.css'), 'utf8');
const zDog = Number((css.match(/#dog\s*\{[^}]*z-index:\s*(\d+)/) || [])[1]);
const zRock = Number((css.match(/#rock\s*\{[^}]*z-index:\s*(\d+)/) || [])[1]);
check(!src.includes('peek') && !src.includes('clip-path') && !src.includes("'gone'"),
  'no hiding in game.js: no peek / clip-path / gone logic');
check(!src.includes('catArt') && !src.includes('treeEl') && !src.includes('catEl'),
  'no behind leftovers in game.js (no cat/tree references)');
check(Number.isFinite(zDog) && Number.isFinite(zRock) && zDog > zRock,
  `dog z-index (${zDog}) above rock z-index (${zRock}) — dog sits ON the rock`);
check(css.includes('aspect-ratio: 1.4 / 1'),
  'rock aspect-ratio is 1.4 (wider than tall)');

fire(T.startBtn, 'click');
await sleep(50);

for (let r = 0; r < 4; r++) {
  const cfg = T.ROUNDS[r];
  console.log(`--- round ${r + 1} (${cfg.type}) rock left=${cfg.rock.left} bottom=${cfg.rock.bottom} width=${cfg.rock.width} ---`);
  const rp = T.restPosition(cfg.rock, 16);
  if (cfg.type === 'find') {
    await waitFor(() => T.phase === 'find', 20000, `round ${r + 1} find phase`);
    const st = dogStyle();
    check(approx(st.left, rp.left) && approx(st.bottom, rp.bottom),
      `r${r + 1} dog at rest position (left ${st.left.toFixed(2)} vs ${rp.left.toFixed(2)}, bottom ${st.bottom.toFixed(2)} vs ${rp.bottom.toFixed(2)})`);
    check(approx(rp.bottom, rp.rockTop - rp.domeDrop * rp.rockH, 0.06),
      `r${r + 1} dog bottom = rock top minus dome drop (${rp.bottom.toFixed(2)} = ${rp.rockTop.toFixed(2)} - ${rp.domeDrop.toFixed(3)}*${rp.rockH.toFixed(2)}) — paws on the dome surface, not floating`);
    check(rp.domeDrop > 0.05 && rp.domeDrop < 0.15,
      `r${r + 1} dome drop in sane range (${(rp.domeDrop * 100).toFixed(1)}% of rock height)`);
    check(dogEl.classList.contains('glow') && !rockEl.classList.contains('glow'),
      `r${r + 1} find: ONLY the dog glows (the rock does not)`);
    check(dogOnRock(), `r${r + 1} find: dog fully visible on the rock`);
    check(!bannerEl.classList.contains('show'), `r${r + 1} find: banner not shown yet`);

    // round 1: tap the dog; round 2: tap the rock (both count); round 3:
    // a wrong tap first (decoy zone -> Try again, still find), then the dog
    if (r === 2) {
      fire(zones[0], 'pointerdown');
      await sleep(60);
      check(T.phase === 'find', 'r3 wrong tap (pond): still in find phase, no failure');
      check(dogOnRock(), 'r3 wrong tap: dog still on the rock, nothing moved');
    }
    fire(r === 1 ? rockEl : dogEl, 'pointerdown');
    await sleep(60); // let onFound run up to the disc await
    check(T.phase === 'found', `r${r + 1} after tap: phase=found`);
    check(starsEl.children[r].classList.contains('earned') && starsEl.children[r].textContent === '★',
      `r${r + 1} star ${r + 1} filled SYNCHRONOUSLY at discovery (before disc ends)`);
    check(bannerEl.classList.contains('show'), `r${r + 1} discovery banner shown`);
    check(dogOnRock(), `r${r + 1} dog STILL on the rock during discovery sentence (disc)`);
    check(!dogEl.classList.contains('glow') && !rockEl.classList.contains('glow'),
      `r${r + 1} glows off at discovery`);

    await endCurrentLine('disc'); // disc ends -> word starts
    check(dogOnRock(), `r${r + 1} dog STILL on the rock during word ("On!")`);
    await endCurrentLine('word'); // word ends -> praise starts, dog bounces (in place)
    await sleep(60);
    check(dogHappyOnRock(), `r${r + 1} dog happy-bounces ONLY at praise, still on the rock`);
    await endCurrentLine('praise');
    await sleep(60);
    check(!dogEl.classList.contains('happy'), `r${r + 1} happy bounce ends after praise`);
  } else {
    await waitFor(() => T.phase === 'drag', 20000, 'round 4 drag phase');
    check(dogEl.classList.contains('glow') && !rockEl.classList.contains('glow'),
      `r4 drag: ONLY the dog glows (from the start of the round)`);
    check(!dogEl.classList.contains('gone'), `r4 drag: dog visible and draggable before drop`);
    // glow off while held, back on after a failed drop
    const c0 = dogEl.getBoundingClientRect();
    fire(dogEl, 'pointerdown', { clientX: c0.left + c0.width / 2, clientY: c0.top + c0.height / 2 });
    check(!dogEl.classList.contains('glow'), 'r4 drag: glow off while the dog is held');
    // wrong drag first: drop the dog in the far corner — gentle slide back, no failure
    fire(dogEl, 'pointermove', { clientX: 60, clientY: 650 });
    fire(dogEl, 'pointerup', { clientX: 60, clientY: 650 });
    await sleep(60);
    check(T.phase === 'drag', 'r4 wrong drag: still in drag phase, no failure');
    const stBack = dogStyle();
    check(approx(stBack.left, cfg.dogStart.left) && approx(stBack.bottom, cfg.dogStart.bottom),
      `r4 wrong drag: dog slid back to start (left ${stBack.left}, bottom ${stBack.bottom})`);
    check(dogEl.classList.contains('glow'), 'r4 wrong drag: glow back on for the retry');
    // now the correct drag: dog centre onto its rest centre above the rock
    const c = dogEl.getBoundingClientRect();
    const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    const tx = rp.cx / 100 * 1280, ty = 720 - rp.cy / 100 * 720;
    fire(dogEl, 'pointerdown', { clientX: cx, clientY: cy });
    fire(dogEl, 'pointermove', { clientX: tx, clientY: ty });
    fire(dogEl, 'pointerup', { clientX: tx, clientY: ty });
    await sleep(60);
    check(T.phase === 'found', `r4 after drop: phase=found`);
    check(dogOnRock(), `r4 after drop: dog snapped ONTO the rock at discovery`);
    check(starsEl.children[3].classList.contains('earned'),
      `r4 star 4 filled synchronously at discovery`);
    await endCurrentLine('disc');
    check(dogOnRock(), `r4 dog STILL on the rock during word ("On!")`);
    await endCurrentLine('word');
    await sleep(60);
    check(dogHappyOnRock(), `r4 dog happy-bounces ONLY at praise, still on the rock`);
    await endCurrentLine('praise');
  }
}

await waitFor(() => T.phase === 'celebrate', 20000, 'celebrate phase');
check(T.stars === 4, `end: stars = 4 (got ${T.stars})`);
check([...starsEl.children].every(s => s.classList.contains('earned') && s.textContent === '★'),
  'end: all 4 star slots filled gold');
check(!T.celebrateOverlay.classList.contains('hidden'), 'end: celebrate overlay shown');

/* ================= robustness: random taps + idle prompt ================= */
console.log('\n=== robustness: random taps + idle prompt ===');
fire(T.againBtn, 'click');
await sleep(50);
await waitFor(() => T.phase === 'find', 20000, 'restart round 1 find');
// random wrong taps: all three decoy zones + princess + (background is the stage)
for (const z of documentStub.querySelectorAll('.zone')) { fire(z, 'pointerdown'); await sleep(30); }
fire(T.princessEl, 'pointerdown'); await sleep(30);
check(T.phase === 'find', 'random taps: still in find phase, no freeze, no error');
check(dogOnRock(), 'random taps: dog still on the rock');
// idle: wait (no taps) for the princess's gentle prompt
let arrowSeen = false;
const idleT0 = Date.now();
while (Date.now() - idleT0 < 8000) {
  const a = currentAudio();
  if (a) a._fire('ended');
  if (hintArrow.classList.contains('show')) { arrowSeen = true; break; }
  await sleep(50);
}
check(arrowSeen, 'idle 5s+: princess prompts with the hint arrow');
check(T.phase === 'find', 'idle: still in find phase, no timeout failure');
// the correct tap still works after all that
fire(dogEl, 'pointerdown');
await sleep(60);
check(T.phase === 'found', 'after random taps + idle: correct tap still finds the dog');
check(dogOnRock(), 'after random taps + idle: dog still on the rock during discovery');
// stop this second run cleanly (do not play it to the end)
await endCurrentLine('disc'); await endCurrentLine('word');
await sleep(60);
check(dogHappyOnRock(), 'second run: dog happy-bounces only at praise, on the rock');

/* ================= numeric rest verification: all rounds x orientations ================= */
/* Bar-top estimates (conservative, from the shrunk subtitle CSS):
   landscape (cw 16): worst ~12.4% of stage height at a 667px-wide viewport
   -> use 13.0. Portrait (cw 21, single-line compact bar): worst ~11.5%
   at a 390px-wide stage -> use 12.0. The dog's bottom (= the rock top)
   must sit above these in every round. */
const BAR_TOP = { 16: 13.0, 21: 12.0 };
console.log('\n=== numeric rest verification (real restPosition) ===');
console.log('rock aspect-ratio 1.4: rockH = width / 1.4 * 16/9 (% stage height)');
console.log('dog bottom = rock top; dog centred on rock centre');
for (const cw of [16, 21]) {
  const dogH = cw * 16 / 9;
  const barTop = BAR_TOP[cw];
  console.log(`\n-- dog width ${cw}% (${cw === 16 ? 'landscape' : 'portrait'}) dog height ${dogH.toFixed(2)}% bar-top ${barTop}% --`);
  for (let r = 0; r < 4; r++) {
    const rock = T.ROUNDS[r].rock;
    const rp = T.restPosition(rock, cw);
    console.log(`r${r + 1} rock L${rock.left} B${rock.bottom} W${rock.width} | rockH ${rp.rockH.toFixed(2)} rockTop ${rp.rockTop.toFixed(2)} | dog L${rp.left} B${rp.bottom} cx ${rp.cx} cy ${rp.cy}`);
    check(approx(rp.bottom, rp.rockTop - rp.domeDrop * rp.rockH, 0.06), `r${r + 1} cw${cw}: dog bottom = rock top minus dome drop (${rp.bottom.toFixed(2)})`);
    check(approx(rp.cx, rock.left + rock.width / 2), `r${r + 1} cw${cw}: dog centred on rock (cx ${rp.cx.toFixed(2)} = rock centre ${(rock.left + rock.width / 2).toFixed(2)})`);
    check(rp.left >= 0 && rp.left + cw <= 100, `r${r + 1} cw${cw}: dog horizontally inside stage`);
    check(rp.bottom + dogH <= 100, `r${r + 1} cw${cw}: dog top inside stage (${(rp.bottom + dogH).toFixed(2)} <= 100)`);
    check(rp.bottom > barTop, `r${r + 1} cw${cw}: dog bottom (on the dome surface) above subtitle bar (${rp.bottom.toFixed(2)} > ${barTop})`);
    check(rp.bottom + dogH > 55, `r${r + 1} cw${cw}: dog top well clear of the subtitle bar (${(rp.bottom + dogH).toFixed(2)})`);
  }
}

/* ================= dropHit unit checks ================= */
console.log('\n=== dropHit unit checks ===');
for (let r = 0; r < 4; r++) {
  const rock = T.ROUNDS[r].rock;
  const rp = T.restPosition(rock, 16);
  const rockCentreY = rock.bottom + rp.rockH / 2; // centre of the rock itself
  check(T.dropHit(rock, 16, rp.cx, rp.cy) === true, `r${r + 1} dropHit: rest centre hits`);
  check(T.dropHit(rock, 16, rp.cx, rockCentreY) === true, `r${r + 1} dropHit: rock centre hits (dog dropped on the rock)`);
  check(T.dropHit(rock, 16, rp.cx, rp.rockTop) === true, `r${r + 1} dropHit: rock top edge hits`);
  check(T.dropHit(rock, 16, rock.left - 12, rp.cy) === true, `r${r + 1} dropHit: rock left edge -12 (generous) hits`);
  check(T.dropHit(rock, 16, 5, 10) === false, `r${r + 1} dropHit: far corner (5, 10) misses`);
  check(T.dropHit(rock, 16, rp.cx - 40, rp.cy) === false, `r${r + 1} dropHit: 40 points left of rest misses`);
  check(T.dropHit(rock, 16, rp.cx, rp.cy + 40) === false, `r${r + 1} dropHit: 40 points above rest misses`);
}

/* ================= round 3 vs round 2 rock distinctness ================= */
console.log('\n=== rock distinctness ===');
const r2 = T.ROUNDS[1].rock, r3 = T.ROUNDS[2].rock;
const overlap = Math.max(0, Math.min(r2.left + r2.width, r3.left + r3.width) - Math.max(r2.left, r3.left));
console.log(`r2 rock X [${r2.left}, ${r2.left + r2.width}] centre ${r2.left + r2.width / 2}; r3 rock X [${r3.left}, ${r3.left + r3.width}] centre ${r3.left + r3.width / 2}; overlap ${overlap}%`);
check(Math.abs((r3.left + r3.width / 2) - (r2.left + r2.width / 2)) >= 15,
  `r3 rock centre clearly separated from r2 (gap ${(Math.abs((r3.left + r3.width / 2) - (r2.left + r2.width / 2))).toFixed(1)}%)`);
check(overlap <= 3, `r3/r2 rock spans barely overlap (${overlap}%)`);

console.log('\n=== result ===');
if (failures.length === 0) { console.log('ALL CHECKS PASSED'); process.exit(0); }
console.log(`${failures.length} FAILURE(S):`); failures.forEach(f => console.log(' - ' + f));
process.exit(1);
