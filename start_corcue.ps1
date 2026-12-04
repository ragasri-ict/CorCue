param(
  [switch]$BuildFrontendOnly
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $RepoRoot

$VenvPy = Join-Path $RepoRoot ".venv\Scripts\python.exe"
$PythonExe = if (Test-Path $VenvPy) { $VenvPy } else { "python" }

if ($BuildFrontendOnly) {
  Set-Location (Join-Path $RepoRoot "frontend")
  npm run build
  exit $LASTEXITCODE
}

& $PythonExe (Join-Path $RepoRoot "scripts\start_local.py")
exit $LASTEXITCODE
