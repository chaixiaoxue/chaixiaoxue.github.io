'use strict';
/* v23 next-to prototype — "比一比" (compare / stand next to), 4 rounds
   (3 find + 1 drag). Adapted from behind.
   Rules (v22): no word-selection screen, no quiz, no failure, one glowing
   target at a time, princess demonstrates first, 5s idle -> gentle prompt,
   big targets, instant feedback, no countdown. Audio: pre-recorded MP3 only.
   NO HIDING in this word (v22 rule: the animal must always be visible):
   the horse walks over and stands fully visible NEXT TO the big flower,
   and the find is tapping the horse next to the flower. No peek symbol,
   no clip-path, no "gone" state anywhere in this file. */

const $ = s => document.querySelector(s);
const stage = $('#stage'), flowerEl = $('#flower'), horseEl = $('#horse'),
      princessEl = $('#princess'), hintArrow = $('#hintArrow'),
      lineEn = $('#line-en'), lineZh = $('#line-zh'),
      burstBox = $('#burst'), starsEl = $('#stars'),
      bannerEl = $('#discoverBanner');

/* --- dialogue lines: file, duration (ffprobe-verified), words, keyword effects ---
   hide-horse.mp3's exact wording is not transcribed — its words[] are an
   approximation for the highlight only; the audio is what matters. */
const LINES = {
  intro:   { file: 'audio/intro.mp3',   dur: 3.38, words: ['Hi!', "I'm", 'Rainbow', 'Princess!', "Let's", 'play!'] },
  greet:   { file: 'audio/greet-horse.mp3', dur: 1.73, words: ['Hi,', 'little', 'horse!'] },
  invite:  { file: 'audio/invite-nextto.mp3', dur: 1.94, words: ['Stand', 'next', 'to', 'me!'] },
  hide:    { file: 'audio/hide-horse.mp3', dur: 4.03, words: ['I', 'stand', 'next', 'to', 'the', 'flower!'] },
  standnext:{ file: 'audio/standnext.mp3', dur: 1.58, words: ['Next', 'to', 'the', 'flower!'] },
  count:   { file: 'audio/count.mp3',   dur: 2.95, words: ['One,', 'two,', 'three!'] },
  where:   { file: 'audio/where-horse.mp3', dur: 1.68, words: ['Where', 'is', 'the', 'horse?'] },
  disc:    { file: 'audio/disc-horse-nextto-flower.mp3', dur: 3.91,
             words: ['There', 'you', 'are!', 'The', 'horse', 'is', 'next', 'to', 'the', 'flower!'],
             kw: { horse: 'horse', next: 'word', flower: 'flower' } },
  word:    { file: 'audio/word-nextto.mp3', dur: 1.15, words: ['Next', 'to!'] },
  sent:    { file: 'audio/sent-nextto-flower.mp3', dur: 3.56,
             words: ['The', 'horse', 'is', 'next', 'to', 'the', 'flower!'],
             kw: { horse: 'horse', next: 'word', flower: 'flower' } },
  praise:  { file: 'audio/praise.mp3', dur: 1.37, words: ['Great', 'job!'] },
  tryagain:{ file: 'audio/tryagain.mp3', dur: 1.15, words: ['Try', 'again!'] },
  finish:  { file: 'audio/finish.mp3', dur: 2.47, words: ['Great', 'job.', 'You', 'did', 'it!'] },
  helpme:  { file: 'audio/helpme.mp3', dur: 1.37, words: ['Can', 'you', 'help', 'me?'] },
};
const ZH = {
  intro: '彩虹公主来啦！', greet: '公主跟小马打招呼', invite: '站到我旁边来！',
  hide: '小马要站到花旁边啦！', standnext: '站到花旁边！', count: '公主数数：1、2、3',
  where: '小马在哪儿？', disc: '找到啦！小马在花旁边！', word: 'next to：旁边',
  sent: '小马在花旁边！', praise: '真棒！',
  tryagain: '再试一次', finish: '都找到啦！', helpme: '帮帮公主',
};

