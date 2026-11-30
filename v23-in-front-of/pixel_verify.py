#!/usr/bin/env python3
"""Pixel-verify the in-front-of prototype's find state with a real headless
Chromium (renders the actual HTML/CSS/SVG, unlike the DOM stub).

For each round 0-3:
  - baseline: the game's own setupRound (dog at its start spot, visible)
  - rest shot: the dog moved to restPosition (in front of the house) with
    the find-state glow on, via the game's own setDog/restPosition
  - screenshot both; pixel_check.py diffs them and counts dog-fur pixels
    that appear ONLY in the rest shot, inside the house area and inside
    the dog's rest bounding box.

Usage: python3 pixel_verify.py [outdir]
Writes outdir/rest_r{N}.png, outdir/base_r{N}.png and prints progress.

Server must already be running on http://localhost:8135/ (the game dir).
Uses CDP port 9235 — NOT 9222 (other words are built in parallel).
"""
import base64, json, subprocess, sys, time, urllib.request
from pathlib import Path

import websocket  # websocket-client (pip install --break-system-packages websocket-client)

CHROME = str(Path.home() / ".cache/ms-playwright/chromium_headless_shell-1255"
             / "chrome-headless-shell-linux64" / "chrome-headless-shell")
URL = "http://localhost:8135/index.html"
WIN = "1280,720"

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/infront-verify")
OUT.mkdir(parents=True, exist_ok=True)

# ---- launch chrome headless shell with remote debugging ----
chrome = subprocess.Popen([
    CHROME, "--headless", "--no-sandbox", "--disable-gpu",
    "--hide-scrollbars", f"--window-size={WIN}",
    "--remote-debugging-port=9235", "--remote-debugging-address=127.0.0.1",
    "about:blank",
], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

try:
    # wait for devtools http endpoint
    target = None
    for _ in range(50):
        try:
            with urllib.request.urlopen("http://127.0.0.1:9235/json/list", timeout=1) as r:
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
    print("HOUSE_ZONE:", evaluate("JSON.stringify(HOUSE_ZONE)"))

    # hide the overlays so the stage is fully visible
    evaluate("document.getElementById('startOverlay').classList.add('hidden')")
    evaluate("document.getElementById('celebrateOverlay').classList.add('hidden')")

    for r in range(4):
        # baseline: dog at its start spot (setupRound places it there).
        # NOTE: setupRound moves the dog with a 1s CSS transition, so the
        # baseline must wait for the dog to SETTLE — otherwise the dog is
        # mid-walk and the diff picks up edge pixels as false positives.
        evaluate(f"setupRound({r});")
        time.sleep(1.3)
        screenshot(f"base_r{r}.png")
        # find state: dog at rest in front of the house, glowing, via the
        # game's own restPosition + setDog
        evaluate(f"window._rest = restPosition({r}, dogWPct()); setDog(window._rest.left, window._rest.bottom);"
                 f" document.getElementById('dog').classList.add('glow');")
        time.sleep(1.3)
        screenshot(f"rest_r{r}.png")
        print(f"round {r}: baseline + rest screenshots saved")
    ws.close()
finally:
    chrome.terminate()
    try:
        chrome.wait(timeout=5)
    except Exception:
        chrome.kill()
print("done ->", OUT)
