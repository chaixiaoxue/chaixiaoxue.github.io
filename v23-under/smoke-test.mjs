/* Node DOM-stub smoke test for the v23 under prototype.
 *
 * Drives the FULL game through a stubbed DOM + stubbed Audio (manual
 * 'ended' so the test can pause mid-sentence and assert state):
 *  - peek position (left/bottom/width) for all 4 rounds matches
 *    peekBirdGeometry() (landscape)
 *  - numeric peek verification for all 4 rounds x {landscape 16%, portrait 21%}
 *    using the REAL peekBirdGeometry from game.js: the peek head sits
 *    below the canopy edge with a visible gap, its eyes clear of the
 *    centre pole, and its bottom edge above the (shrunk) subtitle bar
 *    in both orientations
 *  - bird stays hidden (peek) through disc + word, hops out only at praise
 *  - star lands synchronously at the discovery moment (not at praise)
 *  - star count 4/4 at the end; one glowing target at a time
 *  - round 3 umbrella clearly distinct from round 2
 *  - drag round: bird glows at drag phase, glow off while held, glow
 *    back on after a failed drop; wrong drag slides back
 *
 * Run:  node smoke-test.mjs        (from this directory)
 * NOTE: portrait positions are verified NUMERICALLY from the same code
 * path (birdWPct() measures live, so a real portrait browser gets cw=21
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
const stageEl = mkEl('stage'), umbrellaEl = mkEl('umbrella'), birdEl = mkEl('bird'),
      princessEl = mkEl('princess'), hintArrow = mkEl('hintArrow'),
      lineEn = mkEl('line-en'), lineZh = mkEl('line-zh'),
      burstBox = mkEl('burst'), starsEl = mkEl('stars'),
      peekBirdEl = mkEl('peekBird'),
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
umbrellaEl._rect = () => {
  const w = pct(umbrellaEl.style.width, 1280) ?? 0;
  const h = w; // aspect-ratio 1 (umbrella viewBox 200x200)
  const l = pct(umbrellaEl.style.left, 1280) ?? 0;
  const b = pct(umbrellaEl.style.bottom, 720) ?? 0;
  return { left: l, top: 720 - b - h, width: w, height: h, right: l + w, bottom: 720 - b };
};
birdEl._rect = () => {
  const w = birdEl.offsetWidth, h = birdEl.offsetHeight;
  const l = pct(birdEl.style.left, 1280) ?? 0;
  let t = pct(birdEl.style.top, 720);
  if (t == null) t = 720 - (pct(birdEl.style.bottom, 720) ?? 0) - h;
  return { left: l, top: t, width: w, height: h, right: l + w, bottom: t + h };
};
birdEl.offsetWidth = 204.8; birdEl.offsetHeight = 204.8; // 16% of 1280, aspect 1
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
  peekBirdGeometry, ROUNDS, LINES,
  get phase() { return phase; },
  get round() { return round; },
  get stars() { return stars; },
  stage: document.querySelector('#stage'), umbrellaEl, birdEl, princessEl,
  hintArrow, lineEn, lineZh, burstBox, starsEl, peekBirdEl, bannerEl,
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
function birdHidden() {
  return birdEl.classList.contains('gone')
    && peekBirdEl.classList.contains('show');
}
function birdOut() {
  return !birdEl.classList.contains('gone')
    && !peekBirdEl.classList.contains('show')
    && birdEl.classList.contains('happy');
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
console.log('=== v23 under smoke test (dedicated peek head, no clip-path) ===\n');
fire(T.startBtn, 'click');
await sleep(50);

for (let r = 0; r < 4; r++) {
  const cfg = T.ROUNDS[r];
  console.log(`--- round ${r + 1} (${cfg.type}) umbrella left=${cfg.umbrella.left} bottom=${cfg.umbrella.bottom} width=${cfg.umbrella.width} ---`);
  if (cfg.type === 'find') {
    await waitFor(() => T.phase === 'find', 20000, `round ${r + 1} find phase`);
    // peek position matches the real peekBirdGeometry (landscape, cw=16)
    const g = T.peekBirdGeometry(cfg.umbrella, 16);
    const peek = peekStyle(peekBirdEl);
    check(approx(peek.left, g.peek.left) && approx(peek.bottom, g.peek.bottom) && approx(peek.width, g.peek.width),
      `r${r + 1} peek style = geometry (left ${peek.left.toFixed(2)} vs ${g.peek.left.toFixed(2)}, bottom ${peek.bottom.toFixed(2)} vs ${g.peek.bottom.toFixed(2)}, width ${peek.width.toFixed(2)} vs ${g.peek.width.toFixed(2)})`);
    check(umbrellaEl.classList.contains('glow') && !birdEl.classList.contains('glow'),
      `r${r + 1} find: ONLY the umbrella glows`);
    check(birdHidden(), `r${r + 1} find: bird hidden (peek head only)`);
    check(!bannerEl.classList.contains('show'), `r${r + 1} find: banner not shown yet`);

    // tap the umbrella -> discovery starts
    fire(umbrellaEl, 'pointerdown');
    await sleep(60); // let onFound run up to the disc await
    check(T.phase === 'found', `r${r + 1} after tap: phase=found`);
    check(starsEl.children[r].classList.contains('earned') && starsEl.children[r].textContent === '★',
      `r${r + 1} star ${r + 1} filled SYNCHRONOUSLY at discovery (before disc ends)`);
    check(bannerEl.classList.contains('show'), `r${r + 1} discovery banner shown`);
    check(birdHidden(), `r${r + 1} bird STILL hidden during discovery sentence (disc)`);
    check(!umbrellaEl.classList.contains('glow'), `r${r + 1} umbrella glow off at discovery`);

    await endCurrentLine('disc'); // disc ends -> word starts
    check(birdHidden(), `r${r + 1} bird STILL hidden during word ("Under!")`);
    await endCurrentLine('word'); // word ends -> praise starts, bird hops out
    await sleep(60);
    check(birdOut(), `r${r + 1} bird hops out ONLY at praise (visible + happy)`);
    await endCurrentLine('praise');
  } else {
    await waitFor(() => T.phase === 'drag', 20000, 'round 4 drag phase');
    check(birdEl.classList.contains('glow') && !umbrellaEl.classList.contains('glow'),
      `r4 drag: ONLY the bird glows`);
    check(!birdHidden(), `r4 drag: bird visible and draggable before drop`);
    // wrong drag first: drop the bird in the far corner — gentle slide back, no failure
    const c0 = birdEl.getBoundingClientRect();
    fire(birdEl, 'pointerdown', { clientX: c0.left + c0.width / 2, clientY: c0.top + c0.height / 2 });
    check(!birdEl.classList.contains('glow'), 'r4 drag: glow off while the bird is held');
    fire(birdEl, 'pointermove', { clientX: 60, clientY: 650 });
    fire(birdEl, 'pointerup', { clientX: 60, clientY: 650 });
    await sleep(60);
    check(T.phase === 'drag', 'r4 wrong drag: still in drag phase, no failure');
    check(!birdEl.classList.contains('gone'), 'r4 wrong drag: bird still visible after sliding back');
    check(birdEl.classList.contains('glow'), 'r4 wrong drag: bird glows again for the retry');
    // now the correct drag: bird to the centre of the umbrella's LOWER box
    // (under the canopy: below the rim, above the ground)
    const c = birdEl.getBoundingClientRect();
    const t = umbrellaEl.getBoundingClientRect();
    const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    const tx = t.left + t.width / 2, ty = t.top + t.height * 0.72;
    fire(birdEl, 'pointerdown', { clientX: cx, clientY: cy });
    check(!birdEl.classList.contains('glow'), 'r4 correct drag: glow off while the bird is held');
    fire(birdEl, 'pointermove', { clientX: tx, clientY: ty });
    fire(birdEl, 'pointerup', { clientX: tx, clientY: ty });
    await sleep(60);
    check(T.phase === 'found', `r4 after drop: phase=found`);
    check(birdHidden(), `r4 after drop: bird hidden under umbrella (peek) at discovery`);
    const g = T.peekBirdGeometry(cfg.umbrella, 16);
    const peek = peekStyle(peekBirdEl);
    check(approx(peek.left, g.peek.left) && approx(peek.bottom, g.peek.bottom) && approx(peek.width, g.peek.width),
      `r4 peek style = geometry (left ${peek.left.toFixed(2)} vs ${g.peek.left.toFixed(2)}, width ${peek.width.toFixed(2)} vs ${g.peek.width.toFixed(2)})`);
    check(starsEl.children[3].classList.contains('earned'),
      `r4 star 4 filled synchronously at discovery`);
    await endCurrentLine('disc');
    check(birdHidden(), `r4 bird STILL hidden during word ("Under!")`);
    await endCurrentLine('word');
    await sleep(60);
    check(birdOut(), `r4 bird hops out ONLY at praise`);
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
fire(umbrellaEl, 'pointerdown');
await sleep(60);
check(T.phase === 'found', 'after random taps + idle: correct tap still finds the bird');
check(birdHidden(), 'after random taps + idle: bird still hidden during discovery');
// stop this second run cleanly (do not play it to the end)
await endCurrentLine('disc'); await endCurrentLine('word');
await sleep(60);
check(birdOut(), 'second run: bird hops out only at praise');

/* ================= numeric peek verification: all rounds x orientations ================= */
/* Bar-top estimates (conservative, from the shrunk subtitle CSS):
   landscape (cw 16): worst ~12.4% of stage height at a 667px-wide viewport
   -> use 13.0. Portrait (cw 21, single-line compact bar): worst ~11.5%
   at a 390px-wide stage -> use 12.0. The peek's VISIBLE parts (the eyes
   and the beak) must sit above these in every round.
   The peek sits BELOW the canopy's bottom edge (55% of the umbrella
   height from the top) with a PEEK_GAP of 1.2% stage height, centred on
   the umbrella (nudged right by 0.12 x umbrella width so the pole clears
   the face). Pole: stroke 6/200 of the umbrella width, centred. */
