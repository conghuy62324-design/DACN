$ErrorActionPreference = 'Stop'
$compose = Join-Path $PSScriptRoot '_task2142_local_demo_20261129/compose.local.yml'
if (-not (Test-Path -LiteralPath $compose)) { throw 'Local demo compose file is missing.' }
docker compose -f $compose stop gateway frontend backend postgres
if ($LASTEXITCODE -ne 0) { throw 'Local demo stop failed.' }
Write-Output 'Local demo services stopped. Database and media volumes remain intact.'
