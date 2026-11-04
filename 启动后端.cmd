@echo off
chcp 65001 >nul
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\prepare-backend-tools.ps1"
if errorlevel 1 goto failed
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\backend.ps1"
if errorlevel 1 goto failed
exit /b 0
:failed
echo 后端启动失败，请查看上方错误。已有运行窗口时无需重复启动。
pause
exit /b 1
