param([ValidateSet('protect','unprotect')][string]$Action)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$raw = [Console]::In.ReadToEnd()
if ($Action -eq 'protect') {
  $plain = [Text.Encoding]::UTF8.GetBytes($raw)
  try {
    $sealed = [Security.Cryptography.ProtectedData]::Protect(
      $plain, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
    [Console]::Out.Write([Convert]::ToBase64String($sealed))
  } finally {
    [Array]::Clear($plain, 0, $plain.Length)
  }
} else {
  $sealed = [Convert]::FromBase64String($raw.Trim())
  $plain = [Security.Cryptography.ProtectedData]::Unprotect(
    $sealed, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
  try {
    [Console]::Out.Write([Text.Encoding]::UTF8.GetString($plain))
  } finally {
    [Array]::Clear($plain, 0, $plain.Length)
  }
}
