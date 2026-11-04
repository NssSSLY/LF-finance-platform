$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
New-Item -ItemType Directory -Path .tools -Force | Out-Null
if(!(Test-Path '.tools\java')){
 $metadata=Invoke-RestMethod -Uri 'https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&heap_size=normal&image_type=jdk&jvm_impl=hotspot&os=windows&vendor=eclipse' -TimeoutSec 60
 $package=$metadata[0].binary.package
 Invoke-WebRequest -UseBasicParsing -Uri $package.link -OutFile .tools\jdk21.zip -TimeoutSec 900
 if((Get-FileHash .tools\jdk21.zip -Algorithm SHA256).Hash.ToLowerInvariant() -ne $package.checksum){throw 'JDK checksum mismatch'}
 Expand-Archive -LiteralPath .tools\jdk21.zip -DestinationPath .tools\java
 @{url=$package.link;sha256=$package.checksum;version=$metadata[0].version.openjdk_version} | ConvertTo-Json | Set-Content -Encoding utf8 .tools\jdk-download.json
}
if(!(Test-Path '.tools\apache-maven-3.9.16')){
 $url='https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.16/apache-maven-3.9.16-bin.zip'
 Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile .tools\maven.zip -TimeoutSec 180
 $checksum=(Invoke-WebRequest -UseBasicParsing -Uri ($url+'.sha512') -TimeoutSec 30).Content.Trim().Split(' ')[0]
 if((Get-FileHash .tools\maven.zip -Algorithm SHA512).Hash.ToLowerInvariant() -ne $checksum.ToLowerInvariant()){throw 'Maven checksum mismatch'}
 Expand-Archive -LiteralPath .tools\maven.zip -DestinationPath .tools
}
if(!(Test-Path '.tools\postgresql18\pgsql\bin\pg_ctl.exe')){
 Invoke-WebRequest -UseBasicParsing -Uri 'https://get.enterprisedb.com/postgresql/postgresql-18.6-1-windows-x64-binaries.zip' -OutFile .tools\postgresql18.zip -TimeoutSec 900
 Expand-Archive -LiteralPath .tools\postgresql18.zip -DestinationPath .tools\postgresql18
}
'<settings xmlns="http://maven.apache.org/SETTINGS/1.2.0"><mirrors><mirror><id>verified-central</id><url>https://repo.maven.apache.org/maven2</url><mirrorOf>*</mirrorOf></mirror></mirrors></settings>' | Set-Content -Encoding utf8 .tools\maven-settings.xml
Write-Output 'Project-local Java 21, Maven and PostgreSQL 18 are ready.'
