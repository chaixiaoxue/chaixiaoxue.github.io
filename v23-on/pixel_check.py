#!/usr/bin/env python3
"""Pixel verification for the on prototype find state.

For each round, diff the find screenshot (dog sitting on the rock)
against its baseline (dog hidden) and count dog-orange pixels that
appear ONLY with the dog shown. Checks, against the rock's analytical
screen geometry (rock aspect-ratio 1.4, stage 16:9):
  - the dog is actually visible (enough orange pixels)
  - the dog is centred on the rock (bbox centre x near rock centre x)
  - THE PAWS TOUCH THE ROCK: per-column gap between the dog's lowest
    orange pixel (paw bottom) and the rock's visible surface (highest
    rock-grey pixel in the baseline, same column). The rock is a DOME —
    its surface at the paw columns is 7-10% of the rock height BELOW
    the div's top edge (the peak), so comparing the dog's bottom to the
    flat div-top line (what the old check did) "passed" while the paws
    floated ~18px above the dome in the real browser. The mean gap must
    be within [-10, +4] px: paws touching the surface or sunk a few px
    into it (which reads as "sitting"), never floating above it.

Also reports the bounding box of the dog-orange pixels and the gap
per paw (left / right).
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
GAP_LO, GAP_HI = -10, 4  # px: mean paw->rock-surface gap must lie in here

def is_dog_orange(r, g, b):
    # dog body #e8913a (232,145,58); tail/spots #c97b2e (201,123,46).
    # The rock is grey-brown (#9a938a / #7d766c) and the scene has no
    # orange this saturated, so this isolates the dog.
    return r > 200 and 110 <= g <= 185 and 30 <= b <= 120 and r > g + 40 and g > b + 20

def is_rock_grey(r, g, b):
    # rock fills #9a938a (154,147,138), base #7d766c (125,118,108),
    # highlight #b5aea2 (181,174,162): grey-brown, r>=g>=b, low saturation.
    return (95 <= r <= 200 and 90 <= g <= 195 and 80 <= b <= 185
            and -5 <= r - g <= 22 and -5 <= g - b <= 22 and 0 <= r - b <= 32)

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
    rockR = rockL + rockW
    rockCx = rockL + rockW / 2
    rockTop = H - (rock["bottom"] / 100 * H + rockH)  # y of the rock's top edge (dome peak)
    rockBot = H - rock["bottom"] / 100 * H
    # analytical dog geometry
    dogW = DOG_W_PCT / 100 * W
    dogL = rockCx - dogW / 2
    dogR = dogL + dogW
    dogH = dogW
    dogTop = rockTop - dogH
    # dog-orange pixels (diff), restricted to the dog's div bbox so the
    # princess's waving wand star cannot masquerade as a paw
    dog_cols = {}
    total = []
    for y in range(max(0, int(dogTop) - 20), min(H, int(rockTop) + 30)):
        for x in range(max(0, int(dogL) - 10), min(W, int(dogR) + 10)):
            pr, pg, pb = pp[x, y]
            br, bg, bb = bp[x, y]
            if is_dog_orange(pr, pg, pb) and not is_dog_orange(br, bg, bb):
                total.append((x, y))
                if x not in dog_cols or y > dog_cols[x]:
                    dog_cols[x] = y
    # rock-grey pixels in the baseline, inside the rock div bbox
    rock_cols = {}
    for y in range(int(rockTop), int(rockBot)):
        for x in range(int(rockL), int(rockR)):
            r, g, b = bp[x, y]
            if is_rock_grey(r, g, b):
                if x not in rock_cols or y < rock_cols[x]:
                    rock_cols[x] = y
    # paw columns: lowest orange pixel within 8px of the div bottom
    paw_xs = sorted(x for x, y in dog_cols.items() if abs(y - rockTop) <= 8)
    gaps = [rock_cols[x] - dog_cols[x] for x in paw_xs if x in rock_cols]
    mean_gap = sum(gaps) / len(gaps) if gaps else None
    max_gap = max(gaps) if gaps else None
    pb = pct_bbox(total)
    cx = (pb[0] + pb[1]) / 2 if pb else None
    centre_err = abs(cx - rockCx) if cx is not None else None
    visible_ok = len(total) >= 500
    centre_ok = centre_err is not None and centre_err <= 0.04 * W
    gap_ok = mean_gap is not None and GAP_LO <= mean_gap <= GAP_HI
    ok = visible_ok and centre_ok and gap_ok
    ok_all &= ok
    print(f"--- round {rnd} (rock L{rock['left']} B{rock['bottom']} W{rock['width']}) rockH={rockH:.0f}px rockCx={rockCx:.0f}px ---")
    print(f"  dog-orange diff : {len(total):6d}px  pct-bbox={pb}  {'OK' if visible_ok else 'FAIL'}")
    print(f"  bbox centre x   : {cx:.0f}px vs rock centre {rockCx:.0f}px (err {centre_err:.0f}px, limit {0.04*W:.0f}px)  {'OK' if centre_ok else 'FAIL'}")
    print(f"  paw->rock surface gap: {len(gaps)} paw columns, mean {mean_gap:+.1f}px, max {max_gap:+.0f}px "
          f"(must be in [{GAP_LO}, {GAP_HI}]px; + = floating, - = sunk)  {'OK' if gap_ok else 'FAIL'}")
    print(f"  round verdict: {'PASS' if ok else 'FAIL'}")
print()
print("OVERALL:", "PASS - dog visibly sitting ON the rock (paws touching the dome surface), centred, in all 4 rounds" if ok_all
      else "FAIL - see rounds above")
sys.exit(0 if ok_all else 1)
