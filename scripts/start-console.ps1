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
  the project engine it started (Stop-HiddenLeftovers), then exits 0, so Task
  Scheduler does not restart it and the desktop copy starts a fresh engine. A hidden copy that starts while
  the desktop task runs exits at once, and a desktop copy that finds :8003 held
  by anything else says so and exits, as before.

  A FIXED BUILD, NOT THE DEV SERVER. The console serves a production build of
  the checkout's commit, so a pull changes nothing until the next build and
  restart. There are two build folders, .next-a and .next-b, and a build always
  goes into the one that is not being served, so building never disturbs a
  running console. var/console-build.json records:

    active         the folder of the last good build
    commit         the commit that build was made from
    lock           hash of package-lock.json at the last npm install
    serving        the folder the running console uses ('' for the dev server)
    servingCommit  the commit of that build
    lastFailed     a commit whose build failed; not tried again without -Force

  Every start builds first when HEAD is not the active build's commit. If that
  build fails, the console starts from the last good one. With no good build at
  all it falls back to npm run dev, so Hangar is still up. The output of the
  latest build is in var/console-build.log: console.log cannot take it, because
  a running console keeps that file open.

  var/console-build.lock is held open while a copy builds and picks its folder.
  At sign-in the hidden and the desktop copy can both want to build; the second
  waits and then finds the build already made.

  -BuildOnly  does the build step and exits: 0 when the active build is up to
              date, 1 when it is not. Safe while a console is serving.
  -Force      builds even if this commit is already built or failed before.

  To update after a pull: scripts\restart-console.ps1

  Two problems the launcher solves as well.

  1) NO LOG. The task ran npm with no redirection, so the server's output went
     nowhere. When the console disappeared there was nothing to read and the
     cause could only be inferred from process ancestry.

  2) SESSION-OWNED LIFETIME. The console kept dying because agent sessions
     started it with `npm run dev`, which puts the dev server inside that
     session's process tree -- it exits when the session does. The scheduled task
     already has restart-on-failure (RestartCount 999 / 1 min), but that only
     covers the process the TASK started. Route every start through here and the
     scheduler is the owner, so those settings actually apply.

     Start it with:  Start-ScheduledTask -TaskName "BeTenshi Console (desktop)"
                     (or "BeTenshi Console" for the hidden copy)
     Never with:     npm run dev or npm start

  Runs npm in the foreground (the hidden copy waits on it) so Task Scheduler
  watches the real process rather than a launcher that exits immediately.

  console.log stays open for writing while npm runs, so a second copy cannot add
  lines to it then; Write-Log retries briefly and otherwise writes the line to
  var/console-launcher.log.

  Keep this file pure ASCII: Windows PowerShell 5.1 reads a BOM-less script as
  ANSI, and a UTF-8 dash decodes into a run containing a curly quote, which
  silently terminates a string literal. (Same trap as start-qwen-watchdog.ps1.)
#>
param([switch]$BuildOnly, [switch]$Force)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$varDir = Join-Path $root 'var'
if (-not (Test-Path $varDir)) { New-Item -ItemType Directory -Path $varDir | Out-Null }
$log = Join-Path $varDir 'console.log'
$buildLog = Join-Path $varDir 'console-build.log'
$stateFile = Join-Path $varDir 'console-build.json'
$npmCmd = "$env:ProgramFiles\nodejs\npm.cmd"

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
  if ($BuildOnly) { Write-Host $line }
  for ($i = 0; $i -lt 5; $i++) {
    try { Add-Content -Path $log -Value $line -Encoding utf8 -ErrorAction Stop; return } catch { Start-Sleep -Milliseconds 300 }
  }
  # The other copy's npm holds console.log: keep the line beside it.
  try { Add-Content -Path (Join-Path $varDir 'console-launcher.log') -Value $line -Encoding utf8 -ErrorAction Stop } catch { }
}

function Get-TaskState([string]$name) {
  try { [string](Get-ScheduledTask -TaskName $name -ErrorAction Stop).State } catch { '' }
}

function Test-PortHeld { [bool](Get-NetTCPConnection -LocalPort 8003 -State Listen -ErrorAction SilentlyContinue) }

