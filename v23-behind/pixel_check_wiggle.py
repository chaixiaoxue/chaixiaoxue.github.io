#!/usr/bin/env python3
"""Pixel verification for wiggle-phase screenshots.

For each round and each worst-case phase, diff the peek screenshot against
its baseline and count cat-orange pixels left/right of the trunk's
ANALYTICAL edges (conservative: ears vs tree-x 360, tail vs tree-x 537).
Also splits the pink inner-ear pixels into a LEFT cluster and a RIGHT
cluster to prove TWO ears (not one blob): the two pink clusters must be
separated by a gap.

Usage: pixel_check_wiggle.py <dir>  (expects base_rN.png, peek_rN_<tag>.png)
"""
import sys
from pathlib import Path
from PIL import Image

D = Path(sys.argv[1])
ROUNDS = [
    {"left": 20, "bottom": 10, "width": 22},
    {"left": 46, "bottom": 9,  "width": 26},
    {"left": 70, "bottom": 12, "width": 20},
    {"left": 34, "bottom": 10, "width": 22},
]
TRUNK_L_EAR = 360
TRUNK_R_TAIL = 537

def is_cat_orange(r, g, b):
    return r > 200 and 110 <= g <= 185 and 30 <= b <= 120 and r > g + 40 and g > b + 20

def is_pink(r, g, b):
    return r > 220 and 140 <= g <= 190 and 160 <= b <= 210 and r > b + 30

def bbox(pts):
    if not pts: return None
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    return (min(xs), max(xs), min(ys), max(ys))

def pink_clusters(pts):
    """Split pink pixels into left/right clusters by x; return (n_left, n_right, gap)."""
    if not pts: return (0, 0, None)
    xs = sorted(p[0] for p in pts)
    # find the largest gap in sorted x to split into two clusters
    best_gap, best_i = 0, None
    for i in range(1, len(xs)):
        gap = xs[i] - xs[i-1]
        if gap > best_gap:
            best_gap, best_i = gap, i
    if best_i is None or best_gap < 3:
        return (len(xs), 0, 0)
    return (best_i, len(xs) - best_i, best_gap)

ok_all = True
for rnd, tree in enumerate(ROUNDS):
    base = Image.open(D / f"base_r{rnd}.png").convert("RGB")
    W, H = base.size
    bp = base.load()
    trunkL = (tree["left"] + (TRUNK_L_EAR / 860) * tree["width"]) / 100 * W
    trunkR = (tree["left"] + (TRUNK_R_TAIL / 860) * tree["width"]) / 100 * W
    for tag in ["worst_ears", "worst_tail"]:
        peek = Image.open(D / f"peek_r{rnd}_{tag}.png").convert("RGB")
        pp = peek.load()
        left, right, pink_left = [], [], []
        for y in range(H):
            for x in range(W):
                pr, pg, pb = pp[x, y]
                br, bg, bb = bp[x, y]
                if is_cat_orange(pr, pg, pb) and not is_cat_orange(br, bg, bb):
                    if x < trunkL: left.append((x, y))
                    elif x > trunkR: right.append((x, y))
                if is_pink(pr, pg, pb) and not is_pink(br, bg, bb):
                    if x < trunkL: pink_left.append((x, y))
        lb, rb = bbox(left), bbox(right)
        n_pl, n_pr, pink_gap = pink_clusters(pink_left)
        # verdict: ears need hundreds of orange px + TWO pink clusters;
        # tail needs hundreds of orange px.
        ears_ok = len(left) >= 300 and n_pl >= 15 and n_pr >= 15 and (pink_gap or 0) >= 5
        tail_ok = len(right) >= 300
        ok = ears_ok and tail_ok
        ok_all &= ok
        print(f"r{rnd} {tag:11s} trunkL={trunkL:.0f} trunkR={trunkR:.0f} | "
              f"ears {len(left):5d}px bbox={lb} pink L/R={n_pl}/{n_pr} gap={pink_gap} "
              f"{'OK' if ears_ok else 'FAIL'} | tail {len(right):4d}px bbox={rb} "
              f"{'OK' if tail_ok else 'FAIL'} -> {'PASS' if ok else 'FAIL'}")
print()
print("OVERALL:", "PASS" if ok_all else "FAIL")
sys.exit(0 if ok_all else 1)
