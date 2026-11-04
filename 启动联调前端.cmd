@echo off
chcp 65001 >nul
cd /d "%~dp0web-admin"
if not exist node_modules (
  call npm ci
  if errorlevel 1 goto failed
)
set "VITE_BACKEND_ENABLED=true"
set "VITE_API_BASE_URL="
set "VITE_BACKEND_PROXY_TARGET=http://127.0.0.1:8080"
echo 请先启动后端。访问地址：http://127.0.0.1:5174/
call npm run dev -- --port 5174 --open /
if errorlevel 1 goto failed
exit /b 0
:failed
echo 联调前端启动失败，请查看上方错误。
pause
exit /b 1
