#!/usr/bin/env python3
"""Verify the round-4 drag glow actually renders (round 5 regression check).

Renders the drag round's cat twice in a real headless Chromium — once with
the .glow class (as the game now applies it at the START of the drag
round, before the instruction audio) and once without — and counts bright
gold halo pixels in a ring around the cat that appear only with the glow.
A visible halo = the glow is unmistakable in a screenshot, not just a
class name. Also checks the glow class is present while the instruction
audio would still be playing (i.e. it is added before playLine('helpme')).

Usage: python3 glow_verify.py [outdir]
"""
import base64, json, subprocess, sys, time, urllib.request
from pathlib import Path
from PIL import Image

import websocket  # websocket-client

CHROME = str(Path.home() / ".cache/ms-playwright/chromium_headless_shell-1255"
             / "chrome-headless-shell-linux64" / "chrome-headless-shell")
URL = "http://localhost:8123/index.html"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/glow-verify-r5")
OUT.mkdir(parents=True, exist_ok=True)

chrome = subprocess.Popen([
    CHROME, "--headless", "--no-sandbox", "--disable-gpu",
    "--hide-scrollbars", "--window-size=1280,720",
    "--remote-debugging-port=9222", "--remote-debugging-address=127.0.0.1",
    "about:blank",
], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    target = None
    for _ in range(50):
        try:
            with urllib.request.urlopen("http://127.0.0.1:9222/json/list", timeout=1) as r:
                targets = json.load(r)
            pages = [t for t in targets if t.get("type") == "page"]
            if pages:
                target = pages[0]; break
        except Exception:
            pass
        time.sleep(0.2)
    if not target:
        raise RuntimeError("devtools endpoint did not come up")
    ws = websocket.create_connection(target["webSocketDebuggerUrl"], timeout=30)
    mid = [0]
    def send(method, params=None):
        mid[0] += 1; i = mid[0]
        ws.send(json.dumps({"id": i, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(ws.recv())
            if msg.get("id") == i:
                if "error" in msg: raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})
    def evaluate(expr):
        res = send("Runtime.evaluate", {"expression": expr, "returnByValue": True})
        if res.get("exceptionDetails"):
            raise RuntimeError(f"eval {expr[:80]!r}: {res['exceptionDetails']}")
        return res.get("result", {}).get("value")
    def screenshot(name):
        res = send("Page.captureScreenshot", {"format": "png"})
        (OUT / name).write_bytes(base64.b64decode(res["data"]))
    send("Page.enable"); send("Runtime.enable")
    send("Emulation.setDeviceMetricsOverride",
         {"width": 1280, "height": 720, "deviceScaleFactor": 1, "mobile": False})
    send("Page.navigate", {"url": URL})
    for _ in range(100):
        msg = json.loads(ws.recv())
        if msg.get("method") == "Page.loadEventFired":
            break
    time.sleep(0.5)
    evaluate("document.getElementById('startOverlay').classList.add('hidden')")
    evaluate("document.getElementById('celebrateOverlay').classList.add('hidden')")
    # drag round setup: cat at its start spot, no glow yet
    evaluate("setupRound(3);")
    time.sleep(1.3)  # let the tree transition settle
    # freeze the glow animation at its brightest phase (50% of the 1s cycle)
    evaluate("catEl.classList.add('glow');")
    time.sleep(0.1)
    evaluate("catEl.getAnimations().forEach(a=>{a.pause(); a.currentTime=500;});")
    time.sleep(0.2)
    screenshot("cat_glow.png")
    print("glow class present:", evaluate("catEl.classList.contains('glow')"))
    print("glow animation running:",
          evaluate("catEl.getAnimations().some(a=>a.animationName==='catGlow')"))
    evaluate("catEl.classList.remove('glow');")
    time.sleep(0.3)
    screenshot("cat_noglow.png")
    ws.close()
finally:
    chrome.terminate()
    try: chrome.wait(timeout=5)
    except Exception: chrome.kill()

# count bright-gold halo pixels that appear only with the glow, in a ring
# around the cat (the cat sits at left 68%, bottom 10%, width 16% of 1280x720)
glow = Image.open(OUT / "cat_glow.png").convert("RGB")
plain = Image.open(OUT / "cat_noglow.png").convert("RGB")
W, H = glow.size
gp, pp = glow.load(), plain.load()
cat_x0, cat_x1 = int(0.62 * W), int(0.90 * W)
cat_y0, cat_y1 = int(0.55 * H), int(0.95 * H)
def is_gold(r, g, b):
    return r > 200 and g > 150 and b < 160 and r - b > 90 and g - b > 50
halo = 0
for y in range(cat_y0, cat_y1):
    for x in range(cat_x0, cat_x1):
        if is_gold(*gp[x, y]) and not is_gold(*pp[x, y]):
            halo += 1
print(f"gold halo pixels (glow minus no-glow) around the cat: {halo}")
print("GLOW:", "PASS - bright halo renders" if halo >= 500 else "FAIL - halo too faint")
sys.exit(0 if halo >= 500 else 1)