const BAR_TOP = { 16: 13.0, 21: 12.0 };
console.log('\n=== numeric peek verification (real peekBirdGeometry) ===');
console.log('canopy bottom edge at 55% of umbrella height from the top; peek top 1.2% stage height below it');
console.log('peek symbol 200x120 (head vx 0.27-0.73, eyes vx 0.41/0.60, beak vx 0.68-0.82, tuft vy 0.06-0.13);');
console.log('peek centre nudged 0.12 x umbrella width right of the umbrella centre so the pole clears the face');
for (const cw of [16, 21]) {
  const barTop = BAR_TOP[cw];
  console.log(`\n-- bird width ${cw}% (${cw === 16 ? 'landscape' : 'portrait'}) bar-top ${barTop}% --`);
  for (let r = 0; r < 4; r++) {
    const umb = T.ROUNDS[r].umbrella;
    const g = T.peekBirdGeometry(umb, cw);
    const uh = umb.width * 16 / 9;
    const umbCx = umb.left + umb.width / 2;
    const poleHalf = (6 / 200) * umb.width / 2; // half the pole's width, % stage width
    const eyeL = g.peek.left + 0.41 * g.peek.width;
    const eyeR = g.peek.left + 0.60 * g.peek.width;
    const beakL = g.peek.left + 0.68 * g.peek.width;
    const beakR = g.peek.left + 0.82 * g.peek.width;
    const eyeY = g.peek.bottom + (1 - 56 / 120) * g.peek.height; // eyes at vy 56/120 from top
    console.log(`r${r + 1} umbrella L${umb.left} B${umb.bottom} W${umb.width} H${uh.toFixed(2)} | canopyBottomY ${g.canopyBottomY.toFixed(2)} peek top ${g.peek.top.toFixed(2)} bottom ${g.peek.bottom.toFixed(2)}`);
    console.log(`    peek X [${g.peek.left.toFixed(2)}, ${(g.peek.left + g.peek.width).toFixed(2)}] centre ${g.peek.cx.toFixed(2)} (umbrella centre ${umbCx.toFixed(2)}) | eyes ${eyeL.toFixed(2)} / ${eyeR.toFixed(2)} beak [${beakL.toFixed(2)}, ${beakR.toFixed(2)}] pole ±${poleHalf.toFixed(2)} around ${umbCx.toFixed(2)}`);
    check(approx(g.peek.width, 0.55 * cw, 0.01), `r${r + 1} cw${cw}: peek div width = 0.55 x bird (${g.peek.width.toFixed(2)}%)`);
    check(approx(g.canopyBottomY - g.peek.top, 1.2, 0.01), `r${r + 1} cw${cw}: visible gap between canopy edge and peek top (${(g.canopyBottomY - g.peek.top).toFixed(2)}%)`);
    check(g.peek.top < g.canopyBottomY, `r${r + 1} cw${cw}: whole peek head BELOW the canopy edge (top ${g.peek.top.toFixed(2)} < rim ${g.canopyBottomY.toFixed(2)})`);
    check(approx(g.peek.cx - umbCx, 0.12 * umb.width, 0.01), `r${r + 1} cw${cw}: peek centre nudged right of umbrella centre by ${(g.peek.cx - umbCx).toFixed(2)}%`);
    check(eyeL > umbCx + poleHalf + 0.5, `r${r + 1} cw${cw}: left eye clear of the pole (${eyeL.toFixed(2)} > ${(umbCx + poleHalf).toFixed(2)} by ${(eyeL - umbCx - poleHalf).toFixed(2)}%)`);
    check(eyeR > eyeL && beakL > eyeR, `r${r + 1} cw${cw}: eyes and beak in order left-to-right (face reads correctly)`);
    check(g.peek.bottom > barTop, `r${r + 1} cw${cw}: peek bottom above subtitle bar (${g.peek.bottom.toFixed(2)} > ${barTop})`);
    check(eyeY > barTop, `r${r + 1} cw${cw}: eyes above subtitle bar (${eyeY.toFixed(2)} > ${barTop})`);
    check(g.peek.bottom >= umb.bottom, `r${r + 1} cw${cw}: peek sits above the ground (bottom ${g.peek.bottom.toFixed(2)} >= umbrella bottom ${umb.bottom})`);
    check(g.peek.left >= 0 && g.peek.left + g.peek.width <= 100,
      `r${r + 1} cw${cw}: peek horizontally inside stage`);
    check(g.peek.bottom >= 0 && g.peek.top <= 100,
      `r${r + 1} cw${cw}: peek vertically inside stage`);
  }
}

