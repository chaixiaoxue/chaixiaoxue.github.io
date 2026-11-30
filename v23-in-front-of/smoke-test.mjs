/* Node DOM-stub smoke test for the v23 in-front-of prototype.
 *
 * Drives the FULL game through a stubbed DOM + stubbed Audio (manual
 * 'ended' so the test can pause mid-sentence and assert state):
 *  - dog rest position (left/bottom) for all 4 rounds matches restPosition()
 *    (landscape, cw=17), and the dog overlaps the house zone at rest
 *  - dog fully visible + glowing during find; dog AND house both count
 *    as finding the dog; pond/bush are wrong taps ("Try again")
 *  - dog stays in front of the house (at rest) through disc + word,
 *    happy-bounces only at praise
 *  - star lands synchronously at the discovery moment (not at praise)
 *  - star count 4/4 at the end; one glowing target at a time
 *  - drag round: glow on at drag phase / off while held / back on after a
 *    failed drop; wrong drag slides back to the start spot; correct drag
 *    (dog centre inside DROP_ZONE) snaps to rest and discovers
 *  - numeric restPosition verification for all 4 rounds x {landscape 17%,
 *    portrait 21%} using the REAL restPosition from game.js: dog fully
 *    on stage, overlapping the house zone, centre inside the house zone
 *    and inside DROP_ZONE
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
const stageEl = mkEl('stage'), dogEl = mkEl('dog'),
      princessEl = mkEl('princess'), hintArrow = mkEl('hintArrow'),
      lineEn = mkEl('line-en'), lineZh = mkEl('line-zh'),
      burstBox = mkEl('burst'), starsEl = mkEl('stars'),
      houseZoneEl = mkEl('houseZone'),
      bannerEl = mkEl('discoverBanner');
const sceneEl = mkEl('scene');
const zones = [mkEl('zone-pond'), mkEl('zone-bush')];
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
dogEl._rect = () => {
  const w = dogEl.offsetWidth, h = dogEl.offsetHeight;
  const l = pct(dogEl.style.left, 1280) ?? 0;
  let t = pct(dogEl.style.top, 720);
  if (t == null) t = 720 - (pct(dogEl.style.bottom, 720) ?? 0) - h;
  return { left: l, top: t, width: w, height: h, right: l + w, bottom: t + h };
};
dogEl.offsetWidth = 217.6; dogEl.offsetHeight = 217.6; // 17% of 1280, aspect 1
princessEl.offsetWidth = 192;
/* the house zone comes from CSS (#houseZone: left 76% top 38% w 18% h 26%) */
houseZoneEl._rect = () => ({
  left: 0.76 * 1280, top: 0.38 * 720, width: 0.18 * 1280, height: 0.26 * 720,
  right: 0.94 * 1280, bottom: 0.64 * 720,
});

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
  restPosition, ROUNDS, LINES, HOUSE_ZONE, DROP_ZONE,
  get phase() { return phase; },
  get round() { return round; },
  get stars() { return stars; },
  stage: document.querySelector('#stage'), dogEl, princessEl,
  hintArrow, lineEn, lineZh, burstBox, starsEl, houseZoneEl, bannerEl,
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
function dogVisible() {
  // no 'gone' class exists in this word at all — the dog is never hidden
  return !dogEl.classList.contains('gone') && dogEl.style.opacity !== '0';
}
function dogAtRest(r) {
  const rest = T.restPosition(r, 17);
  return approx(parseFloat(dogEl.style.left), rest.left) &&
         approx(parseFloat(dogEl.style.bottom), rest.bottom);
}
async function endCurrentLine(label) {
  // fire 'ended' until the current line's audio changes / is consumed
  const before = currentAudio();
  if (before) before._fire('ended');
  await sleep(40);
  if (label && currentAudio() === before && before) { before._fire('ended'); await sleep(40); }
}

/* ================= full game run ================= */
console.log('=== v23 in-front-of smoke test (dog always visible, no hiding) ===\n');
fire(T.startBtn, 'click');
await sleep(50);

