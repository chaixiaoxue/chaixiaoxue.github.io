'use strict';
/* v23 on prototype — climb-high, 4 rounds (3 find + 1 drag).
   Rules (v22): no word-selection screen, no quiz, no failure, one glowing
   target at a time, princess demonstrates first, 5s idle -> gentle prompt,
   big targets, instant feedback, no countdown. Audio: pre-recorded MP3 only.

   Unlike behind, NOTHING hides in this word: the dog sits ON the rock,
   fully visible on top of it, the whole time. The find is tapping the
   dog on the rock. There is no hidden state, no cover, no masking —
   the animal must always be visible (v22 rule). */

const $ = s => document.querySelector(s);
const stage = $('#stage'), rockEl = $('#rock'), dogEl = $('#dog'),
      princessEl = $('#princess'), hintArrow = $('#hintArrow'),
      lineEn = $('#line-en'), lineZh = $('#line-zh'),
      burstBox = $('#burst'), starsEl = $('#stars'),
      bannerEl = $('#discoverBanner');

/* --- dialogue lines: file, duration (ffprobe, seconds), words, keyword effects --- */
const LINES = {
  intro:   { file: 'audio/intro.mp3',   dur: 3.38, words: ['Hi!', "I'm", 'Rainbow', 'Princess!', "Let's", 'play!'] },
  greet:   { file: 'audio/greet-dog.mp3', dur: 1.63, words: ['Hi,', 'little', 'dog!'] },
  invite:  { file: 'audio/invite-on.mp3', dur: 1.90, words: ["Let's", 'climb!'] },
  hide:    { file: 'audio/hide-dog.mp3', dur: 3.38, words: ['I', 'climb!'] },
  action:  { file: 'audio/onme-rock.mp3', dur: 3.07,
             words: ['Look', 'at', 'me!', 'I', 'am', 'on', 'the', 'rock!'],
             kw: { on: 'word', rock: 'rock' } },
  count:   { file: 'audio/count.mp3',   dur: 2.95, words: ['One,', 'two,', 'three!'] },
  where:   { file: 'audio/where-dog.mp3', dur: 1.90, words: ['Where', 'is', 'the', 'dog?'] },
  disc:    { file: 'audio/disc-dog-on-rock.mp3', dur: 3.29,
             words: ['There', 'you', 'are!', 'The', 'dog', 'is', 'on', 'the', 'rock!'],
             kw: { dog: 'dog', on: 'word', rock: 'rock' } },
  word:    { file: 'audio/word-on.mp3', dur: 0.89, words: ['On!'] },
  praise:  { file: 'audio/praise.mp3', dur: 1.37, words: ['Great', 'job!'] },
  tryagain:{ file: 'audio/tryagain.mp3', dur: 1.15, words: ['Try', 'again!'] },
  finish:  { file: 'audio/finish.mp3', dur: 2.47, words: ['Great', 'job.', 'You', 'did', 'it!'] },
  helpme:  { file: 'audio/helpme.mp3', dur: 1.37, words: ['Can', 'you', 'help', 'me?'] },
};
const ZH = {
  intro: '彩虹公主来啦！', greet: '公主跟小狗打招呼', invite: '爬高高！',
  hide: '小狗爬上去了！', action: '看我！我在石头上！',
  count: '公主数数：1、2、3', where: '小狗在哪儿？',
  disc: '找到啦！小狗在石头上！', word: 'on：上面', praise: '真棒！',
  tryagain: '再试一次', finish: '都找到啦！', helpme: '帮帮公主',
};

/* --- rounds: rock spot + dog start spot (%, stage coords).
   Rock spots are clearly different places — pond side / flower side /
   far-right house side / open middle — a real (gentle) difficulty
   gradient. Round 3 sits far right (left 70), clearly separated from
   round 2's big centre rock (left 46-72). --- */