/* --- rounds: flower spot (%, stage coords) + which side the horse
   stands on + the horse's start spot.
   Flower spots are clearly different places — pond side / flower side /
   far-right house side / open middle — a real (gentle) difficulty
   gradient, and every pair of flower centres is >= 15% apart.
   Sides alternate R / L / R / L. (Strict alternation with four clearly
   distinct flower spots is only possible because round 2's flower sits
   far enough right and round 4's far right; see README.)
   Horse width: 16% landscape, 19% portrait — round 3's horse on the
   flower's right still fits (80 + 19 = 99%). --- */
const ROUNDS = [
  { type: 'find', flower: { left: 14, bottom: 10, width: 14 }, side: 'right', horseStart: { left: 68, bottom: 10 } },
  { type: 'find', flower: { left: 42, bottom: 9,  width: 16 }, side: 'left',  horseStart: { left: 80, bottom: 10 } },
  { type: 'find', flower: { left: 58, bottom: 12, width: 14 }, side: 'right', horseStart: { left: 30, bottom: 10 } },
  { type: 'drag', flower: { left: 74, bottom: 10, width: 14 }, side: 'left',  horseStart: { left: 30, bottom: 10 } },
];
const REST_GAP = 3; // % of stage width, clear gap between horse and flower

let voiceOn = true;
let phase = 'start';
let round = 0;
let stars = 0;
let audioCtx = null;
let currentAudio = null;
let activeRun = 0; // bumped on restart; stale async flows abort when it changes
let highlightTimers = [];
let idleTimer = null;
let findResolve = null;
let dragResolve = null;
let dragging = false;

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ================= audio manager: one voice at a time, MP3 only ================= */
const audioCache = {};
function audioFor(key) {
  if (!audioCache[key]) { const a = new Audio(LINES[key].file); a.preload = 'auto'; audioCache[key] = a; }
  return audioCache[key];
}
function clearHighlights() { highlightTimers.forEach(clearTimeout); highlightTimers = []; }
function renderWords(line) {
  lineEn.innerHTML = line.words.map(w => `<span class="w">${w}</span>`).join(' ');
  if (line.kw) {
    lineEn.querySelectorAll('.w').forEach(s => {
      const norm = s.textContent.toLowerCase().replace(/[^a-z]/g, '');
      if (line.kw[norm]) s.classList.add('kw');
    });
  }
}
function kwEffect(what) {
  if (what === 'flower') { flowerEl.classList.add('glow'); setTimeout(() => flowerEl.classList.remove('glow'), 700); }
  if (what === 'horse')  { burstStars(); }
}
function highlightWords(line) {
  const spans = lineEn.querySelectorAll('.w');
  const step = (line.dur * 1000) / Math.max(1, line.words.length);
  line.words.forEach((w, i) => {
    highlightTimers.push(setTimeout(() => {
      const s = spans[i]; if (!s) return;
      s.classList.add('on');
      const norm = w.toLowerCase().replace(/[^a-z]/g, '');
      if (line.kw && line.kw[norm]) kwEffect(line.kw[norm]);
    }, 60 + i * step));
  });
}
function playLine(key) {
  return new Promise(resolve => {
    const line = LINES[key];
    lineZh.textContent = ZH[key] || '';
    renderWords(line);
    if (!voiceOn) {
      lineEn.querySelectorAll('.w').forEach(s => s.classList.add('on'));
      setTimeout(resolve, 350);
      return;
    }
    clearHighlights();
    const a = audioFor(key);
    const done = () => {
      a.removeEventListener('ended', done); a.removeEventListener('error', done);
      if (currentAudio === a) currentAudio = null;
      clearHighlights();
      lineEn.querySelectorAll('.w').forEach(s => s.classList.add('on'));
      resolve();
    };
    a.addEventListener('ended', done);
    a.addEventListener('error', done);
    a.currentTime = 0;
    currentAudio = a;
    const p = a.play();
    if (p && p.catch) p.catch(done);
    highlightWords(line);
  });
}
function stopAudio() {
  if (currentAudio) { try { currentAudio.pause(); } catch (e) {} currentAudio = null; }
  clearHighlights();
}
function playSeq(keys) {
  return keys.reduce((pr, k) => pr.then(() => playLine(k)), Promise.resolve());
}
/* fire-and-forget short line (try again) — never blocks the game */
function playSoon(key) { playLine(key).catch(() => {}); }

