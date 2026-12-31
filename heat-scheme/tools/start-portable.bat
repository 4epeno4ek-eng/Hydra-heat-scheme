@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title Гидравлические схемы теплосети
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Root "%~dp0app" -PreferredPort 5173
echo.
echo Программа остановлена.
pause
exit /b 0