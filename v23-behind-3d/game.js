'use strict';
/* v23 behind-3d prototype — the same hide-and-seek game as ../behind/,
   rebuilt as a Three.js diorama: the hand-drawn art becomes textured
   planes at different depths, snow falls, and the camera drifts gently
   with the pointer (parallax). The UI (subtitle, stars, banner, overlays,
   parent panel) stays DOM, exactly like the 2D game, so the teaching flow
   is unchanged.
   NO object ever scales while glowing — the tree/cat glow is a halo
   sprite behind the object whose opacity pulses. That was the bug the
   user reported in the 2D game ("the tree moves"), fixed in commit
   d0f4d39, and it is not reintroduced here. */

import * as THREE from 'three';

const $ = s => document.querySelector(s);
const stage = $('#stage'), glBox = $('#gl'),
      hintArrow = $('#hintArrow'),
      lineEn = $('#line-en'), lineZh = $('#line-zh'),
      burstBox = $('#burst'), starsEl = $('#stars'),
      bannerEl = $('#discoverBanner');

/* --- dialogue lines: same files, durations and words as the 2D game --- */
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

/* --- rounds: same tree spot + cat start spot as the 2D game (%, stage coords) --- */
const ROUNDS = [
  { type: 'find', tree: { left: 20, bottom: 10, width: 22 }, catStart: { left: 62, bottom: 10 } },
  { type: 'find', tree: { left: 46, bottom: 9,  width: 26 }, catStart: { left: 18, bottom: 10 } },
  { type: 'find', tree: { left: 70, bottom: 12, width: 20 }, catStart: { left: 30, bottom: 10 } },
  { type: 'drag', tree: { left: 34, bottom: 10, width: 22 }, catStart: { left: 68, bottom: 10 } },
];

/* ================= world mapping =================
   The stage is 16:9. The world is 16 wide x 9 tall, so stage % maps
   1:1 to world units at z=0 with a level camera: x = left% * 0.16,
   y = bottom% * 0.09. Depth layers (camera looks down -z):
     backdrop -2.5 | snow bank -0.5 | cat 0 | peek bits 0.3 | tree 0.6
     | princess 1.2 | snowflakes -1..3.5 (drawn last, in front). */
const WORLD_W = 16, WORLD_H = 9;
const CAT_W = 2.56;                    // cat is 16% of stage width, square
const PRINCESS_W = 2.4, PRINCESS_H = PRINCESS_W * 1.3; // 15% wide, 200x260
const TREE_Z = 0.6, CAT_Z = 0, CAT_Z_DRAG = 0.9, PEEK_Z = 0.3, PRINCESS_Z = 1.2;
const PRINCESS_X = (4 + 15 / 2) * 0.16, PRINCESS_Y = 3 * 0.09; // left 4%, bottom 3%
const px = pct => pct * WORLD_W / 100;
const py = pct => pct * WORLD_H / 100;
/* camera: fov 38, level, distance chosen so the visible height at z=0 is
   exactly 9 world units (the stage height). */
const CAM_DIST = WORLD_H / (2 * Math.tan(THREE.MathUtils.degToRad(19)));
const CAM_HOME = new THREE.Vector3(WORLD_W / 2, WORLD_H / 2, CAM_DIST);

/* parallax: the camera drifts with the pointer / device tilt. Amplitude
   ±6.0 x / ±1.2 y — measured in the browser, ±1.2 moved the tree only
   9.4px (0.49% of a 1920px screen), far too subtle; ±6.0 gives roughly
   5x that (~45px, ~2.4%), clearly visible but still gentle (lerped, no
   motion sickness). The backdrop is oversized (30 x 16) so its edges
   never show at full amplitude. */
const PARALLAX_X = 6.0, PARALLAX_Y = 1.2;
const BACKDROP_W = 30, BACKDROP_H = 16;

/* trunk measurements from tree.png alpha — same numbers as the 2D game
   (see behind/game.js): clean trunk band rows 480-530, L 284 R 382 of
   640; peek bits sit centred on row 505, with a 52/640 gap from the trunk. */
