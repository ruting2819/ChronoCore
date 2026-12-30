param(
    [ValidateSet("cn", "global")]
    [string]$Edition = "cn",
    [string]$WebDistDir = "",
    [string]$OutApk = ""
)

$ErrorActionPreference = "Stop"

$ChronoRoot = Split-Path -Parent $PSScriptRoot
$AndroidDir = Join-Path $ChronoRoot "android"
if (-not $WebDistDir) {
    $WebDistDir = if ($Edition -eq "global") { Join-Path $ChronoRoot "web\dist-global" } else { Join-Path $ChronoRoot "web\dist" }
}
$BuildDir   = Join-Path $AndroidDir "build"
$KeystoreDir = Join-Path $ChronoRoot ".keystore"

if (-not $OutApk) {
    $OutApk = if ($Edition -eq "global") { Join-Path $BuildDir "ChronoCore-v2.4.0-global.apk" } else { Join-Path $BuildDir "ChronoCore-v2.4.0.apk" }
}

function Resolve-JdkHome {
    if ($env:JAVA_HOME -and (Test-Path (Join-Path $env:JAVA_HOME "bin\javac.exe"))) {
        return $env:JAVA_HOME
    }
    $sharedJdkRoot = Join-Path $env:USERPROFILE ".dsh\shared\toolchains\android-build\jdk21"
    if (Test-Path $sharedJdkRoot) {
        $sub = Get-ChildItem -Path $sharedJdkRoot -Directory | Sort-Object Name -Descending | Select-Object -First 1
        if ($sub -and (Test-Path (Join-Path $sub.FullName "bin\javac.exe"))) {
            return $sub.FullName
        }
    }
    throw "JDK 17+ not found. Set JAVA_HOME to a valid JDK installation."
}

function Resolve-AndroidSdk {
    foreach ($cand in @($env:ANDROID_SDK_ROOT, $env:ANDROID_HOME, (Join-Path $env:USERPROFILE ".dsh\shared\toolchains\android-sdk"), (Join-Path $env:LOCALAPPDATA "Android\Sdk"))) {
        if ($cand -and (Test-Path (Join-Path $cand "platforms"))) {
            return $cand
        }
    }
    throw "Android SDK not found. Set ANDROID_SDK_ROOT."
}

$JdkHome = Resolve-JdkHome
$SdkRoot = Resolve-AndroidSdk

$JavaExe    = Join-Path $JdkHome "bin\java.exe"
$JavacExe   = Join-Path $JdkHome "bin\javac.exe"
$KeytoolExe = Join-Path $JdkHome "bin\keytool.exe"

$BtDir = Get-ChildItem -Path (Join-Path $SdkRoot "build-tools") -Directory |
    Where-Object { (Test-Path (Join-Path $_.FullName "aapt.exe")) -or (Test-Path (Join-Path $_.FullName "aapt2.exe")) } |
    Sort-Object {
        if ($_.Name -eq "35.0.0") { 0 }
        elseif ($_.Name -eq "34.0.0") { 1 }
        else { 2 }
    } |
    Select-Object -First 1
if (-not $BtDir) { throw "No Android build-tools found under $SdkRoot" }

$PlatDir = Get-ChildItem -Path (Join-Path $SdkRoot "platforms") -Directory |
    Where-Object { $_.Name -eq "android-35" -or $_.Name -eq "android-36" -or $_.Name -eq "android-34" } |
    Sort-Object { if ($_.Name -eq "android-35") { 0 } else { 1 } } |
    Select-Object -First 1
if (-not $PlatDir) { throw "Android platform jar (android-34+) not found under $SdkRoot\platforms" }

$AaptExe       = Join-Path $BtDir.FullName "aapt.exe"
$Aapt2Exe      = Join-Path $BtDir.FullName "aapt2.exe"
$ZipalignExe   = Join-Path $BtDir.FullName "zipalign.exe"
$D8Jar         = Join-Path $BtDir.FullName "lib\d8.jar"
$ApksignerJar  = Join-Path $BtDir.FullName "lib\apksigner.jar"
$AndroidJar    = Join-Path $PlatDir.FullName "android.jar"

if (-not (Test-Path (Join-Path $WebDistDir "index.html"))) {
    throw "Frontend bundle missing at $WebDistDir\index.html. Run 'npm run build:web' (or 'npm run build:web:global') first."
}

