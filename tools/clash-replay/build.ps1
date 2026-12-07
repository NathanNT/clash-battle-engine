[CmdletBinding()]
param(
    [string]$NdkRoot = (Join-Path $PSScriptRoot '..\..\.tools\android-ndk-r30'),
    [string]$OutputPath,
    [ValidateSet('18.600.5', '19.32.4')]
    [string]$ClientBuild = '18.600.5'
)

$ErrorActionPreference = 'Stop'
$clang = Join-Path $NdkRoot 'toolchains\llvm\prebuilt\windows-x86_64\bin\clang.exe'
if (-not (Test-Path -LiteralPath $clang -PathType Leaf)) {
    throw "Android NDK compiler unavailable at $clang"
}

$clientVersionCode = @{ '18.600.5' = 180600006; '19.32.4' = 190032005 }[$ClientBuild]
if (-not $OutputPath) {
    $OutputPath = Join-Path $PSScriptRoot "..\..\extracts\derived\offline-replay-$ClientBuild"
}
$output = (New-Item -ItemType Directory -Force -Path $OutputPath).FullName
$module = Join-Path $output 'libreplay_document-arm64.so'
$source = Join-Path $PSScriptRoot 'replay_document.c'
$compilerFlags = @(
    '--target=aarch64-linux-android29'
    "-DCOC_CLIENT_BUILD=$clientVersionCode"
    '-O2'
    '-Wall'
    '-Wextra'
    '-Werror'
    '-fPIC'
    '-fvisibility=hidden'
    '-fno-stack-protector'
    '-shared'
    '-nostdlib'
    '-Wl,--no-undefined'
    '-Wl,--hash-style=both'
)
& $clang @compilerFlags $source -o $module
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Get-Item -LiteralPath $module | Select-Object Name, Length
