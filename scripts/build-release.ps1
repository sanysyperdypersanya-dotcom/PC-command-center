# Builds PC Command Center (frontend + Tauri release) and copies the runnable
# artifacts into release/.
#
# Usage:  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build-release.ps1
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# GNU toolchain used on machines without Visual Studio Build Tools.
$mingw = Join-Path $env:USERPROFILE "tools\mingw64\bin"
if (Test-Path $mingw) {
    $env:PATH = "$mingw;$env:USERPROFILE\.cargo\bin;$env:PATH"
}

$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npm) {
    $npm = Get-Command npm -ErrorAction Stop
}
$npmPath = $npm.Source

& $npmPath run build
if ($LASTEXITCODE -ne 0) { throw "Frontend build failed (exit $LASTEXITCODE)." }

& $npmPath run tauri build
if ($LASTEXITCODE -ne 0) { throw "Tauri build failed (exit $LASTEXITCODE)." }

$releaseDir = Join-Path $root "release\PC Command Center"
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null

# The portable build needs WebView2Loader.dll next to the executable.
Copy-Item "src-tauri\target\release\pc-command-center.exe" (Join-Path $releaseDir "PC Command Center.exe") -Force
Copy-Item "src-tauri\target\release\WebView2Loader.dll" (Join-Path $releaseDir "WebView2Loader.dll") -Force

$installer = Get-ChildItem "src-tauri\target\release\bundle\nsis\*.exe" | Select-Object -First 1
if ($installer) {
    Copy-Item $installer.FullName (Join-Path $root "release\$($installer.Name)") -Force
    Write-Host "Installer: release\$($installer.Name)"
} else {
    Write-Warning "NSIS installer was not produced."
}

Write-Host "Portable:  release\PC Command Center\PC Command Center.exe"