/* ding: tiny UI chime via WebAudio (sound effect, not speech) */
function ding() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t = audioCtx.currentTime;
    [[1046.5, 0], [1318.5, 0.09]].forEach(([f, dt]) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.exponentialRampToValueAtTime(0.22, t + dt + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.35);
      o.connect(g).connect(audioCtx.destination);
      o.start(t + dt); o.stop(t + dt + 0.4);
    });
  } catch (e) { /* no audio — visuals still carry the feedback */ }
}

/* ================= positions ================= */
function setFlower(f) {
  flowerEl.style.left = f.left + '%';
  flowerEl.style.bottom = f.bottom + '%';
  flowerEl.style.width = f.width + '%';
}
function setHorse(left, bottom) {
  horseEl.style.left = left + '%';
  horseEl.style.bottom = bottom + '%';
  horseEl.style.top = 'auto';
}
/* horse width in % of stage width, measured live so the portrait override
   (19% vs 16%) is honoured by the rest-position maths too */
function horseWPct() { return horseEl.offsetWidth / stageRect().width * 100; }
const STAGE_AR = 16 / 9;
/* Pure geometry for the horse's rest position (testable, no DOM): given a
   flower config, the horse's width (% of stage width) and the side, return
   where the horse stands NEXT TO the flower.
   - same ground level: horse bottom edge = the flower's base
   - beside it, never overlapping: the horse's near edge sits REST_GAP (3%
     of stage width) clear of the flower's edge, so there is always a
     visible gap between horse and flower
   - the horse always faces the flower (see .faceLeft in style.css) */
function restPosition(flower, horseWidthPct, side) {
  const left = side === 'right'
    ? flower.left + flower.width + REST_GAP
    : flower.left - REST_GAP - horseWidthPct;
  return { left: Math.round(left * 10) / 10, bottom: flower.bottom };
}
function stageRect() { return stage.getBoundingClientRect(); }
function positionHintArrow(targetEl) {
  const s = stageRect(), t = targetEl.getBoundingClientRect();
  hintArrow.style.left = ((t.left - s.left + t.width / 2) / s.width * 100) + '%';
  hintArrow.style.top = Math.max(2, ((t.top - s.top) / s.height * 100) - 9) + '%';
}

/* ================= stars & celebration ================= */
function awardStar(i) {
  const slot = starsEl.children[i];
  if (slot) { slot.classList.add('earned'); slot.textContent = '★'; } // filled gold, not outline
  stars = i + 1;
}
/* small star burst (word highlights + praise) */
function burstStars() {
  const s = stageRect(), c = horseEl.getBoundingClientRect();
  const cx = (c.left - s.left + c.width / 2) / s.width * 100;
  const cy = (c.top - s.top + c.height / 2) / s.height * 100;
  for (let i = 0; i < 8; i++) {
    const el = document.createElement('div');
    el.className = 'burstStar';
    el.textContent = '★';
    el.style.left = cx + '%';
    el.style.top = cy + '%';
    const ang = (i / 8) * Math.PI * 2;
    el.style.setProperty('--dx', Math.cos(ang) * (50 + Math.random() * 40) + 'px');
    el.style.setProperty('--dy', Math.sin(ang) * (50 + Math.random() * 40) + 'px');
    burstBox.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }
}
/* big discovery burst: gold stars flying out + coloured confetti falling */
function celebrateBurst() {
  const s = stageRect(), c = horseEl.getBoundingClientRect();
  const cx = (c.left - s.left + c.width / 2) / s.width * 100;
  const cy = (c.top - s.top + c.height / 2) / s.height * 100;
  for (let i = 0; i < 10; i++) {
    const el = document.createElement('div');
    el.className = 'burstStar';
    el.textContent = '★';
    el.style.left = cx + '%';
    el.style.top = cy + '%';
    const ang = (i / 10) * Math.PI * 2 + Math.random() * 0.5;
    const dist = 60 + Math.random() * 60;
    el.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
    el.style.setProperty('--dy', Math.sin(ang) * dist + 'px');
    burstBox.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }
  const colors = ['#ff5a5a', '#ffb300', '#4caf50', '#2196f3', '#9b5de5', '#ff5a8a'];
  for (let i = 0; i < 14; i++) {
    const el = document.createElement('div');
    el.className = 'confetti';
    el.style.left = (cx + (Math.random() * 10 - 5)) + '%';
    el.style.top = cy + '%';
    el.style.background = colors[i % colors.length];
    el.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px');
    el.style.setProperty('--dy', (70 + Math.random() * 110) + 'px');
    el.style.setProperty('--rot', (Math.random() * 360) + 'deg');
    burstBox.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }
}
function showDiscoverBanner() { bannerEl.classList.add('show'); }
function hideDiscoverBanner() { bannerEl.classList.remove('show'); }

