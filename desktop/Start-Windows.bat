@echo off
cd /d "%~dp0"
title Bloody Roar 5-in-1 Desktop Companion
echo ======================================================
echo   BLOODY ROAR 5-IN-1 DESKTOP COMPANION (WINDOWS)
echo ======================================================
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Can cai dat Node.js 22+ tai https://nodejs.org
  pause
  exit /b 1
)
if not exist games mkdir games
if not exist runtimes mkdir runtimes
echo Dang khoi dong Local Bridge (127.0.0.1:19970) va UDP NAT Tunnel (7777)...
node launcher.mjs --games .\games --runtimes .\runtimes --server "__DEFAULT_SERVER_ORIGIN__" %*
pause
