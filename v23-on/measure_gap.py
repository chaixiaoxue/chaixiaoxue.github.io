#!/usr/bin/env python3
"""Measure the REAL paw-to-rock gap for the on prototype.

The old pixel_check.py compared the dog's bottom against the rock div's
TOP EDGE (a flat analytical line = the dome's PEAK). But the rock is a
DOME: its visible surface at the dog's paw x-positions is BELOW the peak,
so the paws can sit exactly on the div's top edge and still float in the
air above the dome's slopes — which is what the real browser showed.

This script measures the gap that matters:
  - pawBottomY[x]: lowest dog-orange pixel in each x-column (find shot)
  - rockTopY[x]: highest rock-grey pixel in each x-column (baseline shot,
    dog hidden, rock fully visible)
  - gap[x] = rockTopY[x] - pawBottomY[x]  (>0 means the paw floats above
    the rock surface at that column)

It reports the gap across the dog's paw span (the two hind paws, the
lowest part of the dog), per round, in screen px and as a fraction of
the rock height. The fix's correction must close this gap.

Usage: python3 measure_gap.py [screenshot-dir]   (default /tmp/on-verify)
The screenshots come from pixel_verify.py (base_r{N}.png / find_r{N}.png).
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
DOG_W_PCT = 16  # landscape dog width, % of stage width

def is_dog_orange(r, g, b):
    return r > 200 and 110 <= g <= 185 and 30 <= b <= 120 and r > g + 40 and g > b + 20

def is_rock_grey(r, g, b):
    # rock fills #9a938a (154,147,138), base #7d766c (125,118,108),
    # highlight #b5aea2 (181,174,162): grey-brown, r>=g>=b, low saturation.
    # The scene has no grey this flat (grass is green, path is tan,
    # sky is blue), so this isolates the boulder.
    return (95 <= r <= 200 and 90 <= g <= 195 and 80 <= b <= 185
            and -5 <= r - g <= 22 and -5 <= g - b <= 22 and 0 <= r - b <= 32)

print("=== paw-to-rock gap (positive = paw floats above rock surface) ===")
for rnd, rock in enumerate(ROUNDS):
    base = Image.open(D / f"base_r{rnd}.png").convert("RGB")
    find = Image.open(D / f"find_r{rnd}.png").convert("RGB")
    W, H = find.size
    bp, pp = base.load(), find.load()
    # analytical rock geometry in screen px
    rockW = rock["width"] / 100 * W
    rockH = rockW / ROCK_AR
    rockL = rock["left"] / 100 * W
    rockR = rockL + rockW
    rockTop = H - (rock["bottom"] / 100 * H + rockH)  # div top edge (dome peak)
    rockBot = H - rock["bottom"] / 100 * H
    # dog geometry: centred on the rock, width 16% of stage
    dogW = DOG_W_PCT / 100 * W
    dogL = rockL + rockW / 2 - dogW / 2
    dogR = dogL + dogW
    # dog-orange pixels (diff: only in find shot), restricted to the
    # dog's analytical div bbox (+ a small margin) so the princess's
    # waving wand star (orange-yellow, moves between shots) cannot
    # masquerade as a paw — it sits far left of the dog.
    dogH = dogW  # dog aspect 1:1
    dogTop = rockTop - dogH
    dog_cols = {}   # x -> lowest y with dog orange
    for y in range(max(0, int(dogTop) - 20), min(H, int(rockTop) + 30)):
        for x in range(max(0, int(dogL) - 10), min(W, int(dogR) + 10)):
            pr, pg, pb = pp[x, y]
            br, bg, bb = bp[x, y]
            if is_dog_orange(pr, pg, pb) and not is_dog_orange(br, bg, bb):
                if x not in dog_cols or y > dog_cols[x]:
                    dog_cols[x] = y
    # rock-grey pixels in the baseline, inside the rock div bbox
    rock_cols = {}  # x -> highest y with rock grey (the visible surface)
    for y in range(int(rockTop), int(rockBot)):
        for x in range(int(rockL), int(rockR)):
            r, g, b = bp[x, y]
            if is_rock_grey(r, g, b):
                if x not in rock_cols or y < rock_cols[x]:
                    rock_cols[x] = y
    # paw columns: the hind paws are the dog's lowest part and sit at the
    # div bottom (= rockTop). Take columns whose lowest orange pixel is
    # within 8px of rockTop — this anchors on the dog's real bottom edge
    # instead of on a single stray pixel (a stray orange pixel far below
    # the paws would otherwise hijack the whole band).
    paw_xs = sorted(x for x, y in dog_cols.items() if abs(y - rockTop) <= 8)
    lowest = max(dog_cols[x] for x in paw_xs) if paw_xs else None
    # report the rock's visible top at the paw columns + the dog's bottom
    gaps = []
    for x in paw_xs:
        if x in rock_cols:
            gaps.append(rock_cols[x] - dog_cols[x])
    # also: the rock's peak (centre column) vs its surface at the paws
    mid_x = int(rockL + rockW / 2)
    peak_y = rock_cols.get(mid_x)
    # left/right paw clusters (split the paw band at the dog centre)
    dog_cx = (dogL + dogR) / 2
    left_paw = [x for x in paw_xs if x < dog_cx]
    right_paw = [x for x in paw_xs if x >= dog_cx]
    def gap_stats(xs):
        gs = [rock_cols[x] - dog_cols[x] for x in xs if x in rock_cols]
        return (min(gs), sum(gs) / len(gs), max(gs)) if gs else (0, 0.0, 0)
    if not paw_xs:
        print(f"round {rnd}: NO paw columns found (dog bottom not near rockTop)")
        continue
    lg = gap_stats(left_paw); rg = gap_stats(right_paw)
    all_g = gap_stats(paw_xs)
    print(f"--- round {rnd} (rock L{rock['left']} B{rock['bottom']} W{rock['width']}) "
          f"rockH={rockH:.0f}px dog span x=[{dogL:.0f},{dogR:.0f}] ---")
    print(f"  dog paw bottom y = {lowest} (div top edge y = {rockTop:.0f}; paw is {lowest - rockTop:+.0f}px vs div bottom)")
    print(f"  rock peak (centre col {mid_x}) y = {peak_y}  (div top edge {rockTop:.0f}; "
          f"peak is {peak_y - rockTop:+.0f}px below the div top)")
    print(f"  paw band: {len(paw_xs)} columns, x {paw_xs[0]}..{paw_xs[-1]}")
    print(f"  gap paw->rock surface: all (min/mean/max) = "
          f"{all_g[0]:+.0f} / {all_g[1]:+.1f} / {all_g[2]:+.0f} px   "
          f"({all_g[1] / rockH * 100:+.1f}% of rock height)")
    print(f"  left paw gap (min/mean/max)  = {lg[0]:+.0f} / {lg[1]:+.1f} / {lg[2]:+.0f} px")
    print(f"  right paw gap (min/mean/max) = {rg[0]:+.0f} / {rg[1]:+.1f} / {rg[2]:+.0f} px")
print()
print("A positive gap means the paws float that far above the rock's")
print("visible surface at the paw columns. The fix must lower the dog")
print("by (about) the mean gap, expressed as a fraction of rock height.")
