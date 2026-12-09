# behind-3d — Three.js diorama prototype

A prototype of the daughter's English game **behind** (v23) rebuilt as a
Three.js diorama, in the spirit of the panda-in-snow demo: the same
hand-drawn art, now as textured planes at different depths, with falling
snow and a camera that drifts gently with the pointer.

**This is a prototype to show, not a replacement.** The 2D game in
`../behind/` is untouched and still the live game.

## What it is

- Same game, same flow, same audio: princess + cat hide-and-seek, 4 rounds
  (3 tap-to-find + 1 drag the cat behind the tree), 4 gold stars, sticker,
  play again. Same round configs, same MP3s, same dialogue timing.
- Same hand-drawn art — the cat, princess, peek ears/tail SVGs are
  rasterized from the `<symbol>` defs in `index.html` (single source of
  truth, also used by the start card and sticker), `tree.png` and
  `scene.jpg` are copied from the 2D game. No new art was generated.
- 3D scene: `scene.jpg` backdrop, snow-bank ground, tree / cat / princess
  on planes at depths −0.5 / 0 / 0.3 / 0.6 / 1.2, ~2,200 falling
  snowflakes (THREE.Points, gentle sway), subtle pointer/device parallax
  on the camera, soft ambient + warm directional light.
- The tree **never scales while glowing** — the glow is a gold halo sprite
  behind the tree whose opacity pulses. (Scaling was the bug the user
  reported in the 2D game; fixed in commit `d0f4d39`, not reintroduced
  here.) When the cat is found, the tree gives a tiny ±2° wobble, like
  shaking snow off a pine.
- Peek: the hidden cat shows only ears (left of the trunk) + tail (right
  of the trunk), positioned with the exact trunk measurements from the 2D
  game (`behind/game.js`).
- Parent settings (3-second long-press, top-left corner) are included,
  same as the 2D game.

## How to run

Needs a plain static server (ES module + CDN import). From this folder:

```bash
python3 -m http.server 8931
# then open http://127.0.0.1:8931/
```

Requires internet for the Three.js CDN
(`https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js`, r160).
`file://` will not work (module scripts need http).

## Fixes after the first cloud-browser play-test (2026-12-09)

1. **Parallax was too weak** (±0.35/±0.18 moved the princess only ~1.2%
   of the stage width — read as flat). Now ±1.2/±0.45: the princess
   shifts ~4.1% and the tree ~3.3% against the backdrop edge-to-edge
   (verified by the projection math). Backdrop enlarged to 22×12.4 so
   its edges never show at full amplitude. The parallax handler is on
   `#stage` (`pointermove`), so it works for mouse hover and touch-drag
   and is not blocked by the canvas drag logic.
2. **Cat vanished when found.** It used to stay hidden (peek only) until
   praise. Now, like the 2D game, the cat hops out the moment it is
   found: forward in front of the tree plane and across to land beside
   the tree, bouncing happily, staying visible through the whole
   discovery sentence. No scale — it moves (position + depth) only; the
   depth lift is what lets it clear the tree instead of sliding
   invisibly behind it for ~90% of the way. Depth resets in
   `setupRound`, masked by the teleport to the next round's start spot.
3. **Stars lost their bar after Play Again.** There is no separate
   title-bar element in the 2D or 3D game (verified); on first load the
   stars only looked barred because the start overlay's light background
   sat behind them. `#stars` now has its own permanent light pill bar,
   so the stars read identically in every phase, including after Play
   Again. Empty stars are warm grey on the pill; earned stay gold.

## What to check (real-browser play-test — not done yet)

1. Start card shows, "开始玩" enables after load, audio plays.
2. Round 1: tree glows (halo pulses, tree itself perfectly still), tap the
   tree → discovery banner, star turns gold, cat hops out at praise.
3. The peek: ears clearly left of the trunk, tail clearly right, with a
   visible gap — in all 3 find rounds (tree at left / centre / right).
4. Round 4: cat glows from the start, drag it behind the tree (raycast
   drag, pointer or touch), it snaps to the peek; a wrong drop slides
   back with "Try again".
5. Snow falls, camera drifts a little when the pointer moves, 4 stars +
   celebration + sticker at the end.
6. Portrait phone: stage letterboxes, still playable.

## Known simplifications vs the 2D game

- **SMIL animations lost in rasterization**: the cat's tail wag and the
  princess's waving arm (SMIL `<animateTransform>` in the 2D SVGs) are
  static in the texture. Replaced by the princess hop and the cat's happy
  bounce.
- **Glow is a halo sprite**, not a silhouette-hugging drop-shadow (the 2D
  game uses layered drop-shadows that follow the outline). The halo is a
  soft radial gold gradient behind the object.
- **No contact shadows** under the characters (a vertical snow bank is the
  ground; a flat shadow plane would be edge-on to the level camera).
- **Decoy zones** (pond / house / bush → "Try again") are invisible
  raycast planes at the same % positions as the 2D game; tapping the
  backdrop elsewhere gives a star sparkle, as in 2D.
- **No build step, no npm.** Three.js only from the CDN importmap.
- The princess's cover-eyes during counting are two skin-coloured circle
  meshes in front of her face (same position as the 2D DOM overlay).

## Files

- `index.html` — stage + DOM UI overlays + SVG art defs + importmap
- `game.js` — Three.js scene + ported game flow (ES module)
- `style.css` — same v23 tokens + DOM UI rules as the 2D game
- `images/scene.jpg`, `images/tree.png` — copied from `../behind/images/`
- `audio/*.mp3` — the 12 lines used by the game, copied from
  `../behind/audio/` (`yay.mp3` is unused by the game, not copied)
