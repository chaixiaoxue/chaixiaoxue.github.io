#!/usr/bin/env python3
"""Pixel verification for the in-front-of prototype's find state.

For each round, diff the rest screenshot (dog in front of the house,
glowing) against its baseline (dog at its start spot) and count dog-fur
pixels that appear ONLY in the rest shot:
  - inside the HOUSE AREA (the house box in scene.jpg: stage x 76-94%,
    y 38-64%): the dog's head/ears must overlap the house's lower front,
    proving the dog really stands IN FRONT OF the house in the render
  - inside the dog's whole rest bounding box: the dog must actually be
    drawn there, fully visible
  - and the reverse: fur pixels that VANISH from the start-spot box
    between baseline and rest, proving the dog really walked away

Dog fur colours (from #dogArt): tan body #e0a458, brown ears #8d5a2b,
dark-brown eye spot #a06a35. The sandy path is a similar tan, so only
CHANGED pixels count — static path pixels cancel out in the diff.

Thresholds are deliberately low (300 / 3000 / 1000 px): a real dog is
~218x218 px with tens of thousands of fur pixels, so a pass needs the
dog unmistakably present, while a missing or swallowed dog scores ~0.
"""
import sys
from pathlib import Path
from PIL import Image

D = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/infront-verify")
# rest lefts (div left edge, % stage width) and start lefts, from game.js
REST_LEFT = [77, 81, 83, 79]
START_LEFT = [10, 45, 18, 35]
DOG_W_PCT = 17          # landscape dog width, % of stage width
DOG_H_PCT = DOG_W_PCT * 16 / 9   # 30.2% of stage height (aspect 1, 16:9 stage)
DOG_BOTTOM = 10         # % of stage height
HOUSE = {"left": 76, "top": 38, "width": 18, "height": 26}  # stage %

def is_dog_tan(r, g, b):
    # body #e0a458 (224,164,88), snout #f7d9a8, back spot #b07a3e
    return r > 190 and 130 <= g <= 205 and 60 <= b <= 160 and r > g + 25

def is_dog_brown(r, g, b):
    # floppy ears #8d5a2b (141,90,43), eye spot #a06a35
    return 95 <= r <= 185 and 50 <= g <= 125 and 20 <= b <= 85 and r > g + 20

def is_dog(r, g, b):
    return is_dog_tan(r, g, b) or is_dog_brown(r, g, b)

def bbox(pts):
    if not pts:
        return None
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    return (min(xs), max(xs), min(ys), max(ys))

ok_all = True
for rnd in range(4):
    base = Image.open(D / f"base_r{rnd}.png").convert("RGB")
    rest = Image.open(D / f"rest_r{rnd}.png").convert("RGB")
    W, H = rest.size
    bp, pp = base.load(), rest.load()
    # dog rest bounding box, in screenshot px
    dog_l = REST_LEFT[rnd] / 100 * W
    dog_r = (REST_LEFT[rnd] + DOG_W_PCT) / 100 * W
    dog_t = (100 - (DOG_BOTTOM + DOG_H_PCT)) / 100 * H
    dog_b = (100 - DOG_BOTTOM) / 100 * H
    # house box, in screenshot px
    hs_l = HOUSE["left"] / 100 * W
    hs_r = (HOUSE["left"] + HOUSE["width"]) / 100 * W
    hs_t = HOUSE["top"] / 100 * H
    hs_b = (HOUSE["top"] + HOUSE["height"]) / 100 * H
    # overlap of the dog box with the house box
    ov_l, ov_r = max(dog_l, hs_l), min(dog_r, hs_r)
    ov_t, ov_b = max(dog_t, hs_t), min(dog_b, hs_b)
    # dog start-spot box (where the baseline dog sits)
    st_l = START_LEFT[rnd] / 100 * W
    st_r = (START_LEFT[rnd] + DOG_W_PCT) / 100 * W
    in_overlap, in_dogbox, gone_from_start = [], [], []
    for y in range(H):
        for x in range(W):
            pr, pg, pb = pp[x, y]
            br, bg, bb = bp[x, y]
            fur_rest = is_dog(pr, pg, pb)
            fur_base = is_dog(br, bg, bb)
            if fur_rest and not fur_base:
                if ov_l <= x < ov_r and ov_t <= y < ov_b:
                    in_overlap.append((x, y))
                if dog_l <= x < dog_r and dog_t <= y < dog_b:
                    in_dogbox.append((x, y))
            if fur_base and not fur_rest:
                if st_l <= x < st_r and dog_t <= y < dog_b:
                    gone_from_start.append((x, y))
    ob, db = bbox(in_overlap), bbox(in_dogbox)
    overlap_ok = len(in_overlap) >= 300
    dogbox_ok = len(in_dogbox) >= 3000
    moved_ok = len(gone_from_start) >= 1000
    ok = overlap_ok and dogbox_ok and moved_ok
    ok_all &= ok
    print(f"--- round {rnd} (rest left {REST_LEFT[rnd]}%, start left {START_LEFT[rnd]}%) ---")
    print(f"  dog fur overlapping the HOUSE area : {len(in_overlap):6d}px  bbox={ob}  {'OK' if overlap_ok else 'FAIL'}  (need >= 300)")
    print(f"  dog fur in the whole rest box      : {len(in_dogbox):6d}px  bbox={db}  {'OK' if dogbox_ok else 'FAIL'}  (need >= 3000)")
    print(f"  dog fur vanished from start spot   : {len(gone_from_start):6d}px  {'OK' if moved_ok else 'FAIL'}  (need >= 1000)")
    print(f"  round verdict: {'PASS' if ok else 'FAIL'}")
print()
print("OVERALL:", "PASS - the dog is visibly standing in front of the house in all 4 rounds"
      if ok_all else "FAIL - see rounds above")
sys.exit(0 if ok_all else 1)