# After the hidden copy stops its npm tree, whatever it started that outlived
# that tree goes too, above all the project engine (node start-engine.mjs, py,
# python on :7789), which the console starts detached. Only processes of this
# checkout in session 0 whose command line this copy can read: Windows shows a
# command line only for processes of the same logon, so nothing from another
# logon or session is touched.
function Stop-HiddenLeftovers {
  $names = @('node.exe', 'py.exe', 'python.exe', 'pythonw.exe', 'cmd.exe')
  $left = @(Get-CimInstance Win32_Process | Where-Object {
    $_.SessionId -eq 0 -and $_.ProcessId -ne $PID -and $names -contains $_.Name.ToLower() -and
    [string]$_.CommandLine -like "*$root*"
  })
  foreach ($p in $left) { & cmd.exe /c "taskkill /PID $($p.ProcessId) /T /F >nul 2>&1" }
  return $left.Count
}

# --- The build step ----------------------------------------------------------

function Read-BuildState {
  $s = @{ active = ''; commit = ''; lock = ''; serving = ''; servingCommit = ''; lastFailed = '' }
  try {
    $json = Get-Content $stateFile -Raw -ErrorAction Stop | ConvertFrom-Json
    foreach ($k in @($s.Keys)) { $s[$k] = [string]$json.$k }
  } catch { }  # missing or unreadable: as if nothing had been built yet
  return $s
}

# Reads, changes and writes in one go, and swaps the file in whole.
function Set-BuildState([hashtable]$change) {
  $s = Read-BuildState
  foreach ($k in $change.Keys) { $s[$k] = $change[$k] }
  $out = [ordered]@{}
  foreach ($k in 'active', 'commit', 'lock', 'serving', 'servingCommit', 'lastFailed') { $out[$k] = $s[$k] }
  $out | ConvertTo-Json | Set-Content "$stateFile.tmp" -Encoding ascii
  Move-Item "$stateFile.tmp" $stateFile -Force
}

# Next writes BUILD_ID near the end of a build and clears it when one starts, so
# a folder without it is no build or half of one.
function Test-Build([string]$dir) {
  ('.next-a', '.next-b') -contains $dir -and (Test-Path (Join-Path $root "$dir\BUILD_ID"))
}

function Get-Short([string]$commit) { if ($commit) { $commit.Substring(0, [Math]::Min(8, $commit.Length)) } else { 'unknown' } }

# cmd.exe owns the redirection so PowerShell never turns npm's stderr into a
# terminating NativeCommandError -- Next writes ordinary warnings there.
function Invoke-NpmLogged([string]$arguments) {
  & cmd.exe /c "`"$npmCmd`" $arguments >> `"$buildLog`" 2>&1" | Out-Null
  return $LASTEXITCODE
}

# Held by whichever copy is building or choosing its folder. Windows lets go of
# it when that process ends, however it ends.
function Enter-BuildLock {
  $since = Get-Date
  $told = $false
  while ($true) {
    try { return [IO.File]::Open((Join-Path $varDir 'console-build.lock'), 'OpenOrCreate', 'ReadWrite', 'None') } catch { }
    if (-not $told) { Write-Log 'build: another copy is building - waiting for it'; $told = $true }
    if (((Get-Date) - $since).TotalMinutes -gt 20) { return $null }
    Start-Sleep -Seconds 2
  }
}

# Returns $true when the active build is up to date. Call it with the lock held.
function Update-Build {
  $s = Read-BuildState
  $head = ''
  try { $head = ([string](& cmd.exe /c 'git rev-parse HEAD 2>nul')).Trim() } catch { }
  if (-not $head) { Write-Log 'build: git did not say which commit this is' }

  if ($s.active -and -not (Test-Build $s.active)) {
    Write-Log "build: $($s.active) is recorded as the active build but is not a complete one"
    $s.active = ''; $s.commit = ''
  }
  if (-not $Force) {
    if ($s.active -and (-not $head -or $s.commit -eq $head)) {
      Write-Log "build: $($s.active) is up to date ($(Get-Short $s.commit))"
      return $true
    }
    if ($head -and $s.lastFailed -eq $head) {
      Write-Log "build: SKIPPED - $(Get-Short $head) failed to build before. See var/console-build.log; -Force tries again"
      return $false
    }
  }

  # Never the folder being served; if none is, not the last good build either.
  $inUse = if ($s.serving) { $s.serving } else { $s.active }
  $target = if ($inUse -eq '.next-a') { '.next-b' } else { '.next-a' }
  if ($target -eq $s.active) {
    # A newer build that was never served is about to be replaced. Until the new
    # one is good, the last good build is the one being served.
    if (Test-Build $s.serving) { $s.active = $s.serving; $s.commit = $s.servingCommit } else { $s.active = ''; $s.commit = '' }
  }
  Set-BuildState @{ active = $s.active; commit = $s.commit }

  if (Test-Path $buildLog) { try { Move-Item $buildLog "$buildLog.1" -Force } catch { } }
  $since = Get-Date

  $lock = (Get-FileHash 'package-lock.json').Hash
  if ($s.lock -ne $lock) {
    Write-Log 'build: package-lock.json changed - npm install'
    $code = Invoke-NpmLogged 'install --no-audit --no-fund'
    if ($code -ne 0) {
      # Not this commit's fault (offline, or a file in use), so the next start tries again.
      Write-Log "build: FAILED - npm install exited with $code. Keeping $(if ($s.active) { $s.active } else { 'nothing: there is no good build' }). See var/console-build.log"
      return $false
    }
    Set-BuildState @{ lock = (Get-FileHash 'package-lock.json').Hash }
  }

  Write-Log "build: building $(Get-Short $head) into $target"
  $env:HANGAR_BUILD_DIR = $target
  try { $code = Invoke-NpmLogged 'run build' } finally { Remove-Item Env:HANGAR_BUILD_DIR -ErrorAction SilentlyContinue }
  $seconds = [int]((Get-Date) - $since).TotalSeconds
  if ($code -eq 0 -and (Test-Build $target)) {
    Set-BuildState @{ active = $target; commit = $head; lastFailed = '' }
    Write-Log "build: $(Get-Short $head) is ready in $target after $seconds s"
    return $true
  }
  Set-BuildState @{ lastFailed = $head }
  Write-Log "build: FAILED - $(Get-Short $head) did not build (exit $code, $seconds s). Keeping $(if ($s.active) { "$($s.active) ($(Get-Short $s.commit))" } else { 'nothing: there is no good build' }). See var/console-build.log"
  return $false
}

