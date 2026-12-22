"""在這台電腦試用：開 http://127.0.0.1:8790/ ，同時自動備份。只有這台電腦連得到。"""
import functools
import os
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

if __package__:
    from . import backup, sync_modules
    from .common import ROOT
else:
    import backup
    import sync_modules
    from common import ROOT


class Handler(SimpleHTTPRequestHandler):
    # Windows 的登錄檔有時會把 .js 當成純文字，所以在這裡寫死
    extensions_map = {"": "application/octet-stream", ".html": "text/html; charset=utf-8",
                      ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".webp": "image/webp"}

    def do_GET(self):
        name = self.path.split("?")[0].lstrip("/")
        if name and not backup.ALLOWED.match(name):                     # 只給程式檔，資料夾裡的其他東西一律不給
            self.send_error(404)
            return
        super().do_GET()

    def do_HEAD(self):
        self.send_error(405)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    allow_reuse_address = os.name != "nt"                               # Windows 上這個選項會讓兩個程式搶同一個埠號


def main():
    first = int(os.environ.get("REPORT_PORT", "8790"))
    server = None
    for port in range(first, first + 10):
        try:
            server = Server(("127.0.0.1", port), functools.partial(Handler, directory=ROOT))
            break
        except OSError:
            continue
    if server is None:
        sys.exit(f"✕ 開不起來：{first}～{first + 9} 的連接埠都被占用了。請關掉其他黑色視窗再試。")
    url = f"http://127.0.0.1:{port}/"
    print("矯正報告：", url, "（關掉這個視窗就會結束）", flush=True)
    try:
        sys.argv = [sys.argv[0], "--check"]
        sync_modules.main()
    except (OSError, RuntimeError) as e:
        print("模組檢查失敗：", e, flush=True)
    if not os.environ.get("REPORT_NO_BACKUP"):
        backup.start_background()
    if not os.environ.get("REPORT_NO_BROWSER"):
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    server.serve_forever()


if __name__ == "__main__":
    main()
