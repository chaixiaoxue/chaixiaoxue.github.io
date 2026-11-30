'use strict';
/* v23 under prototype — hide-and-seek, 4 rounds (3 find + 1 drag).
   Rules (v22): no word-selection screen, no quiz, no failure, one glowing
   target at a time, princess demonstrates first, 5s idle -> gentle prompt,
   big targets, instant feedback, no countdown. Audio: pre-recorded MP3 only. */

const $ = s => document.querySelector(s);
const stage = $('#stage'), umbrellaEl = $('#umbrella'), birdEl = $('#bird'),
      princessEl = $('#princess'), hintArrow = $('#hintArrow'),
      lineEn = $('#line-en'), lineZh = $('#line-zh'),
      burstBox = $('#burst'), starsEl = $('#stars'),
      peekBirdEl = $('#peekBird'),
      bannerEl = $('#discoverBanner');

/* --- dialogue lines: file, duration (from manifest), words, keyword effects --- */
const LINES = {
  intro:   { file: 'audio/intro.mp3',   dur: 3.38, words: ['Hi!', "I'm", 'Rainbow', 'Princess!', "Let's", 'play!'] },
  greet:   { file: 'audio/greet-bird.mp3', dur: 1.58, words: ['Hi,', 'little', 'bird!'] },
  invite:  { file: 'audio/invite-under.mp3', dur: 2.76, words: ['Oh', 'no!', "It's", 'raining!'] },
  hide:    { file: 'audio/hide-bird.mp3', dur: 3.43, words: ['Tweet!', 'I', 'hide,', 'you', 'find', 'me!'] },
  count:   { file: 'audio/count.mp3',   dur: 2.95, words: ['One,', 'two,', 'three!'] },
  where:   { file: 'audio/where-bird.mp3', dur: 1.73, words: ['Where', 'is', 'the', 'bird?'] },
  disc:    { file: 'audio/disc-bird-under-umbrella.mp3', dur: 3.60,
             words: ['There', 'you', 'are!', 'The', 'bird', 'is', 'under', 'the', 'umbrella!'],
             kw: { bird: 'bird', under: 'word', umbrella: 'umbrella' } },
  word:    { file: 'audio/word-under.mp3', dur: 0.94, words: ['Under!'] },
  sent:    { file: 'audio/sent-under-umbrella.mp3', dur: 3.11,
             words: ['The', 'bird', 'is', 'under', 'the', 'umbrella!'],
             kw: { bird: 'bird', under: 'word', umbrella: 'umbrella' } },
  praise:  { file: 'audio/praise.mp3', dur: 1.37, words: ['Great', 'job!'] },
  tryagain:{ file: 'audio/tryagain.mp3', dur: 1.15, words: ['Try', 'again!'] },
  finish:  { file: 'audio/finish.mp3', dur: 2.47, words: ['Great', 'job.', 'You', 'did', 'it!'] },
  helpme:  { file: 'audio/helpme.mp3', dur: 1.37, words: ['Can', 'you', 'help', 'me?'] },
};
const ZH = {
  intro: '彩虹公主来啦！', greet: '公主跟小鸟打招呼', invite: '哎呀，下雨啦！',
  hide: '小鸟藏起来啦！', count: '公主数数：1、2、3', where: '小鸟在哪儿？',
  disc: '找到啦！小鸟在伞下面！', word: 'under：下面', sent: '小鸟在伞下面！',
  praise: '真棒！', tryagain: '再试一次', finish: '都找到啦！', helpme: '帮帮公主',
};

/* --- rounds: umbrella spot + bird start spot (%, stage coords).
   Umbrella spots are clearly different places — pond side / flower side /
   far-right house side / open middle — a real (gentle) difficulty
   gradient. Round 3 sits far right (left 70), clearly separated from
   round 2's big centre umbrella (left 46-72). --- */
