param(
    [string]$Root = (Split-Path -Parent $MyInvocation.MyCommand.Path)
)

$ErrorActionPreference = 'Stop'

$distIndex = Join-Path $Root 'dist\index.html'
if (-not (Test-Path -LiteralPath $distIndex)) {
    'build'
    exit 0
}

$distTime = (Get-Item -LiteralPath $distIndex).LastWriteTimeUtc

$srcDir = Join-Path $Root 'src'
if (-not (Test-Path -LiteralPath $srcDir)) {
    'build'
    exit 0
}

$newest = (Get-ChildItem -LiteralPath $srcDir -Recurse -File |
    Measure-Object -Property LastWriteTimeUtc -Maximum).Maximum

foreach ($name in 'index.html', 'vite.config.ts', 'tsconfig.json', 'package.json') {
    $file = Get-Item -LiteralPath (Join-Path $Root $name) -ErrorAction SilentlyContinue
    if ($file -and $file.LastWriteTimeUtc -gt $newest) { $newest = $file.LastWriteTimeUtc }
}

if ($newest -gt $distTime) { 'build' } else { 'skip' }
