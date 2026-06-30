@echo off
cd /d "%~dp0"
REM ---- OCR for scanned PDFs (optional) -------------------------------
REM Install Tesseract-OCR and Poppler for Windows, then UNCOMMENT + set paths:
REM set QS360_TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe
REM set QS360_POPPLER_PATH=C:\poppler\Library\bin
REM --------------------------------------------------------------------
REM Pin Q-Service360 to its own port so it never clashes with other apps on 8000.
set QS360_PORT=8080
echo Installing / updating dependencies...
python -m pip install -r backend\requirements.txt
echo Starting Q-Service360 (waitress) on port %QS360_PORT% ...
python run_server.py
pause
