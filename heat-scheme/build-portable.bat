@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

title Сборка переносимой версии

for %%I in ("%~dp0..\heat-scheme-portable") do set "PORTABLE=%%~fI"

echo.
echo  Сборка переносимой версии «Гидравлические схемы»
echo  ------------------------------------------------------
echo.

where node >nul 2>nul
if not errorlevel 1 goto node_ready
if exist "%ProgramFiles%\nodejs\node.exe" goto add_node_path
echo  Node.js не найден. Он нужен только для сборки,
echo  а для работы готовой программы — нет.
echo.
echo  Установите Node.js LTS: winget install OpenJS.NodeJS.LTS
echo  или скачайте с https://nodejs.org/
echo.
pause
exit /b 1

:add_node_path
set "PATH=%ProgramFiles%\nodejs;%PATH%"

:node_ready

where npm >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js найден, но npm недоступен.
  echo  Переустановите Node.js LTS: winget install OpenJS.NodeJS.LTS
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo  Первый запуск: устанавливаю зависимости, нужен интернет...
  echo.
  call npm install --no-fund --no-audit
  if errorlevel 1 (
    echo.
    echo  Не удалось установить зависимости.
    pause
    exit /b 1
  )
  echo.
)

echo  Собираю программу и копирую файлы в переносимую версию.
echo  Это занимает 15-30 секунд, окно не закрывайте.
echo.

if "%~1"=="" (
  call npm run portable
) else (
  call npm run portable -- -Target "%~1"
)

if errorlevel 1 goto build_failed

if "%~1"=="" (
  if not exist "%PORTABLE%\app\index.html" goto build_failed
) else (
  if not exist "%~1\app\index.html" goto build_failed
)

echo.
echo  Готово. Переносимая версия обновлена:
if "%~1"=="" (
  echo    %PORTABLE%
) else (
  echo    %~1
)
echo.
echo  Скопируйте эту папку целиком куда нужно — внутри есть start.bat,
echo  и ни Node.js, ни npm на новом месте не потребуются.
echo.

set "OPEN_FOLDER="
set /p "OPEN_FOLDER=Открыть папку с готовой версией? y - да, Enter - нет: "
if /i "%OPEN_FOLDER%"=="y" (
  if "%~1"=="" (
    start "" explorer "%PORTABLE%"
  ) else (
    start "" explorer "%~1"
  )
)

echo.
pause
exit /b 0

:build_failed
echo.
echo  Сборка не удалась. Что проверить:
echo   - ошибки TypeScript или vite напечатаны выше;
echo   - папка heat-scheme-portable не открыта в проводнике,
echo     и из неё не запущена программа — закройте её окно;
echo   - если не помогло, удалите папку heat-scheme-portable
echo     и запустите этот файл снова.
echo.
pause
exit /b 1
