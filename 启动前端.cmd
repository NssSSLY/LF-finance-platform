@echo off
chcp 65001 >nul
set "VITE_BACKEND_ENABLED=false"
cd /d "%~dp0web-admin"
if not exist node_modules (
  echo 正在安装前端依赖...
  call npm ci
  if errorlevel 1 (
    echo 依赖安装失败，请检查网络或查看 README。
    pause
    exit /b 1
  )
)
echo 浏览器访问：http://127.0.0.1:5173/
call npm run dev -- --open /
pause
