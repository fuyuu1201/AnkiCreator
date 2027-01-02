@echo off
setlocal EnableExtensions

set "APP_NAME=AnkiCreator"
set "START_PORT=8000"
set "SCRIPT_DIR=%~dp0"
if "%SCRIPT_DIR:~-1%"=="\" set "SCRIPT_DIR=%SCRIPT_DIR:~0,-1%"
set "APP_DIR=%SCRIPT_DIR%\app"
set "LAUNCHER_BAT=%~f0"

if not exist "%APP_DIR%\index.html" (
    echo Error: Could not find "%APP_DIR%\index.html".
    echo Make sure the full %APP_NAME% folder was extracted before launching.
    pause
    exit /b 1
)

title %APP_NAME% Local Server

rem Check for real Python 3 (rejecting the Microsoft Store stub)
set "PY_CMD="
py -3 -c "import http.server, sys; raise SystemExit(0 if sys.version_info >= (3, 7) else 1)" >nul 2>&1
if not errorlevel 1 (
    set "PY_CMD=py -3"
) else (
    python -c "import http.server, sys; raise SystemExit(0 if sys.version_info >= (3, 7) else 1)" >nul 2>&1
    if not errorlevel 1 set "PY_CMD=python"
)

if defined PY_CMD (
    %PY_CMD% -c "import os, pathlib, re; raw = pathlib.Path(os.environ['LAUNCHER_BAT']).read_text(encoding='utf-8'); m1 = '^#__' + 'PYTHON_SERVER__\r?$'; m2 = '^#__' + 'POWERSHELL_FALLBACK__\r?$'; src = re.split(m2, re.split(m1, raw, maxsplit=1, flags=re.M)[1], maxsplit=1, flags=re.M)[0]; exec(compile(src, os.environ['LAUNCHER_BAT'], 'exec'), {'__name__': '__main__'})"
    exit /b %ERRORLEVEL%
)

echo Python 3 not found. Starting built-in Windows PowerShell server...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$raw = Get-Content -LiteralPath $env:LAUNCHER_BAT -Raw; $marker = '(?m)^#__' + 'POWERSHELL_FALLBACK__\r?$'; $parts = (New-Object System.Text.RegularExpressions.Regex $marker).Split($raw, 2); if ($parts.Count -lt 2) { Write-Error 'Fallback server block missing.'; exit 1 }; & ([ScriptBlock]::Create($parts[1]))"
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" pause
exit /b %RC%

#__PYTHON_SERVER__
import functools
import http.server
import os
import sys
import webbrowser

app_name = os.environ["APP_NAME"]
app_dir = os.path.abspath(os.environ["APP_DIR"])
start_port = int(os.environ["START_PORT"])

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
print(f"  {app_name} - Local server running")
print(f"  Serving : {app_dir}")
print(f"  URL     : {url}")
print("  Press Ctrl+C in this window to stop the server.")
print("============================================================")
sys.stdout.flush()

if not os.environ.get("NO_BROWSER"):
    try:
        os.startfile(url)
    except Exception:
        try:
            webbrowser.open(url)
        except Exception:
            pass

try:
    server.serve_forever()
except KeyboardInterrupt:
    print(f"\n{app_name} server stopped.")
finally:
    server.server_close()

