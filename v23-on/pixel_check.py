#!/usr/bin/env python3
"""Pixel verification for the on prototype find state.

For each round, diff the find screenshot (dog sitting on the rock)
against its baseline (dog hidden) and count dog-orange pixels that
appear ONLY with the dog shown. Checks, against the rock's analytical
screen geometry (rock aspect-ratio 1.4, stage 16:9):
  - the dog is actually visible (enough orange pixels)
  - (nearly) all of the dog sits ABOVE the rock's top edge — the dog
    is ON the rock, not sunk into it or floating beside it
  - the dog is centred on the rock (bbox centre x near rock centre x)
  - the dog's bottom edge sits on the rock's top edge (bbox bottom
    within a few px of the rock top)

Also reports the bounding box of the dog-orange pixels and the gap
between the dog's bottom and the rock top.
"""
import sys
from pathlib import Path
from PIL import Image

D = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/on-verify")
ROUNDS = [
    {"left": 20, "bottom": 10, "width": 22},
    {"left": 46, "bottom": 9,  "width": 26},
    {"left": 70, "bottom": 12, "width": 20},
    {"left": 34, "bottom": 10, "width": 22},
]
ROCK_AR = 1.4
STAGE_AR = 16 / 9

def is_dog_orange(r, g, b):
    # dog body #e8913a (232,145,58); tail/spots #c97b2e (201,123,46).
    # The rock is grey-brown (#9a938a / #7d766c) and the scene has no
    # orange this saturated, so this isolates the dog.
    return r > 200 and 110 <= g <= 185 and 30 <= b <= 120 and r > g + 40 and g > b + 20

def bbox(pts):
    if not pts:
        return None
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    return (min(xs), max(xs), min(ys), max(ys))

def pct_bbox(pts):
    """1st/99th-percentile bbox: robust to the odd stray pixel. The
    princess's waving wand star moves between the baseline and find
    shots, leaving ~40 orange-ish edge pixels far from the dog — a
    min/max bbox would let those few pixels drag the centre and bottom
    checks. Percentiles ignore them."""
    if not pts:
        return None
    xs = sorted(p[0] for p in pts); ys = sorted(p[1] for p in pts)
    n = len(pts)
    lo, hi = n // 100, max(n - 1 - n // 100, 0)
    return (xs[lo], xs[hi], ys[lo], ys[hi])

ok_all = True
for rnd, rock in enumerate(ROUNDS):
    base = Image.open(D / f"base_r{rnd}.png").convert("RGB")
    find = Image.open(D / f"find_r{rnd}.png").convert("RGB")
    W, H = find.size
    bp, pp = base.load(), find.load()
    # analytical rock geometry in screen px
    rockW = rock["width"] / 100 * W
    rockH = rockW / ROCK_AR
    rockL = rock["left"] / 100 * W
    rockCx = rockL + rockW / 2
    rockTop = H - (rock["bottom"] / 100 * H + rockH)  # y of the rock's top edge
    above, below = [], []
    for y in range(H):
        for x in range(W):
            pr, pg, pb = pp[x, y]
            br, bg, bb = bp[x, y]
            if is_dog_orange(pr, pg, pb) and not is_dog_orange(br, bg, bb):
                (above if y < rockTop else below).append((x, y))
    total = above + below
    bb = bbox(total)
    pb = pct_bbox(total)
    frac_above = len(above) / len(total) if total else 0
    cx = (pb[0] + pb[1]) / 2 if pb else None
    centre_err = abs(cx - rockCx) if cx is not None else None
    bottom_gap = (pb[3] - rockTop) if pb else None  # >0: dog bottom below rock top
    visible_ok = len(total) >= 500
    above_ok = len(above) >= 500 and frac_above >= 0.90
    centre_ok = centre_err is not None and centre_err <= 0.04 * W
    sit_ok = bottom_gap is not None and abs(bottom_gap) <= 12
    ok = visible_ok and above_ok and centre_ok and sit_ok
    ok_all &= ok
    print(f"--- round {rnd} (rock L{rock['left']} B{rock['bottom']} W{rock['width']}) rockTop={rockTop:.0f}px rockCx={rockCx:.0f}px ---")
    print(f"  dog-orange diff : {len(total):6d}px  bbox={bb} pct-bbox={pb}  {'OK' if visible_ok else 'FAIL'}")
    print(f"  above rock top  : {len(above):6d}px ({frac_above*100:.1f}%)  below: {len(below)}px  {'OK' if above_ok else 'FAIL'}")
    print(f"  bbox centre x   : {cx:.0f}px vs rock centre {rockCx:.0f}px (err {centre_err:.0f}px, limit {0.04*W:.0f}px)  {'OK' if centre_ok else 'FAIL'}")
    print(f"  dog bottom vs rock top: gap {bottom_gap:+.0f}px (limit 12px)  {'OK' if sit_ok else 'FAIL'}")
    print(f"  round verdict: {'PASS' if ok else 'FAIL'}")
print()
print("OVERALL:", "PASS - dog visibly sitting on top of the rock, centred, in all 4 rounds" if ok_all
      else "FAIL - see rounds above")
sys.exit(0 if ok_all else 1)
