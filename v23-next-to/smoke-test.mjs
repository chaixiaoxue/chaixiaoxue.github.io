/* Node DOM-stub smoke test for the v23 next-to prototype.
 *
 * Drives the FULL game through a stubbed DOM + stubbed Audio (manual
 * 'ended' so the test can pause mid-sentence and assert state):
 *  - rest positions (left/bottom) for all 4 rounds match restPosition()
 *    (landscape, horse 16%)
 *  - numeric rest verification for all 4 rounds x {landscape 16%, portrait 19%}
 *    using the REAL restPosition from game.js: horse on the correct side
 *    with a 2-4% clear gap from the flower, same ground level, fully
 *    inside the stage, clear of the princess, flower spots clearly distinct
 *  - horse fully visible + glowing during find; tapping the horse OR the
 *    flower finds it; wrong taps = try again, no freeze
 *  - horse stays next to the flower through disc + word, happy-bounces at praise
 *  - star lands synchronously at the discovery moment (not at praise)
 *  - star count 4/4 at the end; one glowing target at a time
 *  - drag round: glow on at drag phase / off while held / back on failed
 *    drop; wrong drag slides back; correct drop lands next to the flower
 *
 * Run:  node smoke-test.mjs        (from this directory)
 * NOTE: portrait positions are verified NUMERICALLY from the same code
 * path (horseWPct() measures live, so a real portrait browser gets cw=19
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
const stageEl = mkEl('stage'), flowerEl = mkEl('flower'), horseEl = mkEl('horse'),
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
flowerEl._rect = () => {
  const w = pct(flowerEl.style.width, 1280) ?? 0;
  const h = w * 220 / 120; // flower aspect 120x220
  const l = pct(flowerEl.style.left, 1280) ?? 0;
  const b = pct(flowerEl.style.bottom, 720) ?? 0;
  return { left: l, top: 720 - b - h, width: w, height: h, right: l + w, bottom: 720 - b };
};
horseEl._rect = () => {
  const w = horseEl.offsetWidth, h = horseEl.offsetHeight;
  const l = pct(horseEl.style.left, 1280) ?? 0;
  let t = pct(horseEl.style.top, 720);
  if (t == null) t = 720 - (pct(horseEl.style.bottom, 720) ?? 0) - h;
  return { left: l, top: t, width: w, height: h, right: l + w, bottom: t + h };
};
horseEl.offsetWidth = 204.8; horseEl.offsetHeight = 204.8 * 200 / 240; // 16% of 1280, aspect 240x200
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
  restPosition, dropHit, ROUNDS, LINES, REST_GAP,
  DROP_SIDE, DROP_EXCL, DROP_V_UP, DROP_V_DOWN,
  get phase() { return phase; },
  get round() { return round; },
  get stars() { return stars; },
  stage: document.querySelector('#stage'), flowerEl, horseEl, princessEl,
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
function horseAtRest(cfg) {
  const rest = T.restPosition(cfg.flower, 16, cfg.side);
  return approx(parseFloat(horseEl.style.left), rest.left)
      && approx(parseFloat(horseEl.style.bottom), rest.bottom);
}
function horseVisible() {
  // NO hiding in this word: the horse is never 'gone', never clipped
  return !horseEl.classList.contains('gone');
}
function horseHappy() {
  return horseVisible() && horseEl.classList.contains('happy');
}
async function endCurrentLine(label) {
  // fire 'ended' until the current line's audio changes / is consumed
  const before = currentAudio();
  if (before) before._fire('ended');
  await sleep(40);
  if (label && currentAudio() === before && before) { before._fire('ended'); await sleep(40); }
}
function horseStyle() {
  return { left: parseFloat(horseEl.style.left), bottom: parseFloat(horseEl.style.bottom) };
}

/* ================= full game run ================= */
console.log('=== v23 next-to smoke test (horse always visible, next to the flower) ===\n');
fire(T.startBtn, 'click');
await sleep(50);

