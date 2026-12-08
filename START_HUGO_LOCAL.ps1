$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$demo = Join-Path $root '_task2142_local_demo_20261129'
$compose = Join-Path $demo 'compose.local.yml'
$identity = Join-Path $demo 'private/identity.json'
if (-not (Test-Path -LiteralPath $identity)) { throw 'Local demo identity is missing. Existing credentials will not be recreated automatically.' }
$id = Get-Content -LiteralPath $identity -Raw | ConvertFrom-Json
if ($id.id -ne 'TASK21.42-LOCAL-DEMO' -or $id.mode -ne 'local-demo-2142' -or $id.composeProject -ne 'hugo_2142_local_demo_20261129' -or $id.database -ne 'hugo_2142_local_demo' -or $id.sentinel -ne 'hugotravel-2142-local-demo-v1') { throw 'Local demo identity mismatch.' }
$engineType = docker info --format '{{.OSType}}'
if ($LASTEXITCODE -ne 0 -or $engineType -ne 'linux') { throw 'Docker Linux Engine is not running.' }
$conf = docker compose -f $compose config --format json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $conf.name -ne $id.composeProject) { throw 'Compose project mismatch.' }
$gatewayId = docker compose -f $compose ps -q gateway
$gatewayRunning = $false
if ($gatewayId) { $gatewayRunning = (docker inspect --format '{{.State.Running}}' $gatewayId) -eq 'true' }
if (-not $gatewayRunning) {
    foreach ($port in @(18085, 18445)) {
        if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Port $port is already occupied; local demo was not started." }
    }
}
docker compose -f $compose up -d postgres backend frontend gateway
if ($LASTEXITCODE -ne 0) { throw 'Local demo start failed.' }
for ($n = 0; $n -lt 30; $n++) {
    $status = & curl.exe --ssl-revoke-best-effort -sS -o NUL -w '%{http_code}' --max-time 5 'https://demo.localhost:18445/api/hotels?limit=1'
    if ($LASTEXITCODE -eq 0 -and $status -eq '200') { break }
    Start-Sleep -Seconds 2
}
if ($n -ge 30) { throw 'Gateway did not become ready. Run .\STATUS_HUGO_LOCAL.ps1.' }
Write-Output 'Hugo local demo is running. Browser: https://demo.localhost:18445/ (trusted user-local development CA).'
Write-Output 'Credentials: _task2142_local_demo_20261129\private\accounts.json'
Write-Output 'Review Worker OFF. Qwen OFF. Database and volumes persist.'
