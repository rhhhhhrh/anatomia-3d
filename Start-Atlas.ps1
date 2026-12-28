# Run only from this project. One action starts an already built local release.
[CmdletBinding()]
param(
    [ValidateSet("0","1","2")][string]$Slot,
    [ValidateRange(1025,65535)][int]$Port = 3058,
    [switch]$Open
)
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$node = 'D:\Codex\Tools\node-v24.22.0-win-x64\node.exe'
if (-not (Test-Path -LiteralPath $node -PathType Leaf)) {
  $node = (Get-Command -Name node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
}
$work = if (Test-Path -LiteralPath 'D:\') { 'D:\Codex\Temp' } else { Join-Path $root '.runtime' }
if (-not (Test-Path -LiteralPath $work -PathType Container)) { New-Item -ItemType Directory -Path $work -Force | Out-Null }
if (-not $Slot) {
  $Slot = (Get-Content -LiteralPath (Join-Path $root 'work\atlas\active-slot.txt') -Raw).Trim()
  if (-not (Test-Path -LiteralPath (Join-Path $root '.next-atlas\BUILD_ID')) -and
      -not (Test-Path -LiteralPath (Join-Path $root '.next-atlas-release\BUILD_ID'))) { $Slot = '0' }
}
if ($Slot -notin "0","1","2") { throw "Invalid atlas build." }
$dist = if ($Slot -eq "2") { ".next-atlas-release" } elseif ($Slot -eq "1") { ".next-atlas" } else { ".next" }
if (-not (Test-Path -LiteralPath (Join-Path $root "$dist\BUILD_ID") -PathType Leaf)) {
  throw "Build missing. From the project folder, run npm ci and npm run build."
}
$build = (Get-Content -LiteralPath (Join-Path $root "$dist\BUILD_ID") -Raw).Trim()
$endpoint = "http://127.0.0.1:$Port/"
$env:TMP = $work
$env:TEMP = $work
$env:NEXT_TELEMETRY_DISABLED = "1"
$env:ANATOMIA_COLOR_PEN_BUILD = "0"
$env:ANATOMIA_ATLAS_BUILD = $Slot
$env:ANATOMIA_BUILD_ID = $null
$env:ANATOMIA_SOURCE_HASH = $null
$env:ANATOMIA_ASSETS_HASH = $null
$env:PATH = (Split-Path -Parent $node) + ";" + $env:PATH
function Read-AtlasIdentity {
  $answer = & curl.exe -fsS --max-time 3 --noproxy "*" ($endpoint + "api/build-identity") 2>$null
  if ($LASTEXITCODE -ne 0) { return $null }
  try { return ($answer | ConvertFrom-Json -ErrorAction Stop) } catch { return $null }
}
function Test-AtlasPort {
  return @([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() |
    Where-Object { $_.Port -eq $Port -and $_.Address.ToString() -in '127.0.0.1','0.0.0.0','::' }).Count -gt 0
}
if (-not (Test-AtlasPort)) {
  if (-not (Test-Path -LiteralPath $node -PathType Leaf)) { throw "Node.js is required." }
  $log = Join-Path $work ("anatomia-atlas-" + $Port + "-" + $Slot)
  $server = Start-Process -FilePath $node -ArgumentList 'node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',$Port -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput ($log+'.out') -RedirectStandardError ($log+'.err') -PassThru
  for ($attempt=0; $attempt -lt 120 -and -not (Test-AtlasPort); $attempt++) {
    if ($server.HasExited) { throw "Could not start atlas. Check $log.err." }
    Start-Sleep -Milliseconds 250
  }
  Write-Output ("PID " + $server.Id)
}
$identity = $null
for ($attempt=0; $attempt -lt 8 -and -not $identity; $attempt++) {
  try { $identity = Read-AtlasIdentity } catch { $identity = $null }
  if (-not $identity) { Start-Sleep -Milliseconds 400 }
}
if ($identity.app -ne "ANATOMIA" -or $identity.buildId -ne $build) {
  throw "No matching ANATOMIA release on port $Port. Existing services were left untouched."
}
foreach ($pair in @(@('sourceHash','ANATOMIA_SOURCE_HASH'),@('assetsHash','ANATOMIA_ASSETS_HASH'))) {
  $expected = (Get-Content -LiteralPath (Join-Path $root "$dist\$($pair[1])") -Raw).Trim()
  if ($expected -notmatch '^[0-9a-f]{64}$' -or $identity.($pair[0]) -ne $expected) { throw "Unexpected release identity." }
}
Write-Output ("ANATOMIA " + $build + " " + $endpoint)
if ($Open) { Start-Process -FilePath $endpoint }
