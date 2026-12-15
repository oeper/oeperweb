# Builds multiscrcpy.exe next to this script with the C# compiler that ships with Windows.
Set-Location $PSScriptRoot
Add-Type -AssemblyName System.Drawing

# the icon: two overlapping phones
$images = foreach ($size in 16, 32, 48, 256) {
    $bitmap = New-Object Drawing.Bitmap $size, $size
    $g = [Drawing.Graphics]::FromImage($bitmap)
    $g.SmoothingMode = 'AntiAlias'
    $u = $size / 32.0
    foreach ($phone in @(@(4, 3, '#8a9099'), @(13, 8, '#1f232a'))) {
        $x = $phone[0] * $u; $y = $phone[1] * $u; $w = 15 * $u; $h = 23 * $u; $d = 6 * $u
        $path = New-Object Drawing.Drawing2D.GraphicsPath
        $path.AddArc($x, $y, $d, $d, 180, 90)
        $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
        $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
        $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
        $path.CloseFigure()
        $g.FillPath((New-Object Drawing.SolidBrush ([Drawing.ColorTranslator]::FromHtml($phone[2]))), $path)
        $g.DrawPath((New-Object Drawing.Pen ([Drawing.Color]::White), ([single](1.2 * $u))), $path)
    }
    $g.Dispose()
    $stream = New-Object IO.MemoryStream
    $bitmap.Save($stream, [Drawing.Imaging.ImageFormat]::Png)
    , @($size, $stream.ToArray())
}
$ico = New-Object IO.MemoryStream
$out = New-Object IO.BinaryWriter $ico
$out.Write([uint16]0); $out.Write([uint16]1); $out.Write([uint16]$images.Count)
$offset = 6 + 16 * $images.Count
foreach ($image in $images) {
    $side = [byte]($image[0] % 256)
    $out.Write($side); $out.Write($side); $out.Write([byte]0); $out.Write([byte]0)
    $out.Write([uint16]1); $out.Write([uint16]32)
    $out.Write([uint32]$image[1].Length); $out.Write([uint32]$offset)
    $offset += $image[1].Length
}
foreach ($image in $images) { $out.Write([byte[]]$image[1]) }
$out.Flush()
[IO.File]::WriteAllBytes("$PSScriptRoot\multiscrcpy.ico", $ico.ToArray())

$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /target:winexe /platform:anycpu /optimize+ /out:multiscrcpy.exe /win32icon:multiscrcpy.ico `
    /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:System.Xml.dll Core.cs Window.cs Dock.cs Mcp.cs Net.cs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Remove-Item multiscrcpy.ico

# for Epicenter (epicenter/index.json): its icon, and the version + checksum of this build
[IO.File]::WriteAllBytes("$PSScriptRoot\icon.png", $images[3][1])
$version = [version](Get-Item multiscrcpy.exe).VersionInfo.FileVersion
$manifest = [ordered]@{
    versionCode = $version.Major * 10000 + $version.Minor * 100 + $version.Build
    versionName = $version.ToString(3)
    size        = (Get-Item multiscrcpy.exe).Length
    sha256      = (Get-FileHash multiscrcpy.exe -Algorithm SHA256).Hash.ToLower()
    notes       = 'Internet over USB: switch it on for each device (gnirehtet reverse tethering).'
}
[IO.File]::WriteAllText("$PSScriptRoot\update.json", (ConvertTo-Json $manifest))
Get-Item multiscrcpy.exe | Select-Object Name, Length
