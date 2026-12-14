# The real app on Windows, the way a teammate's laptop meets it (machine#70, kun#292). CI runs it on the built
# installer; unit tests cannot see a console window, a leftover process or two Kuns in the Start menu.
#
#   pwsh scripts/windows-smoke.ps1 -Setup <Kun_x_x64-setup.exe> [-OldMsi <Kun_0.3.5_x64_en-US.msi>] -Kun <clone> [-Out <folder>]
#
# 1. the old per-machine .msi, then the new setup: one Kun is left, installed for this user
# 2. the app starts and shows its window; for -Watch seconds no console window appears
# 3. the launch check ends, and git, Node, jq and gh pass
# 4. closing the window ends the app and everything it started
param(
  [Parameter(Mandatory)] [string] $Setup,
  [string] $OldMsi = '',
  [Parameter(Mandatory)] [string] $Kun,
  [string] $Out = 'smoke',
  [int] $Watch = 90,
  [int] $DoctorLimit = 300
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Out | Out-Null
$script:bad = @()
function Check([bool] $ok, [string] $what) {
  Write-Host ("{0}  {1}" -f $(if ($ok) { 'ok  ' } else { 'FAIL' }), $what)
  if (-not $ok) { $script:bad += $what }
}

# A console window may live a tenth of a second, so this polls in C#, not in PowerShell.
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text; using System.Threading;
public static class Win {
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static Dictionary<long, string> Visible() {
    var found = new Dictionary<long, string>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var c = new StringBuilder(256); var t = new StringBuilder(256); uint pid;
      GetClassName(h, c, 256); GetWindowText(h, t, 256); GetWindowThreadProcessId(h, out pid);
      found[h.ToInt64()] = c + " | " + t + " | pid " + pid;
      return true;
    }, IntPtr.Zero);
    return found;
  }
  // Every window that was visible at any moment of the next `seconds` and not in `before`.
  public static Dictionary<long, string> Watch(Dictionary<long, string> before, int seconds) {
    var seen = new Dictionary<long, string>();
    var end = DateTime.UtcNow.AddSeconds(seconds);
    while (DateTime.UtcNow < end) {
      foreach (var w in Visible()) if (!before.ContainsKey(w.Key)) seen[w.Key] = w.Value;
      Thread.Sleep(15);
    }
    return seen;
  }
}
'@
$consoleClass = '^(ConsoleWindowClass|CASCADIA_HOSTING_WINDOW_CLASS) '

function Installed {
  foreach ($root in 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*') {
    Get-ItemProperty $root -ErrorAction SilentlyContinue | Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -eq 'Kun' }
  }
}

# The watcher must be able to see a console window, or "none appeared" proves nothing.
$before = [Win]::Visible()
$probe = Start-Process conhost.exe -ArgumentList 'cmd.exe', '/c', 'ping -n 4 127.0.0.1' -PassThru
$seen = [Win]::Watch($before, 3)
$probe.WaitForExit(10000) | Out-Null
Check (@($seen.Values | Where-Object { $_ -match $consoleClass }).Count -gt 0) 'the watcher sees a console window when there is one'