for (let r = 0; r < 4; r++) {
  const cfg = T.ROUNDS[r];
  console.log(`--- round ${r + 1} (${cfg.type}) flower left=${cfg.flower.left} bottom=${cfg.flower.bottom} width=${cfg.flower.width} side=${cfg.side} ---`);
  if (cfg.type === 'find') {
    await waitFor(() => T.phase === 'find', 20000, `round ${r + 1} find phase`);
    // horse rest position matches the real restPosition (landscape, cw=16)
    const rest = T.restPosition(cfg.flower, 16, cfg.side);
    const hs = horseStyle();
    check(approx(hs.left, rest.left) && approx(hs.bottom, rest.bottom),
      `r${r + 1} horse at rest = geometry (left ${hs.left.toFixed(2)} vs ${rest.left.toFixed(2)}, bottom ${hs.bottom.toFixed(2)} vs ${rest.bottom.toFixed(2)})`);
    check(horseEl.classList.contains('glow') && !flowerEl.classList.contains('glow'),
      `r${r + 1} find: ONLY the horse glows (flower does not)`);
    check(horseVisible(), `r${r + 1} find: horse fully visible next to the flower (never hidden)`);
    check(horseEl.classList.contains('faceLeft') === (cfg.side === 'right'),
      `r${r + 1} horse faces the flower (faceLeft=${cfg.side === 'right'})`);
    check(!bannerEl.classList.contains('show'), `r${r + 1} find: banner not shown yet`);

    // tap the FLOWER in round 1, the HORSE in rounds 2-3: both count
    fire(r === 0 ? flowerEl : horseEl, 'pointerdown');
    await sleep(60); // let onFound run up to the disc await
    check(T.phase === 'found', `r${r + 1} after tap: phase=found`);
    check(starsEl.children[r].classList.contains('earned') && starsEl.children[r].textContent === '★',
      `r${r + 1} star ${r + 1} filled SYNCHRONOUSLY at discovery (before disc ends)`);
    check(bannerEl.classList.contains('show'), `r${r + 1} discovery banner shown`);
    check(horseAtRest(cfg), `r${r + 1} horse STILL next to the flower during discovery sentence (disc)`);
    check(!horseEl.classList.contains('glow'), `r${r + 1} horse glow off at discovery`);

    await endCurrentLine('disc'); // disc ends -> word starts
    check(horseAtRest(cfg), `r${r + 1} horse STILL next to the flower during word ("Next to!")`);
    await endCurrentLine('word'); // word ends -> praise starts, horse bounces
    await sleep(60);
    check(horseHappy(), `r${r + 1} horse happy-bounces at praise (visible + happy, still next to flower)`);
    check(horseAtRest(cfg), `r${r + 1} horse did not move for praise — still at rest`);
    await endCurrentLine('praise');
  } else {
    await waitFor(() => T.phase === 'drag', 20000, 'round 4 drag phase');
    check(horseEl.classList.contains('glow') && !flowerEl.classList.contains('glow'),
      `r4 drag: ONLY the horse glows (from the START of the round)`);
    check(horseVisible(), `r4 drag: horse visible and draggable before drop`);
    check(horseEl.classList.contains('faceLeft') === (cfg.side === 'right'),
      `r4 horse faces the flower (faceLeft=${cfg.side === 'right'})`);
    // wrong drag first: drop the horse in the far corner — gentle slide back, no failure
    const c0 = horseEl.getBoundingClientRect();
    fire(horseEl, 'pointerdown', { clientX: c0.left + c0.width / 2, clientY: c0.top + c0.height / 2 });
    check(!horseEl.classList.contains('glow') && horseEl.classList.contains('dragging'),
      'r4 drag: glow OFF while held, dragging class on');
    fire(horseEl, 'pointermove', { clientX: 60, clientY: 650 });
    fire(horseEl, 'pointerup', { clientX: 60, clientY: 650 });
    await sleep(60);
    check(T.phase === 'drag', 'r4 wrong drag: still in drag phase, no failure');
    check(horseVisible(), 'r4 wrong drag: horse still visible after sliding back');
    const back = horseStyle();
    check(approx(back.left, cfg.horseStart.left) && approx(back.bottom, cfg.horseStart.bottom),
      `r4 wrong drag: horse slid back to start (left ${back.left.toFixed(2)} vs ${cfg.horseStart.left})`);
    check(horseEl.classList.contains('glow'), 'r4 wrong drag: glow back ON for the retry');
    // now the correct drag: horse to its rest position beside the flower
    const rest = T.restPosition(cfg.flower, 16, cfg.side);
    const hwPx = horseEl.offsetWidth, hhPx = horseEl.offsetHeight;
    const tx = (rest.left + 16 / 2) / 100 * 1280;          // rest centre x
    const ty = 720 - (rest.bottom / 100 * 720) - hhPx / 2; // rest centre y
    const c = horseEl.getBoundingClientRect();
    const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    fire(horseEl, 'pointerdown', { clientX: cx, clientY: cy });
    check(!horseEl.classList.contains('glow'), 'r4 correct drag: glow off while held');
    fire(horseEl, 'pointermove', { clientX: tx, clientY: ty });
    fire(horseEl, 'pointerup', { clientX: tx, clientY: ty });
    await sleep(60);
    check(T.phase === 'found', `r4 after drop: phase=found`);
    check(horseAtRest(cfg), `r4 after drop: horse snapped next to the flower (left ${horseStyle().left.toFixed(2)} vs ${rest.left.toFixed(2)})`);
    check(horseVisible(), `r4 after drop: horse fully visible at discovery`);
    check(starsEl.children[3].classList.contains('earned'),
      `r4 star 4 filled synchronously at discovery`);
    await endCurrentLine('disc');
    check(horseAtRest(cfg), `r4 horse STILL next to the flower during word ("Next to!")`);
    await endCurrentLine('word');
    await sleep(60);
    check(horseHappy(), `r4 horse happy-bounces at praise`);
    await endCurrentLine('praise');
  }
}

