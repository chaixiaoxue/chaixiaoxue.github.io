/* Node DOM-stub smoke test for the v23 behind prototype (round 5: dedicated
 * peek symbols, no clip-path).
 *
 * Drives the FULL game through a stubbed DOM + stubbed Audio (manual
 * 'ended' so the test can pause mid-sentence and assert state):
 *  - peek positions (left/bottom/width) for all 4 rounds match peekGeometry()
 *    (landscape)
 *  - numeric peek verification for all 4 rounds x {landscape 16%, portrait 21%}
 *    using the REAL peekGeometry from game.js: BOTH ears fully left of the
 *    trunk with a generous gap, the tail clearly right of the trunk, both
 *    bits' bottom edges above the (shrunk) subtitle bar in both orientations
 *  - cat stays hidden (peek) through disc + word, hops out only at praise
 *  - star lands synchronously at the discovery moment (not at praise)
 *  - star count 4/4 at the end; one glowing target at a time
 *  - round 3 tree clearly distinct from round 2
 *
 * Run:  node smoke-test.mjs        (from this directory)
 * NOTE: portrait positions are verified NUMERICALLY from the same code
 * path (catWPct() measures live, so a real portrait browser gets cw=21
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
const stageEl = mkEl('stage'), treeEl = mkEl('tree'), catEl = mkEl('cat'),
      princessEl = mkEl('princess'), hintArrow = mkEl('hintArrow'),
      lineEn = mkEl('line-en'), lineZh = mkEl('line-zh'),
      burstBox = mkEl('burst'), starsEl = mkEl('stars'),
      peekEarsEl = mkEl('peekEars'), peekTailEl = mkEl('peekTail'),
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
treeEl._rect = () => {
  const w = pct(treeEl.style.width, 1280) ?? 0;
  const h = w * 900 / 860;
  const l = pct(treeEl.style.left, 1280) ?? 0;
  const b = pct(treeEl.style.bottom, 720) ?? 0;
  return { left: l, top: 720 - b - h, width: w, height: h, right: l + w, bottom: 720 - b };
};
catEl._rect = () => {
  const w = catEl.offsetWidth, h = catEl.offsetHeight;
  const l = pct(catEl.style.left, 1280) ?? 0;
  let t = pct(catEl.style.top, 720);
  if (t == null) t = 720 - (pct(catEl.style.bottom, 720) ?? 0) - h;
  return { left: l, top: t, width: w, height: h, right: l + w, bottom: t + h };
};
catEl.offsetWidth = 204.8; catEl.offsetHeight = 204.8; // 16% of 1280, aspect 1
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
  peekGeometry, ROUNDS, LINES,
  get phase() { return phase; },
  get round() { return round; },
  get stars() { return stars; },
  stage: document.querySelector('#stage'), treeEl, catEl, princessEl,
  hintArrow, lineEn, lineZh, burstBox, starsEl, peekEarsEl, peekTailEl, bannerEl,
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
function catHidden() {
  return catEl.classList.contains('gone')
    && peekEarsEl.classList.contains('show')
    && peekTailEl.classList.contains('show');
}
function catOut() {
  return !catEl.classList.contains('gone')
    && !peekEarsEl.classList.contains('show')
    && !peekTailEl.classList.contains('show')
    && catEl.classList.contains('happy');
}
async function endCurrentLine(label) {
  // fire 'ended' until the current line's audio changes / is consumed
  const before = currentAudio();
  if (before) before._fire('ended');
  await sleep(40);
  if (label && currentAudio() === before && before) { before._fire('ended'); await sleep(40); }
}
function peekStyle(el) {
  return { left: parseFloat(el.style.left), bottom: parseFloat(el.style.bottom), width: parseFloat(el.style.width) };
}

/* ================= full game run ================= */
console.log('=== v23 behind smoke test (round 5: dedicated peek symbols) ===\n');
fire(T.startBtn, 'click');
await sleep(50);