if (-not (Test-Path $BuildDir)) {
    New-Item -ItemType Directory -Force -Path $BuildDir | Out-Null
}
if (Test-Path $OutApk) {
    Remove-Item -Path $OutApk -Force
}

# Use AppData\LocalLow when available so toolchains carrying Low Mandatory Integrity labels can write scratch outputs cleanly
$ScratchRoot = Join-Path $env:USERPROFILE "AppData\LocalLow"
if (-not (Test-Path $ScratchRoot)) {
    $ScratchRoot = [System.IO.Path]::GetTempPath()
}
$WorkDir = Join-Path $ScratchRoot ("cc_apk_" + [guid]::NewGuid().ToString("N").Substring(0, 8))
$StageResDir    = Join-Path $WorkDir "res"
$StageManifest  = Join-Path $WorkDir "AndroidManifest.xml"
$CompiledResZip = Join-Path $WorkDir "compiled_res.zip"
$GenJavaDir     = Join-Path $WorkDir "gen"
$ClassesDir     = Join-Path $WorkDir "classes"
$DexDir         = Join-Path $WorkDir "dex"
$StageAssets    = Join-Path $WorkDir "stage\assets\www"
$UnalignedApk   = Join-Path $WorkDir "unaligned.apk"
$AlignedApk     = Join-Path $WorkDir "aligned.apk"
$SignedTempApk  = Join-Path $WorkDir "signed.apk"
$StageKeystore  = Join-Path $WorkDir "chronocore-release.jks"

$GenPkgDir = if ($Edition -eq "global") { Join-Path $GenJavaDir "com\ruting\chronocore\global" } else { Join-Path $GenJavaDir "com\ruting\chronocore" }
New-Item -ItemType Directory -Force -Path $StageResDir, $GenPkgDir, $ClassesDir, $DexDir, $StageAssets | Out-Null

