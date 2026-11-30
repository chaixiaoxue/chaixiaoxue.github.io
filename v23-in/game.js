'use strict';
/* v23 in prototype — peekaboo, 4 rounds (3 find + 1 drag).
   Rules (v22): no word-selection screen, no quiz, no failure, one glowing
   target at a time, princess demonstrates first, 5s idle -> gentle prompt,
   big targets, instant feedback, no countdown. Audio: pre-recorded MP3 only.
   The bear hides IN the basket: only its round ears + head-top dome peek
   over the basket rim (one dedicated symbol, #peekBearArt, no clip-path). */

const $ = s => document.querySelector(s);
const stage = $('#stage'), basketEl = $('#basket'), bearEl = $('#bear'),
      princessEl = $('#princess'), hintArrow = $('#hintArrow'),
      lineEn = $('#line-en'), lineZh = $('#line-zh'),
      burstBox = $('#burst'), starsEl = $('#stars'),
      peekBearEl = $('#peekBear'),
      bannerEl = $('#discoverBanner');

/* --- dialogue lines: file, duration (ffprobe, in/audio), words, keyword effects --- */
const LINES = {
  intro:   { file: 'audio/intro.mp3',   dur: 3.38, words: ['Hi!', "I'm", 'Rainbow', 'Princess!', "Let's", 'play!'] },
  greet:   { file: 'audio/greet-bear.mp3', dur: 1.42, words: ['Hi,', 'little', 'bear!'] },
  invite:  { file: 'audio/invite-in.mp3', dur: 1.94, words: ["Let's", 'play', 'peekaboo!'] },
  hide1:   { file: 'audio/hide-bear.mp3', dur: 3.43, words: ['I', 'hide', 'in', 'the', 'basket!'] },
  hide2:   { file: 'audio/hidein-basket.mp3', dur: 2.90, words: ['Find', 'me!'] },
  count:   { file: 'audio/count.mp3',   dur: 2.95, words: ['One,', 'two,', 'three!'] },
  where:   { file: 'audio/where-bear.mp3', dur: 1.63, words: ['Where', 'is', 'the', 'bear?'] },
  peekaboo:{ file: 'audio/peekaboo.mp3', dur: 1.32, words: ['Peekaboo!'] },
  disc:    { file: 'audio/disc-bear-in-basket.mp3', dur: 3.72,
             words: ['Peekaboo!', 'The', 'bear', 'is', 'in', 'the', 'basket!'],
             kw: { bear: 'bear', in: 'word', basket: 'basket' } },
  word:    { file: 'audio/word-in_.mp3', dur: 0.98, words: ['In!'] },
  praise:  { file: 'audio/praise.mp3', dur: 1.37, words: ['Great', 'job!'] },
  tryagain:{ file: 'audio/tryagain.mp3', dur: 1.15, words: ['Try', 'again!'] },
  finish:  { file: 'audio/finish.mp3', dur: 2.47, words: ['Great', 'job.', 'You', 'did', 'it!'] },
  helpme:  { file: 'audio/helpme.mp3', dur: 1.37, words: ['Can', 'you', 'help', 'me?'] },
};
const ZH = {
  intro: '彩虹公主来啦！', greet: '公主跟小熊打招呼', invite: '玩躲猫猫！',
  hide1: '小熊藏起来啦！', hide2: '藏进篮子里！', count: '公主数数：1、2、3', where: '小熊在哪儿？',
  peekaboo: '找到啦！', disc: '找到啦！小熊在篮子里！', word: 'in：里面', praise: '真棒！',
  tryagain: '再试一次', finish: '都找到啦！', helpme: '帮帮公主',
};

/* --- rounds: basket spot + bear start spot (%, stage coords).
   Basket spots are clearly different places — pond side / flower side /
   far-right house side / open middle — a real (gentle) difficulty
   gradient. Round 3 sits far right (left 70), clearly separated from
   round 2's big centre basket (left 46-72). --- */
