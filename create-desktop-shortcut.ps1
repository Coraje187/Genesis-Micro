param(
    [string]$srcPath = (Join-Path $PSScriptRoot "public\icon-512.png")
)

Add-Type -AssemblyName System.Drawing

$icoPath = Join-Path $PSScriptRoot "genesis_micro.ico"

# Convert 3D hardware icon to native Windows .ico
$img = [System.Drawing.Image]::FromFile($srcPath)
$bmp = New-Object System.Drawing.Bitmap($img, 256, 256)
$hIcon = $bmp.GetHicon()
$icon = [System.Drawing.Icon]::FromHandle($hIcon)

$stream = New-Object System.IO.FileStream($icoPath, [System.IO.FileMode]::Create)
$icon.Save($stream)
$stream.Close()
$bmp.Dispose()
$img.Dispose()

Write-Host "Created Windows ICO file at: $icoPath"

# Create Desktop Shortcut (.lnk)
$desktopPath = [System.Environment]::GetFolderPath("Desktop")
$shortcutPath = Join-Path $desktopPath "Genesis Micro.lnk"

$WshShell = New-Object -ComObject WScript.Shell
$shortcut = $WshShell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $PSScriptRoot "start-genesis-micro.bat"
$shortcut.WorkingDirectory = $PSScriptRoot
$shortcut.IconLocation = "$icoPath,0"
$shortcut.Description = "Genesis Micro - AI Agent Controller Deck"
$shortcut.Save()

Write-Host "Created Desktop Shortcut: $shortcutPath"