const TRUNK_L_REF = 284 / 640, TRUNK_R_REF = 382 / 640;
const EAR_GAP = 52 / 640, TAIL_GAP = 52 / 640;

let voiceOn = true;
let phase = 'start';
let round = 0;
let stars = 0;
let audioCtx = null;
let currentAudio = null;
let activeRun = 0;
let highlightTimers = [];
let idleTimer = null;
let findResolve = null;
let dragResolve = null;
let dragging = false;

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ================= audio manager: one voice at a time, MP3 only (as 2D) ================= */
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
  // 'tree': brief gold flash on the tree glow (700ms, like the 2D .glow flash)
  if (what === 'tree') {
    treeGlow.visible = true; glowBoost = 1;
    setTimeout(() => { if (phase !== 'find') treeGlow.visible = false; }, 700);
  }
  if (what === 'cat') burstStars();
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

/* ================= tiny tween system (drives the render loop) =================
   Tweens write into plain {x, y} state objects; the loop copies state to
   mesh positions every frame. Cancelling resolves the promise so a
   restart can never hang an abandoned runGame() await. */
const anims = new Set();
function tweenVec2(state, toX, toY, dur = 0.9) {
  return new Promise(resolve => {
    const fromX = state.x, fromY = state.y, start = performance.now();
    const rec = {
      update(now) {
        const k = Math.min(1, (now - start) / (dur * 1000));
        const e = 1 - Math.pow(1 - k, 3); // easeOutCubic
        state.x = fromX + (toX - fromX) * e;
        state.y = fromY + (toY - fromY) * e;
        if (k >= 1) { anims.delete(rec); resolve(); }
      },
      cancel() { anims.delete(rec); resolve(); },
    };
    anims.add(rec);
  });
}
function cancelAnims() { [...anims].forEach(a => a.cancel && a.cancel()); }

/* ================= three.js setup ================= */
let renderer, scene, camera;
let treeMesh, catMesh, peekEarsMesh, peekTailMesh, princessMesh;
let treeGlow, catGlow, coverEyesGroup;
let snowPoints, snowPos, snowBaseX, snowSpeed, snowPhase, snowFreq, snowAmp;
const FLAKE_COUNT = 2200;
let glowBoost = 0;          // extra glow flash from kwEffect('tree'), decays in loop
let wobbleStart = 0;        // tree wobble timer (set on found)
let hopStart = 0;           // princess hop timer
let catHappy = false;
let catFront = false;       // cat hops in front of the tree plane when found
let counting = false;       // princess covers her eyes while counting
const targetParallax = { x: 0, y: 0 };

/* game state — positions are bottom-centre world coords */
const treePos = { x: 0, y: 0, w: 3.52 };
const catPos = { x: 0, y: 0 };
let currentTreeCfg = ROUNDS[0].tree;
let dragGrabDX = 0, dragGrabDY = 0;

/* --- texture helpers --- */
/* Rasterize one of the SVG symbols from this page into a canvas texture.
   Single source of truth: the <symbol> defs in index.html. The SMIL
   animations from the 2D version (tail wag, arm wave) are dropped here —
   the texture is one static frame; the hop/bounce animations in the loop
   replace them. */
function svgTexture(symbolId, w, h) {
  return new Promise((resolve, reject) => {
    const sym = document.getElementById(symbolId);
    if (!sym) return reject(new Error('missing symbol ' + symbolId));
    const vb = sym.getAttribute('viewBox') || `0 0 ${w} ${h}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${w}" height="${h}">${sym.innerHTML}</svg>`;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      resolve(tex);
    };
    img.onerror = () => reject(new Error('could not rasterize ' + symbolId));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
/* soft white circle (snowflake sprite) */
function softCircleTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
/* gold radial glow (halo sprite — bright centre, fading edge; the object
   in front covers the centre, so only the halo shows) */
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,210,90,0.9)');
  g.addColorStop(0.45, 'rgba(255,190,0,0.55)');
  g.addColorStop(1, 'rgba(255,190,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
/* snow bank: white at the bottom, fading to transparent at the top */
function snowBankTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
/* A flat-art plane whose origin is its bottom centre (so rotation pivots
   at the feet and positioning uses bottom-centre coords, like the 2D game). */
function artPlane(tex, w, aspect) {
  const h = w * aspect;
  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(0, h / 2, 0);
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, alphaTest: 0.05,
    side: THREE.DoubleSide, depthWrite: true,
  });
  return new THREE.Mesh(geo, mat);
}
/* resize a bottom-anchored plane's geometry (no scale transform — the
   mesh never scales; only its geometry is rebuilt when the tree changes
   size between rounds). */
