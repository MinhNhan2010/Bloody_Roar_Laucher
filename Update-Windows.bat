@echo off
cd /d "%~dp0"
title Cap Nhat Bloody Roar 5-in-1 (Windows)
echo ============================================================
echo   CAP NHAT MA NGUON MOI NHAT (GIU NGUYEN GAMES & RUNTIMES)
echo ============================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$u = 'https://raw.githubusercontent.com/MinhNhan2010/Bloody_Roar_Laucher/feat/hybrid-online-launcher/Quick-Install-Windows.ps1?ts=' + (Get-Random); try { irm $u | iex } catch { Write-Warning 'Khong tai duoc tu GitHub, chay ban cuc bo...'; & '%~dp0Quick-Install-Windows.ps1' }"
if %errorlevel% neq 0 (
  echo.
  echo [LOI] Qua trinh cap nhat gap su co. Nhan phim bat ky de thoat.
  pause
  exit /b %errorlevel%
)