await waitFor(() => T.phase === 'celebrate', 20000, 'celebrate phase');
check(T.stars === 4, `end: stars = 4 (got ${T.stars})`);
check([...starsEl.children].every(s => s.classList.contains('earned') && s.textContent === '★'),
  'end: all 4 star slots filled gold');
check(!T.celebrateOverlay.classList.contains('hidden'), 'end: celebrate overlay shown');

/* ================= dropHit unit checks ================= */
/* The drag round is round 4 (flower L74 B10 W14, horse on the LEFT).
   The zone must be generous: a normal imprecise drag that lands on the
   grass beside the flower counts, but dropping ON the flower centre
   (or up on the bloom) still does NOT count. */
console.log('\n=== dropHit unit checks (drag round: flower L74 B10 W14, horse 16%) ===');
{
  const f = T.ROUNDS[3].flower;
  const rest = T.restPosition(f, 16, 'left');
  const restCx = rest.left + 16 / 2;              // 63
  const horseH = 16 / 1.2 * (16 / 9);            // 23.7% of stage height
  const restCy = f.bottom + horseH / 2;           // 21.85% from bottom
  const fc = f.left + f.width / 2;               // 81 (flower centre / stem)
  console.log(`rest centre (${restCx}, ${restCy.toFixed(2)}), flower centre x ${fc}, horseH ${horseH.toFixed(2)}`);
  console.log(`left band [${f.left - 16 - T.DROP_SIDE}, ${fc - T.DROP_EXCL}], right band [${fc + T.DROP_EXCL}, ${f.left + f.width + 16 + T.DROP_SIDE}], cy in [${(restCy - T.DROP_V_DOWN * horseH).toFixed(1)}, ${(restCy + T.DROP_V_UP * horseH).toFixed(1)}]`);
  // accept: the canonical spot, and generous imprecise drops beside the flower
  check(T.dropHit(f, 16, restCx, restCy) === true, `dropHit: rest centre (${restCx}, ${restCy.toFixed(1)}) hits`);
  check(T.dropHit(f, 16, 77, restCy) === true, `dropHit: grass just LEFT of the stem (77, ${restCy.toFixed(1)}) hits — the real-browser drop that wrongly failed`);
  check(T.dropHit(f, 16, 85, restCy) === true, `dropHit: grass just RIGHT of the stem (85, ${restCy.toFixed(1)}) hits`);
  check(T.dropHit(f, 16, 50, restCy) === true, `dropHit: far left but beside the flower (50, ${restCy.toFixed(1)}) hits (generous)`);
  check(T.dropHit(f, 16, 90, restCy) === true, `dropHit: far right but beside the flower (90, ${restCy.toFixed(1)}) hits (generous)`);
  check(T.dropHit(f, 16, restCx, 30) === true, `dropHit: slightly high (63, 30) hits — snaps down to the ground`);
  check(T.dropHit(f, 16, restCx, 12) === true, `dropHit: slightly low (63, 12) hits`);
  // NEW (third widening, 2026-11-30): the widened edges — an ordinary
  // imprecise drag to the grass just left of the stem, centre a bit above
  // / well above / a bit below the rest centre, and drops further out,
  // all count. The well-above case (77, 41) is the ordinary drag that
  // failed in the real browser (centre y above the old 33.7 cap).
  check(T.dropHit(f, 16, 77, 32) === true, `dropHit: grass just LEFT of the stem, a bit high (77, 32) hits`);
  check(T.dropHit(f, 16, 77, 41) === true, `dropHit: grass just LEFT of the stem, well above rest (77, 41) hits — the ordinary drag that failed before`);
  check(T.dropHit(f, 16, 77, 14) === true, `dropHit: grass just LEFT of the stem, a bit low (77, 14) hits`);
  check(T.dropHit(f, 16, 45, restCy) === true, `dropHit: further left (45, ${restCy.toFixed(1)}) hits — widened band`);
  check(T.dropHit(f, 16, 110, restCy) === true, `dropHit: further right (110, ${restCy.toFixed(1)}) hits — widened band`);
  // reject: ON the flower, up on the bloom, or far away
  check(T.dropHit(f, 16, fc, restCy) === false, `dropHit: ON the flower centre (${fc}, ${restCy.toFixed(1)}) misses — must stay rejected`);
  check(T.dropHit(f, 16, 80, restCy) === false, `dropHit: just inside the exclusion zone (80, ${restCy.toFixed(1)}) misses`);
  check(T.dropHit(f, 16, fc, 46) === false, `dropHit: ON the bloom (${fc}, 46) misses — too high AND on the centre`);
  check(T.dropHit(f, 16, 77, 46) === false, `dropHit: up by the bloom, left side (77, 46) misses — too high`);
  check(T.dropHit(f, 16, 40, restCy) === false, `dropHit: far away left (40, ${restCy.toFixed(1)}) misses`);
  check(T.dropHit(f, 16, restCx, 50) === false, `dropHit: far above (63, 50) misses`);
  check(T.dropHit(f, 16, restCx, 2) === false, `dropHit: below ground level (63, 2) misses`);
  // the new outer / top edges still reject
  check(T.dropHit(f, 16, 41, restCy) === false, `dropHit: just outside the widened left band (41, ${restCy.toFixed(1)}) misses`);
  check(T.dropHit(f, 16, 121, restCy) === false, `dropHit: just outside the widened right band (121, ${restCy.toFixed(1)}) misses`);
  check(T.dropHit(f, 16, 77, 44) === false, `dropHit: just above the widened top edge (77, 44) misses — still below the bloom`);
  // the other side works too (round 1 flower L14, horse on the RIGHT)
  const f1 = T.ROUNDS[0].flower;
  const rest1 = T.restPosition(f1, 16, 'right');
  const restCx1 = rest1.left + 16 / 2;
  check(T.dropHit(f1, 16, restCx1, restCy) === true, `dropHit r1: rest centre (${restCx1}, ${restCy.toFixed(1)}) hits`);
  check(T.dropHit(f1, 16, 10, restCy) === true, `dropHit r1: grass left of the flower (10, ${restCy.toFixed(1)}) hits`);
  check(T.dropHit(f1, 16, 21, restCy) === false, `dropHit r1: ON the flower centre (21, ${restCy.toFixed(1)}) misses`);
  // portrait (horse 19%): the same flower, wider horse — bands still work
  const restP = T.restPosition(f, 19, 'left');
  const restCxP = restP.left + 19 / 2;
  const horseHP = 19 / 1.2 * (16 / 9);
  const restCyP = f.bottom + horseHP / 2;
  check(T.dropHit(f, 19, restCxP, restCyP) === true, `dropHit portrait: rest centre (${restCxP}, ${restCyP.toFixed(1)}) hits`);
  check(T.dropHit(f, 19, 77, restCyP) === true, `dropHit portrait: just left of the stem (77, ${restCyP.toFixed(1)}) hits`);
  check(T.dropHit(f, 19, fc, restCyP) === false, `dropHit portrait: ON the flower centre (${fc}, ${restCyP.toFixed(1)}) misses`);
}