const ROUNDS = [
  { type: 'find', basket: { left: 20, bottom: 10, width: 22 }, bearStart: { left: 62, bottom: 10 } },
  { type: 'find', basket: { left: 46, bottom: 9,  width: 26 }, bearStart: { left: 18, bottom: 10 } },
  { type: 'find', basket: { left: 70, bottom: 12, width: 20 }, bearStart: { left: 30, bottom: 10 } },
  { type: 'drag', basket: { left: 34, bottom: 10, width: 22 }, bearStart: { left: 68, bottom: 10 } },
];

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
  if (what === 'basket') { basketEl.classList.add('glow'); setTimeout(() => basketEl.classList.remove('glow'), 700); }
  if (what === 'bear')  { burstStars(); }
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
function setBasket(b) {
  basketEl.style.left = b.left + '%';
  basketEl.style.bottom = b.bottom + '%';
  basketEl.style.width = b.width + '%';
}
function setBear(left, bottom) {
  bearEl.style.left = left + '%';
  bearEl.style.bottom = bottom + '%';
  bearEl.style.top = 'auto';
}
/* bear width in % of stage width, measured live so the portrait override
   (21% vs 16%) is honoured by the hide/found maths too */
function bearWPct() { return bearEl.offsetWidth / stageRect().width * 100; }
function hideCenterPos(basket) {
  // centre of the bear on the centre of the basket: the basket front
  // occludes the body while it slides in; the peek takes over next
  const bw = bearWPct();
  return { left: Math.round((basket.left + basket.width / 2 - bw / 2) * 10) / 10, bottom: basket.bottom + 1 };
}
function foundPos(basket) {
  // hop out in front of the basket, on the side away from the princess
  const bw = bearWPct();
  const left = basket.left < 40 ? basket.left + basket.width + 2 : basket.left - bw - 3;
  return { left: Math.round(left * 10) / 10, bottom: basket.bottom + 1 };
}
/* The basket is a drawn SVG (viewBox 250x200, aspect 5/4, rim band across
   the whole top of the viewBox), so its TOP edge — the top of the div —
   IS the rim. No measured trunk edges are needed here: the rim is a
   straight horizontal line, the full width of the basket.
   Stage is always 16:9 (letterboxed in portrait), so height conversions
   use STAGE_AR in both orientations. */
const BASKET_AR = 5 / 4;    // basket width / height (viewBox 250x200)
const PEEK_W_FRAC = 0.55;   // peek div width, as a fraction of the bear width
const PEEK_AR = 70 / 200;   // peek symbol height / width (viewBox 200x70)
const PEEK_OVERLAP = 1.2;   // peek div bottom dips this far (% stage height)
                            // BELOW the rim, so the head-top dome disappears
                            // into the basket instead of floating above it
const EARS_BOTTOM_VY = 44;  // ears' bottom edge, in symbol coords (y 4-44)
const DOME_TOP_VY = 28;     // head-top dome's top, in symbol coords
const STAGE_AR = 16 / 9;

/* Pure geometry for the peek (testable, no DOM): given a basket config
   and the bear's width (% of stage width), return the peek element's
   position plus the rim it peeks over.
   The peek is a DEDICATED symbol (#peekBearArt: both round bear ears +
   head-top dome in one 200x70 drawing), drawn from scratch with a
   transparent background and NO clip-path — the old clipped-copy peek
   rendered unpredictably across browsers. It is a plain div, centred on
   the basket, its bottom edge PEEK_OVERLAP below the rim so the dome dips
   slightly into the basket (and is occluded there by the basket, z 6
   above the peek's z 5). The ears themselves sit well clear of the rim:
   the gap between the ears' bottom edge and the rim is
   (70-EARS_BOTTOM_VY)/70 * peekH - PEEK_OVERLAP, about 0.8% of stage
   height at landscape size — a visible gap, never touching the rim
   ambiguously. Pulse is opacity + scale only, never translate. */
function peekBearGeometry(basket, bw) {
  const basketH = basket.width * (1 / BASKET_AR) * STAGE_AR; // basket height, % of stage height
  const basketTop = basket.bottom + basketH;                 // rim, % from bottom
  const basketCx = basket.left + basket.width / 2;
  const peekW = PEEK_W_FRAC * bw;
  const peekH = peekW * PEEK_AR * STAGE_AR;
  const peekLeft = basketCx - peekW / 2;
  const peekBottom = basketTop - PEEK_OVERLAP;
  return {
    basketH, basketTop, basketCx,
    peek: { left: peekLeft, bottom: peekBottom, width: peekW, height: peekH,
            cx: peekLeft + peekW / 2, cy: peekBottom + peekH / 2 },
    // ears' bottom edge and dome top, % from stage bottom — both must sit
    // above the rim, the ears with a visible gap
    earsBottom: peekBottom + ((70 - EARS_BOTTOM_VY) / 70) * peekH,
    domeTop: peekBottom + ((70 - DOME_TOP_VY) / 70) * peekH,
    earsGap: ((70 - EARS_BOTTOM_VY) / 70) * peekH - PEEK_OVERLAP,
  };
}
/* The hidden bear: the full bear fades out and only the dedicated peek
   remains — both round ears + the head-top dome peeking over the basket
   rim, centred on the basket. The basket (z 6) sits above the peek
   (z 5), so the dipped dome is occluded by the rim band. */
