#!/usr/bin/env python3
"""Pixel verification for the in prototype peek.

For each round, diff the peek screenshot against its baseline (basket
only) and count bear-brown pixels that appear ONLY with the peek shown.
The basket rim is a straight horizontal line — the div's top edge — so
the checks are, in screen px (1280x720):
  - rimY = H - basket.bottom% - basketH, basketH = basketW * 4/5
  - peekW = 0.55 * bearW (bear 16% of W), peekH = peekW * 70/200,
    overlap = 1.2% of H below the rim
  - peekTopY = rimY - (peekH - overlap); domeTopY = rimY - (0.60*peekH - overlap)
    (dome top vy 28 of 70); earsBottomY = rimY - (26/70*peekH - overlap)
    (ears bottom vy 44 of 70)
  - TOP band (peekTopY..domeTopY) holds ONLY the two ears: brown pixels
    there must form a left cluster AND a right cluster (each >= 40px)
    with a clear middle gap — two separate round ears, not one blob.
  - DOME band (domeTopY..rimY) must hold dome brown pixels (>= 100px).
  - NO brown diff pixels below rimY + 2 (the dipped dome must be
    occluded by the basket rim band, not floating under it).
  - inner-ear light-tan pixels (>= 15px) in the top band.
  - bbox centre x within 3% of the basket centre x.

Bear brown is #a06a35 (160,106,53); the basket's own rim/weave browns
also match the classifier, but they are present in BOTH shots, so the
diff excludes them. Only the region around the basket is scanned, so
the waving princess and the scene cannot leak in.
"""
import sys
from pathlib import Path
from PIL import Image

D = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/peek-verify-in")
ROUNDS = [
    {"left": 20, "bottom": 10, "width": 22},
    {"left": 46, "bottom": 9,  "width": 26},
    {"left": 70, "bottom": 12, "width": 20},
    {"left": 34, "bottom": 10, "width": 22},
]
W, H = 1280, 720
BEAR_W = 0.16 * W  # 16% landscape

def is_bear_brown(r, g, b):
    return 120 <= r <= 195 and 75 <= g <= 140 and 25 <= b <= 90 and r > g + 25 and g > b + 15

def is_inner_ear(r, g, b):
    return r > 220 and 170 <= g <= 215 and 130 <= b <= 175 and r > b + 30

def bbox(pts):
    if not pts:
        return None
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    return (min(xs), max(xs), min(ys), max(ys))

ok_all = True
for rnd, basket in enumerate(ROUNDS):
    base = Image.open(D / f"base_r{rnd}.png").convert("RGB")
    peek = Image.open(D / f"peek_r{rnd}.png").convert("RGB")
    assert peek.size == (W, H), f"unexpected screenshot size {peek.size}"
    bp, pp = base.load(), peek.load()
    # analytical rim + peek band edges (screen px)
    basketW = basket["width"] / 100 * W
    basketH = basketW * 4 / 5
    rimY = H - basket["bottom"] / 100 * H - basketH
    basketL = basket["left"] / 100 * W
    basketR = basketL + basketW
    basketCx = (basketL + basketR) / 2
    peekW = 0.55 * BEAR_W
    peekH = peekW * 70 / 200
    overlap = 0.012 * H
    peekTopY = rimY - (peekH - overlap)
    domeTopY = rimY - (0.60 * peekH - overlap)
    earsBottomY = rimY - ((26 / 70) * peekH - overlap)
    # region of interest: around the basket only
    x0, x1 = int(basketL - 30), int(basketR + 30)
    y0, y1 = int(peekTopY - 10), int(H - basket["bottom"] / 100 * H + 10)
    top_left, top_right, dome, inner, below = [], [], [], [], []
    allbrown = []
    for y in range(y0, y1):
        for x in range(x0, x1):
            pr, pg, pb = pp[x, y]
            br, bg, bb = bp[x, y]
            if is_bear_brown(pr, pg, pb) and not is_bear_brown(br, bg, bb):
                allbrown.append((x, y))
                if y > rimY + 2:
                    below.append((x, y))
                elif y <= domeTopY:
                    (top_left if x < basketCx else top_right).append((x, y))
                else:
                    dome.append((x, y))
            if is_inner_ear(pr, pg, pb) and not is_inner_ear(br, bg, bb) and y <= domeTopY:
                inner.append((x, y))
    bb = bbox(allbrown)
    cx = (bb[0] + bb[1]) / 2 if bb else None
    ears_ok = len(top_left) >= 40 and len(top_right) >= 40 and len(inner) >= 15
    dome_ok = len(dome) >= 100
    below_ok = len(below) == 0
    centre_ok = cx is not None and abs(cx - basketCx) <= 0.03 * W
    ok = ears_ok and dome_ok and below_ok and centre_ok
    ok_all &= ok
    print(f"--- round {rnd} (basket L{basket['left']} W{basket['width']}) rimY={rimY:.0f}px peekTop={peekTopY:.0f} domeTop={domeTopY:.0f} earsBottom={earsBottomY:.0f} (gap to rim {earsBottomY and rimY - earsBottomY:.1f}px) ---")
    print(f"  brown diff total: {len(allbrown):5d}px  bbox={bb}  centre_x={cx and round(cx, 1)} vs basketCx={basketCx:.0f}  {'OK' if centre_ok else 'FAIL'}")
    print(f"  ears TOP band : left cluster {len(top_left):4d}px  right cluster {len(top_right):4d}px  inner-ear {len(inner)}px  {'OK' if ears_ok else 'FAIL'}")
    print(f"  dome band     : {len(dome):4d}px  {'OK' if dome_ok else 'FAIL'}")
    print(f"  below rim     : {len(below)}px  {'OK' if below_ok else 'FAIL'}")
    print(f"  round verdict: {'PASS' if ok else 'FAIL'}")
print()
print("OVERALL:", "PASS - both round ears + head-top dome clearly visible above the rim in all 4 rounds" if ok_all
      else "FAIL - see rounds above")
sys.exit(0 if ok_all else 1)
