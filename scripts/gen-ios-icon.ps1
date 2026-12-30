# SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
# SPDX-License-Identifier: Apache-2.0

$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
$OutDir = Join-Path $RepoRoot 'ios\ChronoCore\Assets.xcassets\AppIcon.appiconset'
if (-not (Test-Path $OutDir)) {
  New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
}
$OutPath = Join-Path $OutDir 'AppIcon-1024.png'

$Size = 1024
$Scale = [float]$Size / 108.0

function New-RoundedRectPath {
  param(
    [float]$X,
    [float]$Y,
    [float]$W,
    [float]$H,
    [float]$R
  )
  $Path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $D = $R * 2.0
  $Path.AddArc($X, $Y, $D, $D, 180, 90)
  $Path.AddArc($X + $W - $D, $Y, $D, $D, 270, 90)
  $Path.AddArc($X + $W - $D, $Y + $H - $D, $D, $D, 0, 90)
  $Path.AddArc($X, $Y + $H - $D, $D, $D, 90, 90)
  $Path.CloseFigure()
  return $Path
}

$WorkBmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$OpaqueBmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)

try {
  $G = [System.Drawing.Graphics]::FromImage($WorkBmp)
  try {
    $G.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $G.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $G.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

    # Obsidian background (#151922)
    $G.Clear([System.Drawing.Color]::FromArgb(0x15, 0x19, 0x22))

    # Inner elevated card (#1C2230): M24,16h60a8,8...
    $CardPath = New-RoundedRectPath ($Scale * 24) ($Scale * 16) ($Scale * 60) ($Scale * 60) ($Scale * 8)
    $CardBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(0x1C, 0x22, 0x30))
    $G.FillPath($CardBrush, $CardPath)
    $CardBrush.Dispose()
    $CardPath.Dispose()

    # Primary clock ring (#7AA2F7): cx=54, cy=54, r=26, strokeWidth=5.5
    $RingPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(0x7A, 0xA2, 0xF7), ($Scale * 5.5))
    $RingPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $RingPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $RingR = $Scale * 26
    $Center = $Scale * 54
    $G.DrawEllipse($RingPen, $Center - $RingR, $Center - $RingR, $RingR * 2, $RingR * 2)
    $RingPen.Dispose()

    # Clock hands (#D8E0ED): (54,38) -> (54,54) -> (65,61), strokeWidth=5
    $HandPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(0xD8, 0xE0, 0xED), ($Scale * 5.0))
    $HandPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $HandPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $HandPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $Points = [System.Drawing.PointF[]]@(
      (New-Object System.Drawing.PointF(($Scale * 54), ($Scale * 38))),
      (New-Object System.Drawing.PointF(($Scale * 54), ($Scale * 54))),
      (New-Object System.Drawing.PointF(($Scale * 65), ($Scale * 61)))
    )
    $G.DrawLines($HandPen, $Points)
    $HandPen.Dispose()

    # Approval gate emerald badge (#58C996): cx=75, cy=33, r=6
    $BadgeBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(0x58, 0xC9, 0x96))
    $BadgeR = $Scale * 6
    $BadgeX = $Scale * 75
    $BadgeY = $Scale * 33
    $G.FillEllipse($BadgeBrush, $BadgeX - $BadgeR, $BadgeY - $BadgeR, $BadgeR * 2, $BadgeR * 2)
    $BadgeBrush.Dispose()
  } finally {
    $G.Dispose()
  }

  # Blit onto strictly opaque 24-bit RGB bitmap (no alpha channel for Apple asset catalog)
  $G2 = [System.Drawing.Graphics]::FromImage($OpaqueBmp)
  try {
    $G2.Clear([System.Drawing.Color]::FromArgb(0x15, 0x19, 0x22))
    $G2.DrawImage($WorkBmp, 0, 0, $Size, $Size)
  } finally {
    $G2.Dispose()
  }

  $OpaqueBmp.Save($OutPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $FileInfo = Get-Item $OutPath
  Write-Output ("ICON_OK path={0} bytes={1} format={2}" -f $OutPath, $FileInfo.Length, $OpaqueBmp.PixelFormat)
} finally {
  $WorkBmp.Dispose()
  $OpaqueBmp.Dispose()
}