/* ================= idle prompt (5s, gentle) ================= */
function startIdle() {
  stopIdle();
  idleTimer = setTimeout(onIdle, 5000);
}
function stopIdle() { if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; } }
function onIdle() {
  if (phase === 'find') {
    positionHintArrow(horseEl); hintArrow.classList.add('show');
    setTimeout(() => hintArrow.classList.remove('show'), 3000);
    playLine('where').then(() => { if (phase === 'find') startIdle(); });
  } else if (phase === 'drag') {
    positionHintArrow(flowerEl); hintArrow.classList.add('show');
    setTimeout(() => hintArrow.classList.remove('show'), 3000);
    playSeq(['helpme', 'word']).then(() => { if (phase === 'drag') { showDragInstruction(); startIdle(); } });
  }
}
stage.addEventListener('pointerdown', () => { if (phase === 'find' || phase === 'drag') startIdle(); });

/* ================= princess ================= */
function princessHop() {
  princessEl.classList.remove('hop'); void princessEl.offsetWidth;
  princessEl.classList.add('hop');
  princessEl.style.left = '8%';
  setTimeout(() => { princessEl.style.left = '4%'; }, 900);
}

/* ================= find phase ================= */
function waitForFind() {
  return new Promise(res => { findResolve = res; });
}
function onFoundTap() {
  if (phase !== 'find' || !findResolve) return;
  const res = findResolve; findResolve = null;
  stopIdle(); hintArrow.classList.remove('show');
  res();
}
function onWrongTap(zone) {
  if (phase !== 'find') return;
  zone.classList.remove('tapped'); void zone.offsetWidth; zone.classList.add('tapped');
  playSoon('tryagain');
  lineZh.textContent = '再试一次 · 小马在花旁边哦';
  setTimeout(() => {
    if (phase === 'find') {
      renderWords(LINES.where);
      lineEn.querySelectorAll('.w').forEach(s => s.classList.add('on'));
      lineZh.textContent = ZH.where;
    }
  }, 1400);
  startIdle();
}
// tapping the horse OR the flower counts as finding the horse — both are
// the visible pair standing next to each other
horseEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); });
flowerEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); });
document.querySelectorAll('.zone').forEach(z =>
  z.addEventListener('pointerdown', e => { e.stopPropagation(); onWrongTap(z); })
);

/* tap the princess / scene: everything responds a little */
princessEl.addEventListener('pointerdown', e => { e.stopPropagation(); princessHop(); });
stage.addEventListener('pointerdown', e => {
  if (e.target === stage || e.target === document.getElementById('scene')) {
    const s = stageRect();
    const el = document.createElement('div');
    el.className = 'burstStar';
    el.textContent = '★';
    el.style.left = ((e.clientX - s.left) / s.width * 100) + '%';
    el.style.top = ((e.clientY - s.top) / s.height * 100) + '%';
    el.style.setProperty('--dx', '0px'); el.style.setProperty('--dy', '-46px');
    burstBox.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }
});

