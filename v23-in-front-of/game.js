'use strict';
/* v23 in-front-of prototype — knock-knock, 4 rounds (3 find + 1 drag).
   Rules (v22): no word-selection screen, no quiz, no failure, one glowing
   target at a time, princess demonstrates first, 5s idle -> gentle prompt,
   big targets, instant feedback, no countdown. Audio: pre-recorded MP3 only.
   NO HIDING in this word: the dog stands IN FRONT OF the house (the house
   already in scene.jpg, right side), fully visible the whole time. There is
   no peek symbol and no clip-path here — the animal must always be visible. */

const $ = s => document.querySelector(s);
const stage = $('#stage'), dogEl = $('#dog'),
      princessEl = $('#princess'), hintArrow = $('#hintArrow'),
      lineEn = $('#line-en'), lineZh = $('#line-zh'),
      burstBox = $('#burst'), starsEl = $('#stars'),
      houseZoneEl = $('#houseZone'),
      bannerEl = $('#discoverBanner');

/* --- dialogue lines: file, duration (ffprobe-verified), words, keyword effects ---
   All word-specific lines transcribed with Groq Whisper to check the words:
   greet "Hi, little dog." / invite "Knock, knock. Who is there?" /
   action "Woof! It's me! I'm in front of the house!" /
   where "Where is the dog?" / disc "There you are. The dog is in front of
   the house." / word "in front of" /
   sent "The horse is in front of the house." — NOTE: the sent file really
   says HORSE (a recycled v21 line). It is used only as the drag-round
   reinforcement and is flagged in the README as needing a re-record.
   hide-dog.mp3 ("Woof! I hide, you find me.") is NOT used: its "hide"
   line contradicts this word's always-visible rule. */
const LINES = {
  intro:   { file: 'audio/intro.mp3',   dur: 3.38, words: ['Hi!', "I'm", 'Rainbow', 'Princess!', "Let's", 'play!'] },
  greet:   { file: 'audio/greet-dog.mp3', dur: 1.63, words: ['Hi,', 'little', 'dog!'] },
  invite:  { file: 'audio/invite-front.mp3', dur: 3.34, words: ['Knock,', 'knock!', 'Who', 'is', 'there?'] },
  action:  { file: 'audio/frontme-dog-house.mp3', dur: 4.08,
             words: ['Woof!', "It's", 'me!', 'I', 'am', 'in', 'front', 'of', 'the', 'house!'],
             kw: { house: 'house' } },
  count:   { file: 'audio/count.mp3',   dur: 2.95, words: ['One,', 'two,', 'three!'] },
  where:   { file: 'audio/where-dog.mp3', dur: 1.90, words: ['Where', 'is', 'the', 'dog?'] },
  disc:    { file: 'audio/disc-dog-front-house.mp3', dur: 3.91,
             words: ['There', 'you', 'are!', 'The', 'dog', 'is', 'in', 'front', 'of', 'the', 'house!'],
             kw: { dog: 'dog', front: 'word', house: 'house' } },
  word:    { file: 'audio/word-front.mp3', dur: 1.32, words: ['In', 'front', 'of!'] },
  sent:    { file: 'audio/sent-front-house.mp3', dur: 3.44,
             words: ['The', 'dog', 'is', 'in', 'front', 'of', 'the', 'house!'] },
  praise:  { file: 'audio/praise.mp3', dur: 1.37, words: ['Great', 'job!'] },
  tryagain:{ file: 'audio/tryagain.mp3', dur: 1.15, words: ['Try', 'again!'] },
  finish:  { file: 'audio/finish.mp3', dur: 2.47, words: ['Great', 'job.', 'You', 'did', 'it!'] },
  helpme:  { file: 'audio/helpme.mp3', dur: 1.37, words: ['Can', 'you', 'help', 'me?'] },
};
const ZH = {
  intro: '彩虹公主来啦！', greet: '公主跟小狗打招呼', invite: '敲敲门！谁呀？',
  action: '小狗站在房子前面！', count: '公主数数：1、2、3', where: '小狗在哪儿？',
  disc: '找到啦！小狗在房子前面！', word: 'in front of：前面',
  sent: '小狗在房子前面！', praise: '真棒！',
  tryagain: '再试一次', finish: '都找到啦！', helpme: '帮帮公主',
};