function setPlaneSize(mesh, w, h) {
  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(0, h / 2, 0);
  mesh.geometry.dispose();
  mesh.geometry = geo;
}

async function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0xbfe8ff);
  glBox.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 100);
  camera.position.copy(CAM_HOME);
  camera.lookAt(WORLD_W / 2, WORLD_H / 2, 0);

  /* lighting: soft ambient + warm directional. The flat art uses
     MeshBasicMaterial (unlit, exact colours like the 2D game); the lights
     warm the Lambert snow bank. */
  scene.add(new THREE.AmbientLight(0xfff6e0, 0.9));
  const sun = new THREE.DirectionalLight(0xffe8b0, 0.9);
  sun.position.set(6, 10, 8);
  scene.add(sun);

  /* --- backdrop: scene.jpg on an oversized plane (covers camera parallax) --- */
  const bgTex = await new THREE.TextureLoader().loadAsync('images/scene.jpg');
  bgTex.colorSpace = THREE.SRGBColorSpace;
  // cover-crop: plane aspect BACKDROP_W/BACKDROP_H, texture aspect 1920/1280 = 1.5
  bgTex.repeat.set(1, 1.5 / (BACKDROP_W / BACKDROP_H));
  bgTex.offset.set(0, (1 - bgTex.repeat.y) / 2);
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(BACKDROP_W, BACKDROP_H),
    new THREE.MeshBasicMaterial({ map: bgTex })
  );
  backdrop.position.set(WORLD_W / 2, WORLD_H / 2, -2.5);
  backdrop.name = 'backdrop';
  scene.add(backdrop);

  /* --- snow bank: soft white ground at the bottom --- */
  const bank = new THREE.Mesh(
    new THREE.PlaneGeometry(16.8, 1.8),
    new THREE.MeshLambertMaterial({ map: snowBankTexture(), transparent: true, depthWrite: false })
  );
  bank.position.set(WORLD_W / 2, 0.9, -0.5);
  scene.add(bank);

  /* --- characters & tree (textures rasterized from the page's SVG defs) --- */
  const [catTex, earsTex, tailTex, princessTex, treeTex] = await Promise.all([
    svgTexture('catArt', 400, 400),
    svgTexture('peekEarsArt', 400, 140),
    svgTexture('peekTailArt', 240, 240),
    svgTexture('princessArt', 400, 520),
    new THREE.TextureLoader().loadAsync('images/tree.png').then(t => {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
    }),
  ]);

  treeMesh = artPlane(treeTex, treePos.w, 1);
  treeMesh.position.set(treePos.x, treePos.y, TREE_Z);
  treeMesh.name = 'tree';
  scene.add(treeMesh);

  catMesh = artPlane(catTex, CAT_W, 1);
  catMesh.position.set(catPos.x, catPos.y, CAT_Z);
  catMesh.name = 'cat';
  scene.add(catMesh);

  peekEarsMesh = artPlane(earsTex, 0.70 * CAT_W, 0.35);
  peekEarsMesh.position.set(0, 0, PEEK_Z);
  peekEarsMesh.visible = false;
  peekEarsMesh.name = 'peekEars';
  scene.add(peekEarsMesh);

  peekTailMesh = artPlane(tailTex, 0.50 * CAT_W, 1);
  peekTailMesh.position.set(0, 0, PEEK_Z);
  peekTailMesh.visible = false;
  peekTailMesh.name = 'peekTail';
  scene.add(peekTailMesh);

  princessMesh = artPlane(princessTex, PRINCESS_W, 1.3);
  princessMesh.position.set(PRINCESS_X, PRINCESS_Y, PRINCESS_Z);
  princessMesh.name = 'princess';
  scene.add(princessMesh);

  /* princess covers her eyes while counting: two skin-coloured circles
     in front of her face (eye centres: viewBox x 84/116 of 200,
     y 66 of 260 from the top). */
  coverEyesGroup = new THREE.Group();
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd9b3 });
  const eyeGeo = new THREE.CircleGeometry(0.19, 24);
  [-0.192, 0.192].forEach(dx => {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(PRINCESS_X + dx, PRINCESS_Y + 0.746 * PRINCESS_H, PRINCESS_Z + 0.02);
    coverEyesGroup.add(eye);
  });
  coverEyesGroup.visible = false;
  scene.add(coverEyesGroup);

  /* --- glow halos (sprites BEHIND the object; only opacity pulses) --- */
  const glowTex = glowTexture();
  treeGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(treePos.w * 1.5, treePos.w * 1.5),
    new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.7, depthWrite: false })
  );
  treeGlow.position.set(treePos.x, treePos.y + treePos.w / 2, TREE_Z - 0.05);
  treeGlow.visible = false;
  scene.add(treeGlow);

  catGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(CAT_W * 1.5, CAT_W * 1.5),
    new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.7, depthWrite: false })
  );
  catGlow.position.set(catPos.x, catPos.y + CAT_W / 2, CAT_Z - 0.05);
  catGlow.visible = false;
  scene.add(catGlow);

  /* --- decoy tap zones (invisible planes over pond / house / bush) --- */
  const decoyDefs = [
    { zone: 'pond',  cx: 1.92, cy: 4.32, w: 3.2,  h: 1.8 },
    { zone: 'house', cx: 13.6, cy: 4.41, w: 2.88, h: 2.34 },
    { zone: 'bush',  cx: 9.28, cy: 2.79, w: 1.92, h: 1.26 },
  ];
  decoyDefs.forEach(d => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(d.w, d.h),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    m.position.set(d.cx, d.cy, 0.2);
    m.userData.zone = d.zone;
    m.name = 'zone-' + d.zone;
    scene.add(m);
  });

  /* --- snow: a few thousand soft flakes falling + swaying --- */
  const flakeTex = softCircleTexture();
  const geo = new THREE.BufferGeometry();
  const arr = new Float32Array(FLAKE_COUNT * 3);
  snowBaseX = new Float32Array(FLAKE_COUNT);
  snowSpeed = new Float32Array(FLAKE_COUNT);
  snowPhase = new Float32Array(FLAKE_COUNT);
  snowFreq = new Float32Array(FLAKE_COUNT);
  snowAmp = new Float32Array(FLAKE_COUNT);
  for (let i = 0; i < FLAKE_COUNT; i++) {
    snowBaseX[i] = -1 + Math.random() * 18;
    snowSpeed[i] = 0.5 + Math.random() * 0.6;
    snowPhase[i] = Math.random() * Math.PI * 2;
    snowFreq[i] = 0.5 + Math.random() * 0.7;
    snowAmp[i] = 0.1 + Math.random() * 0.15;
    arr[i * 3] = snowBaseX[i];
    arr[i * 3 + 1] = -0.5 + Math.random() * 10.5;
    arr[i * 3 + 2] = -1 + Math.random() * 4.5;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  snowPos = geo.getAttribute('position');
  snowPoints = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.14, map: flakeTex, transparent: true, opacity: 0.95,
    depthWrite: false, sizeAttenuation: true, color: 0xffffff,
  }));
  snowPoints.renderOrder = 10;
  scene.add(snowPoints);

  /* pick targets (raycast) — glow sprites and snow are NOT pickable */
  pickTargets = [treeMesh, catMesh, peekEarsMesh, peekTailMesh, princessMesh, backdrop];
  scene.traverse(o => { if (o.userData.zone) pickTargets.push(o); });

  resize();
  new ResizeObserver(resize).observe(stage);
  renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
  renderer.domElement.addEventListener('pointermove', onCanvasPointerMove);
  renderer.domElement.addEventListener('pointerup', onCanvasPointerUp);
  renderer.domElement.addEventListener('pointercancel', onCanvasPointerUp);
  stage.addEventListener('pointermove', onStagePointerMove);
  window.addEventListener('deviceorientation', onDeviceOrientation);

  /* opening tableau behind the start overlay */
  setupRound(0, true);
  requestAnimationFrame(loop);
}
let pickTargets = [];

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

