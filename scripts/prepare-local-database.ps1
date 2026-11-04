$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$runtimeRoot=Join-Path $projectRoot '.runtime'
$runtimeAlias=Join-Path $env:TEMP 'leadflight-finance-dev'
if(Test-Path -LiteralPath $runtimeAlias){
 $existing=Get-Item -LiteralPath $runtimeAlias
 if($existing.LinkType -ne 'Junction' -or [IO.Path]::GetFullPath($existing.Target[0]) -ne [IO.Path]::GetFullPath($projectRoot)){throw 'The runtime alias belongs to another directory. Do not overwrite it.'}
}else{New-Item -ItemType Junction -Path $runtimeAlias -Target $projectRoot | Out-Null}
$pgBin=Join-Path $runtimeAlias '.tools\postgresql18\pgsql\bin'
$pgData=Join-Path $runtimeAlias '.runtime\pgdata'
$secretsFile=Join-Path $runtimeRoot 'backend-secrets.json'
New-Item -ItemType Directory -Path $runtimeRoot -Force | Out-Null
if(!(Test-Path -LiteralPath $secretsFile)){
 if(Test-Path -LiteralPath (Join-Path $pgData 'PG_VERSION')){throw 'Database credentials are missing; restore .runtime/backend-secrets.json before continuing.'}
 $secrets=@{dbAdminPassword=([Guid]::NewGuid().ToString('N'));dbPassword=([Guid]::NewGuid().ToString('N'));bootstrapPassword=([Guid]::NewGuid().ToString('N'))}
 $secrets | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath $secretsFile
}
$secrets=Get-Content -LiteralPath $secretsFile -Raw | ConvertFrom-Json
if(!(Test-Path -LiteralPath (Join-Path $pgData 'PG_VERSION'))){
 $passwordFile=Join-Path $runtimeRoot 'pg-init-password.txt'
 $secrets.dbAdminPassword | Set-Content -Encoding ascii -LiteralPath $passwordFile
 & (Join-Path $pgBin 'initdb.exe') -D $pgData -U lingfei_admin --pwfile=$(Join-Path $runtimeAlias '.runtime\pg-init-password.txt') --auth=scram-sha-256 --encoding=UTF8 --locale=C
 if($LASTEXITCODE -ne 0){throw 'PostgreSQL initialization failed'}
 Remove-Item -LiteralPath $passwordFile
}
& (Join-Path $pgBin 'pg_ctl.exe') -D $pgData status *> $null
if($LASTEXITCODE -ne 0){
 & (Join-Path $pgBin 'pg_ctl.exe') -D $pgData -l (Join-Path $runtimeAlias '.runtime\postgresql.log') -o '-p 55432 -h 127.0.0.1' -w start
 if($LASTEXITCODE -ne 0){throw 'PostgreSQL startup failed'}
}
$oldPassword=$env:PGPASSWORD
try{
 $env:PGPASSWORD=$secrets.dbAdminPassword
 $psql=Join-Path $pgBin 'psql.exe'
 $exists=& $psql -h 127.0.0.1 -p 55432 -U lingfei_admin -d postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname='lingfei_app'"
 if($LASTEXITCODE -ne 0){throw 'Cannot connect to the project database'}
 if($exists -ne '1'){& $psql -h 127.0.0.1 -p 55432 -U lingfei_admin -d postgres -v ON_ERROR_STOP=1 -c "CREATE ROLE lingfei_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '$($secrets.dbPassword)'"}
 foreach($dbName in @('lingfei','lingfei_test')){
  $exists=& $psql -h 127.0.0.1 -p 55432 -U lingfei_admin -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$dbName'"
  if($exists -ne '1'){& $psql -h 127.0.0.1 -p 55432 -U lingfei_admin -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $dbName OWNER lingfei_app";if($LASTEXITCODE -ne 0){throw 'Database creation failed'}}
 }
}finally{$env:PGPASSWORD=$oldPassword}
Write-Output 'Project PostgreSQL is ready on 127.0.0.1:55432. Credentials: .runtime/backend-secrets.json'