/* ================= drag phase ================= */
function showDragInstruction() {
  lineEn.innerHTML = 'Drag the horse <span class="w kw on">next to</span> the flower!';
  lineZh.textContent = '把小马拖到花旁边';
}
function waitForDrag() {
  return new Promise(res => { dragResolve = res; });
}
/* the drop zone: a pure drop test (testable, no DOM) — is the dropped
   horse's centre in the generous "next to" zone beside the flower?
   cxPct: horse centre x, % of stage width from the left.
   cyPct: horse centre y, % of stage height from the BOTTOM.
   The zone is the ground beside the flower, on BOTH sides, with a clear
   margin — a 4-year-old drags imprecisely, so the zone is generous on
   purpose (v22: fat-finger test, forgiving judgement):
   - vertical: ASYMMETRIC on purpose. A child grabs the horse anywhere
     (head, feet, belly), so where the centre lands depends on the grab
     point as much as on the aim — grabbing the feet and dropping the
     pointer near the grass puts the centre up to ~a horse-height above
     the rest centre. So the zone reaches almost a full horse-height ABOVE
     the rest centre (DROP_V_UP). Below it stays tight (DROP_V_DOWN): the
     drag clamp already keeps the horse on the stage, so a centre below
     the ground still does NOT count. Dropping it up on the tall flower's
     bloom (cy ~46) still does NOT count.
   - horizontal: the centre x in a broad band beside the flower — from a
     horse-width plus DROP_SIDE clear of the flower's edge, in to
     DROP_EXCL short of the flower's centre axis. So a normal imprecise
     drag that lands on the grass just left (or right) of the stem counts,
     but dropping the horse's centre ON the flower's centre axis (standing
     on the flower) still does NOT count.
   On success the horse snaps to its rest position, so the final picture
   is always the correct "next to" placement — the zone only decides
   whether the drag counts, not where the horse ends up.
   (History: the first zone was the rest rect ±12% (~±25px) — two normal
   drags failed in the real browser, only a pixel-precise third one
   succeeded. The second zone widened it to x [48,78]/[84,114], y
   [10.0,33.7] — but a normal drag to the grass just left of the stem
   STILL failed: its centre y landed above 33.7 (grab-point offset), and
   its centre x sat 1px from the band edge. So this third zone widens
   decisively in both axes: y up to 43.2, x out to [42,79]/[83,120].) */
const HORSE_AR = 240 / 200; // horse aspect-ratio (width / height)
const DROP_SIDE = 16; // % of stage width, how far beside the flower the zone reaches
const DROP_EXCL = 2;  // % of stage width, exclusion around the flower centre axis
const DROP_V_UP = 0.9;   // fraction of horse height, how far ABOVE rest centre y the centre may be
const DROP_V_DOWN = 0.5; // fraction of horse height, how far BELOW rest centre y the centre may be
function dropHit(flower, horseWidthPct, cxPct, cyPct) {
  const horseH = horseWidthPct / HORSE_AR * STAGE_AR; // horse height, % of stage height
  const restCy = flower.bottom + horseH / 2;          // rest centre y, % from bottom
  const fc = flower.left + flower.width / 2;          // flower centre x
  const inY = cyPct >= restCy - DROP_V_DOWN * horseH && cyPct <= restCy + DROP_V_UP * horseH;
  const leftBand = cxPct >= flower.left - horseWidthPct - DROP_SIDE && cxPct <= fc - DROP_EXCL;
  const rightBand = cxPct >= fc + DROP_EXCL && cxPct <= flower.left + flower.width + horseWidthPct + DROP_SIDE;
  return inY && (leftBand || rightBand);
}
let dragOffset = { x: 0, y: 0 };
horseEl.addEventListener('pointerdown', e => {
  if (phase !== 'drag' || dragging) return;
  e.stopPropagation(); e.preventDefault();
  dragging = true;
  // the glow animation owns the transform (scale pulse) — drop it while
  // the horse is held so it cannot fight .dragging's scale/rotate
  horseEl.classList.remove('glow');
  const s = stageRect(), c = horseEl.getBoundingClientRect();
  dragOffset.x = e.clientX - c.left;
  dragOffset.y = e.clientY - c.top;
  horseEl.style.left = (c.left - s.left) + 'px';
  horseEl.style.top = (c.top - s.top) + 'px';
  horseEl.style.bottom = 'auto';
  horseEl.classList.add('dragging');
  horseEl.setPointerCapture(e.pointerId);
  startIdle();
});
horseEl.addEventListener('pointermove', e => {
  if (!dragging) return;
  const s = stageRect();
  let x = e.clientX - s.left - dragOffset.x;
  let y = e.clientY - s.top - dragOffset.y;
  x = Math.max(0, Math.min(x, s.width - horseEl.offsetWidth));
  y = Math.max(0, Math.min(y, s.height - horseEl.offsetHeight));
  horseEl.style.left = x + 'px';
  horseEl.style.top = y + 'px';
});
horseEl.addEventListener('pointerup', e => {
  if (!dragging) return;
  dragging = false;
  horseEl.classList.remove('dragging');
  const s = stageRect(), c = horseEl.getBoundingClientRect();
  const cxPct = (c.left + c.width / 2) / s.width * 100;
  const cyPct = 100 - (c.top + c.height / 2) / s.height * 100; // centre y, % from bottom
  const inside = dropHit(ROUNDS[round].flower, horseWPct(), cxPct, cyPct);
  if (inside && phase === 'drag' && dragResolve) {
    const res = dragResolve; dragResolve = null;
    stopIdle(); hintArrow.classList.remove('show');
    horseEl.classList.remove('glow');
    // snap next to the flower (1s glide — the horse is visible the whole
    // time, it just walks into its spot as the discovery sentence starts)
    const rest = restPosition(ROUNDS[round].flower, horseWPct(), ROUNDS[round].side);
    setHorse(rest.left, rest.bottom);
    res();
  } else {
    // gentle slide back — no failure sound, just try again
    const st = ROUNDS[round].horseStart;
    setHorse(st.left, st.bottom);
    if (phase === 'drag') {
      horseEl.classList.add('glow'); // glow again for the retry
      playSoon('tryagain');
      lineZh.textContent = '再试一次 · 拖到花旁边去';
      setTimeout(() => { if (phase === 'drag') showDragInstruction(); }, 1400);
    }
    startIdle();
  }
});