function showPeek(basket) {
  const g = peekBearGeometry(basket, bearWPct());
  peekBearEl.style.left = g.peek.left + '%';
  peekBearEl.style.bottom = g.peek.bottom + '%';
  peekBearEl.style.width = g.peek.width + '%';
  peekBearEl.classList.add('show');
  bearEl.classList.add('gone');
}
function hidePeek() {
  peekBearEl.classList.remove('show');
  bearEl.classList.remove('gone');
}
function stageRect() { return stage.getBoundingClientRect(); }
function positionHintArrow() {
  const s = stageRect(), b = basketEl.getBoundingClientRect();
  hintArrow.style.left = ((b.left - s.left + b.width / 2) / s.width * 100) + '%';
  hintArrow.style.top = Math.max(2, ((b.top - s.top) / s.height * 100) - 9) + '%';
}

/* ================= stars & celebration ================= */
function awardStar(i) {
  const slot = starsEl.children[i];
  if (slot) { slot.classList.add('earned'); slot.textContent = '★'; } // filled gold, not outline
  stars = i + 1;
}
/* small star burst (word highlights + praise) */
function burstStars() {
  const s = stageRect(), c = bearEl.getBoundingClientRect();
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
  const s = stageRect(), c = bearEl.getBoundingClientRect();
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
    positionHintArrow(); hintArrow.classList.add('show');
    setTimeout(() => hintArrow.classList.remove('show'), 3000);
    playLine('where').then(() => { if (phase === 'find') startIdle(); });
  } else if (phase === 'drag') {
    positionHintArrow(); hintArrow.classList.add('show');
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
  lineZh.textContent = '再试一次 · 小熊在篮子里哦';
  setTimeout(() => {
    if (phase === 'find') {
      renderWords(LINES.where);
      lineEn.querySelectorAll('.w').forEach(s => s.classList.add('on'));
      lineZh.textContent = ZH.where;
    }
  }, 1400);
  startIdle();
}
basketEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); });
bearEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); });
// tapping the peeking ears counts as finding the bear too
peekBearEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); });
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
  lineEn.innerHTML = 'Put the bear <span class="w kw on">in</span> the basket!';
  lineZh.textContent = '把小熊拖进篮子里';
}
function waitForDrag() {
  return new Promise(res => { dragResolve = res; });
}
let dragOffset = { x: 0, y: 0 };
bearEl.addEventListener('pointerdown', e => {
  if (phase !== 'drag' || dragging) return;
  e.stopPropagation(); e.preventDefault();
  dragging = true;
  // the glow animation owns the transform (scale pulse) — drop it while
  // the bear is held so it cannot fight .dragging's scale/rotate
  bearEl.classList.remove('glow');
  const s = stageRect(), c = bearEl.getBoundingClientRect();
  dragOffset.x = e.clientX - c.left;
  dragOffset.y = e.clientY - c.top;
  bearEl.style.left = (c.left - s.left) + 'px';
  bearEl.style.top = (c.top - s.top) + 'px';
  bearEl.style.bottom = 'auto';
  bearEl.classList.add('dragging');
  bearEl.setPointerCapture(e.pointerId);
  startIdle();
});
bearEl.addEventListener('pointermove', e => {
  if (!dragging) return;
  const s = stageRect();
  let x = e.clientX - s.left - dragOffset.x;
  let y = e.clientY - s.top - dragOffset.y;
  x = Math.max(0, Math.min(x, s.width - bearEl.offsetWidth));
  y = Math.max(0, Math.min(y, s.height - bearEl.offsetHeight));
  bearEl.style.left = x + 'px';
  bearEl.style.top = y + 'px';
});
bearEl.addEventListener('pointerup', e => {
  if (!dragging) return;
  dragging = false;
  bearEl.classList.remove('dragging');
  const s = stageRect(), c = bearEl.getBoundingClientRect(), b = basketEl.getBoundingClientRect();
  const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
  const inside = cx > b.left - b.width * 0.12 && cx < b.right + b.width * 0.12 &&
                 cy > b.top - b.height * 0.12 && cy < b.bottom + b.height * 0.12;
  if (inside && phase === 'drag' && dragResolve) {
    const res = dragResolve; dragResolve = null;
    stopIdle(); hintArrow.classList.remove('show');
    bearEl.classList.remove('glow');
    showPeek(ROUNDS[round].basket); // snap into the basket: ears + dome only
    res();
  } else {
    // gentle slide back — no failure sound, just try again
    const st = ROUNDS[round].bearStart;
    setBear(st.left, st.bottom);
    if (phase === 'drag') {
      bearEl.classList.add('glow'); // glow again for the retry
      playSoon('tryagain');
      lineZh.textContent = '再试一次 · 拖进篮子里去';
      setTimeout(() => { if (phase === 'drag') showDragInstruction(); }, 1400);
    }
    startIdle();
  }
});