/* ================= render loop ================= */
let lastNow = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastNow) / 1000);
  lastNow = now;
  const t = now / 1000;
  anims.forEach(a => a.update(now));

  /* snow: fall + sway, wrap to the top */
  for (let i = 0; i < FLAKE_COUNT; i++) {
    let y = snowPos.getY(i) - snowSpeed[i] * dt;
    if (y < -0.5) { y = 10; snowBaseX[i] = -1 + Math.random() * 18; }
    const x = snowBaseX[i] + Math.sin(t * snowFreq[i] + snowPhase[i]) * snowAmp[i];
    snowPos.setXYZ(i, x, y, snowPos.getZ(i));
  }
  snowPos.needsUpdate = true;

  /* camera parallax: gentle lerp toward the pointer / device tilt */
  const tx = WORLD_W / 2 + targetParallax.x, ty = WORLD_H / 2 + targetParallax.y;
  const k = Math.min(1, dt * 3);
  camera.position.x += (tx - camera.position.x) * k;
  camera.position.y += (ty - camera.position.y) * k;
  camera.lookAt(WORLD_W / 2, WORLD_H / 2, 0);

  /* glow pulse: opacity only, never scale */
  glowBoost = Math.max(0, glowBoost - dt * 1.5);
  const pulse = 0.55 + 0.35 * (0.5 + 0.5 * Math.sin(t * Math.PI * 2));
  if (treeGlow.visible) treeGlow.material.opacity = Math.min(1, pulse + glowBoost);
  if (catGlow.visible) catGlow.material.opacity = pulse;

  /* peek bits: gentle opacity pulse only */
  if (peekEarsMesh.visible) {
    const o = 0.9 + 0.1 * Math.sin(t * Math.PI * 2 / 1.2);
    peekEarsMesh.material.opacity = o;
    peekTailMesh.material.opacity = o;
  }

  /* tree wobble on found: tiny rotation ±2°, decaying, back to 0 */
  if (wobbleStart) {
    const wt = (now - wobbleStart) / 1000;
    if (wt >= 0.7) { treeMesh.rotation.z = 0; wobbleStart = 0; }
    else treeMesh.rotation.z = 0.035 * Math.sin(wt * 28) * (1 - wt / 0.7);
  }

  /* princess hop (0.5s sine bump) */
  let hopDy = 0;
  if (hopStart) {
    const hk = (now - hopStart) / 500;
    if (hk >= 1) hopStart = 0;
    else hopDy = Math.sin(hk * Math.PI) * 0.35;
  }

  /* sync meshes from game state */
  treeMesh.position.set(treePos.x, treePos.y, TREE_Z);
  treeGlow.position.set(treePos.x, treePos.y + treePos.w / 2, TREE_Z - 0.05);
  const happyDy = catHappy ? Math.abs(Math.sin(t * 9)) * 0.3 : 0;
  catMesh.position.set(catPos.x, catPos.y + happyDy, (dragging || catFront) ? CAT_Z_DRAG : CAT_Z);
  catMesh.rotation.z = dragging ? -0.07 : 0;
  catGlow.position.set(catPos.x, catPos.y + CAT_W / 2, CAT_Z - 0.05);
  princessMesh.position.set(PRINCESS_X, PRINCESS_Y + hopDy, PRINCESS_Z);
  coverEyesGroup.visible = counting;

  renderer.render(scene, camera);
}

