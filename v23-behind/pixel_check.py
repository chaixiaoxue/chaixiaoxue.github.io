#!/usr/bin/env python3
"""Pixel verification for the behind prototype peek (round 4 fix).

For each round, diff the peek screenshot against its baseline (tree only)
and count cat-orange pixels that appear ONLY with the peek shown.
Classify them against the trunk's ANALYTICAL screen edges, derived from
the tree.png alpha measured row by row:
  - ears (left side): trunk left edge = min L over the ears' row span
    (rows ~753-847) = tree-x 360  (conservative: the widest the trunk gets
    anywhere the ears reach, incl. the base flare)
  - tail (right side): trunk right edge = max R over the tail's row span
    (rows ~756-894) = tree-x 537  (conservative: the base flare)
If the ears are left of tree-x 360 and the tail is right of tree-x 537,
they are clear of the trunk at EVERY row they occupy.

Also counts the pink inner-ear pixels the same way, and reports the
bounding box of each side's orange pixels plus the gap (in screen px)
between the bits and the trunk edge.
"""
import sys
from pathlib import Path
from PIL import Image

D = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/peek-after")
ROUNDS = [
    {"left": 20, "bottom": 10, "width": 22},
    {"left": 46, "bottom": 9,  "width": 26},
    {"left": 70, "bottom": 12, "width": 20},
    {"left": 34, "bottom": 10, "width": 22},
]
TRUNK_L_EAR = 360   # tree-x, min L over rows 753-847
TRUNK_R_TAIL = 537  # tree-x, max R over rows 756-894

def is_cat_orange(r, g, b):
    return r > 200 and 110 <= g <= 185 and 30 <= b <= 120 and r > g + 40 and g > b + 20

def is_pink(r, g, b):
    return r > 220 and 140 <= g <= 190 and 160 <= b <= 210 and r > b + 30

def bbox(pts):
    if not pts:
        return None
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    return (min(xs), max(xs), min(ys), max(ys))

ok_all = True
for rnd, tree in enumerate(ROUNDS):
    base = Image.open(D / f"base_r{rnd}.png").convert("RGB")
    peek = Image.open(D / f"peek_r{rnd}.png").convert("RGB")
    W, H = peek.size
    bp, pp = base.load(), peek.load()
    # analytical trunk screen edges (conservative)
    trunkL = (tree["left"] + (TRUNK_L_EAR / 860) * tree["width"]) / 100 * W
    trunkR = (tree["left"] + (TRUNK_R_TAIL / 860) * tree["width"]) / 100 * W
    left, right, pink_left, pink_right = [], [], [], []
    for y in range(H):
        for x in range(W):
            pr, pg, pb = pp[x, y]
            br, bg, bb = bp[x, y]
            if is_cat_orange(pr, pg, pb) and not is_cat_orange(br, bg, bb):
                if x < trunkL:
                    left.append((x, y))
                elif x > trunkR:
                    right.append((x, y))
            if is_pink(pr, pg, pb) and not is_pink(br, bg, bb):
                if x < trunkL:
                    pink_left.append((x, y))
                elif x > trunkR:
                    pink_right.append((x, y))
    lb, rb = bbox(left), bbox(right)
    plb, prb = bbox(pink_left), bbox(pink_right)
    # gap: closest orange pixel to the trunk edge on each side
    gapL = (trunkL - lb[1]) if lb else None   # px from right-most left-side orange to trunkL
    gapR = (rb[0] - trunkR) if rb else None   # px from left-most right-side orange to trunkR
    ears_ok = len(left) >= 300 and plb is not None and len(pink_left) >= 20
    tail_ok = len(right) >= 300
    ok = ears_ok and tail_ok
    ok_all &= ok
    print(f"--- round {rnd} (tree L{tree['left']} W{tree['width']}) trunkL={trunkL:.0f}px trunkR={trunkR:.0f}px ---")
    print(f"  ears  LEFT of trunk : {len(left):5d}px  bbox={lb}  pink={len(pink_left)}px {plb}  gap_to_trunk={gapL:.0f}px  {'OK' if ears_ok else 'FAIL'}")
    print(f"  tail  RIGHT of trunk: {len(right):5d}px  bbox={rb}  gap_to_trunk={gapR:.0f}px  {'OK' if tail_ok else 'FAIL'}")
    print(f"  round verdict: {'PASS' if ok else 'FAIL'}")
print()
print("OVERALL:", "PASS - both ears + tail-tip clearly visible in all 4 rounds" if ok_all
      else "FAIL - see rounds above")
sys.exit(0 if ok_all else 1)
