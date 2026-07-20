Add-Type -AssemblyName System.Drawing

$srcPath = "C:\Users\Coraj\.gemini\antigravity\brain\5877f627-fd07-44cc-99bb-6a1bc492bad4\genesis_micro_app_icon_1784513637845.jpg"
$icoPath = "C:\Users\Coraj\.gemini\antigravity\scratch\Genesis-micro-deck\genesis_micro.ico"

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
$shortcut.TargetPath = "C:\Users\Coraj\start-genesis-micro.bat"
$shortcut.WorkingDirectory = "C:\Users\Coraj\.gemini\antigravity\scratch\Genesis-micro-deck"
$shortcut.IconLocation = "$icoPath,0"
$shortcut.Description = "Genesis Micro - AI Agent Controller Deck"
$shortcut.Save()

Write-Host "Created Desktop Shortcut: $shortcutPath"
