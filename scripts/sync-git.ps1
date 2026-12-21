param(
    [ValidateSet("sync", "pull", "push", "status")]
    [string]$Mode = "sync",
    [switch]$SkipChecks
)

$ErrorActionPreference = "Stop"

$repoRoot = (git rev-parse --show-toplevel 2>$null)
if (-not $repoRoot) {
    Write-Error "Not inside a Git repository."
    exit 1
}
Set-Location $repoRoot

$branch = (git rev-parse --abbrev-ref HEAD).Trim()
if (-not $branch -or $branch -eq "HEAD") {
    Write-Error "Detached HEAD detected. Checkout a branch (e.g. main) before syncing."
    exit 1
}

function Show-StatusSummary {
    param([string]$CurrentBranch)
    Write-Host "=== MS - CRM Git Sync Status ($CurrentBranch) ===" -ForegroundColor Cyan
    $hasOrigin = (git remote) -contains "origin"
    if ($hasOrigin) {
        git fetch --prune origin
        $upstream = "origin/$CurrentBranch"
        git rev-parse --verify $upstream *> $null
        if ($LASTEXITCODE -eq 0) {
            $counts = (git rev-list --left-right --count "$upstream...HEAD").Trim() -split "\s+"
            Write-Host "Behind origin/${CurrentBranch} : $($counts[0]) commit(s)"
            Write-Host "Ahead of origin/${CurrentBranch}: $($counts[1]) commit(s)"
        } else {
            Write-Host "No remote tracking branch $upstream yet." -ForegroundColor Yellow
        }
        Write-Host "--- Remote branches (including cloud agent branches) ---" -ForegroundColor Cyan
        git branch -r
    } else {
        Write-Host "No 'origin' remote configured." -ForegroundColor Yellow
    }
    Write-Host "--- Working tree changes ---" -ForegroundColor Cyan
    $shortStatus = git status --short
    if ($shortStatus) { $shortStatus } else { Write-Host "(clean)" }
}

function Assert-NoSecretTrackedOrStaged {
    $trackedEnv = git ls-files | Where-Object { $_ -match '(^|/)\.env($|\.)' -and $_ -notmatch '\.env\.example$' }
    if ($trackedEnv) {
        Write-Error "Refusing to push: secret env file(s) tracked in git: $($trackedEnv -join ', ')"
        exit 1
    }
}

switch ($Mode) {
    "status" {
        Show-StatusSummary -CurrentBranch $branch
    }
    "pull" {
        Write-Host "[sync] Fetching and rebasing from origin/$branch..." -ForegroundColor Cyan
        git fetch --prune origin
        git pull --rebase --autostash origin $branch
        if ($LASTEXITCODE -ne 0) {
            Write-Error "Rebase conflict detected. Resolve conflicts, then run 'git rebase --continue' (or 'git rebase --abort')."
            exit $LASTEXITCODE
        }
        Write-Host "[sync] Pull complete." -ForegroundColor Green
    }
    "push" {
        Assert-NoSecretTrackedOrStaged
        if (-not $SkipChecks) {
            Write-Host "[sync] Running npm run check..." -ForegroundColor Cyan
            npm run check
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
            Write-Host "[sync] Running npm run test:unit..." -ForegroundColor Cyan
            npm run test:unit
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        }
        Write-Host "[sync] Pulling latest remote changes first (rebase + autostash)..." -ForegroundColor Cyan
        git fetch --prune origin
        git rev-parse --verify "origin/$branch" *> $null
        if ($LASTEXITCODE -eq 0) {
            git pull --rebase --autostash origin $branch
            if ($LASTEXITCODE -ne 0) {
                Write-Error "Rebase conflict detected before push. Resolve conflicts and re-run."
                exit $LASTEXITCODE
            }
        }
        Write-Host "[sync] Pushing $branch to origin..." -ForegroundColor Cyan
        git push -u origin $branch
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        Write-Host "[sync] Push complete." -ForegroundColor Green
    }
    "sync" {
        Assert-NoSecretTrackedOrStaged
        Write-Host "[sync] Fetching origin..." -ForegroundColor Cyan
        git fetch --prune origin
        $hasRemoteBranch = $false
        git rev-parse --verify "origin/$branch" *> $null
        if ($LASTEXITCODE -eq 0) { $hasRemoteBranch = $true }

        if ($hasRemoteBranch) {
            git pull --rebase --autostash origin $branch
            if ($LASTEXITCODE -ne 0) {
                Write-Error "Rebase conflict detected. Resolve conflicts, then run 'git rebase --continue' (or 'git rebase --abort')."
                exit $LASTEXITCODE
            }
            $counts = (git rev-list --left-right --count "origin/$branch...HEAD").Trim() -split "\s+"
            $ahead = [int]$counts[1]
            if ($ahead -gt 0) {
                if (-not $SkipChecks) {
                    Write-Host "[sync] Local branch is ahead by $ahead commit(s). Running checks before push..." -ForegroundColor Cyan
                    npm run check
                    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
                    npm run test:unit
                    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
                }
                git push -u origin $branch
                if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
                Write-Host "[sync] Pushed $ahead commit(s) to origin/$branch." -ForegroundColor Green
            } else {
                Write-Host "[sync] Already up to date with origin/$branch." -ForegroundColor Green
            }
        } else {
            Write-Host "[sync] Remote branch origin/$branch does not exist yet. Run with -Mode push to publish." -ForegroundColor Yellow
        }

        Write-Host "--- Remote branches (cloud agent branches) ---" -ForegroundColor Cyan
        git branch -r
    }
}
