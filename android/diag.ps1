$ErrorActionPreference = "Continue"
Add-Type -AssemblyName System.IO.Compression.FileSystem

$apk = Join-Path $PSScriptRoot "build\base.apk"
$web = Join-Path $PSScriptRoot "assets\web"

"apk exists: $(Test-Path $apk)"
"web exists: $(Test-Path $web)"
$files = @(Get-ChildItem $web -Recurse -File)
"web files: $($files.Count)"

$zip = [System.IO.Compression.ZipFile]::Open($apk, [System.IO.Compression.ZipArchiveMode]::Update)
"opened, entries before: $($zip.Entries.Count)"
try {
    $first = $files[0]
    "first file: $($first.FullName)"
    $rel = $first.FullName.Substring($web.Length + 1).Replace([string][char]92, [string][char]47)
    "rel: [$rel]"
    $entry = $zip.CreateEntry("assets/web/$rel")
    "entry created: $($entry.FullName)"
} catch {
    "CREATE FAILED: $($_.Exception.GetType().Name): $($_.Exception.Message)"
} finally {
    $zip.Dispose()
    "disposed"
}

$again = [System.IO.Compression.ZipFile]::OpenRead($apk)
"entries after: $($again.Entries.Count)"
$again.Entries | Select-Object -First 5 -ExpandProperty FullName
$again.Dispose()
