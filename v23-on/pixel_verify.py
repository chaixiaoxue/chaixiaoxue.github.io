#!/usr/bin/env python3
"""Pixel-verify the on prototype's find state with a real headless
Chromium (renders the actual HTML/CSS/SVG, unlike the DOM stub).

For each round 0-3:
  - set up the find state via the game's own setupRound/setDogRest
    (dog sitting on top of the rock, fully visible)
  - screenshot (dog on rock) and a baseline (dog hidden via opacity)
  - pixel_check.py then diffs them and counts dog-orange pixels that
    appear ONLY with the dog shown, and checks they sit above the
    rock's top edge, centred on the rock.

Usage: python3 pixel_verify.py [outdir]
Writes outdir/find_r{N}.png, outdir/base_r{N}.png and prints status.

Ports: HTTP 8133, CDP 9233 (other words are built in parallel on
8123/9222 — do not use those).
"""
import base64, json, subprocess, sys, time, urllib.request
from pathlib import Path

import websocket  # websocket-client

CHROME = str(Path.home() / ".cache/ms-playwright/chromium_headless_shell-1255"
             / "chrome-headless-shell-linux64" / "chrome-headless-shell")
URL = "http://localhost:8133/index.html"
WIN = "1280,720"

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/on-verify")
OUT.mkdir(parents=True, exist_ok=True)

# ---- launch chrome headless shell with remote debugging ----
chrome = subprocess.Popen([
    CHROME, "--headless", "--no-sandbox", "--disable-gpu",
    "--hide-scrollbars", f"--window-size={WIN}",
    "--remote-debugging-port=9233", "--remote-debugging-address=127.0.0.1",
    "about:blank",
], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

try:
    # wait for devtools http endpoint
    target = None
    for _ in range(50):
        try:
            with urllib.request.urlopen("http://127.0.0.1:9233/json/list", timeout=1) as r:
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

    # hide the start overlay so the stage is fully visible
    evaluate("document.getElementById('startOverlay').classList.add('hidden')")
    evaluate("document.getElementById('celebrateOverlay').classList.add('hidden')")

    for r in range(4):
        # find state: rock placed, dog sitting on top of it.
        # NOTE: setupRound/setDogRest move things with a 1s CSS transition,
        # so the screenshots must wait for everything to SETTLE — otherwise
        # the dog/rock are mid-move and the diff picks up scene edge pixels
        # as false positives. 1.5s > the 1s transition.
        evaluate(f"setupRound({r}); setDogRest(ROUNDS[{r}].rock);")
        time.sleep(1.5)
        # baseline: same scene, dog hidden (opacity transition is 0.3s)
        evaluate("document.getElementById('dog').style.opacity='0';")
        time.sleep(0.5)
        screenshot(f"base_r{r}.png")
        # find state: dog visible, sitting on the rock
        evaluate("document.getElementById('dog').style.opacity='';")
        time.sleep(0.5)
        screenshot(f"find_r{r}.png")
        print(f"round {r}: baseline + find screenshots saved")
    ws.close()
finally:
    chrome.terminate()
    try:
        chrome.wait(timeout=5)
    except Exception:
        chrome.kill()
print("done ->", OUT)