const ROUNDS = [
  { type: 'find', umbrella: { left: 20, bottom: 10, width: 22 }, birdStart: { left: 62, bottom: 10 } },
  { type: 'find', umbrella: { left: 46, bottom: 9,  width: 26 }, birdStart: { left: 18, bottom: 10 } },
  { type: 'find', umbrella: { left: 70, bottom: 12, width: 20 }, birdStart: { left: 30, bottom: 10 } },
  { type: 'drag', umbrella: { left: 34, bottom: 10, width: 22 }, birdStart: { left: 68, bottom: 10 } },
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
  if (what === 'umbrella') { umbrellaEl.classList.add('glow'); setTimeout(() => umbrellaEl.classList.remove('glow'), 700); }
  if (what === 'bird')  { burstStars(); }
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
function setUmbrella(t) {
  umbrellaEl.style.left = t.left + '%';
  umbrellaEl.style.bottom = t.bottom + '%';
  umbrellaEl.style.width = t.width + '%';
}
function setBird(left, bottom) {
  birdEl.style.left = left + '%';
  birdEl.style.bottom = bottom + '%';
  birdEl.style.top = 'auto';
}
/* bird width in % of stage width, measured live so the portrait override
   (21% vs 16%) is honoured by the hide/found maths too */
function birdWPct() { return birdEl.offsetWidth / stageRect().width * 100; }
function hideCenterPos(umbrella) {
  // centre of the bird on the centre of the umbrella: the canopy
  // occludes the body while it slides in; the peek head takes over next
  const cw = birdWPct();
  return { left: Math.round((umbrella.left + umbrella.width / 2 - cw / 2) * 10) / 10, bottom: umbrella.bottom + 1 };
}
function foundPos(umbrella) {
  // jump out in front of the umbrella, on the side away from the princess
  const cw = birdWPct();
  const left = umbrella.left < 40 ? umbrella.left + umbrella.width + 2 : umbrella.left - cw - 3;
  return { left: Math.round(left * 10) / 10, bottom: umbrella.bottom + 1 };
}
/* The umbrella, drawn as inline SVG (#umbrellaArt, viewBox 200x200,
   aspect-ratio 1): the canopy dome occupies the top 55% of the div, the
   pole + handle the rest. The canopy's BOTTOM edge — at 55% of the
   umbrella div height from the top — is the edge the bird peeks from
   under. The bird hides UNDER the canopy: the full bird fades out and
   only one dedicated peek symbol remains, its head + beak just BELOW
   the canopy edge.
   Stage is always 16:9 (letterboxed in portrait), so height conversions
   use STAGE_AR in both orientations. */
const CANOPY_BOTTOM_FRAC = 0.55; // canopy bottom edge, fraction of umbrella height from top
const PEEK_GAP = 1.2;            // % stage height between the canopy edge and the peek's top
const PEEK_W_FRAC = 0.55;        // peek div width, as a fraction of the bird width
const PEEK_AR = 120 / 200;       // peek symbol height / width (viewBox 200x120)
const PEEK_X_OFF_FRAC = 0.12;    // peek centre sits this far (fraction of umbrella
                                 // width) to the RIGHT of the umbrella centre, so
                                 // the thin centre pole clears the bird's face
                                 // (its eyes and beak) instead of crossing it
const STAGE_AR = 16 / 9;

/* Pure geometry for the peek head (testable, no DOM): given an umbrella
   config and the bird's width (% of stage width), return the peek
   element's position plus the canopy edge it hides under.
   The peek is ONE dedicated symbol (#peekBirdArt: bird head + beak + a
   bit of body in a single 200x120 drawing), drawn from scratch with a
   transparent background and NO clip-path — the old clipped-copy peek
   rendered unpredictably across browsers (see under's README). It is a
   plain div parked just BELOW the canopy's bottom edge, centred on the
   umbrella (nudged right so the pole clears the face), with a visible
   gap from the canopy — never touching, never hidden. */
function peekBirdGeometry(umbrella, bw) {
  const uh = umbrella.width * STAGE_AR; // umbrella height, % of stage height (aspect 1)
  const canopyBottomY = umbrella.bottom + (1 - CANOPY_BOTTOM_FRAC) * uh; // % from bottom
  const peekW = PEEK_W_FRAC * bw;
  const peekH = peekW * PEEK_AR * STAGE_AR;
  const umbCx = umbrella.left + umbrella.width / 2;
  const peekCx = umbCx + PEEK_X_OFF_FRAC * umbrella.width;
  const peekTop = canopyBottomY - PEEK_GAP; // % from bottom
  return {
    canopyBottomY, umbCx, peekCx,
    peek: { left: peekCx - peekW / 2, bottom: peekTop - peekH, width: peekW, height: peekH,
            cx: peekCx, cy: peekTop - peekH / 2, top: peekTop },
  };
}
/* The hidden bird: the full bird fades out and only one dedicated
   peek head remains — the bird's head + beak just below the canopy's
   bottom edge, with a visible gap. The umbrella (z 6) sits above the
   peek (z 5). */
function showPeek(umbrella) {
  const g = peekBirdGeometry(umbrella, birdWPct());
  peekBirdEl.style.left = g.peek.left + '%';
  peekBirdEl.style.bottom = g.peek.bottom + '%';
  peekBirdEl.style.width = g.peek.width + '%';
  peekBirdEl.classList.add('show');
  birdEl.classList.add('gone');
}
function hidePeek() {
  peekBirdEl.classList.remove('show');
  birdEl.classList.remove('gone');
}
function stageRect() { return stage.getBoundingClientRect(); }
function positionHintArrow() {
  const s = stageRect(), t = umbrellaEl.getBoundingClientRect();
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
  const s = stageRect(), c = birdEl.getBoundingClientRect();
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
  const s = stageRect(), c = birdEl.getBoundingClientRect();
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
  lineZh.textContent = '再试一次 · 小鸟在伞下面哦';
  setTimeout(() => {
    if (phase === 'find') {
      renderWords(LINES.where);
      lineEn.querySelectorAll('.w').forEach(s => s.classList.add('on'));
      lineZh.textContent = ZH.where;
    }
  }, 1400);
  startIdle();
}
umbrellaEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); });
birdEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); });
// tapping the peeking bird head counts as finding the bird too
peekBirdEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); });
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
  lineEn.innerHTML = 'Put the bird <span class="w kw on">under</span> the umbrella!';
  lineZh.textContent = '把小鸟拖到伞下面';
}
function waitForDrag() {
  return new Promise(res => { dragResolve = res; });
}
let dragOffset = { x: 0, y: 0 };
birdEl.addEventListener('pointerdown', e => {
  if (phase !== 'drag' || dragging) return;
  e.stopPropagation(); e.preventDefault();
  dragging = true;
  // the glow animation owns the transform (scale pulse) — drop it while
  // the bird is held so it cannot fight .dragging's scale/rotate
  birdEl.classList.remove('glow');
  const s = stageRect(), c = birdEl.getBoundingClientRect();
  dragOffset.x = e.clientX - c.left;
  dragOffset.y = e.clientY - c.top;
  birdEl.style.left = (c.left - s.left) + 'px';
  birdEl.style.top = (c.top - s.top) + 'px';
  birdEl.style.bottom = 'auto';
  birdEl.classList.add('dragging');
  birdEl.setPointerCapture(e.pointerId);
  startIdle();
});
birdEl.addEventListener('pointermove', e => {
  if (!dragging) return;
  const s = stageRect();
  let x = e.clientX - s.left - dragOffset.x;
  let y = e.clientY - s.top - dragOffset.y;
  x = Math.max(0, Math.min(x, s.width - birdEl.offsetWidth));
  y = Math.max(0, Math.min(y, s.height - birdEl.offsetHeight));
  birdEl.style.left = x + 'px';
  birdEl.style.top = y + 'px';
});
birdEl.addEventListener('pointerup', e => {
  if (!dragging) return;
  dragging = false;
  birdEl.classList.remove('dragging');
  const s = stageRect(), c = birdEl.getBoundingClientRect(), t = umbrellaEl.getBoundingClientRect();
  const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
  // the umbrella's LOWER box: under the canopy — the bird's centre must be
  // below the canopy's bottom edge (55% of the umbrella height) and above
  // the ground, with a little forgiveness on every side so a 4-year-old's
  // wobbly drop still counts
  const canopyBottomY = t.top + t.height * CANOPY_BOTTOM_FRAC;
  const inside = cx > t.left - t.width * 0.12 && cx < t.right + t.width * 0.12 &&
                 cy > canopyBottomY - t.height * 0.04 && cy < t.bottom + t.height * 0.12;
  if (inside && phase === 'drag' && dragResolve) {
    const res = dragResolve; dragResolve = null;
    stopIdle(); hintArrow.classList.remove('show');
    birdEl.classList.remove('glow');
    showPeek(ROUNDS[round].umbrella); // snap under the umbrella: peek head only
    res();
  } else {
    // gentle slide back — no failure sound, just try again
    const st = ROUNDS[round].birdStart;
    setBird(st.left, st.bottom);
    if (phase === 'drag') {
      birdEl.classList.add('glow'); // glow again for the retry
      playSoon('tryagain');
      lineZh.textContent = '再试一次 · 拖到伞下面去';
      setTimeout(() => { if (phase === 'drag') showDragInstruction(); }, 1400);
    }
    startIdle();
  }
});

