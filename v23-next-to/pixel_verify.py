#!/usr/bin/env python3
"""Pixel-verify the next-to prototype's find state with a real headless
Chromium (renders the actual HTML/CSS/SVG, unlike the DOM stub).

For each round 0-3:
  - set up the round via the game's own setupRound (horse at its start spot)
  - screenshot a baseline (horse far from the flower)
  - move the horse to its rest position beside the flower via the game's
    own restPosition/setHorse, add the find-phase glow (frozen, so the
    pulse cannot shift pixels between shots) and freeze the SMIL tail wag
  - screenshot the find state

Also takes one extra screenshot (find_glow_r0.png) with the glow pulse
LEFT RUNNING, for a visual check of the real find state.

Usage: python3 pixel_verify.py [outdir]
Writes outdir/base_r{N}.png, outdir/find_r{N}.png, outdir/find_glow_r0.png
and prints the rest positions used.
"""
import base64, json, subprocess, sys, time, urllib.request
from pathlib import Path

import websocket  # websocket-client

CHROME = str(Path.home() / ".cache/ms-playwright/chromium_headless_shell-1255"
             / "chrome-headless-shell-linux64" / "chrome-headless-shell")
URL = "http://localhost:8134/index.html"
WIN = "1280,720"

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/nextto-verify")
OUT.mkdir(parents=True, exist_ok=True)

# ---- launch chrome headless shell with remote debugging ----
chrome = subprocess.Popen([
    CHROME, "--headless", "--no-sandbox", "--disable-gpu",
    "--hide-scrollbars", f"--window-size={WIN}",
    "--remote-debugging-port=9234", "--remote-debugging-address=127.0.0.1",
    "about:blank",
], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

try:
    # wait for devtools http endpoint
    target = None
    for _ in range(50):
        try:
            with urllib.request.urlopen("http://127.0.0.1:9234/json/list", timeout=1) as r:
                targets = json.load(r)
            pages = [t for t in targets if t.get("type") == "page"]
            if pages:
                target = pages[0]
                break
        except Exception:
            pass
        time.sleep(0.2)
    if not target:
        raise RuntimeError("devtools endpoint did not come up")

    ws = websocket.create_connection(target["webSocketDebuggerUrl"], timeout=30)
    mid = [0]

    def send(method, params=None):
        mid[0] += 1
        i = mid[0]
        ws.send(json.dumps({"id": i, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(ws.recv())
            if msg.get("id") == i:
                if "error" in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})

    def evaluate(expr):
        res = send("Runtime.evaluate", {"expression": expr, "returnByValue": True})
        if res.get("exceptionDetails"):
            raise RuntimeError(f"eval {expr[:80]!r}: {res['exceptionDetails']}")
        return res.get("result", {}).get("value")

    def screenshot(name):
        res = send("Page.captureScreenshot", {"format": "png"})
        data = base64.b64decode(res["data"])
        p = OUT / name
        p.write_bytes(data)
        return p

    send("Page.enable")
    send("Runtime.enable")
    send("Emulation.setDeviceMetricsOverride",
         {"width": 1280, "height": 720, "deviceScaleFactor": 1, "mobile": False})
    send("Page.navigate", {"url": URL})
    # wait for load
    for _ in range(100):
        msg = json.loads(ws.recv())
        if msg.get("method") == "Page.loadEventFired":
            break
    time.sleep(0.5)
    print("restPosition:", evaluate("typeof restPosition"))
    print("ROUNDS:", evaluate("JSON.stringify(ROUNDS)"))

    # deterministic: hide the overlays so the stage is fully visible
    evaluate("document.getElementById('startOverlay').classList.add('hidden')")
    evaluate("document.getElementById('celebrateOverlay').classList.add('hidden')")
    # freeze SMIL (tail wag, princess wave) so nothing moves between shots
    evaluate("document.querySelectorAll('svg').forEach(s=>{try{s.pauseAnimations()}catch(e){}})")

    for r in range(4):
        # baseline: round set up, horse at its start spot.
        # NOTE: setupRound moves the flower/horse with a 1s CSS transition,
        # so the baseline must wait for them to SETTLE — otherwise the
        # flower is mid-move and the diff picks up scene edge pixels as
        # false positives. 1.3s > the 1s transition.
        evaluate(f"setupRound({r});")
        time.sleep(1.3)
        screenshot(f"base_r{r}.png")
        # find state: horse at its rest position beside the flower, glowing
        rest = evaluate(
            f"(()=>{{const rest = restPosition(ROUNDS[{r}].flower, horseWPct(), ROUNDS[{r}].side);"
            f" setHorse(rest.left, rest.bottom); return JSON.stringify(rest);}})()")
        print(f"round {r}: rest = {rest}")
        evaluate("document.getElementById('horse').classList.add('glow')")
        # freeze the glow pulse at scale 1 so it cannot shift horse pixels
        evaluate("document.getElementById('horse').style.animation='none'")
        time.sleep(1.3)
        screenshot(f"find_r{r}.png")
        print(f"round {r}: baseline + find screenshots saved")
        # unfreeze for the next round's setup
        evaluate("document.getElementById('horse').style.animation=''")

    # one extra shot: round 0 find state with the glow pulse RUNNING,
    # the real find state as a child would see it
    evaluate("setupRound(0);")
    time.sleep(1.3)
    evaluate("(()=>{const rest = restPosition(ROUNDS[0].flower, horseWPct(), ROUNDS[0].side);"
            " setHorse(rest.left, rest.bottom);})()")
    evaluate("document.getElementById('horse').classList.add('glow')")
    time.sleep(1.3)
    screenshot("find_glow_r0.png")
    print("find_glow_r0.png saved (glow pulse running)")
    ws.close()
finally:
    chrome.terminate()
    try:
        chrome.wait(timeout=5)
    except Exception:
        chrome.kill()
print("done ->", OUT)
