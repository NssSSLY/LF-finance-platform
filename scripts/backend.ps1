param([ValidateSet('Build','Run','TestServer')][string]$Action='Run',[int]$Port=8080,[switch]$SkipBuild)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
$jarPath=Join-Path $projectRoot 'backend\target\finance-server-0.1.0-SNAPSHOT.jar'
if($Action -ne 'Build'){
 try{
  $runningHealth=Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 2
  if($runningHealth.status -eq 'UP'){Write-Output "Backend is already running at http://127.0.0.1:$Port. Reuse the existing service.";exit 0}
 }catch{}
}
if(!$SkipBuild){
 foreach($candidate in @($jarPath,($jarPath+'.original'))){
  if(Test-Path -LiteralPath $candidate){
   try{$jarHandle=[IO.File]::Open($candidate,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::None);$jarHandle.Dispose()}
   catch [IO.IOException]{throw 'The project backend is running. Stop its window before rebuilding, or use -SkipBuild to run the existing package. No build files were changed.'}
  }
 }
}
$javaHome=(Get-ChildItem -LiteralPath (Join-Path $projectRoot '.tools\java') -Directory | Select-Object -First 1).FullName
if(!$javaHome){throw 'Project JDK is missing. Run scripts/prepare-backend-tools.ps1 first.'}
$env:JAVA_HOME=$javaHome
$env:MAVEN_OPTS='-Dfile.encoding=UTF-8 -Duser.timezone=Asia/Shanghai'
if(!$SkipBuild){
 & (Join-Path $projectRoot '.tools\apache-maven-3.9.16\bin\mvn.cmd') -q -B -ntp -s (Join-Path $projectRoot '.tools\maven-settings.xml') "-Dmaven.repo.local=$(Join-Path $projectRoot '.tools\m2')" -f (Join-Path $projectRoot 'backend\pom.xml') package
 if($LASTEXITCODE -ne 0){throw 'Backend build failed'}
}
if(!(Test-Path -LiteralPath (Join-Path $projectRoot 'backend\target\finance-server-0.1.0-SNAPSHOT.jar'))){throw 'Build the backend before using SkipBuild.'}
if($Action -eq 'Build'){exit 0}
& (Join-Path $PSScriptRoot 'prepare-local-database.ps1')
$secrets=Get-Content -LiteralPath (Join-Path $projectRoot '.runtime\backend-secrets.json') -Raw | ConvertFrom-Json
$env:DB_USER='lingfei_app'
$env:DB_PASSWORD=$secrets.dbPassword
$env:DB_URL='jdbc:postgresql://127.0.0.1:55432/lingfei'
$env:BOOTSTRAP_ENABLED='true'
$env:BOOTSTRAP_PASSWORD=$secrets.bootstrapPassword
$env:COOKIE_SECURE='false'
$profile='local'
if($Action -eq 'TestServer'){$profile='test';$env:DB_URL='jdbc:postgresql://127.0.0.1:55432/lingfei_test'}
Write-Output "Starting backend at http://127.0.0.1:$Port (profile=$profile)"
Write-Output 'Local accounts: admin, reviewer, member. Password: .runtime/backend-secrets.json -> bootstrapPassword'
& (Join-Path $javaHome 'bin\java.exe') '-Dfile.encoding=UTF-8' '-Duser.timezone=Asia/Shanghai' -jar (Join-Path $projectRoot 'backend\target\finance-server-0.1.0-SNAPSHOT.jar') "--server.port=$Port" "--spring.profiles.active=$profile"
if($LASTEXITCODE -ne 0){throw 'Backend stopped with an error. Check the startup output.'}