/* ================= found / celebrate ================= */
// The discovery moment, for EVERY round (find and drag alike): the horse
// STAYS next to the flower, fully visible, through the whole discovery
// sentence + the word — the picture must match the words ("The horse is
// next to the flower!" while the horse IS next to the flower). At praise
// it just does a happy bounce in place ("there you are!"). The star lands
// synchronously at the discovery moment, with the ding and the burst —
// not seconds later at praise.
async function onFound(myRun) {
  const alive = () => myRun === activeRun;
  phase = 'found';
  flowerEl.classList.remove('glow');
  horseEl.classList.remove('glow');
  ding();
  celebrateBurst();
  showDiscoverBanner();
  awardStar(round); // star + ding + burst, all at the discovery instant
  await playLine('disc'); if (!alive()) return;
  await playLine('word'); if (!alive()) return;
  // praise starts: the horse bounces happily, still next to the flower
  horseEl.classList.add('happy');
  burstStars();
  await playLine('praise'); if (!alive()) return;
  horseEl.classList.remove('happy');
  await sleep(1200); // hold the celebration a beat longer
  hideDiscoverBanner();
}

function showCelebrate() {
  phase = 'celebrate';
  $('#celebrateOverlay').classList.remove('hidden');
}

/* ================= round flow ================= */
function setupRound(r) {
  const cfg = ROUNDS[r];
  setFlower(cfg.flower);
  setHorse(cfg.horseStart.left, cfg.horseStart.bottom);
  // the horse always faces its neighbour: it is drawn facing right, so
  // flip it when it stands on the flower's right
  if (cfg.side === 'right') horseEl.classList.add('faceLeft');
  else horseEl.classList.remove('faceLeft');
  horseEl.classList.remove('happy');
  flowerEl.classList.remove('glow');
  horseEl.classList.remove('glow');
  hintArrow.classList.remove('show');
  hideDiscoverBanner();
}

