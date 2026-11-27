"""Local preview server for site/, with live reload.

Serves site/ the way GitHub Pages does (clean URLs, 404.html for unknown
paths) and reloads the open browser tab whenever a file under site/
changes. Standard library only, so there is nothing to install.

    python3 scripts/serve.py [--port 8000] [--no-open]

How the reload works: every HTML response gets a small script that keeps
an EventSource open on /__reload. That endpoint checks the newest mtime
under site/ twice a second and sends a "reload" event when it changes.
"""

import argparse
import http.server
import time
import webbrowser
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "site"
RELOAD_PATH = "/__reload"
RELOAD_SNIPPET = (
    b"<script>new EventSource('" + RELOAD_PATH.encode() + b"')"
    b".onmessage=()=>location.reload()</script>"
)


def latest_mtime() -> float:
    return max((p.stat().st_mtime for p in SITE.rglob("*") if p.is_file()), default=0)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE), **kwargs)

    def log_message(self, fmt, *args):
        if not self.path.startswith(RELOAD_PATH):
            super().log_message(fmt, *args)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path.startswith(RELOAD_PATH):
            return self.stream_reloads()

        target = self.resolve(self.path.split("?", 1)[0].split("#", 1)[0])
        if target is None:
            return self.send_html(SITE / "404.html", status=404)
        if target.suffix == ".html":
            return self.send_html(target)
        return super().do_GET()

    def resolve(self, url_path: str) -> Path | None:
        """Map a URL path to a file the way GitHub Pages does."""
        path = Path(self.translate_path(url_path))
        if path.is_dir():
            if not url_path.endswith("/"):
                # Let the base class redirect /foo to /foo/.
                return path
            path = path / "index.html"
        elif not path.exists() and path.with_suffix(".html").is_file():
            path = path.with_suffix(".html")
        return path if path.exists() else None

    def send_html(self, path: Path, status: int = 200):
        body = path.read_bytes().replace(b"</body>", RELOAD_SNIPPET + b"</body>", 1)
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def stream_reloads(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        seen = latest_mtime()
        try:
            while True:
                time.sleep(0.5)
                now = latest_mtime()
                if now != seen:
                    self.wfile.write(b"data: reload\n\n")
                    self.wfile.flush()
                    return
                # A comment line keeps the connection alive and notices
                # closed tabs, so their threads end.
                self.wfile.write(b": ping\n\n")
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-open", action="store_true", help="don't open a browser tab")
    args = parser.parse_args()

    server = http.server.ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    server.daemon_threads = True
    url = f"http://localhost:{args.port}/"
    print(f"Serving {SITE} at {url} (live reload on). Ctrl+C to stop.")
    if not args.no_open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()


if __name__ == "__main__":
    main()