try {
    Write-Host "[1/6] Staging Android resources (edition=$Edition)..."
    Copy-Item -Path (Join-Path $AndroidDir "res\*") -Destination $StageResDir -Recurse -Force
    Copy-Item -Path (Join-Path $AndroidDir "AndroidManifest.xml") -Destination $StageManifest -Force

    if ($Edition -eq "global") {
        $manifestXml = Get-Content -Path $StageManifest -Raw -Encoding UTF8
        $manifestXml = $manifestXml.Replace('package="com.ruting.chronocore"', 'package="com.ruting.chronocore.global"')
        $manifestXml = $manifestXml.Replace('android:name=".MainActivity"', 'android:name="com.ruting.chronocore.MainActivity"')
        $manifestXml = $manifestXml.Replace(
            '<meta-data android:name="com.ruting.chronocore.LICENSE" android:value="Apache-2.0" />',
            "<meta-data android:name=`"com.ruting.chronocore.LICENSE`" android:value=`"Apache-2.0`" />`r`n        <meta-data android:name=`"com.ruting.chronocore.EDITION`" android:value=`"global`" />"
        )
        [System.IO.File]::WriteAllText($StageManifest, $manifestXml, (New-Object System.Text.UTF8Encoding($false)))
    }

    Write-Host "[2/6] Compiling & linking Android resources with aapt2 ($($BtDir.Name))..."
    & $Aapt2Exe compile --dir $StageResDir -o $CompiledResZip
    if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed ($LASTEXITCODE)" }

    & $Aapt2Exe link `
        -I $AndroidJar `
        --manifest $StageManifest `
        --java $GenJavaDir `
        -o $UnalignedApk `
        $CompiledResZip
    if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed ($LASTEXITCODE)" }

    Write-Host "[3/6] Compiling Java sources with JDK 21 (--release 11)..."
    $JavaSources = @()
    $JavaSources += Get-ChildItem -Path (Join-Path $AndroidDir "java") -Filter "*.java" -Recurse | ForEach-Object { $_.FullName }
    $JavaSources += Get-ChildItem -Path $GenJavaDir -Filter "*.java" -Recurse | ForEach-Object { $_.FullName }

    & $JavacExe -encoding UTF-8 --release 11 -cp $AndroidJar -d $ClassesDir $JavaSources
    if ($LASTEXITCODE -ne 0) { throw "javac failed ($LASTEXITCODE)" }

    Write-Host "[4/6] Dexing bytecode with D8 (min-api 26)..."
    $ClassFiles = Get-ChildItem -Path $ClassesDir -Filter "*.class" -Recurse | ForEach-Object { $_.FullName }
    & $JavaExe -cp $D8Jar com.android.tools.r8.D8 --release --min-api 26 --lib $AndroidJar --output $DexDir $ClassFiles
    if ($LASTEXITCODE -ne 0) { throw "d8 failed ($LASTEXITCODE)" }

    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $ResolvedDist = (Resolve-Path $WebDistDir).Path.TrimEnd('\', '/')
    $zip = [System.IO.Compression.ZipFile]::Open($UnalignedApk, [System.IO.Compression.ZipArchiveMode]::Update)
    try {
        foreach ($dex in (Get-ChildItem -Path $DexDir -Filter "*.dex")) {
            $existing = $zip.GetEntry($dex.Name)
            if ($existing) { $existing.Delete() }
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $zip,
                $dex.FullName,
                $dex.Name,
                [System.IO.Compression.CompressionLevel]::Optimal
            ) | Out-Null
        }
        foreach ($asset in (Get-ChildItem -Path $ResolvedDist -File -Recurse)) {
            $rel = $asset.FullName.Substring($ResolvedDist.Length).TrimStart('\', '/') -replace '\\', '/'
            $entryName = "assets/www/$rel"
            $existing = $zip.GetEntry($entryName)
            if ($existing) { $existing.Delete() }
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $zip,
                $asset.FullName,
                $entryName,
                [System.IO.Compression.CompressionLevel]::Optimal
            ) | Out-Null
        }
    } finally {
        $zip.Dispose()
    }

    Write-Host "[5/6] Aligning & signing APK (v1 + v2 + v3)..."
    & $ZipalignExe -p -f 4 $UnalignedApk $AlignedApk
    if ($LASTEXITCODE -ne 0) { throw "zipalign failed ($LASTEXITCODE)" }

    New-Item -ItemType Directory -Force -Path $KeystoreDir | Out-Null
    $KeystorePath = Join-Path $KeystoreDir "chronocore-release.jks"
    $KsPass = "ChronoCoreRelease2026"
    $KeyAlias = "chronocore"

    if (Test-Path $KeystorePath) {
        Copy-Item -Path $KeystorePath -Destination $StageKeystore -Force
    } else {
        & $KeytoolExe -genkeypair -v `
            -keystore $StageKeystore `
            -storetype PKCS12 `
            -alias $KeyAlias `
            -keyalg RSA `
            -keysize 2048 `
            -validity 10000 `
            -storepass $KsPass `
            -keypass $KsPass `
            -dname "CN=Ruting, OU=ChronoCore, O=Ruting, C=CN" | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "keytool failed ($LASTEXITCODE)" }
        Copy-Item -Path $StageKeystore -Destination $KeystorePath -Force
    }

    & $JavaExe -jar $ApksignerJar sign `
        --ks $StageKeystore `
        --ks-key-alias $KeyAlias `
        --ks-pass "pass:$KsPass" `
        --key-pass "pass:$KsPass" `
        --v1-signing-enabled true `
        --v2-signing-enabled true `
        --v3-signing-enabled true `
        --out $SignedTempApk `
        $AlignedApk
    if ($LASTEXITCODE -ne 0) { throw "apksigner sign failed ($LASTEXITCODE)" }

    Write-Host "[6/6] Verifying APK alignment, signature & manifest..."
    & $ZipalignExe -c 4 $SignedTempApk
    if ($LASTEXITCODE -ne 0) { throw "zipalign verification failed ($LASTEXITCODE)" }

    & $JavaExe -jar $ApksignerJar verify --verbose --print-certs $SignedTempApk
    if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed ($LASTEXITCODE)" }

    if (Test-Path $AaptExe) {
        & $AaptExe dump badging $SignedTempApk
    }

    $OutParent = Split-Path -Parent $OutApk
    if ($OutParent -and -not (Test-Path $OutParent)) {
        New-Item -ItemType Directory -Force -Path $OutParent | Out-Null
    }
    Copy-Item -Path $SignedTempApk -Destination $OutApk -Force
} finally {
    if (Test-Path $WorkDir) {
        Remove-Item -Path $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}

$ApkItem = Get-Item $OutApk
$Hash = (Get-FileHash -Algorithm SHA256 -Path $OutApk).Hash.ToLower()
Write-Host ("APK_BUILD_SUCCESS path={0} size_bytes={1} sha256={2}" -f $ApkItem.FullName, $ApkItem.Length, $Hash)
