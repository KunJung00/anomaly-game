"""Build one or more characters through headless Chrome and write assets/characters/<file>.glb.
Usage: python3 tools/characters/export.py 01 [02 ...]   (run from the project root)"""
import base64, http.server, json, socketserver, sys, threading, os
from playwright.sync_api import sync_playwright

ROOT = os.getcwd()
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(self, *a): pass
srv = socketserver.TCPServer(("127.0.0.1", 0), H); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
os.makedirs("assets/characters", exist_ok=True)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox","--use-gl=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    for cid in sys.argv[1:]:
        pg = b.new_page()
        logs = []
        pg.on("console", lambda m: logs.append(m.text)); pg.on("pageerror", lambda e: logs.append("PAGEERROR " + str(e)))
        pg.goto(f"http://127.0.0.1:{port}/tools/characters/build.html?id={cid}")
        pg.wait_for_function("window.__done === true", timeout=60000)
        err = pg.evaluate("window.__error")
        if err: print(cid, "ERROR", err, logs); continue
        data = base64.b64decode(pg.evaluate("window.__glb")); name = pg.evaluate("window.__file")
        open(f"assets/characters/{name}.glb", "wb").write(data)
        print(cid, name, len(data), "bytes", json.dumps(pg.evaluate("window.__info")))
        pg.close()
    b.close()
