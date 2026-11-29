'use strict';
/* v23 behind prototype — hide-and-seek, 4 rounds (3 find + 1 drag).
   Rules (v22): no word-selection screen, no quiz, no failure, one glowing
   target at a time, princess demonstrates first, 5s idle -> gentle prompt,
   big targets, instant feedback, no countdown. Audio: pre-recorded MP3 only. */

const $ = s => document.querySelector(s);
const stage = $('#stage'), treeEl = $('#tree'), catEl = $('#cat'),
      princessEl = $('#princess'), hintArrow = $('#hintArrow'),
      lineEn = $('#line-en'), lineZh = $('#line-zh'),
      burstBox = $('#burst'), starsEl = $('#stars'),
      peekEarsEl = $('#peekEars'), peekTailEl = $('#peekTail'),
      bannerEl = $('#discoverBanner');

/* --- dialogue lines: file, duration (from manifest), words, keyword effects --- */
const LINES = {
  intro:   { file: 'audio/intro.mp3',   dur: 3.38, words: ['Hi!', "I'm", 'Rainbow', 'Princess!', "Let's", 'play!'] },
  greet:   { file: 'audio/greet-cat.mp3', dur: 1.46, words: ['Hi,', 'little', 'cat!'] },
  invite:  { file: 'audio/invite-behind.mp3', dur: 1.85, words: ["Let's", 'play', 'hide-and-seek!'] },
  hide:    { file: 'audio/hide-cat.mp3', dur: 3.82, words: ['Meow!', 'I', 'hide,', 'you', 'find', 'me!'] },
  count:   { file: 'audio/count.mp3',   dur: 2.95, words: ['One,', 'two,', 'three!'] },
  where:   { file: 'audio/where-cat.mp3', dur: 1.63, words: ['Where', 'is', 'the', 'cat?'] },
  disc:    { file: 'audio/disc-cat-behind-tree.mp3', dur: 3.29,
             words: ['There', 'you', 'are!', 'The', 'cat', 'is', 'behind', 'the', 'tree!'],
             kw: { cat: 'cat', behind: 'word', tree: 'tree' } },
  word:    { file: 'audio/word-behind.mp3', dur: 1.03, words: ['Behind!'] },
  praise:  { file: 'audio/praise.mp3', dur: 1.37, words: ['Great', 'job!'] },
  tryagain:{ file: 'audio/tryagain.mp3', dur: 1.15, words: ['Try', 'again!'] },
  finish:  { file: 'audio/finish.mp3', dur: 2.47, words: ['Great', 'job.', 'You', 'did', 'it!'] },
  helpme:  { file: 'audio/helpme.mp3', dur: 1.37, words: ['Can', 'you', 'help', 'me?'] },
};
const ZH = {
  intro: '彩虹公主来啦！', greet: '公主跟小猫打招呼', invite: '玩捉迷藏！',
  hide: '小猫藏起来啦！', count: '公主数数：1、2、3', where: '小猫在哪儿？',
  disc: '找到啦！小猫在树后面！', word: 'behind：后面', praise: '真棒！',
  tryagain: '再试一次', finish: '都找到啦！', helpme: '帮帮公主',
};

/* --- rounds: tree spot + cat start spot (%, stage coords).
   Tree spots are clearly different places — pond side / flower side /
   house side / open middle — a real (gentle) difficulty gradient. --- */
