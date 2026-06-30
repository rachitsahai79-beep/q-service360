@echo off
cd /d "%~dp0"
REM ---- OCR for scanned PDFs (optional) -------------------------------
REM Install Tesseract-OCR and Poppler for Windows, then UNCOMMENT + set paths:
REM set QS360_TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe
REM set QS360_POPPLER_PATH=C:\poppler\Library\bin
REM --------------------------------------------------------------------
REM ── Q-Service360 PUBLIC (Cloudflare Tunnel) launcher ─────────────────────────
REM Serves the app on localhost:8080 and exposes it over HTTPS via Cloudflare.
REM Requires cloudflared.exe in this folder (or on PATH). See the setup guide.

set QS360_PORT=8080
REM Public access is HTTPS via Cloudflare, so mark session cookies Secure:
set QS360_SECURE_COOKIES=1

echo Installing / updating dependencies...
python -m pip install -r backend\requirements.txt

echo Starting Q-Service360 server (new window, port %QS360_PORT%) ...
start "Q-Service360 Server" cmd /k "set QS360_PORT=8080&& set QS360_SECURE_COOKIES=1&& python run_server.py"

echo Waiting for the server to come up...
timeout /t 8 /nobreak >nul

echo.
echo ============================================================
echo  Starting Cloudflare Tunnel. Your PUBLIC https URL will be
echo  printed below as:  https://something.trycloudflare.com
echo  Share that URL. Keep BOTH windows open to stay online.
echo ============================================================
echo.

where cloudflared >nul 2>&1
if %errorlevel%==0 (
  cloudflared tunnel --url http://localhost:8080
) else (
  if exist cloudflared.exe (
    cloudflared.exe tunnel --url http://localhost:8080
  ) else (
    echo cloudflared not found. Install it first ^(see the setup guide^):
    echo    winget install --id Cloudflare.cloudflared
    echo  or download cloudflared.exe into this folder.
    pause
  )
)
pause
