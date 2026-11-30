/* Node DOM-stub smoke test for the v23 in prototype.
 *
 * Drives the FULL game through a stubbed DOM + stubbed Audio (manual
 * 'ended' so the test can pause mid-sentence and assert state):
 *  - peek position (left/bottom/width) for all 4 rounds matches
 *    peekBearGeometry() (landscape)
 *  - numeric peek verification for all 4 rounds x {landscape 16%, portrait 21%}
 *    using the REAL peekBearGeometry from game.js: peek centred on the
 *    basket, dome dips just below the rim, ears clear of the rim with a
 *    visible gap, dome visibly above the rim, peek above the subtitle bar
 *  - bear stays hidden (peek) through peekaboo + disc + word, hops out
 *    only at praise
 *  - star lands synchronously at the discovery moment (not at praise)
 *  - star count 4/4 at the end; one glowing target at a time
 *  - round 3 basket clearly distinct from round 2
 *  - drag round: glow on at drag phase / off while held / back on after
 *    a failed drop; wrong drag slides back
 *  - tapping the peek ears finds the bear; wrong taps = "Try again"
 *
 * Run:  node smoke-test.mjs        (from this directory)
 * NOTE: portrait positions are verified NUMERICALLY from the same code
 * path (bearWPct() measures live, so a real portrait browser gets cw=21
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
const stageEl = mkEl('stage'), basketEl = mkEl('basket'), bearEl = mkEl('bear'),
      princessEl = mkEl('princess'), hintArrow = mkEl('hintArrow'),
      lineEn = mkEl('line-en'), lineZh = mkEl('line-zh'),
      burstBox = mkEl('burst'), starsEl = mkEl('stars'),
      peekBearEl = mkEl('peekBear'),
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
basketEl._rect = () => {
  const w = pct(basketEl.style.width, 1280) ?? 0;
  const h = w * 4 / 5; // aspect 5/4
  const l = pct(basketEl.style.left, 1280) ?? 0;
  const b = pct(basketEl.style.bottom, 720) ?? 0;
  return { left: l, top: 720 - b - h, width: w, height: h, right: l + w, bottom: 720 - b };
};
bearEl._rect = () => {
  const w = bearEl.offsetWidth, h = bearEl.offsetHeight;
  const l = pct(bearEl.style.left, 1280) ?? 0;
  let t = pct(bearEl.style.top, 720);
  if (t == null) t = 720 - (pct(bearEl.style.bottom, 720) ?? 0) - h;
  return { left: l, top: t, width: w, height: h, right: l + w, bottom: t + h };
};
bearEl.offsetWidth = 204.8; bearEl.offsetHeight = 204.8; // 16% of 1280, aspect 1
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
  peekBearGeometry, ROUNDS, LINES,
  get phase() { return phase; },
  get round() { return round; },
  get stars() { return stars; },
  stage: document.querySelector('#stage'), basketEl, bearEl, princessEl,
  hintArrow, lineEn, lineZh, burstBox, starsEl, peekBearEl, bannerEl,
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
function bearHidden() {
  return bearEl.classList.contains('gone')
    && peekBearEl.classList.contains('show');
}
function bearOut() {
  return !bearEl.classList.contains('gone')
    && !peekBearEl.classList.contains('show')
    && bearEl.classList.contains('happy');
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
console.log('=== v23 in smoke test (dedicated peek symbol, no clip-path) ===\n');
fire(T.startBtn, 'click');
await sleep(50);

for (let r = 0; r < 4; r++) {
  const cfg = T.ROUNDS[r];
  console.log(`--- round ${r + 1} (${cfg.type}) basket left=${cfg.basket.left} bottom=${cfg.basket.bottom} width=${cfg.basket.width} ---`);
  if (cfg.type === 'find') {
    await waitFor(() => T.phase === 'find', 20000, `round ${r + 1} find phase`);
    // peek position matches the real peekBearGeometry (landscape, bw=16)
    const g = T.peekBearGeometry(cfg.basket, 16);
    const pk = peekStyle(peekBearEl);
    check(approx(pk.left, g.peek.left) && approx(pk.bottom, g.peek.bottom) && approx(pk.width, g.peek.width),
      `r${r + 1} peek style = geometry (left ${pk.left.toFixed(2)} vs ${g.peek.left.toFixed(2)}, bottom ${pk.bottom.toFixed(2)} vs ${g.peek.bottom.toFixed(2)}, width ${pk.width.toFixed(2)} vs ${g.peek.width.toFixed(2)})`);
    check(basketEl.classList.contains('glow') && !bearEl.classList.contains('glow'),
      `r${r + 1} find: ONLY the basket glows`);
    check(bearHidden(), `r${r + 1} find: bear hidden (peek ears+dome only)`);
    check(!bannerEl.classList.contains('show'), `r${r + 1} find: banner not shown yet`);

    // round 1: a wrong tap first — "Try again", no star, still in find
    if (r === 0) {
      fire(zones[0], 'pointerdown');
      await sleep(60);
      check(T.phase === 'find' && !starsEl.children[0].classList.contains('earned'),
        'r1 wrong tap (pond): still in find, no star, gentle Try again');
    }
    // round 2: tap the PEEK EARS themselves — that counts as finding the bear
    // other rounds: tap the basket
    fire(r === 1 ? peekBearEl : basketEl, 'pointerdown');
    await sleep(60); // let onFound run up to the peekaboo await
    check(T.phase === 'found', `r${r + 1} after tap: phase=found`);
    check(starsEl.children[r].classList.contains('earned') && starsEl.children[r].textContent === '★',
      `r${r + 1} star ${r + 1} filled SYNCHRONOUSLY at discovery (before disc ends)`);
    check(bannerEl.classList.contains('show'), `r${r + 1} discovery banner shown`);
    check(bearHidden(), `r${r + 1} bear STILL hidden during peekaboo exclamation`);
    check(!basketEl.classList.contains('glow'), `r${r + 1} basket glow off at discovery`);

    await endCurrentLine('peekaboo'); // peekaboo ends -> disc starts
    check(bearHidden(), `r${r + 1} bear STILL hidden during discovery sentence (disc)`);
    await endCurrentLine('disc'); // disc ends -> word starts
    check(bearHidden(), `r${r + 1} bear STILL hidden during word ("In!")`);
    await endCurrentLine('word'); // word ends -> praise starts, bear hops out
    await sleep(60);
    check(bearOut(), `r${r + 1} bear hops out ONLY at praise (visible + happy)`);
    await endCurrentLine('praise');
  } else {
    await waitFor(() => T.phase === 'drag', 20000, 'round 4 drag phase');
    check(bearEl.classList.contains('glow') && !basketEl.classList.contains('glow'),
      `r4 drag: ONLY the bear glows (from the START of the round)`);
    check(!bearHidden(), `r4 drag: bear visible and draggable before drop`);
    // grab the bear: glow goes OFF while held (it would fight .dragging)
    const c0 = bearEl.getBoundingClientRect();
    fire(bearEl, 'pointerdown', { clientX: c0.left + c0.width / 2, clientY: c0.top + c0.height / 2 });
    check(!bearEl.classList.contains('glow') && bearEl.classList.contains('dragging'),
      'r4 grab: glow off while held, dragging on');
    // wrong drag first: drop the bear in the far corner — gentle slide back, no failure
    fire(bearEl, 'pointermove', { clientX: 60, clientY: 650 });
    fire(bearEl, 'pointerup', { clientX: 60, clientY: 650 });
    await sleep(60);
    check(T.phase === 'drag', 'r4 wrong drag: still in drag phase, no failure');
    check(!bearEl.classList.contains('gone'), 'r4 wrong drag: bear still visible after sliding back');
    check(bearEl.classList.contains('glow'), 'r4 wrong drag: glow BACK ON for the retry');
    // now the correct drag: bear to the centre of the basket
    const c = bearEl.getBoundingClientRect();
    const b = basketEl.getBoundingClientRect();
    const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    const tx = b.left + b.width / 2, ty = b.top + b.height / 2;
    fire(bearEl, 'pointerdown', { clientX: cx, clientY: cy });
    check(!bearEl.classList.contains('glow'), 'r4 correct grab: glow off while held');
    fire(bearEl, 'pointermove', { clientX: tx, clientY: ty });
    fire(bearEl, 'pointerup', { clientX: tx, clientY: ty });
    await sleep(60);
    check(T.phase === 'found', `r4 after drop: phase=found`);
    check(bearHidden(), `r4 after drop: bear hidden in basket (peek) at discovery`);
    const g = T.peekBearGeometry(cfg.basket, 16);
    const pk = peekStyle(peekBearEl);
    check(approx(pk.left, g.peek.left) && approx(pk.bottom, g.peek.bottom) && approx(pk.width, g.peek.width),
      `r4 peek style = geometry (left ${pk.left.toFixed(2)} vs ${g.peek.left.toFixed(2)}, width ${pk.width.toFixed(2)} vs ${g.peek.width.toFixed(2)})`);
    check(starsEl.children[3].classList.contains('earned'),
      `r4 star 4 filled synchronously at discovery`);
    await endCurrentLine('peekaboo');
    check(bearHidden(), `r4 bear STILL hidden during discovery sentence (disc)`);
    await endCurrentLine('disc');
    check(bearHidden(), `r4 bear STILL hidden during word ("In!")`);
    await endCurrentLine('word');
    await sleep(60);
    check(bearOut(), `r4 bear hops out ONLY at praise`);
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
fire(basketEl, 'pointerdown');
await sleep(60);
check(T.phase === 'found', 'after random taps + idle: correct tap still finds the bear');
check(bearHidden(), 'after random taps + idle: bear still hidden during discovery');
// stop this second run cleanly (do not play it to the end)
await endCurrentLine('peekaboo'); await endCurrentLine('disc'); await endCurrentLine('word');
await sleep(60);
check(bearOut(), 'second run: bear hops out only at praise');

/* ================= numeric peek verification: all rounds x orientations ================= */
/* Bar-top estimates (conservative, from the shrunk subtitle CSS):
   landscape (bw 16): worst ~12.4% of stage height at a 667px-wide viewport
   -> use 13.0. Portrait (bw 21, single-line compact bar): worst ~11.5%
   at a 390px-wide stage -> use 12.0. The peek sits far above these in
   every round (its bottom is up at the basket rim, ~30-46% from bottom). */
