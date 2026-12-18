@echo off
chcp 65001 >nul
echo [*] Dang dung may chu Chess.com Diamond tren cong 4321...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 4321 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue; Write-Host ('[OK] Da dung PID ' + $_.OwningProcess) }"
echo Hoan tat.
timeout /t 2 /nobreak >nul
