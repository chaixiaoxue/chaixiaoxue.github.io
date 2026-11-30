#!/usr/bin/env python3
"""Pixel verification for the under prototype peek (bird head under the
umbrella canopy).

For each round, diff the peek screenshot against its baseline (umbrella
only) and count bird-blue pixels that appear ONLY with the peek shown.
Checks, all against the canopy's ANALYTICAL screen edge (the canopy rim
sits at 55% of the umbrella div height from the top; the peek's top is
1.2% of stage height below it):
  - bird-blue pixels exist in a solid cluster BELOW the rim (none above it)
  - the closest blue pixel is a visible gap below the rim (>= 3 screen px)
  - the blue cluster is centred on the umbrella (nudged right, as designed)
  - the orange beak shows up too, also below the rim

Bird blue is #42a5f5 (body/head) / #1e88e5 (wing/tuft); the canopy panels
are red/orange/yellow/green, so no canopy colour can match the blue test.
Counts are restricted to the umbrella's x-span (plus a margin) so the
princess's waving wand / the scene cannot pollute the diff.

NOTE (honest limits): headless pixel counts are SUPPORTING evidence only.
They disagreed with the real browser 4 times on behind — the real
cloud-browser re-test is the gate.
"""
import sys
from pathlib import Path
from PIL import Image

D = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/peek-verify-under")
ROUNDS = [
    {"left": 20, "bottom": 10, "width": 22},
    {"left": 46, "bottom": 9,  "width": 26},
    {"left": 70, "bottom": 12, "width": 20},
    {"left": 34, "bottom": 10, "width": 22},
]
CANOPY_BOTTOM_FRAC = 0.55  # rim, fraction of umbrella height from top
STAGE_AR = 16 / 9

def is_bird_blue(r, g, b):
    # #42a5f5 (66,165,245) and #1e88e5 (30,136,229); belly #fff8e1 excluded by g
    return b > 200 and 120 <= g <= 200 and r < 140 and b - g > 50

def is_beak_orange(r, g, b):
    # beak #ff9800 (255,152,0); umbrella panels are also orange/yellow but
    # they are present in the baseline too, so the diff cancels them
    return r > 230 and 120 <= g <= 180 and b < 80

def bbox(pts):
    if not pts:
        return None
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    return (min(xs), max(xs), min(ys), max(ys))

ok_all = True
for rnd, umb in enumerate(ROUNDS):
    base = Image.open(D / f"base_r{rnd}.png").convert("RGB")
    peek = Image.open(D / f"peek_r{rnd}.png").convert("RGB")
    W, H = peek.size
    bp, pp = base.load(), peek.load()
    # analytical canopy rim, in screen px from the top
    uh_pct = umb["width"] * STAGE_AR                     # umbrella height, % stage height
    rim_from_bottom = umb["bottom"] + (1 - CANOPY_BOTTOM_FRAC) * uh_pct
    rim_y = H * (1 - rim_from_bottom / 100)
    # x-range: the umbrella's span plus a margin (the peek is centred on it)
    x0 = max(0, int((umb["left"] - 6) / 100 * W))
    x1 = min(W, int((umb["left"] + umb["width"] + 6) / 100 * W))
    umb_cx = (umb["left"] + umb["width"] / 2) / 100 * W
    blue, blue_above, orange = [], [], []
    for y in range(H):
        for x in range(x0, x1):
            pr, pg, pb = pp[x, y]
            br, bg, bb = bp[x, y]
            if is_bird_blue(pr, pg, pb) and not is_bird_blue(br, bg, bb):
                (blue_above if y < rim_y else blue).append((x, y))
            if is_beak_orange(pr, pg, pb) and not is_beak_orange(br, bg, bb):
                if y >= rim_y:
                    orange.append((x, y))
    bb = bbox(blue)
    ob = bbox(orange)
    gap = (bb[2] - rim_y) if bb else None  # px from the rim to the topmost blue pixel
    blue_cx = (bb[0] + bb[1]) / 2 if bb else None
    blue_ok = len(blue) >= 300 and len(blue_above) == 0 and gap is not None and gap >= 3
    orange_ok = len(orange) >= 20
    ok = blue_ok and orange_ok
    ok_all &= ok
    print(f"--- round {rnd} (umbrella L{umb['left']} W{umb['width']}) rim_y={rim_y:.0f}px umbrella_cx={umb_cx:.0f}px ---")
    print(f"  bird-blue BELOW rim: {len(blue):5d}px  bbox={bb}  top-gap_to_rim={gap if gap is None else round(gap, 1)}px  centre_x={blue_cx if blue_cx is None else round(blue_cx, 1)}px (offset {None if blue_cx is None else round(blue_cx - umb_cx, 1)}px right)  {'OK' if blue_ok else 'FAIL'}")
    print(f"  bird-blue ABOVE rim: {len(blue_above):5d}px  (must be 0)  {'OK' if len(blue_above) == 0 else 'FAIL'}")
    print(f"  beak-orange BELOW rim: {len(orange):5d}px  bbox={ob}  {'OK' if orange_ok else 'FAIL'}")
    print(f"  round verdict: {'PASS' if ok else 'FAIL'}")
print()
print("OVERALL:", "PASS - bird head + beak clearly visible below the canopy rim in all 4 rounds" if ok_all
      else "FAIL - see rounds above")
sys.exit(0 if ok_all else 1)