const ROUNDS = [
  { type: 'find', rock: { left: 20, bottom: 10, width: 22 }, dogStart: { left: 62, bottom: 10 } },
  { type: 'find', rock: { left: 46, bottom: 9,  width: 26 }, dogStart: { left: 18, bottom: 10 } },
  { type: 'find', rock: { left: 70, bottom: 12, width: 20 }, dogStart: { left: 30, bottom: 10 } },
  { type: 'drag', rock: { left: 34, bottom: 10, width: 22 }, dogStart: { left: 68, bottom: 10 } },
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
  if (what === 'rock') { rockEl.classList.add('glow'); setTimeout(() => rockEl.classList.remove('glow'), 700); }
  if (what === 'dog')  { burstStars(); }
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
const STAGE_AR = 16 / 9;
const ROCK_AR = 1.4; // rock div aspect-ratio (width / height), wider than tall
function setRock(t) {
  rockEl.style.left = t.left + '%';
  rockEl.style.bottom = t.bottom + '%';
  rockEl.style.width = t.width + '%';
}
function setDog(left, bottom) {
  dogEl.style.left = left + '%';
  dogEl.style.bottom = bottom + '%';
  dogEl.style.top = 'auto';
}
/* dog width in % of stage width, measured live so the portrait override
   (21% vs 16%) is honoured by the rest/drop maths too */
function dogWPct() { return dogEl.offsetWidth / stageRect().width * 100; }
function stageRect() { return stage.getBoundingClientRect(); }

/* Pure geometry for the dog's rest position ON the rock (testable, no DOM):
   the dog sits on top of the rock, fully visible — its bottom edge is the
   rock's top edge, and it is centred on the rock's horizontal centre.
   Rock height (% stage height) = width / ROCK_AR * STAGE_AR.

   THE ROCK IS A DOME, not a flat platform: its visible top peaks at the
   centre (y=4 in the viewBox) and falls away toward the sides. The dog
   sits centred on the rock, so its paws land at rock-fraction 0.5 ±
   0.2*dw/rock.width — where the dome surface is BELOW the div's top edge.
   Measured in headless Chromium (per-column paw-to-rock-surface gap,
   measure_gap.py): with the dog's bottom on the div top edge, the paws
   float 7-10% of the rock height above the surface (mean 17-18px) — the
   real browser shows grass between paws and rock. The dome drop at the
   paw positions fits drop ≈ 0.12 * dw / rock.width (fraction of
   rock height): a wider rock (or narrower dog) puts the paws nearer the
   peak, so less drop. So the dog's bottom sits domeDrop * rockH BELOW
   the rock's top edge: the paws land on the dome surface, and the belly
   overlaps the peak by a couple of px — which reads as "sitting", not
   floating. (The old pixel check compared against the flat div-top line
   = the peak, so it "passed" while the paws floated; see README.) */
const DOME_SLOPE = 0.12; // fitted from the measured dome drop (see above)
function restPosition(rock, dw) {
  const dogH = dw * STAGE_AR;                    // dog height, % of stage height (aspect 1)
  const rockH = rock.width / ROCK_AR * STAGE_AR; // rock height, % of stage height
  // round to 1 decimal everywhere (an unrounded rockTop vs a rounded
  // bottom differed by up to 0.05)
  const rockTop = Math.round((rock.bottom + rockH) * 10) / 10; // rock's top edge, % from bottom
  const domeDrop = DOME_SLOPE * dw / rock.width; // dome drop at the paws, fraction of rockH
  const bottom = Math.round((rockTop - domeDrop * rockH) * 10) / 10; // paws on the dome surface
  return {
    rockH, rockTop, dogH, domeDrop,
    left: Math.round((rock.left + rock.width / 2 - dw / 2) * 10) / 10,
    bottom,
    cx: Math.round((rock.left + rock.width / 2) * 10) / 10, // dog centre x, % from left
    cy: Math.round((bottom + dogH / 2) * 10) / 10,          // dog centre y, % from bottom
  };
}
/* Pure drop test (testable, no DOM): is the dropped dog's centre inside
   the expanded box around its rest position on the rock?
   cxPct: dog centre x, % of stage width from the left.
   cyPct: dog centre y, % of stage height from the BOTTOM.
   The box is generous on purpose (v22: fat-finger test, forgiving
   judgement): half-width = half the rock width + 12 points, half-height
   = half (dog height + rock height) + 4 points — so dropping the dog
   anywhere on the rock, or just above it, counts; dropping it far away
   slides back. */
function dropHit(rock, dw, cxPct, cyPct) {
  const rp = restPosition(rock, dw);
  const halfW = rock.width / 2 + 12;
  const halfH = (rp.dogH + rp.rockH) / 2 + 4;
  return Math.abs(cxPct - rp.cx) <= halfW && Math.abs(cyPct - rp.cy) <= halfH;
}
function setDogRest(rock) {
  const rp = restPosition(rock, dogWPct());
  setDog(rp.left, rp.bottom);
  return rp;
}
function positionHintArrow(el) {
  const s = stageRect(), r = el.getBoundingClientRect();
  hintArrow.style.left = ((r.left - s.left + r.width / 2) / s.width * 100) + '%';
  hintArrow.style.top = Math.max(2, ((r.top - s.top) / s.height * 100) - 9) + '%';
}

/* ================= stars & celebration ================= */
function awardStar(i) {
  const slot = starsEl.children[i];
  if (slot) { slot.classList.add('earned'); slot.textContent = '★'; } // filled gold, not outline
  stars = i + 1;
}
/* small star burst (word highlights + praise) */
function burstStars() {
  const s = stageRect(), c = dogEl.getBoundingClientRect();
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
  const s = stageRect(), c = dogEl.getBoundingClientRect();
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
    positionHintArrow(dogEl); hintArrow.classList.add('show');
    setTimeout(() => hintArrow.classList.remove('show'), 3000);
    playLine('where').then(() => { if (phase === 'find') startIdle(); });
  } else if (phase === 'drag') {
    positionHintArrow(rockEl); hintArrow.classList.add('show');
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
  lineZh.textContent = '再试一次 · 小狗在石头上面哦';
  setTimeout(() => {
    if (phase === 'find') {
      renderWords(LINES.where);
      lineEn.querySelectorAll('.w').forEach(s => s.classList.add('on'));
      lineZh.textContent = ZH.where;
    }
  }, 1400);
  startIdle();
}
/* the dog AND the rock both count as finding the dog — the dog sits
   right on top of the rock, so a fat finger landing on either is a hit */
dogEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); });
rockEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); });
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
  lineEn.innerHTML = 'Put the dog <span class="w kw on">on</span> the rock!';
  lineZh.textContent = '把小狗放到石头上面';
}
function waitForDrag() {
  return new Promise(res => { dragResolve = res; });
}
let dragOffset = { x: 0, y: 0 };
dogEl.addEventListener('pointerdown', e => {
  if (phase !== 'drag' || dragging) return;
  e.stopPropagation(); e.preventDefault();
  dragging = true;
  // the glow animation owns the transform (scale pulse) — drop it while
  // the dog is held so it cannot fight .dragging's scale/rotate
  dogEl.classList.remove('glow');
  const s = stageRect(), c = dogEl.getBoundingClientRect();
  dragOffset.x = e.clientX - c.left;
  dragOffset.y = e.clientY - c.top;
  dogEl.style.left = (c.left - s.left) + 'px';
  dogEl.style.top = (c.top - s.top) + 'px';
  dogEl.style.bottom = 'auto';
  dogEl.classList.add('dragging');
  dogEl.setPointerCapture(e.pointerId);
  startIdle();
});
dogEl.addEventListener('pointermove', e => {
  if (!dragging) return;
  const s = stageRect();
  let x = e.clientX - s.left - dragOffset.x;
  let y = e.clientY - s.top - dragOffset.y;
  x = Math.max(0, Math.min(x, s.width - dogEl.offsetWidth));
  y = Math.max(0, Math.min(y, s.height - dogEl.offsetHeight));
  dogEl.style.left = x + 'px';
  dogEl.style.top = y + 'px';
});
dogEl.addEventListener('pointerup', e => {
  if (!dragging) return;
  dragging = false;
  dogEl.classList.remove('dragging');
  const s = stageRect(), c = dogEl.getBoundingClientRect();
  const cxPct = (c.left + c.width / 2) / s.width * 100;
  const cyPct = 100 - (c.top + c.height / 2) / s.height * 100; // centre y, % from bottom
  const inside = dropHit(ROUNDS[round].rock, dogWPct(), cxPct, cyPct);
  if (inside && phase === 'drag' && dragResolve) {
    const res = dragResolve; dragResolve = null;
    stopIdle(); hintArrow.classList.remove('show');
    dogEl.classList.remove('glow');
    setDogRest(ROUNDS[round].rock); // snap onto the rock: dog sits on top
    res();
  } else {
    // gentle slide back — no failure sound, just try again
    const st = ROUNDS[round].dogStart;
    setDog(st.left, st.bottom);
    if (phase === 'drag') {
      dogEl.classList.add('glow'); // glow again for the retry
      playSoon('tryagain');
      lineZh.textContent = '再试一次 · 放到石头上面去';
      setTimeout(() => { if (phase === 'drag') showDragInstruction(); }, 1400);
    }
    startIdle();
  }
});

