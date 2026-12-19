<#
    Builds the app without needing JAVA_HOME set system-wide.

    This machine has a JDK at the path below but no JAVA_HOME and no java on
    PATH, so `.\gradlew.bat` fails with:
        ERROR: JAVA_HOME is not set and no 'java' command could be found

    Usage:
        .\build.ps1                 # assembleDebug
        .\build.ps1 assembleRelease
        .\build.ps1 clean assembleRelease

    To stop needing this wrapper, set JAVA_HOME permanently instead:
        setx JAVA_HOME "$env:LOCALAPPDATA\Programs\jdk-17.0.20.1+1"
    then open a new terminal.
#>

$jdk = Join-Path $env:LOCALAPPDATA 'Programs\jdk-17.0.20.1+1'

if (-not (Test-Path (Join-Path $jdk 'bin\java.exe'))) {
    Write-Error "No JDK at $jdk. Edit `$jdk in build.ps1 to point at your JDK 17+."
    exit 1
}

$env:JAVA_HOME = $jdk
$env:PATH = "$jdk\bin;$env:PATH"

# Force an array and pass it directly. Do NOT use @splatting here: splatting a
# single string argument expands it character by character, so "assembleRelease"
# reaches Gradle as the tasks a, s, s, e, ...
$gradleArgs = @($args)
if ($gradleArgs.Count -eq 0) { $gradleArgs = @('assembleDebug') }

& (Join-Path $PSScriptRoot 'gradlew.bat') $gradleArgs
exit $LASTEXITCODE