async function runGame() {
  const myRun = ++activeRun;
  const alive = () => myRun === activeRun;
  phase = 'playing';
  for (round = 0; round < ROUNDS.length; round++) {
    if (!alive()) return;
    const cfg = ROUNDS[round];
    setupRound(round);
    if (round === 0) { await playLine('intro'); if (!alive()) return; }
    await playLine('greet'); if (!alive()) return;
    princessHop();
    await playLine('invite'); if (!alive()) return;
    if (cfg.type === 'find') {
      await playLine('hide'); if (!alive()) return;
      // the horse walks over to stand next to the flower, fully visible
      const rest = restPosition(cfg.flower, horseWPct(), cfg.side);
      setHorse(rest.left, rest.bottom);
      await playLine('standnext'); if (!alive()) return;
      await sleep(300); if (!alive()) return;
      princessEl.classList.add('counting');
      await playLine('count'); if (!alive()) return;
      await playLine('where'); if (!alive()) return;
      princessEl.classList.remove('counting');
      phase = 'find';
      horseEl.classList.add('glow'); // the one glowing target: the horse
      startIdle();
      await waitForFind(); if (!alive()) return;
      await onFound(myRun); if (!alive()) return;
    } else {
      // drag round: the direct teaching moment for "next to"
      // The horse glows from the START of the round (before the instruction
      // audio), so it is visibly the target the whole time.
      // There is NO dedicated drag-instruction MP3: the instruction is
      // helpme + word-nextto (like behind's helpme + word-behind), with
      // sent-nextto-flower as reinforcement, the glowing horse, the arrow
      // and the subtitle carrying it. See README.
      horseEl.classList.add('glow');
      await playLine('helpme'); if (!alive()) return;
      await playLine('word'); if (!alive()) return;
      await playLine('sent'); if (!alive()) return;
      showDragInstruction();
      positionHintArrow(flowerEl); hintArrow.classList.add('show');
      phase = 'drag';
      startIdle();
      await waitForDrag(); if (!alive()) return;
      hintArrow.classList.remove('show');
      await onFound(myRun); if (!alive()) return;
    }
  }
  if (!alive()) return;
  await playLine('finish');
  if (!alive()) return;
  showCelebrate();
}

/* restart-safe: a new run invalidates the old async flow */
function beginNewRun() {
  activeRun++;
  findResolve = null; dragResolve = null;
  stopIdle(); stopAudio();
  hintArrow.classList.remove('show');
  princessEl.classList.remove('counting');
  horseEl.classList.remove('happy', 'dragging', 'glow');
  flowerEl.classList.remove('glow');
  dragging = false;
  hideDiscoverBanner();
  stars = 0;
  [...starsEl.children].forEach(s => { s.classList.remove('earned'); s.textContent = '☆'; });
}

/* ================= buttons & panels ================= */
$('#startBtn').addEventListener('click', () => {
  // first tap unlocks audio on iOS + warms the decoder
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) {}
  Object.keys(LINES).forEach(k => audioFor(k).load());
  $('#startOverlay').classList.add('hidden');
  runGame();
});
$('#againBtn').addEventListener('click', () => {
  $('#celebrateOverlay').classList.add('hidden');
  beginNewRun();
  runGame();
});
/* parent settings: 3-second long-press on the top-left corner.
   No visible icon, so a child cannot open it by accident; a faint ring
   fills while holding so the parent knows it is working. */
const parentZone = $('#parentZone');
let lpTimer = null, lpStart = 0, lpRaf = null;
function lpStop() {
  if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
  if (lpRaf) { cancelAnimationFrame(lpRaf); lpRaf = null; }
  parentZone.classList.remove('pressing');
}
function lpTick() {
  const p = Math.min(1, (Date.now() - lpStart) / 3000);
  parentZone.style.setProperty('--p', p);
  if (p < 1) lpRaf = requestAnimationFrame(lpTick);
}
parentZone.addEventListener('pointerdown', e => {
  e.stopPropagation(); e.preventDefault();
  lpStart = Date.now();
  parentZone.classList.add('pressing');
  lpTick();
  lpTimer = setTimeout(() => {
    lpStop();
    $('#parentPanel').classList.remove('hidden');
  }, 3000);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach(ev =>
  parentZone.addEventListener(ev, lpStop)
);
/* replay the current line — lives inside parent settings now, not on screen */
function replayCurrentLine() {
  if (phase === 'find') playLine('where');
  else if (phase === 'drag') playSeq(['helpme', 'word', 'sent']);
}
$('#replayLineBtn').addEventListener('click', replayCurrentLine);
$('#ppClose').addEventListener('click', () => $('#parentPanel').classList.add('hidden'));
$('#voiceToggle').addEventListener('click', e => {
  voiceOn = !voiceOn;
  e.target.textContent = voiceOn ? '声音：开' : '声音：关';
});
$('#restartBtn').addEventListener('click', () => {
  $('#parentPanel').classList.add('hidden');
  $('#celebrateOverlay').classList.add('hidden');
  beginNewRun();
  runGame();
});
