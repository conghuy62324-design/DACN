$ErrorActionPreference = 'Stop'
$compose = Join-Path $PSScriptRoot '_task2142_local_demo_20261129/compose.local.yml'
if (-not (Test-Path -LiteralPath $compose)) { throw 'Local demo compose file is missing.' }
docker compose -f $compose ps
if ($LASTEXITCODE -ne 0) { throw 'Could not inspect local demo.' }
$status = & curl.exe --ssl-revoke-best-effort -sS -o NUL -w '%{http_code}' --max-time 5 'https://demo.localhost:18445/api/hotels?limit=1' 2>$null
if ($LASTEXITCODE -eq 0 -and $status -eq '200') {
    Write-Output 'Website/API: ONLINE (HTTP 200)'
} else {
    Write-Output 'Website/API: OFFLINE or not ready'
}
Write-Output 'URL: https://demo.localhost:18445/'
Write-Output 'Agent Core: ON; Qwen: OFF; Review Worker: OFF (local demo configuration)'
