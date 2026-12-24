<#
  The safe way to apply an update to the running console after a pull:

    powershell -ExecutionPolicy Bypass -File scripts\restart-console.ps1

  1. Builds the checkout's commit (start-console.ps1 -BuildOnly) while the old
     console keeps serving. If the build fails, nothing is stopped.
  2. Stops this checkout's console on :8003, only in the session this runs in.
  3. Starts "BeTenshi Console (desktop)" and waits until Hangar answers.

  Run from session 0, or with :8003 held by another session or another program,
  it says so and does nothing. A signed-in session cannot stop the hidden copy;
  starting the desktop task makes the hidden copy step aside by itself.

  It stops the launcher, npm and Next by name and leaves the console's other
  children alone. The project engine is one of them, and the coding jobs it runs
  must survive a restart; Hangar itself replaces an idle engine whose code is
  out of date. (That is why this does not use taskkill /T.)

  Never stop a console with Stop-ScheduledTask alone: that ends the console host
  and can leave a broken server holding the port.

  -Force is passed on to the build: it builds again even if this commit is
  already built or failed before.

  Keep this file pure ASCII: Windows PowerShell 5.1 reads it (see
  start-console.ps1).
#>
param([switch]$Force)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$desktopTask = 'BeTenshi Console (desktop)'
$session = (Get-Process -Id $PID).SessionId

function Stop-Here([string]$why) { Write-Host "NOT RESTARTED: $why"; exit 1 }
function Get-Holder {
  $c = Get-NetTCPConnection -LocalPort 8003 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($c) { [int]$c.OwningProcess } else { 0 }
}
function Get-DesktopState { [string](Get-ScheduledTask -TaskName $desktopTask).State }

# This checkout's console, from the process on :8003 up to its launcher, plus
# Next's own workers. Empty when nothing holds the port. A worker counts too
# when its parent is gone: the dev server leaves some behind when it reloads
# itself, and one of them keeps the task's console host, and so the task, alive.
function Get-ConsoleProcesses {
  $holder = Get-Holder
  if (-not $holder) { return @() }
  $owner = Get-Process -Id $holder -ErrorAction SilentlyContinue
  if (-not $owner) { return @() }
  if ($owner.SessionId -ne $session) {
    Stop-Here "port 8003 is held by pid $holder in session $($owner.SessionId), and this is session $session. If that is the hidden copy, Start-ScheduledTask '$desktopTask' makes it step aside."
  }
  $all = @{}
  foreach ($p in Get-CimInstance Win32_Process) { $all[[int]$p.ProcessId] = $p }
  $at = $all[$holder]
  if (-not $at -or [string]$at.CommandLine -notlike "*$root*") { Stop-Here "port 8003 is held by pid $holder ($($owner.Name)), which is not this checkout's console." }

  $found = @($at)
  while ($at.CommandLine -notmatch 'start-console\.ps1') {
    $up = $all[[int]$at.ParentProcessId]
    # A parent that started after its child is another program with a reused id.
    if (-not $up -or $up.SessionId -ne $session -or $up.CreationDate -gt $at.CreationDate) { break }
    if ([string]$up.CommandLine -notmatch 'start-console\.ps1|npm-cli\.js"? |npm\.cmd"? |\bnext(\.cmd)?"? (dev|start)\b') { break }
    if ($up.Name -notmatch '^(node|cmd|powershell)\.exe$') { break }
    $found += $up
    $at = $up
  }
  $ids = @($found | ForEach-Object { [int]$_.ProcessId })
  $next = [regex]::Escape($root) + '\\(\.next(-a|-b)?|node_modules\\next)\\'
  $leftBehind = [regex]::Escape($root) + '\\\.next\\dev\\build\\'
  $workers = @($all.Values | Where-Object {
    $_.SessionId -eq $session -and $_.Name -eq 'node.exe' -and $ids -notcontains [int]$_.ProcessId -and
    (($ids -contains [int]$_.ParentProcessId -and [string]$_.CommandLine -match $next) -or
     (-not $all.ContainsKey([int]$_.ParentProcessId) -and [string]$_.CommandLine -match $leftBehind))
  })
  # The launcher first, so that it does not report a crash.
  [array]::Reverse($found)
  return @($found + $workers)
}

if ($session -eq 0) { Stop-Here 'this is session 0. Run it from the signed-in desktop session.' }
$null = Get-ConsoleProcesses  # stops here if the port is not ours to free

Write-Host 'Building. The running console keeps serving meanwhile.'
$build = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $PSScriptRoot 'start-console.ps1'), '-BuildOnly')
if ($Force) { $build += '-Force' }
& powershell.exe @build
if ($LASTEXITCODE -ne 0) { Stop-Here 'the build is not up to date, so the running console was left alone. See var\console-build.log.' }

$processes = @(Get-ConsoleProcesses)
foreach ($p in $processes) {
  Write-Host ("Stopping pid {0} ({1})" -f $p.ProcessId, $p.Name)
  Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
}
# The task ignores a second start while its old instance is still ending.
$deadline = (Get-Date).AddSeconds(15)
while (((Get-Holder) -or (Get-DesktopState) -eq 'Running') -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
if (Get-Holder) { Stop-Here "port 8003 is still held by pid $(Get-Holder) after 15 s." }
if ((Get-DesktopState) -eq 'Running') {
  # Only its console host is left, so ending the task is safe now.
  Write-Host 'The task has not ended by itself: stopping it.'
  Stop-ScheduledTask -TaskName $desktopTask
  Start-Sleep -Seconds 2
}

Start-ScheduledTask -TaskName $desktopTask
$since = Get-Date
$deadline = $since.AddSeconds(120)
while ((Get-Date) -lt $deadline) {
  try {
    $null = Invoke-RestMethod 'http://127.0.0.1:8003/api/fleet/local/status' -TimeoutSec 5
    $state = Get-Content (Join-Path $root 'var\console-build.json') -Raw | ConvertFrom-Json
    $what = if ($state.serving) { "build $($state.serving) of $($state.servingCommit)" } else { 'THE DEV SERVER, because there is no good build' }
    Write-Host ("Hangar answers again after {0:n0} s, from {1}." -f ((Get-Date) - $since).TotalSeconds, $what)
    exit 0
  } catch { Start-Sleep -Seconds 1 }
}
Write-Host 'Hangar did not answer within 120 s. See var\console.log and var\console-launcher.log.'
exit 1
