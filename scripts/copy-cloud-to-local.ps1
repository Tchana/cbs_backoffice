# Replaces the local database with a copy of the online one (tables, accounts, rules, files).
# One direction only: nothing is ever written to the online database.
# You need: the online project restored, Docker Desktop running, and the database password.
#   .\scripts\copy-cloud-to-local.ps1
param([switch]$SkipFiles)

. "$PSScriptRoot\local-common.ps1"
Assert-Docker

$ref = (Get-Content "$Root\supabase\.temp\project-ref" -Raw).Trim()
$pooler = (Get-Content "$Root\supabase\.temp\pooler-url" -Raw).Trim()
$cloudUrl = "https://$ref.supabase.co"

Write-Host "This REPLACES the local data with the online data." -ForegroundColor Yellow
Write-Host "Anything entered only in the local database will be removed (a backup is saved first)."
if ((Read-Host "Type COPY to continue") -cne 'COPY') { return }

$secure = Read-Host "Online database password (Supabase > Project Settings > Database)" -AsSecureString
$password = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
$dbUrl = $pooler.Replace('@', ':' + [uri]::EscapeDataString($password) + '@')

$local = Start-LocalStack
$work = "$Root\supabase\.dump"
New-Item -ItemType Directory -Force $work | Out-Null

# 1. Download first: if the online project is unreachable, the local data is left untouched.
Write-Host "Downloading the online database..."
Invoke-Checked { supabase db dump --db-url $dbUrl -f "$work\schema.sql" }
Invoke-Checked { supabase db dump --db-url $dbUrl --data-only --use-copy -f "$work\data.sql" }

# Rules and triggers attached to the accounts and file tables are not part of the dump above.
$extrasQuery = @"
select format('drop policy if exists %I on storage.objects; create policy %I on storage.objects as %s for %s to %s%s%s;',
  policyname, policyname, permissive, cmd, array_to_string(roles, ', '),
  coalesce(' using (' || qual || ')', ''), coalesce(' with check (' || with_check || ')', ''))
from pg_policies where schemaname = 'storage' and tablename = 'objects'
union all
select 'drop trigger if exists ' || quote_ident(tgname) || ' on auth.users; ' || pg_get_triggerdef(t.oid) || ';'
from pg_trigger t join pg_proc p on p.oid = t.tgfoid join pg_namespace n on n.oid = p.pronamespace
where t.tgrelid = 'auth.users'::regclass and not t.tgisinternal and n.nspname = 'public';
"@
$cloudConn = $pooler.Replace('postgresql://', '') -replace '^([^@]+)@([^:]+):(\d+)/(.+)$', 'host=$2 port=$3 user=$1 dbname=$4 sslmode=require'
Invoke-Checked {
  $extrasQuery | docker exec -i -e "PGPASSWORD=$password" $Container sh -c "psql '$cloudConn' -At -v ON_ERROR_STOP=1 > /tmp/extras.sql"
}
Invoke-Checked { docker cp "${Container}:/tmp/extras.sql" "$work\extras.sql" | Out-Null }

# 2. Back up what is in the local database now.
$backup = "$Root\supabase\.backups\local-$(Get-Date -Format yyyyMMdd-HHmmss).sql"
New-Item -ItemType Directory -Force (Split-Path $backup) | Out-Null
Invoke-Checked { docker exec $Container sh -c "pg_dump -U postgres -d postgres --data-only --schema=public --schema=auth > /tmp/backup.sql" }
Invoke-Checked { docker cp "${Container}:/tmp/backup.sql" $backup | Out-Null }
Write-Host "Local backup: $backup"

# 3. Start from an empty database and load the copy.
Write-Host "Loading it into the local database..."
Invoke-Checked { supabase db reset --local }
Invoke-LocalFile "$work\schema.sql"
Invoke-LocalFile "$work\data.sql" -Before 'set session_replication_role = replica'
Invoke-LocalFile "$work\extras.sql"

# Bring the copy up to date with this code, if the online database is behind.
Get-ChildItem "$Root\supabase\migrations\00[89]_*.sql" | Sort-Object Name | ForEach-Object { Invoke-LocalFile $_.FullName }

# Links to files must point at the local copies.
$relink = @"
do `$`$
declare c record;
begin
  set local session_replication_role = replica;
  for c in select table_name, column_name from information_schema.columns
           join information_schema.tables t using (table_schema, table_name)
           where table_schema = 'public' and t.table_type = 'BASE TABLE' and data_type = 'text' loop
    execute format('update public.%I set %I = replace(%I, %L, %L) where %I like %L',
      c.table_name, c.column_name, c.column_name, '$cloudUrl', '$($local.API_URL)', c.column_name, '%$cloudUrl%');
  end loop;
end `$`$;
notify pgrst, 'reload schema';
"@
Invoke-LocalSql $relink | Out-Null

# 4. Files (course documents, books, pictures).
if (-not $SkipFiles) {
  Write-Host "Copying files. For private files (assignments) paste the service_role key, or press Enter to skip them."
  $key = Read-Host "Online service_role key (Supabase > Project Settings > API)" -AsSecureString
  $env:CLOUD_SERVICE_KEY = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($key))
  $env:CLOUD_URL = $cloudUrl
  $env:LOCAL_URL = $local.API_URL
  $env:LOCAL_SERVICE_KEY = $local.SERVICE_ROLE_KEY
  Invoke-LocalSql "select coalesce(json_agg(json_build_object('bucket', o.bucket_id, 'name', o.name, 'public', b.public, 'type', o.metadata->>'mimetype')), '[]') from storage.objects o join storage.buckets b on b.id = o.bucket_id where o.bucket_id <> 'app-releases'" |
    Set-Content -Path "$work\files.json" -Encoding UTF8
  try { Invoke-Checked { node "$PSScriptRoot\copy-files.mjs" "$work\files.json" } }
  finally { $env:CLOUD_SERVICE_KEY = $null; $env:LOCAL_SERVICE_KEY = $null }
}

# The downloaded copy holds personal data, so it is not kept.
Remove-Item "$work\schema.sql", "$work\data.sql", "$work\extras.sql" -ErrorAction SilentlyContinue
Write-Host "Done. The local database now matches the online one; sign in with your usual account." -ForegroundColor Green
