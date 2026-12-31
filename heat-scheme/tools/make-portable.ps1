param(
    [string]$Target = ''
)

$ErrorActionPreference = 'Stop'

$tools = $PSScriptRoot
$project = Split-Path -Parent $tools
if (-not $Target) {
    $Target = Join-Path (Split-Path -Parent $project) 'heat-scheme-portable'
}

Write-Host "Проект: $project" -ForegroundColor DarkGray
Write-Host "Папка переносимой версии: $Target" -ForegroundColor DarkGray
Write-Host ''

Push-Location $project
try {
    Write-Host 'Собираю приложение (npm run build)...'
    & cmd /c 'npm run build'
    if ($LASTEXITCODE -ne 0) {
        throw "Сборка завершилась с ошибкой (код $LASTEXITCODE)"
    }
} finally {
    Pop-Location
}

$dist = Join-Path $project 'dist'
if (-not (Test-Path -LiteralPath (Join-Path $dist 'index.html'))) {
    throw 'Не найдена папка dist с собранным приложением — сборка не удалась'
}

function Remove-WithRetry {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return }
    for ($attempt = 1; $attempt -le 6; $attempt++) {
        try {
            Remove-Item -LiteralPath $Path -Recurse -Force -ErrorAction Stop
            return
        } catch {
            if ($attempt -eq 6) { throw }
            Start-Sleep -Milliseconds (200 * $attempt)
        }
    }
}

function Move-WithRetry {
    param([string]$From, [string]$To)
    for ($attempt = 1; $attempt -le 6; $attempt++) {
        try {
            Move-Item -LiteralPath $From -Destination $To -ErrorAction Stop
            return
        } catch {
            if ($attempt -eq 6) { throw }
            Start-Sleep -Milliseconds (200 * $attempt)
        }
    }
}

$appDir = Join-Path $Target 'app'
$stagingDir = Join-Path $Target 'app.__new'
$oldDir = Join-Path $Target 'app.__old'

Remove-WithRetry $stagingDir
Remove-WithRetry $oldDir
New-Item -ItemType Directory -Path $stagingDir -Force | Out-Null
Copy-Item (Join-Path $dist '*') $stagingDir -Recurse -Force

$stagedIndex = Join-Path $stagingDir 'index.html'
if (-not (Test-Path -LiteralPath $stagedIndex)) {
    throw 'Во временной папке нет index.html — копирование не удалось'
}
$html = [System.IO.File]::ReadAllText($stagedIndex)
$assetRefs = [regex]::Matches($html, '(?:src|href)="\./(assets/[^"]+)"')
if ($assetRefs.Count -eq 0) {
    throw 'В index.html не найдены ссылки на собранные assets'
}
foreach ($ref in $assetRefs) {
    $relative = $ref.Groups[1].Value.Replace('/', [System.IO.Path]::DirectorySeparatorChar)
    if (-not (Test-Path -LiteralPath (Join-Path $stagingDir $relative))) {
        throw "В переносимой версии отсутствует файл: $relative"
    }
}

Copy-Item (Join-Path $tools 'serve.ps1') $Target -Force
Copy-Item (Join-Path $tools 'start-portable.bat') (Join-Path $Target 'start.bat') -Force
Copy-Item (Join-Path $tools 'serve.py') $Target -Force
Copy-Item (Join-Path $tools 'start-linux.sh') (Join-Path $Target 'start.sh') -Force

$readme = @'
Гидравлические схемы теплосети — переносимая версия
Версия 1.0 · дата выпуска 01.01.2027

Устанавливать ничего не нужно: ни Node.js, ни npm, ни сборка.
Нужен только браузер и то, что уже есть в системе: Windows — PowerShell,
Linux и macOS — Python 3.

ЗАПУСК В WINDOWS
  1. Двойной щёлчок по start.bat.
  2. Откроется чёрное окно и браузер с программой: http://localhost:5173/
  3. Чтобы закончить работу, закройте чёрное окно (или нажмите в нём Ctrl+C).

ЗАПУСК В LINUX (и macOS)
  1. Откройте терминал в этой папке.
  2. Выполните: bash start.sh
     Можно и ./start.sh, но тогда сначала дайте права: chmod +x start.sh
  3. Адрес печатается в терминале, браузер должен открыться сам: http://localhost:5173/
  4. Остановка: Ctrl+C в терминале.
  Нужен только Python 3 (проверка: python3 --version). Если его нет:
    sudo apt install python3      — Debian / Ubuntu
    sudo dnf install python3      — Fedora
    sudo pacman -S python         — Arch
    sudo zypper install python3   — openSUSE

ЕСЛИ БРАУЗЕР НЕ ОТКРЫЛСЯ САМ
  Откройте вручную: http://localhost:5173/
  Пока окно с сервером (start.bat или start.sh) открыто, программа работает.

ЧТО ГДЕ ХРАНИТСЯ
  - Программа всегда открывается с чистого холста. Схема из прошлого запуска
    автоматически не подхватывается — её открывают кнопкой «Загрузить».
  - «Сохранить» (или Ctrl+S) сохраняет схему в файл .json. Кнопки «CSV»,
    «XLSX», «PDF» и «DXF» сохраняют отчёты и схему — туда, куда вы укажете
    в окне выбора папки.
  - Сервер отдаёт только файлы программы (app\index.html и app\assets\*),
    работает лишь на этом компьютере (localhost) и в интернет ничего не отправляет.

КАК ПЕРЕНЕСТИ НА ДРУГОЙ КОМПЬЮТЕР
  Скопируйте папку целиком — и всё, ничего доустанавливать не нужно.
  Windows: start.bat и serve.ps1.  Linux/macOS: start.sh и serve.py.  Папка app нужна везде.

ЕСЛИ ПОРТ 5173 ЗАНЯТ
  Сервер сам возьмёт следующий свободный порт и напишет адрес в окне.

ОБНОВЛЕНИЕ
  Переносимую версию пересобирают в папке проекта файлом build-portable.bat
  (нужны Node.js и один раз npm install — это только для сборки, не для работы).
'@

$readmePath = Join-Path $Target 'README.txt'
[System.IO.File]::WriteAllText($readmePath, $readme, (New-Object System.Text.UTF8Encoding($false)))

$appArchived = $false
if (Test-Path -LiteralPath $appDir) {
    Move-WithRetry $appDir $oldDir
    $appArchived = $true
}
try {
    Move-WithRetry $stagingDir $appDir
} catch {
    $moveError = $_
    if ($appArchived -and -not (Test-Path -LiteralPath $appDir) -and (Test-Path -LiteralPath $oldDir)) {
        try { Move-WithRetry $oldDir $appDir } catch { }
    }
    throw $moveError
}
if (Test-Path -LiteralPath $oldDir) {
    Remove-WithRetry $oldDir
}

if (-not (Test-Path -LiteralPath (Join-Path $appDir 'index.html'))) {
    throw 'После замены не найден app\index.html — переносимая версия не обновлена'
}

$files = Get-ChildItem -LiteralPath $Target -Recurse -File
$total = ($files | Measure-Object -Property Length -Sum).Sum
Write-Host ''
Write-Host "Готово. Файлов: $($files.Count), размер: $([math]::Round($total / 1MB, 2)) МБ" -ForegroundColor Green
Write-Host "Папка: $Target" -ForegroundColor Green
