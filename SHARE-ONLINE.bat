@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ============================================================
echo   CHESS.COM DIAMOND (SF19) - CHIA SE ONLINE QUA HTTPS
echo ============================================================
echo.

REM 1. Tim Node.js
set "NODE_BIN=node"
where node >nul 2>&1
if errorlevel 1 (
  (
    echo [LOI] Khong tim thay Node.js! Cai tai https://nodejs.org/
    pause
    exit /b 1
  )
)

REM 2. Kiem tra server cong 4321 da chay chua, neu chua thi khoi dong ngam
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4321/api/health' -TimeoutSec 2; exit 0 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
  echo [*] Dang khoi dong may chu Chess.com Diamond (cong 4321)...
  start "ChessCom Diamond Server" /min "%NODE_BIN%" "%~dp0viewer\server.js"
  timeout /t 3 /nobreak >nul
) else (
  echo [OK] May chu cong 4321 dang hoat dong.
)

REM 3. Tim hoac tu tai cloudflared.exe (1 file duy nhat, khong can cai dat)
set "CF_BIN=cloudflared"
where cloudflared >nul 2>&1
if errorlevel 1 (
  set "CF_BIN=%~dp0tools\cloudflared.exe"
  if not exist "%~dp0tools\cloudflared.exe" (
    echo [*] Dang tai Cloudflare Tunnel (cloudflared.exe ~35MB, chi tai 1 lan)...
    if not exist "%~dp0tools" mkdir "%~dp0tools"
    curl.exe -L -sS -f -o "%~dp0tools\cloudflared.exe" "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
    if errorlevel 1 (
      echo [LOI] Khong tai duoc cloudflared.exe. Kiem tra ket noi mang.
      pause
      exit /b 1
    )
  )
)

echo.
echo [*] Dang tao duong link HTTPS cong khai (mo duoc tren dien thoai & may khac)...
echo [*] Giu cua so nay mo khi chia se; bam Ctrl+C de tat chia se.
echo.
"%CF_BIN%" tunnel --url http://127.0.0.1:4321
pause