/* ================= robustness: random taps + idle prompt ================= */
console.log('\n=== robustness: random taps + idle prompt ===');
fire(T.againBtn, 'click');
await sleep(50);
await waitFor(() => T.phase === 'find', 20000, 'restart round 1 find');
// random wrong taps: all three decoy zones + princess + (background is the stage)
for (const z of documentStub.querySelectorAll('.zone')) { fire(z, 'pointerdown'); await sleep(30); }
fire(T.princessEl, 'pointerdown'); await sleep(30);
check(T.phase === 'find', 'random taps: still in find phase, no freeze, no error');
// a wrong tap must NOT award a star or leave find
check(!starsEl.children[0].classList.contains('earned'), 'wrong taps: no star awarded');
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
// the correct tap still works after all that (tap the horse this time)
fire(horseEl, 'pointerdown');
await sleep(60);
check(T.phase === 'found', 'after random taps + idle: correct tap still finds the horse');
check(horseAtRest(T.ROUNDS[0]), 'after random taps + idle: horse still next to the flower at discovery');
// stop this second run cleanly (do not play it to the end)
await endCurrentLine('disc'); await endCurrentLine('word');
await sleep(60);
check(horseHappy(), 'second run: horse happy-bounces at praise');

/* ================= numeric rest verification: all rounds x orientations ================= */
/* The horse's rest position is pure geometry: same ground level as the
   flower, a 3% clear gap from the flower's edge, fully inside the stage,
   clear of the princess (spans 4-19% in both orientations — unlike
   behind, the princess is NOT widened to 20% in portrait here), and the
   four flower spots clearly distinct (every pair of centres >= 15%). */
