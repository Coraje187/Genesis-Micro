Add-Type -AssemblyName System.Drawing

$srcPath = "C:\Users\Coraj\.gemini\antigravity\brain\5877f627-fd07-44cc-99bb-6a1bc492bad4\genesis_micro_app_icon_1784513637845.jpg"
if (-not (Test-Path $srcPath)) {
    Write-Error "Source image not found at $srcPath"
    exit 1
}

$srcImg = [System.Drawing.Image]::FromFile($srcPath)

function Resize-And-Save($targetPath, $width, $height) {
    $dir = Split-Path $targetPath
    if (-not (Test-Path $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
    }
    $bmp = New-Object System.Drawing.Bitmap($width, $height)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.PixelOffsetMode]::HighQuality
    $g.DrawImage($srcImg, 0, 0, $width, $height)
    $g.Dispose()
    $bmp.Save($targetPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Host "Updated: $targetPath ($(${width})x$(${height}))"
}

# Web App & PWA Icons
Resize-And-Save "C:\Users\Coraj\.gemini\antigravity\scratch\codex-micro-deck\public\icon-512.png" 512 512
Resize-And-Save "C:\Users\Coraj\.gemini\antigravity\scratch\codex-micro-deck\public\icon-192.png" 192 192
Resize-And-Save "C:\Users\Coraj\.gemini\antigravity\scratch\codex-micro-deck\public\favicon.ico" 64 64

# Android App Mipmap Icons
$resDir = "C:\Users\Coraj\.gemini\antigravity\scratch\codex-micro-deck\android\app\src\main\res"

$sizes = @{
    "mipmap-mdpi"    = 48
    "mipmap-hdpi"    = 72
    "mipmap-xhdpi"   = 96
    "mipmap-xxhdpi"  = 144
    "mipmap-xxxhdpi" = 192
}

foreach ($key in $sizes.Keys) {
    $dim = $sizes[$key]
    Resize-And-Save "$resDir\$key\ic_launcher.png" $dim $dim
    Resize-And-Save "$resDir\$key\ic_launcher_round.png" $dim $dim
    Resize-And-Save "$resDir\$key\ic_launcher_foreground.png" $dim $dim
}

$srcImg.Dispose()
Write-Host "All Android & PWA icons successfully updated with custom 3D hardware icon!"