/* --- the house in scene.jpg (right side), stage % ---
   Same box as behind's #zone-house. The dog stands in front of it. */
const HOUSE_ZONE = { left: 76, top: 38, width: 18, height: 26 };
/* --- drag drop zone: the house zone widened by 12% and extended DOWN to
   the ground. Why the extension: a ground-standing dog's centre sits at
   ~75% of stage height (bottom 10% + half its height), which can never
   land inside the literal house box (y 38-64%) — the "in front of the
   house" area the dog stands on is the house's column down to the ground.
   A drop anywhere in this column, in front of the house, counts. --- */
const DROP_ZONE = { left: 74, top: 35, width: 22, height: 55 };

/* --- rounds: the dog's start spot (%, stage coords) before it walks to
   the house. Start spots vary — far left / centre / left / centre-left —
   so each round begins somewhere different; the rest spot is always in
   front of the house (see restPosition). --- */
const ROUNDS = [
  { type: 'find', dogStart: { left: 10, bottom: 10 } },
  { type: 'find', dogStart: { left: 45, bottom: 10 } },
  { type: 'find', dogStart: { left: 18, bottom: 10 } },
  { type: 'drag', dogStart: { left: 35, bottom: 10 } },
];
/* rest spots along the house front, as the dog div's LEFT edge (% stage
   width). Desired spots 77 / 81 / 83 / 79: each overlaps the house zone
   (x 76-94%) and the dog's centre lands inside it. The 88% in the brief
   would push a 17%-wide dog off the right edge (88+17=105), so the spots
   are clamped to 100-cw inside restPosition — the dog is always fully
   on stage. */
const REST_LEFT = [77, 81, 83, 79];
const REST_BOTTOM = 10;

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
  if (what === 'house') {
    houseZoneEl.classList.add('glow');
    setTimeout(() => houseZoneEl.classList.remove('glow'), 700);
  }
  if (what === 'dog') { burstStars(); }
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
function setDog(left, bottom) {
  dogEl.style.left = left + '%';
  dogEl.style.bottom = bottom + '%';
  dogEl.style.top = 'auto';
}
/* dog width in % of stage width, measured live so the portrait override
   (21% vs 17%) is honoured by the rest/drop maths too */
function dogWPct() { return dogEl.offsetWidth / stageRect().width * 100; }
/* Pure geometry for the dog's rest spot (testable, no DOM): given a round
   and the dog's width (% of stage width), return where the dog stands IN
   FRONT OF the house. The dog's bottom edge is at ground level
   (bottom 10%, like behind's cat); its left edge varies along the house
   front (77 / 81 / 83 / 79), clamped so the whole dog stays on stage.
   With a 17% dog the head reaches y ~60% of the stage, overlapping the
   house zone (y 38-64%) — the dog visibly stands in front of the house,
   never hidden. */
