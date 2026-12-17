"""Load a GLB with GLTFLoader in headless Chrome, print checks, save views to /tmp/char_<file>_<view>.png
Usage: python3 tools/characters/verify.py 01_the_wanderer   (from the project root)"""
import base64, http.server, json, socketserver, sys, threading, os
from playwright.sync_api import sync_playwright
ROOT = os.getcwd()
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(self, *a): pass
srv = socketserver.TCPServer(("127.0.0.1", 0), H); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
shots = [("front", None, 0), ("side", None, 0), ("back", None, 0), ("three", "Walk", 0.25), ("three", "Run", 0.15)]
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox","--use-gl=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    for f in sys.argv[1:]:
        pg = b.new_page(viewport={"width": 420, "height": 640}); errs = []
        pg.on("console", lambda m: errs.append(m.text) if m.type in ("error", "warning") else None); pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"http://127.0.0.1:{port}/tools/characters/verify.html?file={f}")
        pg.wait_for_function("window.__ready === true || window.__checks", timeout=60000); pg.wait_for_timeout(500)
        print(f, json.dumps(pg.evaluate("window.__checks")), "ERRORS", errs)
        for view, clip, t in shots:
            url = pg.evaluate("([v,c,t])=>window.__shoot(v,c,t)", [view, clip, t])
            name = f"/tmp/char_{f}_{view}{'_'+clip if clip else ''}.png"
            open(name, "wb").write(base64.b64decode(url.split(",")[1]))
        if len(sys.argv) > 0:
            for nm, (view, y, d, *xs) in {"face_front": ("front", 1.66, 0.9), "face_three": ("three", 1.66, 0.9), "hand": ("front", 0.97, 0.6, 0.47), "torso": ("three", 1.2, 2.2)}.items():
                url = pg.evaluate("([v,y,d,x])=>window.__close(v,y,d,x)", [view, y, d, (xs[0] if xs else 0)])
                open(f"/tmp/char_{f}_{nm}.png", "wb").write(base64.b64decode(url.split(",")[1]))
        pg.close()
    b.close()
