<#
  Launcher for the two console scheduled tasks. Both run this same script.

  - "BeTenshi Console": the hidden copy. It runs whether anyone is signed in
    or not (it stores the Admin password) and starts At startup, so after a
    reboot Hangar and its Tailscale gate are up before anyone signs in. Such a
    task always runs in session 0, where windows it opens cannot be seen.
  - "BeTenshi Console (desktop)": the desktop copy. It starts At log on in the
    signed-in session, so Show in Explorer and Open Draw Things open visible
    windows.

  The handover at sign-in is done by the hidden copy itself. A signed-in session
  cannot read or stop session-0 processes, even its own user's, so the desktop
  copy never stops anything: when it finds :8003 held in session 0 while the
  hidden task runs, it waits for the port. The hidden copy runs npm beside a
  watch, and once the desktop task is running it stops its own process tree and
  exits 0, so Task Scheduler does not restart it. A hidden copy that starts while
  the desktop task runs exits at once, and a desktop copy that finds :8003 held
  by anything else says so and exits, as before.

  Two problems the launcher solves as well.

  1) NO LOG. The task ran `npm run dev` with no redirection, so the dev server's
     output went nowhere. When the console disappeared there was nothing to read
     and the cause could only be inferred from process ancestry.

  2) SESSION-OWNED LIFETIME. The console kept dying because agent sessions
     started it with `npm run dev`, which puts the dev server inside that
     session's process tree -- it exits when the session does. The scheduled task
     already has restart-on-failure (RestartCount 999 / 1 min), but that only
     covers the process the TASK started. Route every start through here and the
     scheduler is the owner, so those settings actually apply.

     Start it with:  Start-ScheduledTask -TaskName "BeTenshi Console (desktop)"
                     (or "BeTenshi Console" for the hidden copy)
     Never with:     npm run dev

  Runs npm in the foreground (the hidden copy waits on it) so Task Scheduler
  watches the real process rather than a launcher that exits immediately.

  console.log stays open for writing while npm runs, so a second copy cannot add
  lines to it then; Write-Log retries briefly and otherwise drops the line.

  Keep this file pure ASCII: Windows PowerShell 5.1 reads a BOM-less script as
  ANSI, and a UTF-8 dash decodes into a run containing a curly quote, which
  silently terminates a string literal. (Same trap as start-qwen-watchdog.ps1.)
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$varDir = Join-Path $root 'var'
if (-not (Test-Path $varDir)) { New-Item -ItemType Directory -Path $varDir | Out-Null }
$log = Join-Path $varDir 'console.log'

$hiddenTask = 'BeTenshi Console'
$desktopTask = 'BeTenshi Console (desktop)'
$hidden = (Get-Process -Id $PID).SessionId -eq 0

# Rotate rather than grow without bound. The previous ad-hoc redirect reached
# 6.4 MB with no rotation at all. (Skipped while another copy holds the file.)
if ((Test-Path $log) -and ((Get-Item $log).Length -gt 5MB)) {
  try { Move-Item $log "$log.1" -Force } catch { }
}

function Write-Log([string]$msg) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
  for ($i = 0; $i -lt 10; $i++) {
    try { Add-Content -Path $log -Value $line -Encoding utf8 -ErrorAction Stop; return } catch { Start-Sleep -Milliseconds 300 }
  }
}

function Get-TaskState([string]$name) {
  try { [string](Get-ScheduledTask -TaskName $name -ErrorAction Stop).State } catch { '' }
}

function Test-PortHeld { [bool](Get-NetTCPConnection -LocalPort 8003 -State Listen -ErrorAction SilentlyContinue) }

# The hidden copy steps aside when the desktop copy is already running: while
# the hidden task keeps an At log on trigger, both fire at sign-in.
if ($hidden -and (Get-TaskState $desktopTask) -eq 'Running') {
  Write-Log 'hidden copy: the desktop copy is running - not starting'
  exit 0
}

# If something already holds :8003 the dev server would exit with EADDRINUSE and
# Task Scheduler would restart it every minute, forever, logging nothing useful.
# Say so once and stop -- a port held by a session-started server is the case
# this launcher exists to replace, and it needs a human to clear it. The one
# exception is the desktop copy finding the hidden copy: it waits for it to go.
$busy = Get-NetTCPConnection -LocalPort 8003 -State Listen -ErrorAction SilentlyContinue
if ($busy) {
  $holderPid = [int]$busy[0].OwningProcess
  $owner = Get-Process -Id $holderPid -ErrorAction SilentlyContinue
  $handover = (-not $hidden) -and $owner -and $owner.SessionId -eq 0 -and (Get-TaskState $hiddenTask) -eq 'Running'
  if (-not $handover) {
    Write-Log ("port 8003 already held by pid {0} ({1}, session {2}) - not starting a second console" -f `
               $holderPid, $(if ($owner) { $owner.Name } else { 'unknown' }), $(if ($owner) { $owner.SessionId } else { '?' }))
    exit 0
  }
  $since = Get-Date
  $deadline = $since.AddSeconds(60)
  while ((Test-PortHeld) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
  if (Test-PortHeld) {
    Write-Log ("handover: the hidden copy (pid {0}, session 0) still holds port 8003 after 60 s - not starting" -f $holderPid)
    exit 0
  }
  Write-Log ("handover: the hidden copy (pid {0}) let go of port 8003 after {1:n0} s - the desktop copy takes over" -f `
             $holderPid, ((Get-Date) - $since).TotalSeconds)
}

Write-Log ("starting console (npm run dev, {0} copy)" -f $(if ($hidden) { 'hidden' } else { 'desktop' }))
# cmd.exe owns the redirection so PowerShell never turns npm's stderr into a
# terminating NativeCommandError -- next dev writes ordinary warnings there.
$npm = "`"$env:ProgramFiles\nodejs\npm.cmd`" run dev >> `"$log`" 2>&1"
if ($hidden) {
  $proc = Start-Process -FilePath cmd.exe -ArgumentList ('/c "' + $npm + '"') -NoNewWindow -PassThru
  $null = $proc.Handle  # keeps ExitCode readable after the process ends
  while (-not $proc.WaitForExit(5000)) {
    if ((Get-TaskState $desktopTask) -eq 'Running') {
      & cmd.exe /c "taskkill /PID $($proc.Id) /T /F >nul 2>&1"
      $null = $proc.WaitForExit(15000)
      Write-Log 'handover: the desktop copy started - hidden copy stopped'
      exit 0
    }
  }
  $code = $proc.ExitCode
} else {
  & cmd.exe /c $npm
  $code = $LASTEXITCODE
}
Write-Log "console exited with $code"
exit $code