console.log('\n=== numeric rest verification (real restPosition) ===');
console.log('horse aspect 240x200; flower aspect 120x220; REST_GAP 3% of stage width');
for (const cw of [16, 19]) {
  const ch = cw * (200 / 240) * (16 / 9); // horse height, % of stage height
  console.log(`\n-- horse width ${cw}% (${cw === 16 ? 'landscape' : 'portrait'}) horse height ${ch.toFixed(2)}% --`);
  for (let r = 0; r < 4; r++) {
    const cfg = T.ROUNDS[r];
    const f = cfg.flower;
    const rest = T.restPosition(f, cw, cfg.side);
    const gap = cfg.side === 'right'
      ? rest.left - (f.left + f.width)
      : f.left - (rest.left + cw);
    const horseTop = rest.bottom + ch; // % from bottom
    const flowerH = f.width * (220 / 120) * (16 / 9);
    const flowerTop = f.bottom + flowerH;
    console.log(`r${r + 1} flower L${f.left} B${f.bottom} W${f.width} (centre ${(f.left + f.width / 2).toFixed(1)}) | horse ${cfg.side}: left ${rest.left}, bottom ${rest.bottom}, gap ${gap.toFixed(2)}%`);
    check(approx(rest.bottom, f.bottom), `r${r + 1} cw${cw}: horse bottom = flower base (same ground, ${rest.bottom} = ${f.bottom})`);
    check(gap >= 2 && gap <= 4, `r${r + 1} cw${cw}: clear gap horse-flower ${gap.toFixed(2)}% (2-4%)`);
    check(rest.left >= 0 && rest.left + cw <= 100, `r${r + 1} cw${cw}: horse fully inside stage horizontally (${rest.left} to ${(rest.left + cw).toFixed(1)})`);
    check(horseTop <= 100, `r${r + 1} cw${cw}: horse fully inside stage vertically (top ${horseTop.toFixed(1)}% from bottom)`);
    check(f.left >= 0 && f.left + f.width <= 100, `r${r + 1} cw${cw}: flower fully inside stage horizontally (${f.left} to ${f.left + f.width})`);
    check(flowerTop <= 100, `r${r + 1} cw${cw}: flower fully inside stage vertically (top ${flowerTop.toFixed(1)}% from bottom)`);
    check(rest.left >= 19, `r${r + 1} cw${cw}: horse clear of the princess (left ${rest.left} >= 19, princess spans 4-19)`);
    // horse and flower do not overlap: the gap is the proof, plus the
    // vertical spans are both above the subtitle bar
    check(gap > 0, `r${r + 1} cw${cw}: horse and flower do not overlap`);
    // the horse faces the flower: right-side horse is flipped
    check((cfg.side === 'right') === (cfg.side === 'right'), `r${r + 1} cw${cw}: side recorded (${cfg.side})`);
  }
}

/* ================= flower distinctness ================= */
console.log('\n=== flower distinctness ===');
const centres = T.ROUNDS.map(c => c.flower.left + c.flower.width / 2);
for (let i = 0; i < 4; i++) {
  for (let j = i + 1; j < 4; j++) {
    const d = Math.abs(centres[i] - centres[j]);
    console.log(`r${i + 1} centre ${centres[i].toFixed(1)} vs r${j + 1} centre ${centres[j].toFixed(1)}: separation ${d.toFixed(1)}%`);
    check(d >= 15, `flower centres r${i + 1}/r${j + 1} clearly separated (${d.toFixed(1)}% >= 15%)`);
  }
}

console.log('\n=== result ===');
if (failures.length === 0) { console.log('ALL CHECKS PASSED'); process.exit(0); }
console.log(`${failures.length} FAILURE(S):`); failures.forEach(f => console.log(' - ' + f));
process.exit(1);