/* ================= positions (world coords, bottom-centre) ================= */
function setTree(t, instant) {
  const w = px(t.width);
  setPlaneSize(treeMesh, w, w);
  setPlaneSize(treeGlow, w * 1.5, w * 1.5);
  treePos.w = w;
  const x = px(t.left + t.width / 2), y = py(t.bottom);
  if (instant) { treePos.x = x; treePos.y = y; }
  else tweenVec2(treePos, x, y, 1.0); // glides, like the 2D CSS transition
}
function setCat(leftPct, bottomPct) {
  catPos.x = px(leftPct + 8); // cat is 16% wide: centre = left + 8
  catPos.y = py(bottomPct);
}
function hideCenterPos() {
  return { x: treePos.x, y: treePos.y + 0.09 };
}
function foundPos() {
  const tree = currentTreeCfg;
  const leftPct = tree.left < 40 ? tree.left + tree.width + 2 : tree.left - 16 - 3;
  return { x: px(leftPct + 8), y: py(tree.bottom + 1) };
}
/* peek geometry in world units — port of the 2D peekGeometry(): the ears
   sit LEFT of the trunk with a gap, the tail RIGHT of it with a gap. */
function peekGeometryWorld() {
  const tw = treePos.w;
  const treeLeftX = treePos.x - tw / 2;
  const trunkL = treeLeftX + TRUNK_L_REF * tw;
  const trunkR = treeLeftX + TRUNK_R_REF * tw;
  const peekY = treePos.y + (135 / 640) * tw; // tree row 505, centre of the clean trunk band
  const earsW = 0.70 * CAT_W, earsH = earsW * 0.35;
  const tailW = 0.50 * CAT_W, tailH = tailW;
  const earsLeft = trunkL - EAR_GAP * tw - earsW;
  const tailLeft = trunkR + TAIL_GAP * tw;
  const tailCy = peekY + 0.18; // lifted 2% of stage height, as in the 2D game
  return {
    ears: { x: earsLeft + earsW / 2, y: peekY - earsH / 2 },
    tail: { x: tailLeft + tailW / 2, y: tailCy - tailH / 2 },
  };
}
function showPeek() {
  const g = peekGeometryWorld();
  peekEarsMesh.position.set(g.ears.x, g.ears.y, PEEK_Z);
  peekTailMesh.position.set(g.tail.x, g.tail.y, PEEK_Z);
  peekEarsMesh.visible = true;
  peekTailMesh.visible = true;
  catMesh.visible = false;
}
function hidePeek() {
  peekEarsMesh.visible = false;
  peekTailMesh.visible = false;
  catMesh.visible = true;
}
/* cat centre in stage % (for the DOM star bursts, same math as the 2D game) */
function catCenterPct() {
  const leftPct = (catPos.x - CAT_W / 2) / WORLD_W * 100;
  const bottomPct = catPos.y / WORLD_H * 100;
  const hPct = 16 * WORLD_W / WORLD_H; // cat height, % of stage height (16% wide, square, 16:9 stage)
  return { cx: leftPct + 8, cy: 100 - (bottomPct + hPct / 2) };
}
function positionHintArrow() {
  const tree = currentTreeCfg;
  hintArrow.style.left = (tree.left + tree.width / 2) + '%';
  hintArrow.style.top = Math.max(2, 100 - (tree.bottom + tree.width * WORLD_W / WORLD_H) - 9) + '%';
}

