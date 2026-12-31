param(
    [int]$PreferredPort = 5173,
    [string]$Root,
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'

if (-not $Root -or -not (Test-Path -LiteralPath $Root)) {
    $Root = Join-Path $PSScriptRoot 'app'
}
if (-not (Test-Path -LiteralPath $Root)) {
    Write-Host "Не найдена папка с программой: $Root" -ForegroundColor Red
    Read-Host "Нажмите Enter, чтобы закрыть"
    exit 1
}
$Root = (Resolve-Path -LiteralPath $Root).Path

$types = @{
    '.html'  = 'text/html; charset=utf-8'
    '.js'    = 'text/javascript; charset=utf-8'
    '.mjs'   = 'text/javascript; charset=utf-8'
    '.css'   = 'text/css; charset=utf-8'
    '.svg'   = 'image/svg+xml'
    '.png'   = 'image/png'
    '.jpg'   = 'image/jpeg'
    '.jpeg'  = 'image/jpeg'
    '.gif'   = 'image/gif'
    '.ico'   = 'image/x-icon'
    '.json'  = 'application/json; charset=utf-8'
    '.woff'  = 'font/woff'
    '.woff2' = 'font/woff2'
    '.ttf'   = 'font/ttf'
    '.otf'   = 'font/otf'
    '.map'   = 'application/json; charset=utf-8'
}

function Find-FreePort {
    param([int]$Start)
    for ($port = $Start; $port -lt ($Start + 40); $port++) {
        $probe = $null
        try {
            $probe = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
            $probe.Start()
            $probe.Stop()
            return $port
        } catch {
            if ($probe) {
                try { $probe.Stop() } catch { }
            }
        }
    }
    throw "Не удалось найти свободный порт начиная с $Start"
}

function Find-Browser {
    $candidates = @(
        "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
        "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe",
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
        "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
        "$env:LOCALAPPDATA\Yandex\YandexBrowser\Application\browser.exe",
        "${env:ProgramFiles(x86)}\Yandex\YandexBrowser\Application\browser.exe",
        "$env:ProgramFiles\Yandex\YandexBrowser\Application\browser.exe"
    )
    foreach ($path in $candidates) {
        if ($path -and (Test-Path -LiteralPath $path)) {
            return $path
        }
    }
    return $null
}

function Send-Response {
    param(
        $Stream,
        [int]$StatusCode,
        [string]$StatusText,
        [string]$ContentType,
        [byte[]]$Body,
        [bool]$HeadOnly
    )
    $header = "HTTP/1.1 $StatusCode $StatusText`r`nContent-Type: $ContentType`r`nContent-Length: $($Body.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
    $Stream.Write($headerBytes, 0, $headerBytes.Length)
    if (-not $HeadOnly) {
        $Stream.Write($Body, 0, $Body.Length)
    }
    $Stream.Flush()
}

$port = Find-FreePort -Start $PreferredPort
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
$listener.Start()
$url = "http://localhost:$port/"

Write-Host ''
Write-Host '  Гидравлические схемы теплосети' -ForegroundColor Cyan
Write-Host "  Адрес: $url" -ForegroundColor White
if ($port -ne $PreferredPort) {
    Write-Host "  Порт $PreferredPort занят, поэтому взят $port." -ForegroundColor Yellow
}
Write-Host ''
Write-Host '  Чтобы остановить программу, закройте это окно или нажмите Ctrl+C.' -ForegroundColor DarkGray
Write-Host '  Схема и отчёты сохраняются в файлы .json, .csv, .xlsx, PDF и DXF кнопками в программе.' -ForegroundColor DarkGray
Write-Host ''

$browser = Find-Browser
try {
    if ($NoBrowser) {
        Write-Host '  Браузер не открываю (ключ -NoBrowser).' -ForegroundColor DarkGray
    } elseif ($browser) {
        Write-Host "  Браузер: $browser" -ForegroundColor DarkGray
        Start-Process -FilePath $browser -ArgumentList $url | Out-Null
    } else {
        Write-Host '  Не нашёл Edge/Chrome/Яндекс.Браузер — открою браузер по умолчанию.' -ForegroundColor Yellow
        Start-Process $url | Out-Null
    }
} catch {
    Write-Host "  Не удалось открыть браузер автоматически. Откройте вручную: $url" -ForegroundColor Yellow
}
Write-Host ''

try {
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $client.ReceiveTimeout = 5000
            $client.SendTimeout = 5000
            $stream = $client.GetStream()
            $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 8192, $true)

            $requestLine = $reader.ReadLine()
            if ([string]::IsNullOrWhiteSpace($requestLine)) {
                continue
            }
            while ($true) {
                $line = $reader.ReadLine()
                if ($null -eq $line -or $line -eq '') {
                    break
                }
            }

            $parts = $requestLine.Split(' ')
            if ($parts.Length -lt 2) {
                continue
            }

            $method = $parts[0].ToUpperInvariant()
            $headOnly = ($method -eq 'HEAD')
            $target = $parts[1]
            $path = ($target -split '\?')[0]
            $relative = [System.Uri]::UnescapeDataString($path).TrimStart('/')
            if ($relative -eq '') {
                $relative = 'index.html'
            }
            $relative = $relative.Replace('/', [System.IO.Path]::DirectorySeparatorChar)
            $full = [System.IO.Path]::GetFullPath((Join-Path $Root $relative))
            $rootPrefix = $Root.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar

            if (-not $full.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
                $body = [System.Text.Encoding]::UTF8.GetBytes('403 Forbidden')
                Send-Response -Stream $stream -StatusCode 403 -StatusText 'Forbidden' -ContentType 'text/plain; charset=utf-8' -Body $body -HeadOnly $headOnly
                continue
            }

            if (Test-Path -LiteralPath $full -PathType Leaf) {
                $bytes = [System.IO.File]::ReadAllBytes($full)
                $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
                $contentType = $types[$ext]
                if (-not $contentType) {
                    $contentType = 'application/octet-stream'
                }
                Send-Response -Stream $stream -StatusCode 200 -StatusText 'OK' -ContentType $contentType -Body $bytes -HeadOnly $headOnly
            } else {
                $body = [System.Text.Encoding]::UTF8.GetBytes('404 Not Found')
                Send-Response -Stream $stream -StatusCode 404 -StatusText 'Not Found' -ContentType 'text/plain; charset=utf-8' -Body $body -HeadOnly $headOnly
            }
        } catch {
            # браузер часто открывает и сразу закрывает соединение — это нормально
        } finally {
            try { $client.Close() } catch { }
        }
    }
} finally {
    try { $listener.Stop() } catch { }
}
