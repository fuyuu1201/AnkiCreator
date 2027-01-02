#!/usr/bin/env bash
set -euo pipefail

APP_NAME="AnkiCreator"
START_PORT=8000
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="${SCRIPT_DIR}/app"

if [ ! -d "$APP_DIR" ]; then
    echo "Error: Could not find '${APP_DIR}'."
    echo "Make sure the full ${APP_NAME} folder was extracted before launching."
    exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
    echo "Error: Python 3 is required to start the local ${APP_NAME} server."
    echo "Install Python 3 using your distribution's package manager (e.g., sudo apt install python3)."
    exit 1
fi

exec python3 - "$APP_NAME" "$APP_DIR" "$START_PORT" <<'PYEOF'
import functools
import http.server
import os
import shutil
import subprocess
import sys

app_name = sys.argv[1]
app_dir = os.path.abspath(sys.argv[2])
start_port = int(sys.argv[3])

MIME_TYPES = {
    ".mjs": "text/javascript; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".wasm": "application/wasm",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".ogg": "audio/ogg",
    ".wav": "audio/wav",
    ".flac": "audio/flac",
    ".webm": "audio/webm",
}


class AppRequestHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, **MIME_TYPES}

    def guess_type(self, path):
        _, ext = os.path.splitext(path)
        mime = MIME_TYPES.get(ext.lower())
        if mime:
            return mime
        return super().guess_type(path)


class LocalHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = False
    daemon_threads = True


handler = functools.partial(AppRequestHandler, directory=app_dir)
server = None
chosen_port = None

for port in range(start_port, start_port + 100):
    try:
        server = LocalHTTPServer(("127.0.0.1", port), handler)
        chosen_port = port
        break
    except OSError:
        continue

if server is None or chosen_port is None:
    print(f"Error: No free port found between {start_port} and {start_port + 99} on 127.0.0.1.", file=sys.stderr)
    sys.exit(1)

url = f"http://127.0.0.1:{chosen_port}/"
print("============================================================")
print(f"  {app_name} — Local server running")
print(f"  Serving : {app_dir}")
print(f"  URL     : {url}")
print("  Press Ctrl+C to stop the server.")
print("============================================================")
sys.stdout.flush()

if not os.environ.get("NO_BROWSER") and shutil.which("xdg-open"):
    try:
        subprocess.Popen(["xdg-open", url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception:
        pass

try:
    server.serve_forever()
except KeyboardInterrupt:
    print(f"\n{app_name} server stopped.")
finally:
    server.server_close()
PYEOF