const BAR_TOP = { 16: 13.0, 21: 12.0 };
console.log('\n=== numeric peek verification (real peekBearGeometry) ===');
console.log('basket aspect 5/4 (viewBox 250x200), rim = div top edge; peek 200x70');
console.log('ears: circles cy 24 r 20 -> bottom vy 44; dome top vy 28; overlap 1.2% below rim');
for (const bw of [16, 21]) {
  const barTop = BAR_TOP[bw];
  console.log(`\n-- bear width ${bw}% (${bw === 16 ? 'landscape' : 'portrait'}) bar-top ${barTop}% --`);
  for (let r = 0; r < 4; r++) {
    const basket = T.ROUNDS[r].basket;
    const g = T.peekBearGeometry(basket, bw);
    console.log(`r${r + 1} basket L${basket.left} B${basket.bottom} W${basket.width} | rim ${g.basketTop.toFixed(2)} (basketH ${g.basketH.toFixed(2)}) | peek L${g.peek.left.toFixed(2)} B${g.peek.bottom.toFixed(2)} W${g.peek.width.toFixed(2)} H${g.peek.height.toFixed(2)} cx ${g.peek.cx.toFixed(2)} vs basketCx ${g.basketCx.toFixed(2)} | earsBottom ${g.earsBottom.toFixed(2)} domeTop ${g.domeTop.toFixed(2)} earsGap ${g.earsGap.toFixed(2)}`);
    check(approx(g.peek.width, 0.55 * bw, 0.01), `r${r + 1} bw${bw}: peek div width = 0.55 x bear (${g.peek.width.toFixed(2)}%)`);
    check(approx(g.peek.cx, g.basketCx, 0.01), `r${r + 1} bw${bw}: peek centred on basket (cx ${g.peek.cx.toFixed(2)} vs ${g.basketCx.toFixed(2)})`);
    check(approx(g.peek.bottom, g.basketTop - 1.2, 0.01), `r${r + 1} bw${bw}: peek bottom dips 1.2% below the rim (${g.peek.bottom.toFixed(2)} vs rim ${g.basketTop.toFixed(2)})`);
    check(g.peek.width < basket.width * 0.7, `r${r + 1} bw${bw}: peek narrower than the basket (${g.peek.width.toFixed(2)} < ${(basket.width * 0.7).toFixed(2)})`);
    check(g.earsBottom > g.basketTop, `r${r + 1} bw${bw}: ears' bottom above the rim (${g.earsBottom.toFixed(2)} > ${g.basketTop.toFixed(2)})`);
    check(g.earsGap >= 0.5, `r${r + 1} bw${bw}: ears clear of the rim by a VISIBLE gap (${g.earsGap.toFixed(2)}% stage height)`);
    check(g.domeTop > g.basketTop + 1.0, `r${r + 1} bw${bw}: dome top visibly above the rim (${(g.domeTop - g.basketTop).toFixed(2)}% of dome showing)`);
    check(g.peek.bottom > barTop, `r${r + 1} bw${bw}: peek bottom above subtitle bar (${g.peek.bottom.toFixed(2)} > ${barTop})`);
    check(g.peek.left >= 0 && g.peek.left + g.peek.width <= 100,
      `r${r + 1} bw${bw}: peek horizontally inside stage`);
    check(g.peek.bottom >= 0 && g.peek.bottom + g.peek.height <= 100,
      `r${r + 1} bw${bw}: peek vertically inside stage`);
  }
}