#__POWERSHELL_FALLBACK__
$ErrorActionPreference = 'Stop'
$appName = $env:APP_NAME
$appDir = [System.IO.Path]::GetFullPath($env:APP_DIR)
$rootPrefix = $appDir.TrimEnd('\') + '\'
$startPort = [int]$env:START_PORT

$mimeTypes = @{
    '.mjs'   = 'text/javascript; charset=utf-8'
    '.js'    = 'text/javascript; charset=utf-8'
    '.wasm'  = 'application/wasm'
    '.css'   = 'text/css; charset=utf-8'
    '.html'  = 'text/html; charset=utf-8'
    '.htm'   = 'text/html; charset=utf-8'
    '.svg'   = 'image/svg+xml'
    '.woff2' = 'font/woff2'
    '.json'  = 'application/json; charset=utf-8'
    '.png'   = 'image/png'
    '.webp'  = 'image/webp'
    '.ico'   = 'image/x-icon'
    '.jpg'   = 'image/jpeg'
    '.jpeg'  = 'image/jpeg'
    '.mp3'   = 'audio/mpeg'
    '.m4a'   = 'audio/mp4'
    '.ogg'   = 'audio/ogg'
    '.wav'   = 'audio/wav'
    '.flac'  = 'audio/flac'
    '.webm'  = 'audio/webm'
}

$listener = $null
$chosenPort = $null

for ($port = $startPort; $port -lt ($startPort + 100); $port++) {
    $candidate = New-Object System.Net.HttpListener
    $candidate.Prefixes.Add("http://127.0.0.1:$port/")
    try {
        $candidate.Start()
        $listener = $candidate
        $chosenPort = $port
        break
    } catch {
        try { $candidate.Close() } catch {}
    }
}

if ($null -eq $listener -or $null -eq $chosenPort) {
    Write-Error "No free port found between $startPort and $($startPort + 99) on 127.0.0.1."
    exit 1
}

$url = "http://127.0.0.1:$chosenPort/"
Write-Host '============================================================'
Write-Host "  $appName - Local server running (PowerShell)"
Write-Host "  Serving : $appDir"
Write-Host "  URL     : $url"
Write-Host '  Press Ctrl+C in this window to stop the server.'
Write-Host '============================================================'

if (-not $env:NO_BROWSER) {
    try { Start-Process $url } catch {}
}

try {
    while ($listener.IsListening) {
        $async = $listener.BeginGetContext($null, $null)
        while (-not $async.AsyncWaitHandle.WaitOne(200)) {
            if (-not $listener.IsListening) { break }
        }
        if (-not $listener.IsListening) { break }
        $ctx = $listener.EndGetContext($async)
        $req = $ctx.Request
        $res = $ctx.Response
        try {
            if ($req.HttpMethod -ne 'GET' -and $req.HttpMethod -ne 'HEAD') {
                $res.StatusCode = 405
                $res.Close()
                continue
            }

            $rawPath = $req.Url.AbsolutePath
            $decodedPath = [System.Uri]::UnescapeDataString($rawPath)
            if ($decodedPath.Contains([char]0) -or $decodedPath.Contains('\')) {
                $res.StatusCode = 403
                $res.Close()
                continue
            }

            $relPath = $decodedPath.TrimStart('/')
            if ([string]::IsNullOrEmpty($relPath) -or $relPath.EndsWith('/')) {
                $relPath = $relPath + 'index.html'
            }

            $candidatePath = [System.IO.Path]::GetFullPath((Join-Path $appDir ($relPath -replace '/', '\')))
            $isInside = $candidatePath.Equals($appDir, [System.StringComparison]::OrdinalIgnoreCase) -or
                        $candidatePath.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)

            if (-not $isInside) {
                $res.StatusCode = 403
                $res.Close()
                continue
            }

            if (Test-Path -LiteralPath $candidatePath -PathType Container) {
                $candidatePath = [System.IO.Path]::GetFullPath((Join-Path $candidatePath 'index.html'))
                if (-not $candidatePath.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
                    $res.StatusCode = 403
                    $res.Close()
                    continue
                }
            }

            if (-not (Test-Path -LiteralPath $candidatePath -PathType Leaf)) {
                $res.StatusCode = 404
                $res.Close()
                continue
            }

            $ext = [System.IO.Path]::GetExtension($candidatePath).ToLowerInvariant()
            $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
            $bytes = [System.IO.File]::ReadAllBytes($candidatePath)
            $res.StatusCode = 200
            $res.ContentType = $contentType
            $res.ContentLength64 = $bytes.LongLength
            if ($req.HttpMethod -eq 'GET') {
                $res.OutputStream.Write($bytes, 0, $bytes.Length)
            }
            $res.Close()
        } catch {
            try {
                $res.StatusCode = 500
                $res.Close()
            } catch {}
        }
    }
} finally {
    try { $listener.Stop() } catch {}
    try { $listener.Close() } catch {}
    Write-Host "`n$appName server stopped."
}