function restPosition(r, cw) {
  const w = cw == null ? 17 : cw;
  return { left: Math.min(REST_LEFT[r], 100 - w), bottom: REST_BOTTOM };
}
function stageRect() { return stage.getBoundingClientRect(); }
function positionHintArrow(target) {
  const s = stageRect();
  const r = target === 'house' ? houseZoneEl.getBoundingClientRect()
                               : dogEl.getBoundingClientRect();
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
    positionHintArrow('dog'); hintArrow.classList.add('show');
    setTimeout(() => hintArrow.classList.remove('show'), 3000);
    playLine('where').then(() => { if (phase === 'find') startIdle(); });
  } else if (phase === 'drag') {
    positionHintArrow('house'); hintArrow.classList.add('show');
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
  lineZh.textContent = '再试一次 · 小狗在房子前面哦';
  setTimeout(() => {
    if (phase === 'find') {
      renderWords(LINES.where);
      lineEn.querySelectorAll('.w').forEach(s => s.classList.add('on'));
      lineZh.textContent = ZH.where;
    }
  }, 1400);
  startIdle();
}
// tapping the dog OR the house counts as finding the dog in front of it
dogEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); });
houseZoneEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); });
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
  lineEn.innerHTML = 'Put the dog <span class="w kw on">in front of</span> the house!';
  lineZh.textContent = '把小狗拖到房子前面';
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
  const cx = (c.left + c.width / 2 - s.left) / s.width * 100;
  const cy = (c.top + c.height / 2 - s.top) / s.height * 100;
  const inside = cx > DROP_ZONE.left && cx < DROP_ZONE.left + DROP_ZONE.width &&
                 cy > DROP_ZONE.top && cy < DROP_ZONE.top + DROP_ZONE.height;
  if (inside && phase === 'drag' && dragResolve) {
    const res = dragResolve; dragResolve = null;
    stopIdle(); hintArrow.classList.remove('show');
    dogEl.classList.remove('glow');
    // snap to the rest spot in front of the house, then discovery
    const rest = restPosition(round, dogWPct());
    setDog(rest.left, rest.bottom);
    res();
  } else {
    // gentle slide back — no failure sound, just try again
    const st = ROUNDS[round].dogStart;
    setDog(st.left, st.bottom);
    if (phase === 'drag') {
      dogEl.classList.add('glow'); // glow again for the retry
      playSoon('tryagain');
      lineZh.textContent = '再试一次 · 拖到房子前面去';
      setTimeout(() => { if (phase === 'drag') showDragInstruction(); }, 1400);
    }
    startIdle();
  }
});

/* ================= found / celebrate ================= */
// The discovery moment, for EVERY round (find and drag alike): the dog
// STAYS in front of the house, fully visible, through the whole discovery
// sentence + the word — the picture must match the words ("The dog is in
// front of the house!" while the dog IS in front of the house). At praise
// it does a happy bounce where it stands. The star lands synchronously at
// the discovery moment, with the ding and the burst — not later at praise.
async function onFound(myRun) {
  const alive = () => myRun === activeRun;
  phase = 'found';
  dogEl.classList.remove('glow');
  ding();
  celebrateBurst();
  showDiscoverBanner();
  awardStar(round); // star + ding + burst, all at the discovery instant
  await playLine('disc'); if (!alive()) return;
  await playLine('word'); if (!alive()) return;
  // praise starts: the dog happy-bounces in front of the house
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
  setDog(cfg.dogStart.left, cfg.dogStart.bottom);
  dogEl.classList.remove('happy');
  dogEl.classList.remove('glow');
  houseZoneEl.classList.remove('glow');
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
      // the dog walks to stand in front of the house while it says so
      const rest = restPosition(round, dogWPct());
      const p = playLine('action');
      setDog(rest.left, rest.bottom);
      await p; if (!alive()) return;
      await sleep(400); if (!alive()) return;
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
      // drag round: the direct teaching moment for "in front of"
      // The dog glows from the START of the round (before the instruction
      // audio), so it is visibly the target the whole time — the glow used
      // to be added only after ~2.7s of audio in behind, and an early
      // screenshot showed no glow at all.
      // No dedicated drag-instruction MP3 exists, so the instruction is
      // helpme + word-front, with the glowing dog + arrow + subtitle
      // carrying it. The full-sentence file sent-front-house.mp3 is NOT
      // played: the recording actually says "The horse is in front of the
      // house!" (recycled v21 line, wrong animal for a dog). File kept in
      // audio/ for a future re-record ("The dog is in front of the house!").
      dogEl.classList.add('glow');
      await playLine('helpme'); if (!alive()) return;
      await playLine('word'); if (!alive()) return;
      showDragInstruction();
      positionHintArrow('house'); hintArrow.classList.add('show');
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
  houseZoneEl.classList.remove('glow');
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