for (let r = 0; r < 4; r++) {
  const cfg = T.ROUNDS[r];
  console.log(`--- round ${r + 1} (${cfg.type}) tree left=${cfg.tree.left} bottom=${cfg.tree.bottom} width=${cfg.tree.width} ---`);
  if (cfg.type === 'find') {
    await waitFor(() => T.phase === 'find', 20000, `round ${r + 1} find phase`);
    // peek positions match the real peekGeometry (landscape, cw=16)
    const g = T.peekGeometry(cfg.tree, 16);
    const ears = peekStyle(peekEarsEl), tail = peekStyle(peekTailEl);
    check(approx(ears.left, g.ears.left) && approx(ears.bottom, g.ears.bottom) && approx(ears.width, g.ears.width),
      `r${r + 1} ears style = geometry (left ${ears.left.toFixed(2)} vs ${g.ears.left.toFixed(2)}, bottom ${ears.bottom.toFixed(2)} vs ${g.ears.bottom.toFixed(2)}, width ${ears.width.toFixed(2)} vs ${g.ears.width.toFixed(2)})`);
    check(approx(tail.left, g.tail.left) && approx(tail.bottom, g.tail.bottom) && approx(tail.width, g.tail.width),
      `r${r + 1} tail style = geometry (left ${tail.left.toFixed(2)} vs ${g.tail.left.toFixed(2)}, bottom ${tail.bottom.toFixed(2)} vs ${g.tail.bottom.toFixed(2)}, width ${tail.width.toFixed(2)} vs ${g.tail.width.toFixed(2)})`);
    check(treeEl.classList.contains('glow') && !catEl.classList.contains('glow'),
      `r${r + 1} find: ONLY the tree glows`);
    check(catHidden(), `r${r + 1} find: cat hidden (peek ears+tail only)`);
    check(!bannerEl.classList.contains('show'), `r${r + 1} find: banner not shown yet`);

    // tap the tree -> discovery starts
    fire(treeEl, 'pointerdown');
    await sleep(60); // let onFound run up to the disc await
    check(T.phase === 'found', `r${r + 1} after tap: phase=found`);
    check(starsEl.children[r].classList.contains('earned') && starsEl.children[r].textContent === '★',
      `r${r + 1} star ${r + 1} filled SYNCHRONOUSLY at discovery (before disc ends)`);
    check(bannerEl.classList.contains('show'), `r${r + 1} discovery banner shown`);
    check(catHidden(), `r${r + 1} cat STILL hidden during discovery sentence (disc)`);
    check(!treeEl.classList.contains('glow'), `r${r + 1} tree glow off at discovery`);

    await endCurrentLine('disc'); // disc ends -> word starts
    check(catHidden(), `r${r + 1} cat STILL hidden during word ("Behind!")`);
    await endCurrentLine('word'); // word ends -> praise starts, cat hops out
    await sleep(60);
    check(catOut(), `r${r + 1} cat hops out ONLY at praise (visible + happy)`);
    await endCurrentLine('praise');
  } else {
    await waitFor(() => T.phase === 'drag', 20000, 'round 4 drag phase');
    check(catEl.classList.contains('glow') && !treeEl.classList.contains('glow'),
      `r4 drag: ONLY the cat glows`);
    check(!catHidden(), `r4 drag: cat visible and draggable before drop`);
    // wrong drag first: drop the cat in the far corner — gentle slide back, no failure
    const c0 = catEl.getBoundingClientRect();
    fire(catEl, 'pointerdown', { clientX: c0.left + c0.width / 2, clientY: c0.top + c0.height / 2 });
    fire(catEl, 'pointermove', { clientX: 60, clientY: 650 });
    fire(catEl, 'pointerup', { clientX: 60, clientY: 650 });
    await sleep(60);
    check(T.phase === 'drag', 'r4 wrong drag: still in drag phase, no failure');
    check(!catEl.classList.contains('gone'), 'r4 wrong drag: cat still visible after sliding back');
    // now the correct drag: cat to the centre of the tree
    const c = catEl.getBoundingClientRect();
    const t = treeEl.getBoundingClientRect();
    const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    const tx = t.left + t.width / 2, ty = t.top + t.height / 2;
    fire(catEl, 'pointerdown', { clientX: cx, clientY: cy });
    fire(catEl, 'pointermove', { clientX: tx, clientY: ty });
    fire(catEl, 'pointerup', { clientX: tx, clientY: ty });
    await sleep(60);
    check(T.phase === 'found', `r4 after drop: phase=found`);
    check(catHidden(), `r4 after drop: cat hidden behind tree (peek) at discovery`);
    const g = T.peekGeometry(cfg.tree, 16);
    const ears = peekStyle(peekEarsEl), tail = peekStyle(peekTailEl);
    check(approx(ears.left, g.ears.left) && approx(ears.bottom, g.ears.bottom) && approx(ears.width, g.ears.width),
      `r4 ears style = geometry (left ${ears.left.toFixed(2)} vs ${g.ears.left.toFixed(2)}, width ${ears.width.toFixed(2)} vs ${g.ears.width.toFixed(2)})`);
    check(approx(tail.left, g.tail.left) && approx(tail.bottom, g.tail.bottom) && approx(tail.width, g.tail.width),
      `r4 tail style = geometry (left ${tail.left.toFixed(2)} vs ${g.tail.left.toFixed(2)}, width ${tail.width.toFixed(2)} vs ${g.tail.width.toFixed(2)})`);
    check(starsEl.children[3].classList.contains('earned'),
      `r4 star 4 filled synchronously at discovery`);
    await endCurrentLine('disc');
    check(catHidden(), `r4 cat STILL hidden during word ("Behind!")`);
    await endCurrentLine('word');
    await sleep(60);
    check(catOut(), `r4 cat hops out ONLY at praise`);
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
fire(treeEl, 'pointerdown');
await sleep(60);
check(T.phase === 'found', 'after random taps + idle: correct tap still finds the cat');
check(catHidden(), 'after random taps + idle: cat still hidden during discovery');
// stop this second run cleanly (do not play it to the end)
await endCurrentLine('disc'); await endCurrentLine('word');
await sleep(60);
check(catOut(), 'second run: cat hops out only at praise');

/* ================= numeric peek verification: all rounds x orientations ================= */
/* Bar-top estimates (conservative, from the shrunk subtitle CSS):
   landscape (cw 16): worst ~12.4% of stage height at a 667px-wide viewport
   -> use 13.0. Portrait (cw 21, single-line compact bar): worst ~11.5%
   at a 390px-wide stage -> use 12.0. The bits' VISIBLE parts (the ears
   themselves, the tail tip) must sit above these in every round.
   Conservative trunk edges for the checker (widest the trunk gets anywhere
   the bits reach, incl. the base flare): L 360, R 537 of 860. */
const BAR_TOP = { 16: 13.0, 21: 12.0 };
console.log('\n=== numeric peek verification (real peekGeometry) ===');
console.log('trunk measured row by row from tree.png alpha: clean band rows 750-850');
console.log('reference edges over peek band rows 770-830: L 366, R 509 of 860; peek centred on row 810');
console.log('ears symbol 200x70 (dome vx 0.14-0.86, ears vx 0.25-0.75, pink inners vx 0.30-0.41 / 0.59-0.71);');
console.log('tail symbol 120x120 (content vx 0.14-0.93, tip at vx 0.68, vy 0.25);');
console.log('gaps: ears div right edge 70 tree-px left of trunkL; tail div left edge 70 tree-px right of trunkR');
for (const cw of [16, 21]) {
  const ch = cw * 16 / 9;
  const barTop = BAR_TOP[cw];
  console.log(`\n-- cat width ${cw}% (${cw === 16 ? 'landscape' : 'portrait'}) cat height ${ch.toFixed(2)}% bar-top ${barTop}% --`);
  for (let r = 0; r < 4; r++) {
    const tree = T.ROUNDS[r].tree;
    const g = T.peekGeometry(tree, cw);
    const earsL = g.ears.left, tailL = g.tail.left;
    const earsW = g.ears.width, tailW = g.tail.width;
    const earsH = g.ears.height, tailH = g.tail.height;
    // ears: content spans vx 0.14-0.86; the ears themselves vx 0.25-0.75
    // (left ear 0.25-0.46, right ear 0.54-0.75); pink inners 0.30-0.41 / 0.59-0.71
    const earL0 = earsL + 0.25 * earsW, earL1 = earsL + 0.46 * earsW; // left ear
    const earR0 = earsL + 0.54 * earsW, earR1 = earsL + 0.75 * earsW; // right ear
    const earsContentR = earsL + 0.86 * earsW; // dome right edge
    // ears' visual bottom = bottom of the ear triangles (vy 0.60 of the 70-tall symbol)
    const earsVisBottom = g.ears.bottom + (1 - 0.60) * earsH;
    // tail: content spans vx 0.14-0.93; the tip at vx 0.68, vy 0.25
    const tailContentL = tailL + 0.14 * tailW;
    const tipX = tailL + 0.68 * tailW, tipY = g.tail.cy + (0.5 - 0.25) * tailH;
    // conservative trunk edges (checker): L 360, R 537 of 860
    const consL = tree.left + (360 / 860) * tree.width;
    const consR = tree.left + (537 / 860) * tree.width;
    console.log(`r${r + 1} tree L${tree.left} B${tree.bottom} W${tree.width} | trunk [${g.trunkL.toFixed(2)}, ${g.trunkR.toFixed(2)}] peekY ${g.peekY.toFixed(2)} junctionY ${g.junctionY.toFixed(2)}`);
    console.log(`    ears div X [${earsL.toFixed(2)}, ${(earsL + earsW).toFixed(2)}] | left ear [${earL0.toFixed(2)}, ${earL1.toFixed(2)}] right ear [${earR0.toFixed(2)}, ${earR1.toFixed(2)}] (trunkL ${g.trunkL.toFixed(2)}, conservative ${consL.toFixed(2)})`);
    console.log(`    tail div X [${tailL.toFixed(2)}, ${(tailL + tailW).toFixed(2)}] | tip (${tipX.toFixed(2)}, ${tipY.toFixed(2)}) | content left ${tailContentL.toFixed(2)} (trunkR ${g.trunkR.toFixed(2)}, conservative ${consR.toFixed(2)})`);
    // generous gaps, measured from the trunk edge at the peek rows:
    check(approx(g.ears.width, 0.70 * cw, 0.01), `r${r + 1} cw${cw}: ears div width = 0.70 x cat (${g.ears.width.toFixed(2)}%)`);
    check(approx(g.tail.width, 0.50 * cw, 0.01), `r${r + 1} cw${cw}: tail div width = 0.50 x cat (${g.tail.width.toFixed(2)}%)`);
    check(earR1 < g.trunkL && earL1 < g.trunkL, `r${r + 1} cw${cw}: BOTH ears fully left of trunk (L ${earL0.toFixed(1)}-${earL1.toFixed(1)}, R ${earR0.toFixed(1)}-${earR1.toFixed(1)})`);
    check(g.trunkL - earR1 >= 1.5, `r${r + 1} cw${cw}: right-ear gap generous (${(g.trunkL - earR1).toFixed(2)}% clear of trunkL)`);
    check(consL - earR1 >= 1.5, `r${r + 1} cw${cw}: right ear clear of the CONSERVATIVE trunk edge (360) by ${(consL - earR1).toFixed(2)}%`);
    check(earsContentR < g.trunkL, `r${r + 1} cw${cw}: whole ears div (incl. dome) left of trunk (${earsContentR.toFixed(2)} < ${g.trunkL.toFixed(2)})`);
    check(g.ears.cy < g.junctionY && g.ears.cy > tree.bottom, `r${r + 1} cw${cw}: ears in the trunk zone, below the canopy junction (peekY ${g.peekY.toFixed(2)} < junction ${g.junctionY.toFixed(2)})`);
    check(earsVisBottom > barTop, `r${r + 1} cw${cw}: ears' visual bottom above subtitle bar (${earsVisBottom.toFixed(2)} > ${barTop})`);
    check(tailContentL > g.trunkR, `r${r + 1} cw${cw}: tail content fully right of trunk (${tailContentL.toFixed(2)} > ${g.trunkR.toFixed(2)})`);
    check(tailContentL - consR >= 1, `r${r + 1} cw${cw}: tail clear of the CONSERVATIVE trunk edge (537) by ${(tailContentL - consR).toFixed(2)}%`);
    check(tipX - g.trunkR >= 2, `r${r + 1} cw${cw}: tail tip well right of trunk (${(tipX - g.trunkR).toFixed(2)}%)`);
    check(tipY > barTop, `r${r + 1} cw${cw}: tail tip above subtitle bar (${tipY.toFixed(2)} > ${barTop})`);
    check(tipY < g.junctionY + 4, `r${r + 1} cw${cw}: tail tip near mid-trunk height (tipY ${tipY.toFixed(2)}, junction ${g.junctionY.toFixed(2)})`);
    check(earsL >= 0 && earsL + earsW <= 100 && tailL >= 0 && tailL + tailW <= 100,
      `r${r + 1} cw${cw}: peek elements inside stage`);
    check(g.ears.bottom >= 0 && g.tail.bottom >= 0 && g.ears.cy + earsH / 2 <= 100 && g.tail.cy + tailH / 2 <= 100,
      `r${r + 1} cw${cw}: peek bits vertically inside stage`);
  }
}

/* ================= round 3 vs round 2 tree distinctness ================= */
console.log('\n=== tree distinctness ===');
const r2 = T.ROUNDS[1].tree, r3 = T.ROUNDS[2].tree;
const overlap = Math.max(0, Math.min(r2.left + r2.width, r3.left + r3.width) - Math.max(r2.left, r3.left));
console.log(`r2 tree X [${r2.left}, ${r2.left + r2.width}] centre ${r2.left + r2.width / 2}; r3 tree X [${r3.left}, ${r3.left + r3.width}] centre ${r3.left + r3.width / 2}; overlap ${overlap}%`);
check(Math.abs((r3.left + r3.width / 2) - (r2.left + r2.width / 2)) >= 15,
  `r3 tree centre clearly separated from r2 (gap ${(Math.abs((r3.left + r3.width / 2) - (r2.left + r2.width / 2))).toFixed(1)}%)`);
check(overlap <= 3, `r3/r2 tree spans barely overlap (${overlap}%)`);

console.log('\n=== result ===');
if (failures.length === 0) { console.log('ALL CHECKS PASSED'); process.exit(0); }
console.log(`${failures.length} FAILURE(S):`); failures.forEach(f => console.log(' - ' + f));
process.exit(1);