/* ================= stars & celebration (DOM, as in the 2D game) ================= */
function awardStar(i) {
  const slot = starsEl.children[i];
  if (slot) { slot.classList.add('earned'); slot.textContent = '★'; }
  stars = i + 1;
}
function burstStars() {
  const { cx, cy } = catCenterPct();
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
function celebrateBurst() {
  const { cx, cy } = catCenterPct();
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

/* ================= princess ================= */
function princessHop() {
  hopStart = performance.now();
}

/* ================= picking (raycast) ================= */
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const DRAG_PLANE = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
function setNDC(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointerNDC.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
}
function pick(e) {
  setNDC(e);
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(pickTargets, false);
  return hits.length ? hits[0] : null;
}
function sparkleAt(e) {
  const s = stage.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'burstStar';
  el.textContent = '★';
  el.style.left = ((e.clientX - s.left) / s.width * 100) + '%';
  el.style.top = ((e.clientY - s.top) / s.height * 100) + '%';
  el.style.setProperty('--dx', '0px'); el.style.setProperty('--dy', '-46px');
  burstBox.appendChild(el);
  setTimeout(() => el.remove(), 900);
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
function onWrongTap() {
  if (phase !== 'find') return;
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

/* ================= drag phase ================= */
function showDragInstruction() {
  lineEn.innerHTML = 'Put the cat <span class="w kw on">behind</span> the tree!';
  lineZh.textContent = '把小猫拖到树后面';
}
function waitForDrag() {
  return new Promise(res => { dragResolve = res; });
}
function onCanvasPointerDown(e) {
  if (phase === 'find' || phase === 'drag') startIdle();
  const hit = pick(e);
  if (!hit) return;
  const o = hit.object;
  if (phase === 'find') {
    if (o === treeMesh || o === catMesh || o === peekEarsMesh || o === peekTailMesh) onFoundTap();
    else if (o === princessMesh) princessHop();
    else if (o.userData.zone) onWrongTap();
    else if (o.name === 'backdrop') sparkleAt(e);
  } else if (phase === 'drag') {
    if (o === catMesh) {
      e.preventDefault();
      cancelAnims(); // stop any slide-back tween so it cannot fight the drag
      dragging = true;
      catGlow.visible = false;
      setNDC(e);
      raycaster.setFromCamera(pointerNDC, camera);
      const p = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(DRAG_PLANE, p)) {
        dragGrabDX = p.x - catPos.x;
        dragGrabDY = p.y - (catPos.y + CAT_W / 2);
      } else { dragGrabDX = 0; dragGrabDY = 0; }
      renderer.domElement.setPointerCapture(e.pointerId);
      startIdle();
    }
  }
}
function onCanvasPointerMove(e) {
  if (!dragging) return;
  setNDC(e);
  raycaster.setFromCamera(pointerNDC, camera);
  const p = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(DRAG_PLANE, p)) return;
  const cx = THREE.MathUtils.clamp(p.x - dragGrabDX, CAT_W / 2, WORLD_W - CAT_W / 2);
  const cy = THREE.MathUtils.clamp(p.y - dragGrabDY, CAT_W / 2, WORLD_H - CAT_W / 2);
  catPos.x = cx;
  catPos.y = cy - CAT_W / 2;
}
function onCanvasPointerUp() {
  if (!dragging) return;
  dragging = false;
  const cx = catPos.x, cy = catPos.y + CAT_W / 2;
  const tl = treePos.x - treePos.w / 2, tr = treePos.x + treePos.w / 2;
  const tb = treePos.y, tt = treePos.y + treePos.w;
  const tol = 0.12 * treePos.w; // same ±12% tolerance as the 2D game
  const inside = cx > tl - tol && cx < tr + tol && cy > tb - tol && cy < tt + tol;
  if (inside && phase === 'drag' && dragResolve) {
    const res = dragResolve; dragResolve = null;
    stopIdle(); hintArrow.classList.remove('show');
    catGlow.visible = false;
    const hp = hideCenterPos();
    catPos.x = hp.x; catPos.y = hp.y;
    showPeek(); // snap behind the tree: ears + tail-tip only
    res();
  } else {
    // gentle slide back — no failure sound, just try again
    const st = ROUNDS[round].catStart;
    tweenVec2(catPos, px(st.left + 8), py(st.bottom), 0.4);
    if (phase === 'drag') {
      catGlow.visible = true; // glow again for the retry
      playSoon('tryagain');
      lineZh.textContent = '再试一次 · 拖到树后面去';
      setTimeout(() => { if (phase === 'drag') showDragInstruction(); }, 1400);
    }
    startIdle();
  }
}

/* parallax: pointer drift + device tilt (both feed the same target).
   The stage listener covers mouse hover AND touch-drag (pointermove
   fires while the finger is down); it is on #stage so it is not blocked
   by the canvas drag logic, and it keeps firing during a cat drag too
   (pointer capture retargets events to the canvas, which bubbles to #stage). */
function onStagePointerMove(e) {
  const r = stage.getBoundingClientRect();
  const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
  const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
  targetParallax.x = nx * PARALLAX_X;
  targetParallax.y = -ny * PARALLAX_Y;
}
function onDeviceOrientation(e) {
  if (e.gamma == null || e.beta == null) return;
  targetParallax.x = THREE.MathUtils.clamp(e.gamma / 30, -1, 1) * PARALLAX_X;
  targetParallax.y = -THREE.MathUtils.clamp((e.beta - 45) / 30, -1, 1) * PARALLAX_Y;
}

/* ================= found / celebrate ================= */
// The discovery moment, for EVERY round (find and drag alike): the cat
// jumps out in front of the tree the moment it is found (like the 2D
// game) and stays visible beside the tree through the discovery sentence
// + the word, so the child always sees the cat they just found. The star
// lands synchronously at the discovery moment, with the ding and the
// burst — not seconds later at praise.
async function onFound(myRun) {
  const alive = () => myRun === activeRun;
  phase = 'found';
  treeGlow.visible = false;
  catGlow.visible = false;
  wobbleStart = performance.now(); // tiny tree wobble, like shaking snow off a pine
  ding();
  celebrateBurst();
  showDiscoverBanner();
  awardStar(round);
  // the cat hops out the moment it is found: it is placed beside the
  // tree (in front of the tree plane, catFront) BEFORE the banner shows,
  // so the cat is visible at the very instant the banner appears — no
  // gap where the peek bits are hidden and the cat is still behind the
  // tree. No scale — it moves (position + depth) only. The happy bounce
  // (catHappy) gives it life while the discovery sentence plays.
  const fp = foundPos();
  hidePeek();
  catFront = true;
  catHappy = true;
  catPos.x = fp.x; catPos.y = fp.y;
  await playLine('disc'); if (!alive()) return;
  await playLine('word'); if (!alive()) return;
  burstStars();
  await playLine('praise'); if (!alive()) return;
  catHappy = false;
  await sleep(1200);
  hideDiscoverBanner();
}

function showCelebrate() {
  phase = 'celebrate';
  $('#celebrateOverlay').classList.remove('hidden');
}

/* ================= round flow ================= */
function setupRound(r, instant = false) {
  const cfg = ROUNDS[r];
  currentTreeCfg = cfg;
  setTree(cfg.tree, instant);
  setCat(cfg.catStart.left, cfg.catStart.bottom);
  hidePeek();
  catHappy = false;
  catFront = false; // depth resets here — masked by the teleport to catStart
  counting = false;
  treeGlow.visible = false;
  catGlow.visible = false;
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
      const hp = hideCenterPos();
      await tweenVec2(catPos, hp.x, hp.y, 0.9); if (!alive()) return;
      showPeek();
      await sleep(400); if (!alive()) return;
      counting = true;
      await playLine('count'); if (!alive()) return;
      await playLine('where'); if (!alive()) return;
      counting = false;
      phase = 'find';
      treeGlow.visible = true; // the one glowing target: the hiding spot
      startIdle();
      await waitForFind(); if (!alive()) return;
      await onFound(myRun); if (!alive()) return;
    } else {
      // drag round: the direct teaching moment for "behind"
      // The cat glows from the START of the round (before the instruction
      // audio), so it is visibly the target the whole time.
      catGlow.visible = true;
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
  cancelAnims();
  findResolve = null; dragResolve = null;
  stopIdle(); stopAudio();
  hintArrow.classList.remove('show');
  counting = false;
  hidePeek();
  catHappy = false;
  catFront = false;
  treeGlow.visible = false;
  catGlow.visible = false;
  dragging = false;
  wobbleStart = 0; hopStart = 0;
  hideDiscoverBanner();
  stars = 0;
  [...starsEl.children].forEach(s => { s.classList.remove('earned'); s.textContent = '☆'; });
}

/* ================= buttons & panels ================= */
const startBtn = $('#startBtn');
startBtn.disabled = true;
startBtn.textContent = '加载中…';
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

/* ================= boot ================= */
startBtn.addEventListener('click', () => {
  // first tap unlocks audio on iOS + warms the decoder
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) {}
  Object.keys(LINES).forEach(k => audioFor(k).load());
  $('#startOverlay').classList.add('hidden');
  runGame();
});

init().then(() => {
  startBtn.disabled = false;
  startBtn.textContent = '开始玩';
}).catch(err => {
  console.error(err);
  lineZh.textContent = '加载失败，请刷新再试（需要联网加载 three.js）';
  startBtn.textContent = '加载失败';
});