/* ================= found / celebrate ================= */
// The discovery moment, for EVERY round (find and drag alike): the dog
// STAYS sitting on the rock, fully visible, through the whole discovery
// sentence + the word — the picture must match the words ("The dog is on
// the rock!" while the dog IS on the rock). At praise it does a happy
// bounce, still on the rock. The star lands synchronously at the
// discovery moment, with the ding and the burst — not seconds later at
// praise.
async function onFound(myRun) {
  const alive = () => myRun === activeRun;
  phase = 'found';
  rockEl.classList.remove('glow');
  dogEl.classList.remove('glow');
  ding();
  celebrateBurst();
  showDiscoverBanner();
  awardStar(round); // star + ding + burst, all at the discovery instant
  await playLine('disc'); if (!alive()) return;
  await playLine('word'); if (!alive()) return;
  // praise starts: the dog happy-bounces, still sitting on the rock
  dogEl.classList.add('happy');
  burstStars();
  await playLine('praise'); if (!alive()) return;
  dogEl.classList.remove('happy');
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
  setRock(cfg.rock);
  setDog(cfg.dogStart.left, cfg.dogStart.bottom);
  dogEl.classList.remove('happy');
  rockEl.classList.remove('glow');
  dogEl.classList.remove('glow');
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
      // the dog climbs up onto the rock (1s slide), fully visible
      setDogRest(cfg.rock);
      await sleep(1100); if (!alive()) return;
      await playLine('action'); if (!alive()) return;
      princessEl.classList.add('counting');
      await playLine('count'); if (!alive()) return;
      await playLine('where'); if (!alive()) return;
      princessEl.classList.remove('counting');
      phase = 'find';
      dogEl.classList.add('glow'); // the one glowing target: the visible dog
      startIdle();
      await waitForFind(); if (!alive()) return;
      await onFound(myRun); if (!alive()) return;
    } else {
      // drag round: the direct teaching moment for "on"
      // The dog glows from the START of the round (before the instruction
      // audio), so it is visibly the target the whole time — the glow used
      // to be added only after ~2.7s of audio in behind, and an early
      // screenshot showed no glow at all.
      dogEl.classList.add('glow');
      await playLine('helpme'); if (!alive()) return;
      await playLine('word'); if (!alive()) return;
      showDragInstruction();
      positionHintArrow(rockEl); hintArrow.classList.add('show');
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
  dogEl.classList.remove('happy', 'dragging', 'glow');
  rockEl.classList.remove('glow');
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