# 1. install
if ($OldMsi) {
  $p = Start-Process msiexec.exe -ArgumentList '/i', "`"$((Resolve-Path $OldMsi).Path)`"", '/qn', '/norestart' -Wait -PassThru
  Check ($p.ExitCode -eq 0) "the old .msi installs (exit $($p.ExitCode))"
}
$p = Start-Process (Resolve-Path $Setup).Path -ArgumentList '/S' -Wait -PassThru
Check ($p.ExitCode -eq 0) "the new setup installs (exit $($p.ExitCode))"
$kuns = @(Installed)
Check ($kuns.Count -eq 1) "one Kun is installed (found $($kuns.Count))"
$exe = Join-Path $env:LOCALAPPDATA 'Kun\machine.exe'
Check (Test-Path $exe) "Kun is installed for this user ($exe)"
if (-not (Test-Path $exe)) { exit 1 }

# 2. start and watch
$state = Join-Path $HOME '.claude\state\readiness.json'
Remove-Item $state -ErrorAction SilentlyContinue
$env:KUN_DIR = (Resolve-Path $Kun).Path
$before = [Win]::Visible()
$app = Start-Process $exe -PassThru
$seen = [Win]::Watch($before, $Watch)
$seen.Values | Set-Content (Join-Path $Out 'windows.txt')
$seen.Values | ForEach-Object { Write-Host "      window: $_" }
$app.Refresh()
Check (-not $app.HasExited) "the app is still running after $Watch s"
Check (@($seen.Values | Where-Object { $_ -match "\| Kun \| pid $($app.Id)$" }).Count -gt 0) 'the Kun window is on the screen'
$consoles = @($seen.Values | Where-Object { $_ -match $consoleClass })
Check ($consoles.Count -eq 0) "no console window appeared (saw $($consoles.Count))"
try {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $img = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  [System.Drawing.Graphics]::FromImage($img).CopyFromScreen(0, 0, 0, 0, $img.Size)
  $img.Save((Join-Path (Resolve-Path $Out).Path 'screen.png'))
} catch { Write-Host "      no screenshot: $_" }

# 3. the launch check
$end = (Get-Date).AddSeconds($DoctorLimit)
while (-not (Test-Path $state) -and (Get-Date) -lt $end) { Start-Sleep 3 }
Check (Test-Path $state) 'the launch check finished'
if (Test-Path $state) {
  Start-Sleep 2
  Copy-Item $state (Join-Path $Out 'readiness.json')
  $steps = (Get-Content $state -Raw | ConvertFrom-Json).steps
  foreach ($id in 'win.git', 'win.node', 'win.jq', 'win.gh.installed') {
    $s = $steps | Where-Object { $_.id -eq $id } | Select-Object -First 1
    $status = if ($s) { $s.status } else { 'not checked' }
    Check ($status -in 'pass', 'fixed') "$id is $status"
  }
}

# 4. quit
$tree = @($app.Id)
do {
  $n = $tree.Count
  $tree = @($tree + @(Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -in $tree } | ForEach-Object { [int] $_.ProcessId }) | Sort-Object -Unique)
} while ($tree.Count -gt $n)
$app.CloseMainWindow() | Out-Null
Check ($app.WaitForExit(20000)) 'closing the window ends the app'
Start-Sleep 5
$left = @(Get-Process -Id $tree -ErrorAction SilentlyContinue)
$left | ForEach-Object { Write-Host "      left running: $($_.ProcessName) $($_.Id)" }
Check ($left.Count -eq 0) "nothing it started is left running ($($left.Count))"

# 5. the microphone (machine#217). When its page first loads the app writes Allow for its own page into the WebView2
# profile, so the webview never shows its own Allow/Block prompt and a remembered Block is reset. This is reported and
# never failed: the profile file is Chromium's format, not ours.
try {
  $prefs = Join-Path $env:LOCALAPPDATA 'org.databayt.machine\EBWebView\Default\Preferences'
  $rows = @()
  $kinds = @()
  if (Test-Path $prefs) {
    $exceptions = (Get-Content $prefs -Raw | ConvertFrom-Json -AsHashtable).profile.content_settings.exceptions
    $mic = if ($exceptions) { $exceptions.media_stream_mic } else { $null }
    if ($mic) { $rows = @($mic.GetEnumerator() | ForEach-Object { "$($_.Key) = $($_.Value.setting)" }) }
    # Which kinds of permission the profile holds an answer for: tells a write that failed from a key named otherwise.
    if ($exceptions) { $kinds = @($exceptions.GetEnumerator() | Where-Object { $_.Value.Count -gt 0 } | ForEach-Object { $_.Key }) }
  }
  @($rows) + @("kinds with an answer: $($kinds -join ', ')") | Set-Content (Join-Path $Out 'microphone.txt')
  $rows | ForEach-Object { Write-Host "      microphone: $_" }
  # 1 is Allow, 2 is Block.
  if (@($rows | Where-Object { $_ -match 'tauri\.localhost.* = 1$' }).Count -gt 0) {
    Write-Host "ok    the app's own page is allowed the microphone in the WebView2 profile"
  } else {
    Write-Host "::warning::the WebView2 profile holds no microphone Allow for the app's own page ($prefs; microphone rows: $($rows -join '; '); kinds with an answer: $($kinds -join ', '); file there: $(Test-Path $prefs))"
  }
} catch { Write-Host "::warning::the WebView2 profile could not be read: $_" }

if ($script:bad.Count) { Write-Host "`n$($script:bad.Count) failed"; exit 1 }
Write-Host "`nall passed"
