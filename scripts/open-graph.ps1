$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$graphDir = Join-Path $root "graphify-out"
$graphHtml = Join-Path $graphDir "graph.html"

if (-not (Test-Path $graphHtml)) {
    Write-Error "graph.html not found at $graphHtml. Run 'graphify update .' first."
    exit 1
}

$port = 8090
$scheme = "http://"
$hostName = "localhost"
$url = "${scheme}${hostName}:${port}/graph.html"
Write-Host "Starting local Graphify viewer at $url (Press Ctrl+C to stop)..." -ForegroundColor Cyan
Start-Process $url
python -m http.server $port -d $graphDir
