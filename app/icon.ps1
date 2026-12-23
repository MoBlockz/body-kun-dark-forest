Add-Type -AssemblyName System.Drawing
foreach($size in 180,192,256,512) {
  $b=New-Object Drawing.Bitmap $size,$size
  $g=[Drawing.Graphics]::FromImage($b)
  $g.SmoothingMode='AntiAlias'
  $g.ScaleTransform($size/512,$size/512)
  $g.Clear([Drawing.ColorTranslator]::FromHtml('#071526'))
  $gold=New-Object Drawing.Pen ([Drawing.ColorTranslator]::FromHtml('#edcb92')),13
  $g.DrawEllipse($gold,79,79,354,354)
  $g.FillEllipse([Drawing.Brushes]::Ivory,258,125,86,86)
  $path=New-Object Drawing.Drawing2D.GraphicsPath
  $path.AddPolygon([Drawing.Point[]]@('256,112','385,304','256,245','127,304'))
  $path.AddPolygon([Drawing.Point[]]@('256,289','362,365','256,339','150,365'))
  $g.FillPath($gold.Brush,$path)
  $g.DrawLine($gold,256,164,256,430)
  $b.Save("$PWD\app\icon-$size.png",[Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose();$b.Dispose();$path.Dispose();$gold.Dispose()
}
$data=[IO.File]::ReadAllBytes("$PWD\app\icon-256.png")
[IO.File]::WriteAllBytes("$PWD\app\nightfall.ico",[byte[]](@(0,0,1,0,1,0,0,0,0,0,1,0,32,0)+[BitConverter]::GetBytes($data.Length)+@(22,0,0,0)+$data))
