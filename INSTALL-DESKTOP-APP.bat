@echo off
chcp 65001 >nul
setlocal
set "APP_DIR=%~dp0"
set "APP_DIR=%APP_DIR:~0,-1%"

echo [*] Dang tao shortcut Desktop App "Chess.com Diamond (SF19)"...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell; " ^
  "$desk = [Environment]::GetFolderPath('Desktop'); " ^
  "$lnk = $ws.CreateShortcut((Join-Path $desk 'Chess.com Diamond (SF19).lnk')); " ^
  "$lnk.TargetPath = 'wscript.exe'; " ^
  "$lnk.Arguments = '//nologo ""' + '%APP_DIR%\ChessCom-Diamond.vbs' + '""'; " ^
  "$lnk.WorkingDirectory = '%APP_DIR%'; " ^
  "$lnk.IconLocation = '%APP_DIR%\app\icon.ico,0'; " ^
  "$lnk.Description = 'Chess.com Diamond Mastery - Stockfish 19 Full + 61,195 Openings'; " ^
  "$lnk.Save(); " ^
  "Write-Host '[OK] Da tao icon tren Desktop: Chess.com Diamond (SF19)'"

echo.
echo Ban co the bam dup icon "Chess.com Diamond (SF19)" tren Desktop bat cu luc nao!
pause
