# scripts/dev.ps1
# MS - CRM Windows Development Environment Launcher
# Pure PowerShell 5.1 - PostgreSQL 18.6 + Node.js Hono Server

$ErrorActionPreference = "Stop"

Write-Host "====================================================" -ForegroundColor Cyan
Write-Host " Starting MS - CRM Development Environment" -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan

# 1. Verify PostgreSQL 18.6 connection on port 5432
$port = 5432
$tcpClient = New-Object System.Net.Sockets.TcpClient
$connected = $false
try {
    $tcpClient.Connect("127.0.0.1", $port)
    $connected = $true
    $tcpClient.Close()
} catch {
    $connected = $false
}

if (-not $connected) {
    Write-Host "[dev] PostgreSQL 18.6 is not running on port $port. Starting embedded instance..." -ForegroundColor Yellow
    $pgBin = Join-Path $PSScriptRoot "..\data\embedded-pg-bin\bin\postgres.exe"
    $pgData = Join-Path $PSScriptRoot "..\data\pg-cluster"
    if (Test-Path $pgBin) {
        Start-Process -FilePath $pgBin -ArgumentList "-D", "`"$pgData`"", "-p", "5432" -NoNewWindow
        Start-Sleep -Seconds 3
    } else {
        Write-Error "PostgreSQL 18.6 binary not found at $pgBin. Please start PostgreSQL manually."
    }
} else {
    Write-Host "[dev] PostgreSQL 18.6 is active and accepting connections on port $port." -ForegroundColor Green
}

# 2. Run Database Migrations
Write-Host "[dev] Checking database migrations..." -ForegroundColor Cyan
node scripts/migrate.js
if ($LASTEXITCODE -ne 0) {
    Write-Error "Migration failed with exit code $LASTEXITCODE"
}

# 3. Run Test Seed against isolated test DB
Write-Host "[dev] Checking test seeds..." -ForegroundColor Cyan
$prevEnv = $env:MS_CRM_ENV
$env:MS_CRM_ENV = "test"
node scripts/seed-test.js
$seedExit = $LASTEXITCODE
if ($prevEnv) { $env:MS_CRM_ENV = $prevEnv } else { $env:MS_CRM_ENV = "development" }
if ($seedExit -ne 0) {
    Write-Error "Seeding failed with exit code $seedExit"
}

# 4. Launch Hono Server
Write-Host "[dev] Starting MS - CRM Server (node src/main.js)..." -ForegroundColor Green
node src/main.js
