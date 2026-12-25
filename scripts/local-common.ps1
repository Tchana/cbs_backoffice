# Shared helpers for the local database scripts.
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Container = 'supabase_db_cbs_backoffice'
Set-Location $Root

# Native programs do not stop a PowerShell script on failure by themselves.
function Invoke-Checked([scriptblock]$Command) {
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { & $Command } finally { $ErrorActionPreference = $previous }
  if ($LASTEXITCODE -ne 0) { throw "Command failed (exit $LASTEXITCODE): $Command" }
}

function Assert-Docker {
  $ErrorActionPreference = 'Continue'
  docker info *> $null
  if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop is not running. Start it, wait until it says "Engine running", then try again.' }
}

function Start-LocalStack {
  Invoke-Checked { supabase start | Out-Host }
  $values = @{}
  $ErrorActionPreference = 'Continue'
  supabase status -o env 2>$null | ForEach-Object {
    if ($_ -match '^([A-Z_]+)="?(.*?)"?$') { $values[$Matches[1]] = $Matches[2] }
  }
  if (-not $values.ANON_KEY) { throw 'Could not read the local keys from "supabase status".' }
  return $values
}

function Invoke-LocalSql([string]$Sql) {
  $out = Invoke-Checked { $Sql | docker exec -i $Container psql -U postgres -d postgres -At -v ON_ERROR_STOP=1 }
  return ($out | Out-String).Trim()
}

# Copies the file into the container so that accented characters survive PowerShell.
function Invoke-LocalFile([string]$Path, [switch]$IgnoreErrors, [string]$Before) {
  Invoke-Checked { docker cp $Path "${Container}:/tmp/run.sql" | Out-Null }
  $stop = if ($IgnoreErrors) { '0' } else { '1' }
  $psql = @('exec', $Container, 'psql', '-U', 'postgres', '-d', 'postgres', '-q', '-v', "ON_ERROR_STOP=$stop")
  if ($Before) { $psql += @('-c', $Before) }
  $psql += @('-f', '/tmp/run.sql')
  Invoke-Checked { docker @psql | Out-Null }
}

function New-RandomPassword {
  $bytes = New-Object byte[] 18
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  return [Convert]::ToBase64String($bytes).Replace('+', 'x').Replace('/', 'y')
}
