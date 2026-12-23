$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
Set-Location $root
bun src/build_game_preview.js
if($LASTEXITCODE){throw 'Bundle failed'}
$dir="$root\dist\Nightfall"
New-Item -ItemType Directory -Force $dir | Out-Null
$version='1.0.3537.50'
$pkg="$root\dist\webview.zip"
if(!(Test-Path $pkg)){
  Invoke-WebRequest -UseBasicParsing "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $pkg
}
if((Get-FileHash $pkg).Hash -ne '5EA526BBD728ADDA0DA4D31219267E96460494A427E4894C4E09D9F320F4B9AA'){throw 'Unexpected SDK package'}
Expand-Archive -LiteralPath $pkg -DestinationPath dist\sdk -Force
Copy-Item dist\sdk\lib\net462\Microsoft.Web.WebView2.Core.dll,dist\sdk\lib\net462\Microsoft.Web.WebView2.WinForms.dll,dist\sdk\runtimes\win-x64\native\WebView2Loader.dll,dist\sdk\LICENSE.txt,dist\sdk\NOTICE.txt $dir -Force
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /win32icon:app\nightfall.ico /resource:game-preview.html,game.html "/out:$dir\Nightfall.exe" "/r:$dir\Microsoft.Web.WebView2.Core.dll" "/r:$dir\Microsoft.Web.WebView2.WinForms.dll" /r:System.Drawing.dll /r:System.Windows.Forms.dll app\Nightfall.cs
if($LASTEXITCODE){throw 'Compilation failed'}
Compress-Archive -Path $dir -DestinationPath dist\Nightfall-Windows-x64.zip -Force
