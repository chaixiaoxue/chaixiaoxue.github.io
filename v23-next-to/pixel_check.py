#!/usr/bin/env python3
"""Pixel verification for the next-to prototype find state.

For each round, diff the find screenshot (horse at its rest position
beside the flower) against its baseline (horse at its start spot, far
away) and count horse-brown pixels that appear ONLY in the find shot.
Checks, all against the game's own restPosition geometry:
  - horse-brown pixels inside the rest rect: the horse is really there,
    standing beside the flower (>= 800 px; the horse is ~205x171 px)
  - horse-brown pixels in the GAP band between the flower's edge and the
    horse's near edge: the gap is really clear (< 30 px noise)
  - centroid of the horse pixels on the correct side of the flower centre
  - no horse-brown pixels beyond the flower's far edge (wrong side)
  - the big flower itself renders: pink petal pixels + yellow centre
    pixels inside the flower rect (counted directly, not via diff —
    the flower does not move between baseline and find)

Horse browns: body #c98a4b, legs #b5773a, mane/tail #8d5a2b, belly
#eec39a. The matcher excludes the flower's pink (g<b) and yellow
(g>205), the green stem (g>r) and the blue sky.
"""
import sys
from pathlib import Path
from PIL import Image

D = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/nextto-verify")
ROUNDS = [
    {"flower": {"left": 14, "bottom": 10, "width": 14}, "side": "right", "horseStart": {"left": 68, "bottom": 10}},
    {"flower": {"left": 42, "bottom": 9,  "width": 16}, "side": "left",  "horseStart": {"left": 80, "bottom": 10}},
    {"flower": {"left": 58, "bottom": 12, "width": 14}, "side": "right", "horseStart": {"left": 30, "bottom": 10}},
    {"flower": {"left": 74, "bottom": 10, "width": 14}, "side": "left",  "horseStart": {"left": 30, "bottom": 10}},
]
HORSE_W = 16        # % of stage width, landscape
HORSE_AR = 200 / 240  # horse svg height / width
FLOWER_AR = 220 / 120  # flower svg height / width
REST_GAP = 3        # % of stage width, must match game.js

def is_horse_brown(r, g, b):
    return r >= 130 and 70 <= g <= 205 and 30 <= b <= 170 and r - g >= 25 and g - b >= 5

def is_petal_pink(r, g, b):
    return r > 230 and 80 <= g <= 135 and 130 <= b <= 185

def is_centre_yellow(r, g, b):
    return r > 230 and g > 190 and b < 110

def bbox(pts):
    if not pts:
        return None
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    return (min(xs), max(xs), min(ys), max(ys))

ok_all = True
for rnd, cfg in enumerate(ROUNDS):
    f = cfg["flower"]
    base = Image.open(D / f"base_r{rnd}.png").convert("RGB")
    find = Image.open(D / f"find_r{rnd}.png").convert("RGB")
    W, H = find.size
    bp, pp = base.load(), find.load()
    # rest geometry, same formulas as game.js restPosition()
    rest_left = f["left"] + f["width"] + REST_GAP if cfg["side"] == "right" \
        else f["left"] - REST_GAP - HORSE_W
    rest_bottom = f["bottom"]
    hw = HORSE_W / 100 * W
    hh = hw * HORSE_AR
    rx0, rx1 = rest_left / 100 * W, rest_left / 100 * W + hw
    ry1 = H - rest_bottom / 100 * H            # horse bottom edge (px from top)
    ry0 = ry1 - hh                             # horse top edge
    fx0, fx1 = f["left"] / 100 * W, (f["left"] + f["width"]) / 100 * W
    fh = f["width"] / 100 * W * FLOWER_AR
    fy1 = H - f["bottom"] / 100 * H
    fy0 = fy1 - fh
    fcx = (fx0 + fx1) / 2
    # gap band: between the flower's edge and the horse's near edge,
    # over the horse's vertical span
    if cfg["side"] == "right":
        gx0, gx1 = fx1, rx0
    else:
        gx0, gx1 = rx1, fx0

    in_rest, in_gap, wrong_side = [], [], []
    # the horse's start rect: between the two shots the horse VACATES it,
    # so revealed scene pixels there can differ by a level or two at the
    # old silhouette's edge (sub-threshold anti-aliasing noise, e.g. base
    # (166,143,126) r-g=23 vs find (177,151,136) r-g=26) — those pixels
    # are not a horse on the wrong side, so they are excluded here
    sx0 = cfg["horseStart"]["left"] / 100 * W
    sx1 = sx0 + hw
    sy1 = H - cfg["horseStart"]["bottom"] / 100 * H
    sy0 = sy1 - hh
    for y in range(H):
        for x in range(W):
            pr, pg, pb = pp[x, y]
            br, bg, bb = bp[x, y]
            if is_horse_brown(pr, pg, pb) and not is_horse_brown(br, bg, bb):
                if rx0 <= x < rx1 and ry0 <= y < ry1:
                    in_rest.append((x, y))
                elif gx0 <= x < gx1 and ry0 <= y < ry1:
                    in_gap.append((x, y))
                elif (cfg["side"] == "right" and x < fx0) or (cfg["side"] == "left" and x > fx1):
                    if ry0 <= y < ry1 and not (sx0 <= x < sx1 and sy0 <= y < sy1):
                        wrong_side.append((x, y))
    # flower colours, counted directly in the find shot inside the flower rect
    pink, yellow = 0, 0
    for y in range(int(fy0), int(fy1)):
        for x in range(int(fx0), int(fx1)):
            pr, pg, pb = pp[x, y]
            if is_petal_pink(pr, pg, pb):
                pink += 1
            elif is_centre_yellow(pr, pg, pb):
                yellow += 1
    rb = bbox(in_rest)
    cx = sum(p[0] for p in in_rest) / len(in_rest) if in_rest else None
    horse_ok = len(in_rest) >= 800
    gap_ok = len(in_gap) < 30
    side_ok = cx is not None and ((cfg["side"] == "right" and cx > fcx) or (cfg["side"] == "left" and cx < fcx))
    wrong_ok = len(wrong_side) == 0
    flower_ok = pink >= 500 and yellow >= 100
    ok = horse_ok and gap_ok and side_ok and wrong_ok and flower_ok
    ok_all &= ok
    print(f"--- round {rnd} flower L{f['left']} W{f['width']} side={cfg['side']} rest x=[{rx0:.0f},{rx1:.0f}] y=[{ry0:.0f},{ry1:.0f}] ---")
    print(f"  horse IN rest rect : {len(in_rest):5d}px  bbox={rb}  centroid_x={cx if cx is None else round(cx)} (flower centre {fcx:.0f})  {'OK' if horse_ok and side_ok else 'FAIL'}")
    print(f"  horse IN gap band  : {len(in_gap):5d}px  (gap {REST_GAP}% = {abs(gx1 - gx0):.0f}px wide)  {'OK' if gap_ok else 'FAIL'}")
    print(f"  horse WRONG side   : {len(wrong_side):5d}px  {'OK' if wrong_ok else 'FAIL'}")
    print(f"  flower renders     : pink={pink}px yellow={yellow}px  {'OK' if flower_ok else 'FAIL'}")
    print(f"  round verdict: {'PASS' if ok else 'FAIL'}")
print()
print("OVERALL:", "PASS - horse visibly standing beside the flower in all 4 rounds" if ok_all
      else "FAIL - see rounds above")
sys.exit(0 if ok_all else 1)
