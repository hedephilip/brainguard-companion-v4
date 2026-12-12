# BrainGuard Companion — APK build without Gradle.
# Uses the JDK 17 and Android SDK 34 already present on this machine and runs
# the same steps Gradle would: javac -> d8 -> aapt2 link -> add dex -> zipalign
# -> apksigner. Fails loudly at the first step that breaks.

# Native tools (keytool, apksigner) write progress to stderr, which PowerShell 5.1
# turns into a terminating error when this is set to Stop. Every native call is
# checked explicitly via $LASTEXITCODE instead.
$ErrorActionPreference = "Continue"

$root      = Split-Path -Parent $PSScriptRoot
$android   = $PSScriptRoot
$toolsHome = Join-Path $env:USERPROFILE ".shadow-trade-tools"
$buildTools = Join-Path $toolsHome "sdk\build-tools\34.0.0"
$platform   = Join-Path $toolsHome "sdk\platforms\android-34\android.jar"
$javaHome   = Join-Path $toolsHome "jdk-17.0.20.1+1"

$env:JAVA_HOME = $javaHome
$env:PATH = (Join-Path $javaHome "bin") + ";" + $env:PATH
$javac    = Join-Path $javaHome "bin\javac.exe"
$keytool  = Join-Path $javaHome "bin\keytool.exe"
$aapt2    = Join-Path $buildTools "aapt2.exe"
$aapt     = Join-Path $buildTools "aapt.exe"
$d8       = Join-Path $buildTools "d8.bat"
$zipalign = Join-Path $buildTools "zipalign.exe"
$apksigner = Join-Path $buildTools "apksigner.bat"

foreach ($tool in @($javac, $keytool, $aapt2, $aapt, $d8, $zipalign, $apksigner, $platform)) {
    if (-not (Test-Path $tool)) { throw "Missing build tool: $tool" }
}

$out = Join-Path $android "build"
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Path $out | Out-Null
$classes = Join-Path $out "classes"
$dex = Join-Path $out "dex"
New-Item -ItemType Directory -Path $classes, $dex | Out-Null

# 1. Package the web build into assets/web.
$web = Join-Path $android "assets\web"
if (Test-Path $web) { Remove-Item -Recurse -Force $web }
New-Item -ItemType Directory -Path $web | Out-Null
Copy-Item (Join-Path $root "index.html") -Destination $web
Copy-Item (Join-Path $root "manifest.webmanifest") -Destination $web
Copy-Item (Join-Path $root "sw.js") -Destination $web
Copy-Item (Join-Path $root "src") -Destination $web -Recurse
$assetFiles = (Get-ChildItem $web -Recurse -File).Count
Write-Host "assets bundled: $assetFiles files"

# 2. Compile.
$sources = Get-ChildItem (Join-Path $android "src") -Recurse -Filter *.java | ForEach-Object { $_.FullName }
$argFile = Join-Path $out "sources.txt"
($sources -join [Environment]::NewLine) | Set-Content -Encoding ASCII $argFile
& $javac -nowarn --release 11 -classpath $platform -d $classes "@$argFile"
if ($LASTEXITCODE -ne 0) { throw "javac failed" }
Write-Host "javac ok"

# 3. Dex.
$classFiles = Get-ChildItem $classes -Recurse -Filter *.class | ForEach-Object { $_.FullName }
& $d8 --lib $platform --min-api 24 --output $dex @classFiles
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }
Write-Host "d8 ok"

# 4. Link resources and assets.
$baseApk = Join-Path $out "base.apk"
& $aapt2 link -o $baseApk -I $platform --manifest (Join-Path $android "AndroidManifest.xml") --min-sdk-version 24 --target-sdk-version 34 --version-code 13 --version-name 5.6.2
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }
Write-Host "aapt2 link ok"

# 5. Add the web assets explicitly. aapt2 link -A did not package them, which
#    produced a signed APK that would have opened to a blank screen.
# ZipArchiveMode lives in System.IO.Compression, not the FileSystem assembly.
# Loading only FileSystem leaves [ZipArchiveMode] undefined, so Open() returns null.
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($baseApk, [System.IO.Compression.ZipArchiveMode]::Update)
try {
    Get-ChildItem $web -Recurse -File | ForEach-Object {
        $rel = $_.FullName.Substring($web.Length + 1).Replace([string][char]92, [string][char]47)
        $entry = $zip.CreateEntry("assets/web/$rel")
        $input = [System.IO.File]::OpenRead($_.FullName)
        $output = $entry.Open()
        $input.CopyTo($output)
        $output.Dispose()
        $input.Dispose()
    }
} finally {
    $zip.Dispose()
}

$verify = [System.IO.Compression.ZipFile]::OpenRead($baseApk)
    $assetCount = @($verify.Entries | Where-Object { $_.FullName.StartsWith("assets/web/") }).Count
$verify.Dispose()
if ($assetCount -lt 10) { throw "assets were not packaged (found $assetCount)" }
Write-Host "web assets packaged: $assetCount"

# 6. Put classes.dex inside the archive.
Push-Location $dex
& $aapt add $baseApk "classes.dex"
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "adding classes.dex failed" }
Pop-Location
Write-Host "dex packaged"

# 6. Align, sign.
$aligned = Join-Path $out "aligned.apk"
& $zipalign -f 4 $baseApk $aligned
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

$keystore = Join-Path $android "debug.keystore"
if (-not (Test-Path $keystore)) {
    & $keytool -genkeypair -keystore $keystore -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=BrainGuard Debug,O=BrainGuard,C=MY" 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
}

$signed = Join-Path $android "BrainGuardCompanion-5.6.2-debug.apk"
if (Test-Path $signed) { Remove-Item -Force $signed }
& $apksigner sign --ks $keystore --ks-pass pass:android --key-pass pass:android --out $signed $aligned
if ($LASTEXITCODE -ne 0) { throw "apksigner failed" }

& $apksigner verify --print-certs $signed | Select-Object -First 3

$size = [math]::Round((Get-Item $signed).Length / 1MB, 2)
Write-Host "APK ready: $signed ($size MB)"
