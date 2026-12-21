# scripts/start-pg.ps1
# تشغيل خادم PostgreSQL 18.6 المحلي لنظام MS - CRM على المنفذ 5432

$scriptRoot = $PSScriptRoot
if (-not $scriptRoot) { $scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path }
$projectRoot = Split-Path -Parent $scriptRoot

$binDir = Join-Path $projectRoot "data\embedded-pg-bin\bin"
$pgData = Join-Path $projectRoot "data\pg-cluster"
$initdb = Join-Path $binDir "initdb.exe"
$postgres = Join-Path $binDir "postgres.exe"
$psql = Join-Path $binDir "psql.exe"

# 1. تهيئة عنقود البيانات إذا لم يكن مهيئاً
if (-not (Test-Path (Join-Path $pgData "PG_VERSION"))) {
    Write-Host "[Postgres] Initializing local cluster at $pgData..." -ForegroundColor Cyan
    New-Item -ItemType Directory -Path $pgData -Force | Out-Null
    & $initdb -D $pgData -U postgres -E UTF8 --no-locale
}

# 2. تنظيف ملف PID الميت إن وجد
$pidFile = Join-Path $pgData "postmaster.pid"
if (Test-Path $pidFile) {
    $lines = Get-Content $pidFile -ErrorAction SilentlyContinue
    if ($lines -and $lines.Count -ge 1) {
        $pidNum = 0
        if ([int]::TryParse($lines[0], [ref]$pidNum)) {
            $proc = Get-Process -Id $pidNum -ErrorAction SilentlyContinue
            if (-not $proc) {
                Write-Host "[Postgres] Removing stale postmaster.pid (PID $pidNum not running)..." -ForegroundColor Yellow
                [System.IO.File]::Delete($pidFile)
            }
        }
    }
}

Write-Host "[Postgres] Starting Embedded PostgreSQL 18.6 on port 5432..." -ForegroundColor Green
& $postgres -D $pgData -p 5432