const ROUNDS = [
  { type: 'find', tree: { left: 20, bottom: 10, width: 22 }, catStart: { left: 62, bottom: 10 } },
  { type: 'find', tree: { left: 46, bottom: 6,  width: 26 }, catStart: { left: 18, bottom: 10 } },
  { type: 'find', tree: { left: 62, bottom: 8,  width: 22 }, catStart: { left: 30, bottom: 10 } },
  { type: 'drag', tree: { left: 34, bottom: 10, width: 22 }, catStart: { left: 68, bottom: 10 } },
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
  if (what === 'tree') { treeEl.classList.add('glow'); setTimeout(() => treeEl.classList.remove('glow'), 700); }
  if (what === 'cat')  { burstStars(); }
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
function setTree(t) {
  treeEl.style.left = t.left + '%';
  treeEl.style.bottom = t.bottom + '%';
  treeEl.style.width = t.width + '%';
}
function setCat(left, bottom) {
  catEl.style.left = left + '%';
  catEl.style.bottom = bottom + '%';
  catEl.style.top = 'auto';
}
/* cat width in % of stage width, measured live so the portrait override
   (21% vs 16%) is honoured by the hide/found maths too */
function catWPct() { return catEl.offsetWidth / stageRect().width * 100; }
function hideCenterPos(tree) {
  // centre of the cat on the centre of the tree: the canopy + trunk
  // occlude the body while it slides in; the peek bits take over next
  const cw = catWPct();
  return { left: Math.round((tree.left + tree.width / 2 - cw / 2) * 10) / 10, bottom: tree.bottom + 1 };
}
function foundPos(tree) {
  // jump out in front of the tree, on the side away from the princess
  const cw = catWPct();
  const left = tree.left < 40 ? tree.left + tree.width + 2 : tree.left - cw - 3;
  return { left: Math.round(left * 10) / 10, bottom: tree.bottom + 1 };
}
/* The hidden cat: the full cat fades out and only two clipped bits remain —
   ears straddling the tree's left edge, tail-tip straddling the right edge.
   The tree (z 6) sits above the bits (z 5), so the canopy occludes
   everything except the parts poking out past its edges. */
function showPeek(tree) {
  const cw = catWPct();
  peekEarsEl.style.left = (tree.left + tree.width * 0.02 - cw * 0.5) + '%';
  peekEarsEl.style.bottom = (tree.bottom + 1) + '%';
  peekTailEl.style.left = (tree.left + tree.width * 0.98 - cw * 0.88) + '%';
  peekTailEl.style.bottom = (tree.bottom + 1) + '%';
  peekEarsEl.classList.add('show');
  peekTailEl.classList.add('show');
  catEl.classList.add('gone');
}
function hidePeek() {
  peekEarsEl.classList.remove('show');
  peekTailEl.classList.remove('show');
  catEl.classList.remove('gone');
}
function stageRect() { return stage.getBoundingClientRect(); }
function positionHintArrow() {
  const s = stageRect(), t = treeEl.getBoundingClientRect();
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
  const s = stageRect(), c = catEl.getBoundingClientRect();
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
  const s = stageRect(), c = catEl.getBoundingClientRect();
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
  lineZh.textContent = '再试一次 · 小猫在树后面哦';
  setTimeout(() => {
    if (phase === 'find') {
      renderWords(LINES.where);
      lineEn.querySelectorAll('.w').forEach(s => s.classList.add('on'));
      lineZh.textContent = ZH.where;
    }
  }, 1400);
  startIdle();
}
treeEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); });
catEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); });
// tapping the peeking ears / tail-tip counts as finding the cat too
[peekEarsEl, peekTailEl].forEach(el =>
  el.addEventListener('pointerdown', e => { e.stopPropagation(); if (phase === 'find') onFoundTap(); })
);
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
  lineEn.innerHTML = 'Put the cat <span class="w kw on">behind</span> the tree!';
  lineZh.textContent = '把小猫拖到树后面';
}
function waitForDrag() {
  return new Promise(res => { dragResolve = res; });
}
let dragOffset = { x: 0, y: 0 };
catEl.addEventListener('pointerdown', e => {
  if (phase !== 'drag' || dragging) return;
  e.stopPropagation(); e.preventDefault();
  dragging = true;
  const s = stageRect(), c = catEl.getBoundingClientRect();
  dragOffset.x = e.clientX - c.left;
  dragOffset.y = e.clientY - c.top;
  catEl.style.left = (c.left - s.left) + 'px';
  catEl.style.top = (c.top - s.top) + 'px';
  catEl.style.bottom = 'auto';
  catEl.classList.add('dragging');
  catEl.setPointerCapture(e.pointerId);
  startIdle();
});
catEl.addEventListener('pointermove', e => {
  if (!dragging) return;
  const s = stageRect();
  let x = e.clientX - s.left - dragOffset.x;
  let y = e.clientY - s.top - dragOffset.y;
  x = Math.max(0, Math.min(x, s.width - catEl.offsetWidth));
  y = Math.max(0, Math.min(y, s.height - catEl.offsetHeight));
  catEl.style.left = x + 'px';
  catEl.style.top = y + 'px';
});
catEl.addEventListener('pointerup', e => {
  if (!dragging) return;
  dragging = false;
  catEl.classList.remove('dragging');
  const s = stageRect(), c = catEl.getBoundingClientRect(), t = treeEl.getBoundingClientRect();
  const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
  const inside = cx > t.left - t.width * 0.12 && cx < t.right + t.width * 0.12 &&
                 cy > t.top - t.height * 0.12 && cy < t.bottom + t.height * 0.12;
  if (inside && phase === 'drag' && dragResolve) {
    const res = dragResolve; dragResolve = null;
    stopIdle(); hintArrow.classList.remove('show');
    catEl.classList.remove('glow');
    showPeek(ROUNDS[round].tree); // snap behind the tree: ears + tail-tip only
    res();
  } else {
    // gentle slide back — no failure sound, just try again
    const st = ROUNDS[round].catStart;
    setCat(st.left, st.bottom);
    if (phase === 'drag') {
      playSoon('tryagain');
      lineZh.textContent = '再试一次 · 拖到树后面去';
      setTimeout(() => { if (phase === 'drag') showDragInstruction(); }, 1400);
    }
    startIdle();
  }
});

