# Kitaplik - yerel gelistirme sunucusu
# Bu makinede node/python olmadigi icin statik dosyalari HttpListener ile servis eder.
# Yalnizca bu klasoru okur, hicbir sey yazmaz.

$root = Split-Path -Parent $MyInvocation.MyCommand.Path

# Windows zaman zaman rastgele port araliklarini kendine ayirir (WinNAT/Hyper-V),
# o yuzden tek bir porta bagli kalmiyoruz: sirayla denenir, ilk tutan kullanilir.
$portlar = @(8420, 8765, 9130, 7421, 8899, 8181)
if ($args.Count -ge 1) { $portlar = @([int]$args[0]) + $portlar }

$types = @{
  '.html'  = 'text/html; charset=utf-8'
  '.js'    = 'text/javascript; charset=utf-8'
  '.mjs'   = 'text/javascript; charset=utf-8'
  '.css'   = 'text/css; charset=utf-8'
  '.json'  = 'application/json; charset=utf-8'
  '.svg'   = 'image/svg+xml'
  '.png'   = 'image/png'
  '.jpg'   = 'image/jpeg'
  '.jpeg'  = 'image/jpeg'
  '.gif'   = 'image/gif'
  '.webp'  = 'image/webp'
  '.ico'   = 'image/x-icon'
  '.woff2' = 'font/woff2'
  '.woff'  = 'font/woff'
  '.ttf'   = 'font/ttf'
  '.otf'   = 'font/otf'
  '.pdf'   = 'application/pdf'
  '.bcmap' = 'application/octet-stream'
  '.pfb'   = 'application/octet-stream'
  '.map'   = 'application/json; charset=utf-8'
  '.md'    = 'text/plain; charset=utf-8'
  '.txt'   = 'text/plain; charset=utf-8'
}

$listener = $null
$port = 0
foreach ($p in $portlar) {
  $deneme = New-Object System.Net.HttpListener
  $deneme.Prefixes.Add("http://localhost:$p/")
  try {
    $deneme.Start()
    $listener = $deneme
    $port = $p
    break
  } catch {
    try { $deneme.Close() } catch {}
  }
}

if ($null -eq $listener) {
  Write-Output "Hicbir port acilamadi. Denenenler: $($portlar -join ', ')"
  Write-Output "Baska bir port vermek icin: powershell -File sunucu.ps1 8901"
  Read-Host "Kapatmak icin Enter"
  exit 1
}

Write-Output "Kitaplik calisiyor -> http://localhost:$port/"
Write-Output "Klasor: $root"
Write-Output "Durdurmak icin bu pencereyi kapatin (veya Ctrl+C)."
Start-Process "http://localhost:$port/"

$rootFull = [System.IO.Path]::GetFullPath($root)

while ($listener.IsListening) {
  try {
    $ctx = $listener.GetContext()
    $rel = [System.Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ($rel -eq '') { $rel = 'index.html' }
    $rel = $rel -replace '/', '\'
    $path = Join-Path $root $rel
    $full = [System.IO.Path]::GetFullPath($path)

    if (-not $full.StartsWith($rootFull)) {
      $ctx.Response.StatusCode = 403
      $ctx.Response.Close()
      continue
    }

    if (Test-Path -LiteralPath $full -PathType Leaf) {
      $ext = [System.IO.Path]::GetExtension($full).ToLower()
      if ($types.ContainsKey($ext)) { $ctx.Response.ContentType = $types[$ext] }
      else { $ctx.Response.ContentType = 'application/octet-stream' }
      # Kod dosyalari onbelleklenmez (degisiklik hemen gorunsun); yazi tipleri
      # ve pdf.js gibi degismeyen varliklar bir hafta onbellekte kalsin.
      if ($rel -like 'assets\fonts\*' -or $rel -like 'vendor\*') {
        $ctx.Response.Headers.Add('Cache-Control', 'public, max-age=604800, immutable')
      } else {
        $ctx.Response.Headers.Add('Cache-Control', 'no-store, no-cache, must-revalidate')
      }
      $bytes = [System.IO.File]::ReadAllBytes($full)
      $ctx.Response.ContentLength64 = $bytes.Length
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $ctx.Response.StatusCode = 404
      $msg = [System.Text.Encoding]::UTF8.GetBytes("404 - bulunamadi: $rel")
      $ctx.Response.OutputStream.Write($msg, 0, $msg.Length)
    }
    $ctx.Response.Close()
  } catch {
    Write-Output "hata: $($_.Exception.Message)"
  }
}