/* ================= found / celebrate ================= */
// The discovery moment, for EVERY round (find and drag alike): the bear
// STAYS hidden (peek) through the peekaboo exclamation, the whole
// discovery sentence + the word — the picture must match the words
// ("Peekaboo! The bear is in the basket!" while the bear IS in the
// basket). Only when praise starts does the bear hop OUT of the basket
// ("there you are!"). The star lands synchronously at the discovery
// moment, with the ding and the burst — not seconds later at praise.
async function onFound(myRun) {
  const alive = () => myRun === activeRun;
  phase = 'found';
  basketEl.classList.remove('glow');
  bearEl.classList.remove('glow');
  ding();
  celebrateBurst();
  showDiscoverBanner();
  awardStar(round); // star + ding + burst, all at the discovery instant
  await playLine('peekaboo'); if (!alive()) return;
  await playLine('disc'); if (!alive()) return;
  await playLine('word'); if (!alive()) return;
  // praise starts: the bear hops out of the basket, "there you are!"
  const fp = foundPos(ROUNDS[round].basket);
  setBear(fp.left, fp.bottom);
  hidePeek();
  bearEl.classList.add('happy');
  burstStars();
  await playLine('praise'); if (!alive()) return;
  bearEl.classList.remove('happy');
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
  setBasket(cfg.basket);
  setBear(cfg.bearStart.left, cfg.bearStart.bottom);
  hidePeek();
  bearEl.classList.remove('happy');
  basketEl.classList.remove('glow');
  bearEl.classList.remove('glow');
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
      await playSeq(['hide1', 'hide2']); if (!alive()) return;
      // bear hops into the basket, then only ears + head-top peek over the rim
      const hp = hideCenterPos(cfg.basket);
      setBear(hp.left, hp.bottom);
      await sleep(900); if (!alive()) return;
      showPeek(cfg.basket);
      await sleep(400); if (!alive()) return;
      princessEl.classList.add('counting');
      await playLine('count'); if (!alive()) return;
      await playLine('where'); if (!alive()) return;
      princessEl.classList.remove('counting');
      phase = 'find';
      basketEl.classList.add('glow'); // the one glowing target: the hiding spot
      startIdle();
      await waitForFind(); if (!alive()) return;
      await onFound(myRun); if (!alive()) return;
    } else {
      // drag round: the direct teaching moment for "in"
      // The bear glows from the START of the round (before the instruction
      // audio), so it is visibly the target the whole time — the glow used
      // to be added only after ~2.7s of audio in behind, and an early
      // screenshot showed no glow at all.
      bearEl.classList.add('glow');
      await playLine('helpme'); if (!alive()) return;
      await playLine('word'); if (!alive()) return;
      showDragInstruction();
      positionHintArrow(); hintArrow.classList.add('show');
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
  hidePeek();
  bearEl.classList.remove('happy', 'dragging', 'glow');
  basketEl.classList.remove('glow');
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
  else if (phase === 'drag') playSeq(['helpme', 'word']);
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