/* ================= found / celebrate ================= */
// The discovery moment, for EVERY round (find and drag alike): the bird
// STAYS hidden (peek) through the whole discovery sentence + the word —
// the picture must match the words ("The bird is under the umbrella!" while
// the bird IS under the umbrella). Only when praise starts does the bird hop
// out ("there you are!"). The star lands synchronously at the discovery
// moment, with the ding and the burst — not seconds later at praise.
async function onFound(myRun) {
  const alive = () => myRun === activeRun;
  phase = 'found';
  umbrellaEl.classList.remove('glow');
  birdEl.classList.remove('glow');
  ding();
  celebrateBurst();
  showDiscoverBanner();
  awardStar(round); // star + ding + burst, all at the discovery instant
  await playLine('disc'); if (!alive()) return;
  await playLine('word'); if (!alive()) return;
  // praise starts: the bird hops out in front of the umbrella, "there you are!"
  const fp = foundPos(ROUNDS[round].umbrella);
  setBird(fp.left, fp.bottom);
  hidePeek();
  birdEl.classList.add('happy');
  burstStars();
  await playLine('praise'); if (!alive()) return;
  birdEl.classList.remove('happy');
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
  setUmbrella(cfg.umbrella);
  setBird(cfg.birdStart.left, cfg.birdStart.bottom);
  hidePeek();
  birdEl.classList.remove('happy');
  umbrellaEl.classList.remove('glow');
  birdEl.classList.remove('glow');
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
      // bird runs under the umbrella, then only its head peeks out below the canopy
      const hp = hideCenterPos(cfg.umbrella);
      setBird(hp.left, hp.bottom);
      await sleep(900); if (!alive()) return;
      showPeek(cfg.umbrella);
      await sleep(400); if (!alive()) return;
      princessEl.classList.add('counting');
      await playLine('count'); if (!alive()) return;
      await playLine('where'); if (!alive()) return;
      princessEl.classList.remove('counting');
      phase = 'find';
      umbrellaEl.classList.add('glow'); // the one glowing target: the hiding spot
      startIdle();
      await waitForFind(); if (!alive()) return;
      await onFound(myRun); if (!alive()) return;
    } else {
      // drag round: the direct teaching moment for "under"
      // The bird glows from the START of the round (before the instruction
      // audio), so it is visibly the target the whole time — the glow used
      // to be added only after ~2.7s of audio, and an early screenshot
      // showed no glow at all.
      birdEl.classList.add('glow');
      // NOTE: there is NO quick-bird-umbrella.mp3 for "Quick, little bird!
      // Hide under the umbrella!" — substituted with helpme + word-under,
      // exactly like behind does for its one missing line.
      // The full-sentence file sent-under-umbrella.mp3 is NOT played:
      // the recording actually says "The horse is under the umbrella!"
      // (recycled v21 line, wrong animal for a bird). File kept in audio/
      // for a future re-record ("The bird is under the umbrella!").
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
  birdEl.classList.remove('happy', 'dragging', 'glow');
  umbrellaEl.classList.remove('glow');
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
