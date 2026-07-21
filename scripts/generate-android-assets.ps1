Add-Type -AssemblyName System.Drawing

$root = Resolve-Path (Join-Path $PSScriptRoot '..')
$res = Join-Path $root 'android\app\src\main\res'
$resourceDirectory = Join-Path $root 'resources'
$publicDirectory = Join-Path $root 'public'
$sourcePath = Join-Path $resourceDirectory 'icon-source-wordnote.jpg'

if (-not (Test-Path -LiteralPath $sourcePath)) {
    throw "Icon source was not found: $sourcePath"
}

$script:sourceImage = [System.Drawing.Image]::FromFile($sourcePath)
$cropSize = $script:sourceImage.Width
$cropTop = [int](($script:sourceImage.Height - $cropSize) / 2)
$script:sourceCrop = [System.Drawing.RectangleF]::new(0, $cropTop, $cropSize, $cropSize)
$paperColor = [System.Drawing.Color]::FromArgb(255, 248, 244, 242)

function Set-HighQuality([System.Drawing.Graphics]$graphics) {
    $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceOver
    $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
}

function New-RoundedRectanglePath([float]$x, [float]$y, [float]$width, [float]$height, [float]$radius) {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $diameter = $radius * 2
    $path.AddArc($x, $y, $diameter, $diameter, 180, 90)
    $path.AddArc($x + $width - $diameter, $y, $diameter, $diameter, 270, 90)
    $path.AddArc($x + $width - $diameter, $y + $height - $diameter, $diameter, $diameter, 0, 90)
    $path.AddArc($x, $y + $height - $diameter, $diameter, $diameter, 90, 90)
    $path.CloseFigure()
    return $path
}

function Draw-SourceCrop([System.Drawing.Graphics]$graphics, [System.Drawing.RectangleF]$destination) {
    $graphics.DrawImage(
        $script:sourceImage,
        $destination,
        $script:sourceCrop,
        [System.Drawing.GraphicsUnit]::Pixel
    )
}

function New-CroppedIcon([int]$size, [string]$shape = 'square') {
    $bitmap = New-Object System.Drawing.Bitmap $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    Set-HighQuality $graphics
    $graphics.Clear([System.Drawing.Color]::Transparent)

    $clipPath = $null
    if ($shape -eq 'circle') {
        $clipPath = New-Object System.Drawing.Drawing2D.GraphicsPath
        $clipPath.AddEllipse(0, 0, $size, $size)
        $graphics.SetClip($clipPath)
    } elseif ($shape -eq 'squircle') {
        $clipPath = New-RoundedRectanglePath 0 0 $size $size ($size * 0.21)
        $graphics.SetClip($clipPath)
    }

    Draw-SourceCrop $graphics ([System.Drawing.RectangleF]::new(0, 0, $size, $size))
    $graphics.ResetClip()
    $graphics.Dispose()
    if ($null -ne $clipPath) { $clipPath.Dispose() }
    return $bitmap
}

function Save-CroppedIcon([string]$path, [int]$size, [string]$shape = 'square') {
    $bitmap = New-CroppedIcon $size $shape
    $bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bitmap.Dispose()
}

$densities = @{
    'mdpi' = 48
    'hdpi' = 72
    'xhdpi' = 96
    'xxhdpi' = 144
    'xxxhdpi' = 192
}

foreach ($density in $densities.Keys) {
    $directory = Join-Path $res "mipmap-$density"
    $size = $densities[$density]
    Save-CroppedIcon (Join-Path $directory 'ic_launcher.png') $size 'square'
    Save-CroppedIcon (Join-Path $directory 'ic_launcher_round.png') $size 'circle'
    Save-CroppedIcon (Join-Path $directory 'ic_launcher_foreground.png') ([int]($size * 2.25)) 'square'
}

Save-CroppedIcon (Join-Path $resourceDirectory 'icon-master-1024.png') 1024 'square'
Save-CroppedIcon (Join-Path $publicDirectory 'favicon.png') 192 'squircle'

$previewWidth = 1500
$previewHeight = 520
$previewSize = 400
$preview = New-Object System.Drawing.Bitmap $previewWidth, $previewHeight, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$previewGraphics = [System.Drawing.Graphics]::FromImage($preview)
Set-HighQuality $previewGraphics
$previewGraphics.Clear($paperColor)
$previewShapes = @('square', 'squircle', 'circle')
$previewX = @(60, 550, 1040)
for ($index = 0; $index -lt $previewShapes.Count; $index++) {
    $shadowBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(28, 74, 45, 43))
    $previewGraphics.FillEllipse($shadowBrush, $previewX[$index] + 18, 74, $previewSize - 36, $previewSize)
    $shadowBrush.Dispose()
    $icon = New-CroppedIcon $previewSize $previewShapes[$index]
    $previewGraphics.DrawImage($icon, $previewX[$index], 52, $previewSize, $previewSize)
    $icon.Dispose()
}
$preview.Save((Join-Path $resourceDirectory 'icon-preview.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$previewGraphics.Dispose()
$preview.Dispose()

Get-ChildItem $res -Recurse -Filter 'splash.png' | ForEach-Object {
    $existing = [System.Drawing.Image]::FromFile($_.FullName)
    $width = $existing.Width
    $height = $existing.Height
    $existing.Dispose()

    $bitmap = New-Object System.Drawing.Bitmap $width, $height, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    Set-HighQuality $graphics
    $graphics.Clear($paperColor)
    $markSize = [int]([Math]::Min($width, $height) * 0.28)
    $markX = [int](($width - $markSize) / 2)
    $markY = [int](($height - $markSize) / 2)
    $shadowBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(30, 74, 45, 43))
    $graphics.FillEllipse($shadowBrush, $markX + ($markSize * 0.04), $markY + ($markSize * 0.07), $markSize * 0.92, $markSize * 0.92)
    $shadowBrush.Dispose()
    $mark = New-CroppedIcon $markSize 'circle'
    $graphics.DrawImage($mark, $markX, $markY, $markSize, $markSize)
    $mark.Dispose()
    $bitmap.Save($_.FullName, [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $bitmap.Dispose()
}

$script:sourceImage.Dispose()
Write-Output "Android icons, splash screens, and preview generated from $sourcePath"