if ($BuildOnly) {
  $lockHandle = Enter-BuildLock
  if (-not $lockHandle) { Write-Log 'build: gave up waiting for the other copy'; exit 1 }
  try { $ok = Update-Build } finally { $lockHandle.Dispose() }
  exit $(if ($ok) { 0 } else { 1 })
}

# --- Handover and port checks ------------------------------------------------

# The hidden copy steps aside when the desktop copy is already running: while
# the hidden task keeps an At log on trigger, both fire at sign-in.
if ($hidden -and (Get-TaskState $desktopTask) -eq 'Running') {
  Write-Log 'hidden copy: the desktop copy is running - not starting'
  exit 0
}

# If something already holds :8003 the server would exit with EADDRINUSE and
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

# --- Build, then serve -------------------------------------------------------

$copy = if ($hidden) { 'hidden' } else { 'desktop' }
$lockHandle = Enter-BuildLock
if (-not $lockHandle) { Write-Log 'build: gave up waiting for the other copy - starting without building' }
try {
  # A build step that breaks must not keep Hangar down: there may be an older build.
  if ($lockHandle) { try { $null = Update-Build } catch { Write-Log "build: FAILED - $($_.Exception.Message)" } }

  # Signing in during a build starts the desktop copy, which was waiting for it.
  if ($hidden -and (Get-TaskState $desktopTask) -eq 'Running') {
    Write-Log 'hidden copy: the desktop copy started meanwhile - not starting'
    exit 0
  }

  # Chosen before the lock is let go, so no other build can pick this folder.
  $state = Read-BuildState
  if (Test-Build $state.active) {
    $env:HANGAR_BUILD_DIR = $state.active
    Set-BuildState @{ serving = $state.active; servingCommit = $state.commit }
    $script = 'start'
    Write-Log "starting console (npm start, build $($state.active) of $(Get-Short $state.commit), $copy copy)"
  } else {
    Remove-Item Env:HANGAR_BUILD_DIR -ErrorAction SilentlyContinue
    Set-BuildState @{ serving = ''; servingCommit = '' }
    $script = 'run dev'
    Write-Log "WARNING: NO GOOD BUILD - starting the dev server instead (npm run dev, $copy copy). See var/console-build.log"
  }
} finally { if ($lockHandle) { $lockHandle.Dispose() } }

$npm = "`"$npmCmd`" $script >> `"$log`" 2>&1"
if ($hidden) {
  $proc = Start-Process -FilePath cmd.exe -ArgumentList ('/c "' + $npm + '"') -NoNewWindow -PassThru
  $null = $proc.Handle  # keeps ExitCode readable after the process ends
  while (-not $proc.WaitForExit(5000)) {
    if ((Get-TaskState $desktopTask) -eq 'Running') {
      & cmd.exe /c "taskkill /PID $($proc.Id) /T /F >nul 2>&1"
      $null = $proc.WaitForExit(15000)
      $swept = Stop-HiddenLeftovers
      Write-Log ("handover: the desktop copy started - hidden copy stopped (and {0} leftover process(es), the engine among them)" -f $swept)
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
