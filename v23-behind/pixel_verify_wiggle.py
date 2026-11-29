#!/usr/bin/env python3
"""Capture the hidden state WITH the peek pulse animation running, frozen
at its extreme phases, so the pixel counts prove robustness:
  - 600ms (50% of the 1.2s cycle): bits at max scale (1.05) + lowest
    opacity (0.88) -> the bits are at their LARGEST, i.e. closest to the
    trunk on both sides
  - 0ms: bits at scale 1.0, full opacity (the resting state)
The pulse is opacity + scale only (no translate), so unlike the old
wiggle it cannot slide a bit toward the trunk; the max-scale phase is
still checked as the worst case.
For each round, capture both phases. The pulse is paused at that phase
via getAnimations().currentTime so the screenshot is deterministic.
"""
import base64, json, subprocess, sys, time, urllib.request
from pathlib import Path
import websocket

CHROME = str(Path.home() / ".cache/ms-playwright/chromium_headless_shell-1255"
             / "chrome-headless-shell-linux64" / "chrome-headless-shell")
URL = "http://localhost:8123/index.html"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/peek-wiggle")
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
    # freeze the pulse at a given phase (ms into the 1.2s cycle) for both bits
    def set_phase(ms):
        evaluate(
            "document.querySelectorAll('.peekBit').forEach(el=>{"
            "el.getAnimations().forEach(a=>{a.pause(); a.currentTime=%d;});});" % ms)
    for r in range(4):
        # NOTE: setupRound moves the tree with a 1s CSS transition — wait
        # for it to SETTLE before the baseline, or the diff picks up the
        # moving tree / uncovered scene pixels as false positives.
        evaluate(f"setupRound({r}); hidePeek();")
        time.sleep(1.3)
        screenshot(f"base_r{r}.png")
        evaluate(f"showPeek(ROUNDS[{r}].tree);")
        time.sleep(0.5)
        for phase, tag in [(600, "pulse_max"), (0, "pulse_min")]:
            set_phase(phase)
            time.sleep(0.15)
            screenshot(f"peek_r{r}_{tag}.png")
        print(f"round {r}: base + 2 pulse-phase screenshots saved")
    ws.close()
finally:
    chrome.terminate()
    try: chrome.wait(timeout=5)
    except Exception: chrome.kill()
print("done ->", OUT)
