"""เปิดคู่มือ BC Ai Account ในเครื่องด้วย python preview.py แล้วเข้า http://localhost:8765/"""

from pathlib import Path
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


ROOT = Path(__file__).resolve().parent
PORT = 8765
URL = f"http://localhost:{PORT}/"
PAGE = re.compile(r"(?:index|(?:accounting|costing|flow|inventory|overview)/[a-z0-9_-]+)\.html")
ASSETS = {"assets/global.css", "assets/theme.js"}
TYPES = {".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mp3": "audio/mpeg"}
MOTION = "flow-motion/"
MOTION_FILE = re.compile(r"index\.html|sounds/[a-z]+\.mp3|voice/[0-9a-f]{16}\.mp3|_next/static/(?:[A-Za-z0-9_~-][A-Za-z0-9._~-]*/)*[A-Za-z0-9_~-][A-Za-z0-9._~-]*\.(?:js|css)")
MOTION_HELP = "ยังไม่ได้สร้างหน้าภาพเคลื่อนไหว ให้รัน npm install และ npm run build ในโฟลเดอร์ flow-motion ก่อน"


def allowed(name):
    return name in ASSETS or PAGE.fullmatch(name) is not None


def source(name):
    """ไฟล์จริงของชื่อที่ขอ หรือ None ถ้าไม่เปิดให้ดู หน้าภาพเคลื่อนไหวอ่านจากผล build เท่านั้น"""
    if name.startswith(MOTION):
        part = name.removeprefix(MOTION) or "index.html"
        return ROOT / MOTION / "out" / part if MOTION_FILE.fullmatch(part) else None
    return ROOT / name if allowed(name) else None


class Preview(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.headers.get("Host", "").lower() != f"localhost:{PORT}":
            return self.send_error(403)
        name = self.path.partition("?")[0].removeprefix("/") or "index.html"
        wanted = source(name)
        if wanted is None:
            return self.send_error(404)
        try:
            file = wanted.resolve(strict=True)
            if not file.is_relative_to(ROOT) or file != wanted:
                return self.send_error(404)
            data = file.read_bytes()
        except (OSError, RuntimeError):
            return self.send_error(404, explain=MOTION_HELP if name == MOTION else None)
        self.send_response(200)
        kind = TYPES[file.suffix]
        self.send_header("Content-Type", kind + ("; charset=utf-8" if kind.startswith("text/") else ""))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        # หน้าภาพเคลื่อนไหวต้องโหลดไฟล์เสียงของตัวเอง หน้าคู่มือไม่ต้องต่อที่ใด
        connect = "connect-src 'self'; " if name.startswith(MOTION) else ""
        self.send_header("Content-Security-Policy", f"default-src 'none'; {connect}style-src 'self' 'unsafe-inline'; "
                         "script-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                         "base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
        self.end_headers()
        if self.command == "GET":
            try:
                self.wfile.write(data)
            except ConnectionError:
                pass

    do_HEAD = do_GET


if __name__ == "__main__":
    with ThreadingHTTPServer(("localhost", PORT), Preview) as server:
        print(f"เปิดคู่มือที่ {URL}  กด Ctrl+C เพื่อหยุด", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
