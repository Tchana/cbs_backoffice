# Starts (or stops) a full copy of the backend on this computer. Needs Docker Desktop running.
#   .\scripts\local-db.ps1            start
#   .\scripts\local-db.ps1 stop       stop (data is kept)
param([ValidateSet('start', 'stop')][string]$Action = 'start')

. "$PSScriptRoot\local-common.ps1"

if ($Action -eq 'stop') { Invoke-Checked { supabase stop }; return }

Assert-Docker
$local = Start-LocalStack

# First run: build the structure from the files in the repo. A cloud copy replaces it later.
if ((Invoke-LocalSql "select to_regclass('public.profiles') is null") -eq 't') {
  Write-Host "Creating the database structure..."
  # full_schema.sql uses some things before defining them, so it takes two passes.
  Invoke-LocalFile "$Root\supabase\full_schema.sql" -IgnoreErrors
  Invoke-LocalFile "$PSScriptRoot\local-fixups.sql"
  Invoke-LocalFile "$Root\supabase\full_schema.sql" -IgnoreErrors
  Get-ChildItem "$Root\supabase\migrations\*.sql" | Sort-Object Name | ForEach-Object { Invoke-LocalFile $_.FullName }
}

$envFile = "$Root\.env.development.local"
$lines = @(
  '# Written by scripts/local-db.ps1. Used only by "npm run dev"; never committed or deployed.',
  "VITE_LOCAL_SUPABASE_URL=$($local.API_URL)",
  "VITE_LOCAL_SUPABASE_ANON_KEY=$($local.ANON_KEY)"
)

if ((Invoke-LocalSql "select count(*) from public.profiles where role = 'admin'") -eq '0') {
  $email = 'admin@cbs.test'
  $password = New-RandomPassword
  $headers = @{ apikey = $local.SERVICE_ROLE_KEY; Authorization = "Bearer $($local.SERVICE_ROLE_KEY)" }
  $body = @{ email = $email; password = $password; email_confirm = $true; user_metadata = @{ first_name = 'Local'; last_name = 'Admin' } } | ConvertTo-Json
  Invoke-RestMethod -Method Post -Uri "$($local.API_URL)/auth/v1/admin/users" -Headers $headers -ContentType 'application/json' -Body $body | Out-Null
  Invoke-LocalSql "update public.profiles set role = 'admin' where email = '$email'" | Out-Null
  $lines += "LOCAL_ADMIN_EMAIL=$email"
  $lines += "LOCAL_ADMIN_PASSWORD=$password"
  Write-Host "A local test admin was created. Its email and password are in .env.development.local"
} elseif (Test-Path $envFile) {
  $lines += Get-Content $envFile | Where-Object { $_ -like 'LOCAL_ADMIN_*' }
}
Set-Content -Path $envFile -Value $lines -Encoding ascii

Write-Host ""
Write-Host "Local database is running." -ForegroundColor Green
Write-Host "  Admin site : npm run dev, then choose 'Local' at the bottom right"
Write-Host "  Data viewer: $($local.STUDIO_URL)"
