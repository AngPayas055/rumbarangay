# Windows recovery rehearsal

Use a standard Windows user on a trusted PC. Use a separate encrypted scratch volume (shown as R:) with private ACLs and adequate space, outside sync and separate from key storage. Use native PostgreSQL 17 binaries with their libraries, no service registration. The default PG17 installation was absent at inspection. Adjust $bin to the verified local distribution. Use a new PowerShell window without production PG variables. Never point these commands at a running cluster.

## Download and verify

Use the tested temporary MFA recovery session. If it uses a named profile set AWS_PROFILE first. Compare the prefix with the trusted EC2 service log and review versions for unexpected overwrites. Stop on ambiguity. The manifest detects corruption, it cannot authenticate the writer.

```powershell
$ErrorActionPreference = 'Stop'
function Invoke-CheckedProgram($exe, [string[]]$arguments) {
    & $exe @arguments
    if ($LASTEXITCODE -ne 0) { throw "$exe failed" }
}
$aws = "$env:LOCALAPPDATA\Programs\Amazon\AWSCLIV2\aws.exe"
$env:AWS_DEFAULT_REGION = 'ap-southeast-1'
$env:AWS_PAGER = ''
$bucket = Read-Host 'Existing backup bucket name from private records'
if ($bucket -cnotmatch '^[a-z0-9.-]+$') { throw 'Invalid bucket' }
$prefix = Read-Host 'Completed prefix without trailing slash'
if ($prefix -cnotmatch '^rumbarangay/[0-9]{8}T[0-9]{6}Z-[a-f0-9]{16}$') { throw 'Invalid prefix' }
Invoke-CheckedProgram $aws @('s3api','list-object-versions','--bucket',$bucket,'--prefix',"$prefix/",'--query','Versions[].[Key,VersionId,IsLatest,LastModified]')
if ((Read-Host 'Type VERIFIED after comparing versions and log') -cne 'VERIFIED') { throw 'Stop' }
$dir = 'R:\drill-' + [guid]::NewGuid().ToString('N')
New-Item -ItemType Directory -Path $dir | Out-Null
Set-Location -LiteralPath $dir
foreach ($file in 'complete','database.age','queue.age') {
    Invoke-CheckedProgram $aws @('s3api','get-object','--bucket',$bucket,'--key',"$prefix/$file",$file,'--query','VersionId')
}
$expected = foreach ($file in 'database.age','queue.age') {
    (Get-FileHash $file -Algorithm SHA256).Hash.ToLowerInvariant() + '  ' + $file
}
if ([IO.File]::ReadAllText("$dir\complete") -cne (($expected -join "`n") + "`n")) { throw 'Manifest mismatch' }
$dir
```

Compare returned version IDs again. Disconnect networking before recovery. Only the key holder performs local decryption of both files using age v1.4.0 and the existing offline procedure. Save outputs as database.dump and queue.tar inside $dir. Require successful exit for both. Dismount the identity volume. No script here takes an identity path. Keep this PowerShell session open.

## Disposable loopback cluster

Use a fresh random drill password at initdb and repeat at each prompt. No trust authentication. Keep networking disconnected. The commands use absolute binary paths and explicit host and port. Use trusted archives only. Stop on unexpected queue paths or links.

```powershell
$bin = 'C:\Program Files\PostgreSQL\17\bin'
$tar = "$env:SystemRoot\System32\tar.exe"
if ((Get-Location).Path -ne $dir) { throw 'Wrong directory' }
if (Get-ChildItem Env:PG*) { throw 'Clear PostgreSQL environment overrides first' }
if ((Invoke-CheckedProgram "$bin\pg_ctl.exe" @('--version')) -notmatch 'PostgreSQL\) 17\.') { throw 'Need PG17' }
foreach ($file in 'database.dump','queue.tar') {
    if ((Get-Item $file).Length -eq 0) { throw 'Empty archive' }
}
$listing = @(Invoke-CheckedProgram $tar @('-tvf','queue.tar'))
foreach ($line in $listing) {
    if ($line -cnotmatch '^(d.*\s\./?|-.*\s\./[a-zA-Z0-9_-]+\.json)$') { throw 'Review unexpected queue entry separately' }
}
New-Item -ItemType Directory outbox | Out-Null
Invoke-CheckedProgram $tar @('-xf','queue.tar','-C','outbox')
Get-ChildItem outbox -File | ForEach-Object {
    Get-Content $_.FullName -Raw -Encoding UTF8 | ConvertFrom-Json | Out-Null
    $_.Name
}
$env:TEMP = $env:TMP = $dir
$data = "$dir\cluster"
$conn = @('-h','127.0.0.1','-p','55437','-U','drill','-W')
Invoke-CheckedProgram "$bin\initdb.exe" @('-D',$data,'-U','drill','-W','-A','scram-sha-256','-E','UTF8','--locale=C')
$ctl = "$bin\pg_ctl.exe"
try {
    Invoke-CheckedProgram $ctl @('start','-D',$data,'-l',"$dir\server.log",'-o','-h 127.0.0.1 -p 55437','-w')
    Invoke-CheckedProgram "$bin\createdb.exe" ($conn + @('rum_drill'))
    $db = $conn + @('-d','rum_drill')
    Invoke-CheckedProgram "$bin\pg_restore.exe" ($db + @('--no-owner','--no-privileges','--single-transaction','--exit-on-error','database.dump'))
    $sql = @'
DO $drill$
BEGIN
  IF to_regclass('public.sessions') IS NOT NULL THEN
    TRUNCATE public.sessions, public.account_tokens;
  END IF;
END
$drill$;
SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1;
SELECT format('SELECT %L AS relation, count(*) FROM public.%I',tablename,tablename)
FROM pg_tables WHERE schemaname='public'
AND tablename IN ('players','races','race_results','sessions','account_tokens')
\gexec
'@
    Set-Content -Encoding ASCII verify.sql $sql
    Invoke-CheckedProgram "$bin\psql.exe" ($db + @('-X','-v','ON_ERROR_STOP=1','-f','verify.sql'))
    Invoke-CheckedProgram "$bin\pg_dump.exe" ($db + @('--no-owner','--no-acl','-Fc','-f','recovered.dump'))
} finally {
    if (Test-Path "$data\postmaster.pid") {
        Invoke-CheckedProgram $ctl @('stop','-D',$data,'-m','fast','-w')
    }
}
```

For the first pre-migration snapshot expect no application tables and an empty outbox. For later snapshots require the matching migration inventory, zero sessions and tokens, and independently expected player, race and result counts. Reconcile queue UUIDs against races without replaying. Record prefix, versions, counts, elapsed time and shutdown status. Confirm PostgreSQL stopped before reconnecting. Dispose of the encrypted scratch volume securely after review. Windows locale and collation differ from Alpine. This drill verifies logical recovery only. Do not cut over or send files to EC2.