/* ================= found / celebrate ================= */
async function onFound(myRun, opts = {}) {
  const alive = () => myRun === activeRun;
  phase = 'found';
  treeEl.classList.remove('glow');
  catEl.classList.remove('glow');
  if (!opts.stayHidden) {
    // find rounds: the cat hops out in front of the tree, "there you are!"
    const fp = foundPos(ROUNDS[round].tree);
    setCat(fp.left, fp.bottom);
    hidePeek();
    catEl.classList.add('happy');
  }
  // the discovery moment: ding + stars + confetti + the sentence banner,
  // all at once — the instant reward the child test demands
  ding();
  celebrateBurst();
  showDiscoverBanner();
  await playLine('disc'); if (!alive()) return;
  await playLine('word'); if (!alive()) return;
  if (opts.stayHidden) {
    // drag round: the cat stayed behind the tree while the discovery
    // sentence played (picture matches the words); it hops out for praise
    const fp = foundPos(ROUNDS[round].tree);
    setCat(fp.left, fp.bottom);
    hidePeek();
    catEl.classList.add('happy');
    burstStars();
  }
  awardStar(round); // star lands the instant praise starts
  await playLine('praise'); if (!alive()) return;
  catEl.classList.remove('happy');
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
  setTree(cfg.tree);
  setCat(cfg.catStart.left, cfg.catStart.bottom);
  hidePeek();
  catEl.classList.remove('happy');
  treeEl.classList.remove('glow');
  catEl.classList.remove('glow');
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
      // cat runs behind the tree, then only ears + tail-tip peek out
      const hp = hideCenterPos(cfg.tree);
      setCat(hp.left, hp.bottom);
      await sleep(900); if (!alive()) return;
      showPeek(cfg.tree);
      await sleep(400); if (!alive()) return;
      princessEl.classList.add('counting');
      await playLine('count'); if (!alive()) return;
      await playLine('where'); if (!alive()) return;
      princessEl.classList.remove('counting');
      phase = 'find';
      treeEl.classList.add('glow'); // the one glowing target: the hiding spot
      startIdle();
      await waitForFind(); if (!alive()) return;
      await onFound(myRun); if (!alive()) return;
    } else {
      // drag round: the direct teaching moment for "behind"
      await playLine('helpme'); if (!alive()) return;
      await playLine('word'); if (!alive()) return;
      showDragInstruction();
      positionHintArrow(); hintArrow.classList.add('show');
      phase = 'drag';
      catEl.classList.add('glow'); // the one glowing target: the cat to drag
      startIdle();
      await waitForDrag(); if (!alive()) return;
      hintArrow.classList.remove('show');
      await onFound(myRun, { stayHidden: true }); if (!alive()) return;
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
  catEl.classList.remove('happy', 'dragging', 'glow');
  treeEl.classList.remove('glow');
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
