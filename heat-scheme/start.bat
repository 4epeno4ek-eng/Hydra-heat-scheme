@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

set "LOG=%~dp0start.log"
set "START_LOG=%LOG%"

echo [%date% %time%] Запуск > "%LOG%"

where node >nul 2>nul
if not errorlevel 1 goto node_ready
if exist "%ProgramFiles%\nodejs\node.exe" goto add_node_path
echo Node.js не найден.
echo Установите Node.js LTS: winget install OpenJS.NodeJS.LTS
echo или скачайте с https://nodejs.org/
pause
exit /b 1

:add_node_path
set "PATH=%ProgramFiles%\nodejs;%PATH%"

:node_ready

if not exist "node_modules\" (
  echo Первый запуск: устанавливаю зависимости...
  call npm install --no-fund --no-audit >> "%LOG%" 2>&1
  if errorlevel 1 (
    echo.
    echo Не удалось установить зависимости. Подробности: start.log
    pause
    exit /b 1
  )
)

rem Пересборка нужна, только если менялись исходники или нет папки dist.
rem Принудительно пересобрать: start.bat rebuild
if /i "%~1"=="rebuild" goto do_build

set "BUILD_CHECK="
for /f "usebackq delims=" %%r in (`powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-check.ps1"`) do set "BUILD_CHECK=%%r"
if /i "%BUILD_CHECK%"=="build" goto do_build

echo Изменений в исходниках нет - использую готовую сборку из папки dist.
echo Пересборка запустится сама, когда изменится код в папке src.
goto start_server

:do_build
echo Сборка программы... Обычно 15-25 секунд, окно не закрывайте.
call npm run build >> "%LOG%" 2>&1
if errorlevel 1 (
  echo.
  echo Сборка завершилась с ошибкой. Подробности: start.log
  echo Последние строки журнала:
  powershell -NoProfile -Command "Get-Content -LiteralPath $env:START_LOG -Tail 15"
  pause
  exit /b 1
)

:start_server
echo.
echo Запускаю программу: http://localhost:5173/
echo Чтобы завершить работу, закройте это окно или нажмите Ctrl+C.
echo.

powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -eq 'node') { Stop-Process -Id $p.Id -Force } }" >> "%LOG%" 2>&1
timeout /t 1 /nobreak >nul

set "APP_URL=http://localhost:5173/"
set "BROWSER="

if not defined BROWSER if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "BROWSER=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%LOCALAPPDATA%\Yandex\YandexBrowser\Application\browser.exe" set "BROWSER=%LOCALAPPDATA%\Yandex\YandexBrowser\Application\browser.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Yandex\YandexBrowser\Application\browser.exe" set "BROWSER=%ProgramFiles(x86)%\Yandex\YandexBrowser\Application\browser.exe"
if not defined BROWSER if exist "%ProgramFiles%\Yandex\YandexBrowser\Application\browser.exe" set "BROWSER=%ProgramFiles%\Yandex\YandexBrowser\Application\browser.exe"

if defined BROWSER goto open_browser

:open_default
echo Браузер с выбором папки не найден - открываю браузер по умолчанию.
echo Программа будет работать, но при сохранении файл уйдёт в папку «Загрузки»
echo без окна выбора (об этом появится уведомление в программе).
start /b "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 3; Start-Process '%APP_URL%'"
goto run_preview

:open_browser
echo Браузер: "%BROWSER%"
start /b "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 3; Start-Process '%BROWSER%' '%APP_URL%'"
goto run_preview

:run_preview
call npm run preview

set "CODE=%errorlevel%"
echo.
echo Программа остановлена (код %CODE%).
echo Если что-то не открылось, подробности в файле start.log
pause
exit /b 0
