# An update on Windows, start to end (machine#70): an older Kun finds the new one, downloads it by itself, and a plain
# quit installs it without a window and without reopening. CI only: -Old is a build whose feed is on this computer and
# whose key is thrown away.
#
#   pwsh scripts/windows-update.ps1 -Old <old setup.exe> -New <new setup.exe, with its .sig> -OldVersion 0.0.1 -NewVersion <x> [-Port 8377]
param(
  [Parameter(Mandatory)] [string] $Old,
  [Parameter(Mandatory)] [string] $New,
  [Parameter(Mandatory)] [string] $OldVersion,
  [Parameter(Mandatory)] [string] $NewVersion,
  [int] $Port = 8377,
  [string] $Out = 'smoke'
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Out | Out-Null
$script:bad = 0
function Check([bool] $ok, [string] $what) {
  Write-Host ("{0}  {1}" -f $(if ($ok) { 'ok  ' } else { 'FAIL' }), $what)
  if (-not $ok) { $script:bad++ }
}
function Version {
  (Get-ItemProperty 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
    Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -eq 'Kun' } | Select-Object -First 1).DisplayVersion
}
function WaitFor([scriptblock] $done, [int] $seconds) {
  $end = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $end) { if (& $done) { return $true }; Start-Sleep 2 }
  return $false
}

$p = Start-Process (Resolve-Path $Old).Path -ArgumentList '/S' -Wait -PassThru
Check ($p.ExitCode -eq 0 -and (Version) -eq $OldVersion) "the old version is installed ($(Version))"

$log = Join-Path (Resolve-Path $Out).Path 'feed.log'
Remove-Item $log -ErrorAction SilentlyContinue
$feed = Start-Process node -ArgumentList 'scripts/update-feed.mjs', $Port, "`"$((Resolve-Path $New).Path)`"", $NewVersion, "`"$log`"" -PassThru -WindowStyle Hidden
try {
  Check (WaitFor { (Test-Path $log) -and (Select-String -Quiet '^ready' $log) } 20) 'the test feed answers'
  $exe = Join-Path $env:LOCALAPPDATA 'Kun\machine.exe'
  $app = Start-Process $exe -PassThru
  Check (WaitFor { Select-String -Quiet '^sent' $log } 240) 'the app downloaded the update by itself'
  Start-Sleep 10 # the signature check, after the last byte
  $app.Refresh()
  Check (-not $app.HasExited) 'the app kept running meanwhile'
  Check ((Version) -eq $OldVersion) 'nothing is installed while the person works'
  # The installer ends the app from its exit hook, before Tauri's own cleanup: what the app started must still end.
  $tree = @($app.Id)
  do {
    $n = $tree.Count
    $tree = @($tree + @(Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -in $tree } | ForEach-Object { [int] $_.ProcessId }) | Sort-Object -Unique)
  } while ($tree.Count -gt $n)
  $app.CloseMainWindow() | Out-Null
  Check ($app.WaitForExit(30000)) 'closing the window ends the app'
  Check (WaitFor { (Version) -eq $NewVersion } 120) "the quit installed $NewVersion (now $(Version))"
  Start-Sleep 10
  Check (@(Get-Process machine -ErrorAction SilentlyContinue).Count -eq 0) 'the app did not reopen by itself'
  $left = @(Get-Process -Id $tree -ErrorAction SilentlyContinue)
  $left | ForEach-Object { Write-Host "      left running: $($_.ProcessName) $($_.Id)" }
  Check ($left.Count -eq 0) "nothing it started is left running ($($left.Count))"
  $app = Start-Process $exe -PassThru
  Start-Sleep 15
  $app.Refresh()
  Check (-not $app.HasExited) 'the new version starts'
  $app.CloseMainWindow() | Out-Null
  $app.WaitForExit(20000) | Out-Null
} finally {
  Stop-Process -Id $feed.Id -Force -ErrorAction SilentlyContinue
}
if ($script:bad) { Write-Host "`n$($script:bad) failed"; exit 1 }
Write-Host "`nall passed"