/* ================= hop-out / hide positions ================= */
console.log('\n=== hide / hop-out positions ===');
// hideCenterPos is not exported; recompute its formula here (same inputs)
for (let r = 0; r < 4; r++) {
  const basket = T.ROUNDS[r].basket;
  const bw = 16;
  const hideLeft = basket.left + basket.width / 2 - bw / 2;
  const foundLeft = basket.left < 40 ? basket.left + basket.width + 2 : basket.left - bw - 3;
  check(foundLeft + bw <= basket.left || foundLeft >= basket.left + basket.width,
    `r${r + 1}: hop-out spot is fully OUTSIDE the basket (bear [${foundLeft}, ${foundLeft + bw}] vs basket [${basket.left}, ${basket.left + basket.width}])`);
  check(hideLeft + bw / 2 >= basket.left && hideLeft + bw / 2 <= basket.left + basket.width,
    `r${r + 1}: hide spot centres the bear on the basket (centre ${(hideLeft + bw / 2).toFixed(1)})`);
}

/* ================= round 3 vs round 2 basket distinctness ================= */
console.log('\n=== basket distinctness ===');
const r2 = T.ROUNDS[1].basket, r3 = T.ROUNDS[2].basket;
const overlap = Math.max(0, Math.min(r2.left + r2.width, r3.left + r3.width) - Math.max(r2.left, r3.left));
console.log(`r2 basket X [${r2.left}, ${r2.left + r2.width}] centre ${r2.left + r2.width / 2}; r3 basket X [${r3.left}, ${r3.left + r3.width}] centre ${r3.left + r3.width / 2}; overlap ${overlap}%`);
check(Math.abs((r3.left + r3.width / 2) - (r2.left + r2.width / 2)) >= 15,
  `r3 basket centre clearly separated from r2 (gap ${(Math.abs((r3.left + r3.width / 2) - (r2.left + r2.width / 2))).toFixed(1)}%)`);
check(overlap <= 3, `r3/r2 basket spans barely overlap (${overlap}%)`);

console.log('\n=== result ===');
if (failures.length === 0) { console.log('ALL CHECKS PASSED'); process.exit(0); }
console.log(`${failures.length} FAILURE(S):`); failures.forEach(f => console.log(' - ' + f));
process.exit(1);