/* ================= round 3 vs round 2 umbrella distinctness ================= */
console.log('\n=== umbrella distinctness ===');
const r2 = T.ROUNDS[1].umbrella, r3 = T.ROUNDS[2].umbrella;
const overlap = Math.max(0, Math.min(r2.left + r2.width, r3.left + r3.width) - Math.max(r2.left, r3.left));
console.log(`r2 umbrella X [${r2.left}, ${r2.left + r2.width}] centre ${r2.left + r2.width / 2}; r3 umbrella X [${r3.left}, ${r3.left + r3.width}] centre ${r3.left + r3.width / 2}; overlap ${overlap}%`);
check(Math.abs((r3.left + r3.width / 2) - (r2.left + r2.width / 2)) >= 15,
  `r3 umbrella centre clearly separated from r2 (gap ${(Math.abs((r3.left + r3.width / 2) - (r2.left + r2.width / 2))).toFixed(1)}%)`);
check(overlap <= 3, `r3/r2 umbrella spans barely overlap (${overlap}%)`);

console.log('\n=== result ===');
if (failures.length === 0) { console.log('ALL CHECKS PASSED'); process.exit(0); }
console.log(`${failures.length} FAILURE(S):`); failures.forEach(f => console.log(' - ' + f));
process.exit(1);
