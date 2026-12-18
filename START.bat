@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ============================================================
echo   CHESS.COM DIAMOND MASTERY (STOCKFISH 19 FULL + CEE CAPS2)
echo ============================================================
echo.

set "NODE_BIN=node"
where node >nul 2>&1
if errorlevel 1 (
  if exist "C:\Program Files\nodejs\node.exe" (set "NODE_BIN=C:\Program Files\nodejs\node.exe") else (
    echo [LOI] Khong tim thay Node.js! Hay cai Node.js LTS tai: https://nodejs.org/
    pause
    exit /b 1
  )
)

REM Tu dong tai engine & 61.195 khai cuoc neu la ban clone sach tu GitHub
if not exist "%~dp0app\engine\explanation-engine.wasm" (
  echo [*] Lan dau chay tu GitHub: dang tu dong tai Stockfish 19 Full, CEE WASM va 61.195 khai cuoc...
  "%NODE_BIN%" "%~dp0scripts\setup-assets.js"
  if errorlevel 1 (
    echo [LOI] Tai tai nguyen that bai. Kiem tra ket noi mang roi thu lai.
    pause
    exit /b 1
  )
)

powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4321/api/health' -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
  echo [*] Dang khoi dong may chu...
  start "ChessCom Diamond Server" /min "%NODE_BIN%" "%~dp0viewer\server.js"
  timeout /t 2 /nobreak >nul
)

echo [OK] Dang mo ung dung Chess.com Diamond (Stockfish 19)...
wscript.exe //nologo "%~dp0ChessCom-Diamond.vbs"