for (let r = 0; r < 4; r++) {
  const cfg = T.ROUNDS[r];
  console.log(`--- round ${r + 1} (${cfg.type}) dogStart left=${cfg.dogStart.left} ---`);
  if (cfg.type === 'find') {
    await waitFor(() => T.phase === 'find', 20000, `round ${r + 1} find phase`);
    // dog at its rest spot in front of the house, matching restPosition
    const rest = T.restPosition(r, 17);
    check(dogAtRest(r),
      `r${r + 1} dog at rest = restPosition (left ${dogEl.style.left} vs ${rest.left}, bottom ${dogEl.style.bottom} vs ${rest.bottom})`);
    check(dogVisible(), `r${r + 1} find: dog fully visible (never hidden)`);
    check(dogEl.classList.contains('glow') && !houseZoneEl.classList.contains('glow'),
      `r${r + 1} find: ONLY the dog glows`);
    check(!bannerEl.classList.contains('show'), `r${r + 1} find: banner not shown yet`);

    // tap the dog (r1, r3) or the house (r2) -> discovery starts
    if (r === 1) fire(houseZoneEl, 'pointerdown');
    else fire(dogEl, 'pointerdown');
    await sleep(60); // let onFound run up to the disc await
    check(T.phase === 'found', `r${r + 1} after tap: phase=found`);
    check(starsEl.children[r].classList.contains('earned') && starsEl.children[r].textContent === '★',
      `r${r + 1} star ${r + 1} filled SYNCHRONOUSLY at discovery (before disc ends)`);
    check(bannerEl.classList.contains('show'), `r${r + 1} discovery banner shown`);
    check(dogAtRest(r), `r${r + 1} dog STILL at rest in front of the house during discovery sentence (disc)`);
    check(dogVisible(), `r${r + 1} dog STILL visible during discovery sentence (disc)`);
    check(!dogEl.classList.contains('glow'), `r${r + 1} dog glow off at discovery`);

    await endCurrentLine('disc'); // disc ends -> word starts
    check(dogAtRest(r), `r${r + 1} dog STILL at rest during word ("In front of!")`);
    check(dogVisible(), `r${r + 1} dog STILL visible during word`);
    await endCurrentLine('word'); // word ends -> praise starts, dog happy-bounces
    await sleep(60);
    check(dogAtRest(r) && dogEl.classList.contains('happy'),
      `r${r + 1} dog happy-bounces IN PLACE at praise (at rest + happy)`);
    await endCurrentLine('praise');
  } else {
    await waitFor(() => T.phase === 'drag', 20000, 'round 4 drag phase');
    check(dogEl.classList.contains('glow') && !houseZoneEl.classList.contains('glow'),
      `r4 drag: ONLY the dog glows (from the start of the round)`);
    check(dogVisible(), `r4 drag: dog visible and draggable before drop`);
    const start = T.ROUNDS[3].dogStart;
    check(approx(parseFloat(dogEl.style.left), start.left),
      `r4 drag: dog starts at dogStart (left ${dogEl.style.left} vs ${start.left})`);
    // wrong drag first: drop the dog in the far corner — gentle slide back, no failure
    const c0 = dogEl.getBoundingClientRect();
    fire(dogEl, 'pointerdown', { clientX: c0.left + c0.width / 2, clientY: c0.top + c0.height / 2 });
    check(!dogEl.classList.contains('glow'), 'r4 drag: glow OFF while the dog is held');
    fire(dogEl, 'pointermove', { clientX: 60, clientY: 650 });
    fire(dogEl, 'pointerup', { clientX: 60, clientY: 650 });
    await sleep(60);
    check(T.phase === 'drag', 'r4 wrong drag: still in drag phase, no failure');
    check(dogVisible(), 'r4 wrong drag: dog still visible after sliding back');
    check(approx(parseFloat(dogEl.style.left), start.left),
      `r4 wrong drag: dog slid back to dogStart (left ${dogEl.style.left} vs ${start.left})`);
    check(dogEl.classList.contains('glow'), 'r4 wrong drag: glow BACK ON for the retry');
    // now the correct drag: dog to the centre of the house front
    const c = dogEl.getBoundingClientRect();
    const hz = houseZoneEl.getBoundingClientRect();
    const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    const tx = hz.left + hz.width / 2, ty = hz.top + hz.height / 2;
    fire(dogEl, 'pointerdown', { clientX: cx, clientY: cy });
    fire(dogEl, 'pointermove', { clientX: tx, clientY: ty });
    fire(dogEl, 'pointerup', { clientX: tx, clientY: ty });
    await sleep(60);
    check(T.phase === 'found', `r4 after drop: phase=found`);
    check(dogAtRest(3), `r4 after drop: dog snapped to rest in front of the house`);
    check(dogVisible(), `r4 after drop: dog visible at discovery`);
    check(starsEl.children[3].classList.contains('earned'),
      `r4 star 4 filled synchronously at discovery`);
    await endCurrentLine('disc');
    check(dogAtRest(3), `r4 dog STILL at rest during word ("In front of!")`);
    await endCurrentLine('word');
    await sleep(60);
    check(dogAtRest(3) && dogEl.classList.contains('happy'),
      `r4 dog happy-bounces IN PLACE at praise`);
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
// random wrong taps: both decoy zones + princess + (background is the stage)
for (const z of documentStub.querySelectorAll('.zone')) { fire(z, 'pointerdown'); await sleep(30); }
fire(T.princessEl, 'pointerdown'); await sleep(30);
check(T.phase === 'find', 'random taps: still in find phase, no freeze, no error');
check(dogAtRest(0), 'random taps: dog still at rest in front of the house');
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
// the correct tap still works after all that (tap the house this time)
fire(houseZoneEl, 'pointerdown');
await sleep(60);
check(T.phase === 'found', 'after random taps + idle: tapping the HOUSE still finds the dog');
check(dogAtRest(0), 'after random taps + idle: dog still at rest during discovery');
// stop this second run cleanly (do not play it to the end)
await endCurrentLine('disc'); await endCurrentLine('word');
await sleep(60);
check(dogAtRest(0) && dogEl.classList.contains('happy'),
  'second run: dog happy-bounces in place at praise');

/* ================= numeric restPosition verification: all rounds x orientations ================= */
/* House zone (stage %): x 76-94, y 38-64. Dog height = cw * 16/9 % of stage
   height; bottom 10% -> the dog spans y [100-(10+h), 90] from the top.
   cw 17: h 30.2 -> y [59.8, 90], overlap with the house zone 59.8-64.
   cw 21: h 37.3 -> y [52.7, 90], overlap 52.7-64.
   DROP_ZONE (stage %): x 74-96, y 35-90 — the house zone widened 12% and
   extended down to the ground, because a ground-standing dog's centre
   (y ~75%) can never sit inside the literal house box (y 38-64%). */
const STAGE_AR = 16 / 9;
console.log('\n=== numeric restPosition verification (real restPosition) ===');
console.log('house zone x 76-94 y 38-64; DROP_ZONE x 74-96 y 35-90 (house zone +12% wide, extended to the ground)');
for (const cw of [17, 21]) {
  const h = cw * STAGE_AR;
  const dogTop = 100 - (10 + h); // y from top
  console.log(`\n-- dog width ${cw}% (${cw === 17 ? 'landscape' : 'portrait'}) dog height ${h.toFixed(2)}% y [${dogTop.toFixed(2)}, 90] --`);
  for (let r = 0; r < 4; r++) {
    const rest = T.restPosition(r, cw);
    const dogL = rest.left, dogR = rest.left + cw;
    const cx = rest.left + cw / 2, cy = 90 - h / 2; // dog centre, y from top
    const overlapX = Math.min(dogR, 94) - Math.max(dogL, 76);
    const overlapY = Math.min(90, 64) - Math.max(dogTop, 38);
    console.log(`r${r + 1} rest left ${rest.left} bottom ${rest.bottom} | dog X [${dogL}, ${dogR}] centre (${cx.toFixed(1)}, ${cy.toFixed(1)}) | overlap with house zone x ${overlapX.toFixed(1)}% y ${overlapY.toFixed(1)}%`);
    check(rest.bottom === 10, `r${r + 1} cw${cw}: bottom = 10 (ground level)`);
    check(dogL >= 0 && dogR <= 100, `r${r + 1} cw${cw}: dog fully on stage horizontally ([${dogL}, ${dogR}])`);
    check(dogTop >= 0, `r${r + 1} cw${cw}: dog fully on stage vertically (top ${dogTop.toFixed(1)})`);
    check(overlapX >= 8, `r${r + 1} cw${cw}: dog overlaps house zone horizontally by ${overlapX.toFixed(1)}% (>= 8)`);
    check(overlapY >= 2, `r${r + 1} cw${cw}: dog overlaps house zone vertically by ${overlapY.toFixed(1)}% (>= 2)`);
    check(cx >= 76 && cx <= 94, `r${r + 1} cw${cw}: dog centre x (${cx.toFixed(1)}) inside house zone x 76-94`);
    check(cx >= T.DROP_ZONE.left && cx <= T.DROP_ZONE.left + T.DROP_ZONE.width &&
          cy >= T.DROP_ZONE.top && cy <= T.DROP_ZONE.top + T.DROP_ZONE.height,
      `r${r + 1} cw${cw}: dog centre (${cx.toFixed(1)}, ${cy.toFixed(1)}) inside DROP_ZONE`);
  }
}
const restLefts = [0, 1, 2, 3].map(r => T.restPosition(r, 17).left);
check(new Set(restLefts).size >= 3,
  `rest spots vary across rounds (lefts ${restLefts.join(', ')})`);
const starts = T.ROUNDS.map(c => c.dogStart.left);
check(new Set(starts).size >= 3,
  `dog start spots vary across rounds (lefts ${starts.join(', ')})`);

/* ================= house zone / drop zone constants ================= */
console.log('\n=== zone constants ===');
check(T.HOUSE_ZONE.left === 76 && T.HOUSE_ZONE.top === 38 &&
      T.HOUSE_ZONE.width === 18 && T.HOUSE_ZONE.height === 26,
  `HOUSE_ZONE = behind's zone-house box (76/38/18/26, got ${JSON.stringify(T.HOUSE_ZONE)})`);
check(T.DROP_ZONE.left === 74 && T.DROP_ZONE.width === 22,
  `DROP_ZONE x 74-96 = house zone widened by ~12% (got ${T.DROP_ZONE.left}-${T.DROP_ZONE.left + T.DROP_ZONE.width})`);

console.log('\n=== result ===');
if (failures.length === 0) { console.log('ALL CHECKS PASSED'); process.exit(0); }
console.log(`${failures.length} FAILURE(S):`); failures.forEach(f => console.log(' - ' + f));
process.exit(1);
