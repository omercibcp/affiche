@echo off
rem Affiche for Windows. Double-click to start. Uses only what Windows already has.
rem   start.bat         this PC only
rem   start.bat wifi    also phones and TVs on the same Wi-Fi (see start-phone-and-tv.bat)
title Affiche
setlocal DisableDelayedExpansion
set "AFFICHE_BAT=%~f0"
set "AFFICHE_DIR=%~dp0"
set "AFFICHE_MODE=%~1"
powershell.exe -NoLogo -NoProfile -Command "$t = [IO.File]::ReadAllText($env:AFFICHE_BAT); & ([scriptblock]::Create($t.Substring($t.LastIndexOf('#PS' + '-START#', [StringComparison]::Ordinal))))"
echo.
pause
exit /b

#PS-START#
# A very small file server. It only reads the files in this folder and sends nothing anywhere else.
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath($env:AFFICHE_DIR).TrimEnd('\')
$port = 8787
$here = "http://localhost:$port/"
$wifi = $env:AFFICHE_MODE -eq 'wifi'

if (-not (Test-Path -LiteralPath (Join-Path $root 'index.html'))) {
  Write-Host 'The Affiche files are not next to start.bat.'
  Write-Host 'If you opened this from a zip file, extract the whole zip first, then start again.'
  return
}

$types = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'; '.webmanifest' = 'application/manifest+json; charset=utf-8'
  '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.svg' = 'image/svg+xml'; '.ico' = 'image/x-icon'; '.woff2' = 'font/woff2'
}

function Send-Answer($client, [string]$head) {
  $status = '404 Not Found'
  $type = 'text/plain; charset=utf-8'
  [byte[]]$body = [Text.Encoding]::UTF8.GetBytes('Not found')
  $m = [regex]::Match(($head -split "`r`n")[0], '^(GET|HEAD) (/[^ ]*) HTTP/1\.[01]$')
  if ($m.Success) {
    $path = [Uri]::UnescapeDataString(($m.Groups[2].Value -split '[?#]')[0])
    if ($path.EndsWith('/')) { $path += 'index.html' }
    if ($path -notmatch '[\\:*"<>|]|\.\.') {
      $file = [IO.Path]::GetFullPath((Join-Path $root $path.Substring(1).Replace('/', '\')))
      $ext = [IO.Path]::GetExtension($file).ToLowerInvariant()
      $inside = $file.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase)
      if ($inside -and $types.ContainsKey($ext) -and [IO.File]::Exists($file)) {
        $status = '200 OK'
        $type = $types[$ext]
        $body = [IO.File]::ReadAllBytes($file)
      }
    }
  }
  $text = "HTTP/1.1 $status`r`nContent-Type: $type`r`nContent-Length: $($body.Length)`r`n" +
    "Cache-Control: no-cache`r`nX-Content-Type-Options: nosniff`r`nConnection: close`r`n`r`n"
  $top = [Text.Encoding]::ASCII.GetBytes($text)
  $stream = $client.GetStream()
  $stream.Write($top, 0, $top.Length)
  if ($m.Groups[1].Value -ne 'HEAD') { $stream.Write($body, 0, $body.Length) }
  $stream.Flush()
  $client.Client.Shutdown([Net.Sockets.SocketShutdown]::Send)
}

$listeners = @()
try {
  if ($wifi) { $address = [Net.IPAddress]::Any } else { $address = [Net.IPAddress]::Loopback }
  $first = New-Object Net.Sockets.TcpListener -ArgumentList $address, $port
  $first.ExclusiveAddressUse = $true
  $first.Start()
  $listeners += $first
} catch {
  Write-Host "Affiche is probably already running in another window (address $here is in use)."
  Write-Host 'Opening it in your browser. To change mode, close the other window first.'
  Start-Process $here
  return
}
try { # some browsers try the newer form of "localhost" first
  $second = New-Object Net.Sockets.TcpListener -ArgumentList ([Net.IPAddress]::IPv6Loopback), $port
  $second.Start()
  $listeners += $second
} catch { }

Write-Host ''
Write-Host "  Affiche is running on this PC:  $here"
if ($wifi) {
  $ip = $null
  try { # asks Windows which address it uses on the network; nothing is sent
    $probe = New-Object Net.Sockets.UdpClient
    $probe.Connect('192.0.2.1', 9)
    $ip = $probe.Client.LocalEndPoint.Address.ToString()
    $probe.Close()
  } catch { }
  if ($ip) {
    Write-Host "  On your phone or TV, same Wi-Fi: http://${ip}:$port/"
  } else {
    Write-Host '  No network found. Connect this PC to your Wi-Fi, then start again.'
  }
  Write-Host '  If Windows asks about the firewall, allow private networks only.'
}
Write-Host ''
Write-Host '  To stop it, close this window.'
Write-Host ''
Start-Process $here

$clients = New-Object Collections.ArrayList
try {
  while ($true) {
    $busy = $false
    foreach ($listener in $listeners) {
      while ($listener.Pending()) {
        $c = $listener.AcceptTcpClient()
        $c.SendTimeout = 5000
        [void]$clients.Add(@{ client = $c; since = [DateTime]::UtcNow; text = (New-Object Text.StringBuilder) })
        $busy = $true
      }
    }
    foreach ($x in @($clients)) {
      $finished = $false
      try {
        $waiting = $x.client.Available
        if ($waiting -gt 0) {
          $busy = $true
          $buffer = New-Object byte[] $waiting
          $got = $x.client.GetStream().Read($buffer, 0, $waiting)
          [void]$x.text.Append([Text.Encoding]::ASCII.GetString($buffer, 0, $got))
          $head = $x.text.ToString()
          if ($head.Contains("`r`n`r`n")) { Send-Answer $x.client $head; $finished = $true }
          elseif ($head.Length -gt 16384) { $finished = $true }
        } elseif (([DateTime]::UtcNow - $x.since).TotalSeconds -gt 15) { $finished = $true }
      } catch { $finished = $true }
      if ($finished) {
        $x.client.Close()
        $clients.Remove($x)
      }
    }
    if (-not $busy) { Start-Sleep -Milliseconds 15 }
  }
} finally {
  foreach ($listener in $listeners) { $listener.Stop() }
}
