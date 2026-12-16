@echo off
title Bloody Roar 5-in-1 Hybrid Online Launcher
echo ============================================================
echo   BLOODY ROAR 5-IN-1 HYBRID ONLINE LAUNCHER (WINDOWS)
echo ============================================================
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [LOI] Vui long cai Node.js 22+ tai https://nodejs.org roi chay lai.
  pause
  exit /b 1
)
if not exist node_modules (
  echo [1/3] Dang cai dat thu vien npm...
  call npm install
)
if not exist dist (
  echo [2/3] Dang dong goi giao dien Web...
  call npm run build
)
if not exist games mkdir games
if not exist runtimes mkdir runtimes
echo [3/3] Dang khoi dong Desktop Companion (:19970 + UDP :7777) va Web Server (:8080)...
start "Bloody Roar Desktop Companion" /min cmd /c "node desktop\launcher.mjs --games .\games --runtimes .\runtimes --server http://localhost:8080"
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:8080"
node server.js
pause
