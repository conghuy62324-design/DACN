<#
  Bật máy chủ tìm đường cho HuGo tại 127.0.0.1:8989.
  Lần đầu sẽ nhập dữ liệu đường Việt Nam (mất vài phút); các lần sau mở trong vài giây.
  Chạy:  powershell -ExecutionPolicy Bypass -File router\start-router.ps1
#>
param(
  [string]$DataDir = $(if ($env:HUGO_ROUTER_DIR) { $env:HUGO_ROUTER_DIR } else { 'C:\HUGO-AI\router' }),
  [string]$Java = $env:HUGO_JAVA,
  [int]$Port = 8989,
  [string]$Memory = '1200m',
  [switch]$ImportOnly
)
$ErrorActionPreference = 'Stop'
$jar = Join-Path $DataDir 'graphhopper-web-11.0.jar'
$pbf = Join-Path $DataDir 'vietnam-latest.osm.pbf'
foreach ($file in $jar, $pbf) { if (-not (Test-Path -LiteralPath $file)) { throw "Thiếu file $file. Xem router\README.md để tải." } }

function Get-JavaMajor([string]$exe) {
  try {
    $info = New-Object Diagnostics.ProcessStartInfo $exe, '-version'
    $info.RedirectStandardError = $true; $info.UseShellExecute = $false
    $p = [Diagnostics.Process]::Start($info); $text = $p.StandardError.ReadToEnd(); $p.WaitForExit()
    if ($text -match 'version "(\d+)') { return [int]$Matches[1] }
  } catch { }
  return 0
}
$found = @($Java, $(if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin\java.exe' }), 'java') +
  @(Get-ChildItem "$env:ProgramFiles\*\*\bin\java.exe", "$env:USERPROFILE\Downloads\*jdk*\*\bin\java.exe", "$env:USERPROFILE\Downloads\*jdk*\bin\java.exe" -ErrorAction SilentlyContinue | ForEach-Object FullName)
$exe = $found | Where-Object { $_ } | Where-Object { (Get-JavaMajor $_) -ge 17 } | Select-Object -First 1
if (-not $exe) { throw 'Cần Java 17 trở lên. Đặt biến HUGO_JAVA trỏ tới java.exe.' }

Set-Location -LiteralPath $PSScriptRoot
$options = @("-Xmx$Memory", '-Dfile.encoding=UTF-8', "-Ddw.graphhopper.datareader.file=$pbf", "-Ddw.graphhopper.graph.location=$(Join-Path $DataDir 'graph-vn')",
  "-Ddw.server.application_connectors[0].port=$Port", "-Ddw.server.admin_connectors[0].port=$($Port + 1)", '-jar', $jar)
Write-Host "Java: $exe"
& $exe @options $(if ($ImportOnly) { 'import' } else { 'server' }) config.yml
exit $LASTEXITCODE