# Helpers para o editor de video do Windows (Windows.Media.Editing) no Windows PowerShell 5.1.
# Uso: . .\winrt.ps1   (dot-source). Este arquivo e so ASCII de proposito (PowerShell 5.1 le .ps1 sem BOM como ANSI).
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -AssemblyName System.Drawing
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFolder, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Editing.MediaComposition, Windows.Media.Editing, ContentType = WindowsRuntime]
$null = [Windows.Media.Editing.MediaClip, Windows.Media.Editing, ContentType = WindowsRuntime]
$null = [Windows.Media.Editing.BackgroundAudioTrack, Windows.Media.Editing, ContentType = WindowsRuntime]
$null = [Windows.Media.Editing.MediaOverlay, Windows.Media.Editing, ContentType = WindowsRuntime]
$null = [Windows.Media.Editing.MediaOverlayLayer, Windows.Media.Editing, ContentType = WindowsRuntime]
$null = [Windows.Media.MediaProperties.MediaEncodingProfile, Windows.Media.MediaProperties, ContentType = WindowsRuntime]
$null = [Windows.Media.Transcoding.TranscodeFailureReason, Windows.Media.Transcoding, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.ImageStream, Windows.Graphics.Imaging, ContentType = WindowsRuntime]

$script:metodos = [System.WindowsRuntimeSystemExtensions].GetMethods()
$script:asTaskOp = $metodos | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
$script:asTaskOpProg = $metodos | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperationWithProgress`2' } | Select-Object -First 1
$script:asTaskAction = $metodos | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' } | Select-Object -First 1

function Esperar($op, [Type]$tipo) {
  $t = $script:asTaskOp.MakeGenericMethod($tipo).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result
}
function EsperarProg($op, [Type]$tipo, [Type]$prog) {
  $t = $script:asTaskOpProg.MakeGenericMethod($tipo, $prog).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result
}
function EsperarAcao($op) { $t = $script:asTaskAction.Invoke($null, @($op)); $t.Wait(-1) | Out-Null }

function Arquivo([string]$caminho) { Esperar ([Windows.Storage.StorageFile]::GetFileFromPathAsync($caminho)) ([Windows.Storage.StorageFile]) }
function NovoArquivo([string]$pasta, [string]$nome) {
  $p = Esperar ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync($pasta)) ([Windows.Storage.StorageFolder])
  Esperar ($p.CreateFileAsync($nome, [Windows.Storage.CreationCollisionOption]::ReplaceExisting)) ([Windows.Storage.StorageFile])
}
function Ts([double]$s) { [TimeSpan]::FromTicks([long]($s * 10000000)) }

function ClipeVideo([string]$caminho) { Esperar ([Windows.Media.Editing.MediaClip]::CreateFromFileAsync((Arquivo $caminho))) ([Windows.Media.Editing.MediaClip]) }
function ClipeImagem([string]$caminho, [double]$seg) { Esperar ([Windows.Media.Editing.MediaClip]::CreateFromImageFileAsync((Arquivo $caminho), (Ts $seg))) ([Windows.Media.Editing.MediaClip]) }
function TrilhaAudio([string]$caminho) { Esperar ([Windows.Media.Editing.BackgroundAudioTrack]::CreateFromFileAsync((Arquivo $caminho))) ([Windows.Media.Editing.BackgroundAudioTrack]) }

# Colecoes WinRT (IList) nao aparecem no PowerShell 5.1: adiciona por reflexao.
function AddClipe($comp, $clipe) { [System.Collections.Generic.ICollection[Windows.Media.Editing.MediaClip]].GetMethod('Add').Invoke($comp.Clips, @($clipe)) }
function AddAudio($comp, $trilha) { [System.Collections.Generic.ICollection[Windows.Media.Editing.BackgroundAudioTrack]].GetMethod('Add').Invoke($comp.BackgroundAudioTracks, @($trilha)) }
function AddCamada($comp, $camada) { [System.Collections.Generic.ICollection[Windows.Media.Editing.MediaOverlayLayer]].GetMethod('Add').Invoke($comp.OverlayLayers, @($camada)) }
function AddOverlay($camada, $ov) { [System.Collections.Generic.ICollection[Windows.Media.Editing.MediaOverlay]].GetMethod('Add').Invoke($camada.Overlays, @($ov)) }

# Renderiza em MP4 (H.264). Corta com precisao e normaliza para quadros constantes.
function Renderizar($comp, [string]$saida, [int]$larg, [int]$alt, [int]$bps = 3000000) {
  $perfil = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateMp4([Windows.Media.MediaProperties.VideoEncodingQuality]::HD720p)
  $perfil.Video.Width = $larg; $perfil.Video.Height = $alt; $perfil.Video.Bitrate = $bps
  $f = NovoArquivo (Split-Path $saida) (Split-Path $saida -Leaf)
  EsperarProg ($comp.RenderToFileAsync($f, [Windows.Media.Editing.MediaTrimmingPreference]::Precise, $perfil)) ([Windows.Media.Transcoding.TranscodeFailureReason]) ([double])
}

function Miniatura($comp, [double]$seg, [string]$saida, [int]$larg = 450, [int]$alt = 800) {
  $img = Esperar ($comp.GetThumbnailAsync((Ts $seg), $larg, $alt, [Windows.Media.Editing.VideoFramePrecision]::NearestFrame)) ([Windows.Graphics.Imaging.ImageStream])
  $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($img)
  $fs = [IO.File]::Create($saida); $net.CopyTo($fs); $fs.Close(); $net.Close()
}

# Cartela: fundo em degrade, barra de destaque, titulo e texto em branco (Segoe UI), rodape.
# Retrato 900x1600 (padrao) ou paisagem 1600x900. Cores em hexadecimal (#RRGGBB).
function Cartela([string]$saida, [string]$titulo, [string]$texto, [string]$rodape = '',
                 [string]$fundo1 = '#093D8C', [string]$fundo2 = '#041E4E', [string]$destaque = '#F5A028',
                 [int]$W = 900, [int]$H = 1600) {
  $cor = { param($h) [System.Drawing.ColorTranslator]::FromHtml($h) }
  $bmp = New-Object System.Drawing.Bitmap $W, $H
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'
  $fundo = New-Object System.Drawing.Drawing2D.LinearGradientBrush (New-Object System.Drawing.Point 0, 0), (New-Object System.Drawing.Point 0, $H), (& $cor $fundo1), (& $cor $fundo2)
  $g.FillRectangle($fundo, 0, 0, $W, $H)
  $m = 80; $larguraTexto = $W - 2 * $m
  $yBarra = [int]($H * 0.35)
  $g.FillRectangle((New-Object System.Drawing.SolidBrush (& $cor $destaque)), $m, $yBarra, 120, 10)
  $branco = [System.Drawing.Brushes]::White
  $suave = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 205, 220, 245))
  $fT = New-Object System.Drawing.Font 'Segoe UI Semibold', 54, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $fX = New-Object System.Drawing.Font 'Segoe UI', 38, ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
  $fR = New-Object System.Drawing.Font 'Segoe UI', 28, ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
  $yTitulo = $yBarra + 40
  $g.DrawString($titulo, $fT, $branco, (New-Object System.Drawing.RectangleF $m, $yTitulo, $larguraTexto, ($H * 0.25)))
  $altT = $g.MeasureString($titulo, $fT, $larguraTexto).Height
  $g.DrawString($texto, $fX, $suave, (New-Object System.Drawing.RectangleF $m, ($yTitulo + 30 + $altT), $larguraTexto, ($H - $yTitulo - $altT - 220)))
  if ($rodape) { $g.DrawString($rodape, $fR, $suave, (New-Object System.Drawing.RectangleF $m, ($H - 120), $larguraTexto, 60)) }
  $g.Dispose(); $bmp.Save($saida, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
}

# Folha de miniaturas com o tempo escrito em cada uma (para revisar um video).
function Folha([string]$video, [double[]]$tempos, [string]$saida, [int]$cols = 6, [int]$w = 225, [int]$h = 400) {
  $comp = New-Object Windows.Media.Editing.MediaComposition; AddClipe $comp (ClipeVideo $video) | Out-Null
  $lista = New-Object 'System.Collections.Generic.List[TimeSpan]'; foreach ($t in $tempos) { $lista.Add((Ts ([Math]::Min($t, $comp.Duration.TotalSeconds - 0.05)))) }
  $imgs = Esperar ($comp.GetThumbnailsAsync($lista, $w, $h, [Windows.Media.Editing.VideoFramePrecision]::NearestFrame)) ([System.Collections.Generic.IReadOnlyList[Windows.Graphics.Imaging.ImageStream]])
  $rows = [Math]::Ceiling($tempos.Count / $cols)
  $bmp = New-Object System.Drawing.Bitmap ($cols * $w), ($rows * ($h + 26)); $g = [System.Drawing.Graphics]::FromImage($bmp); $g.Clear([System.Drawing.Color]::Black)
  $f = New-Object System.Drawing.Font 'Segoe UI', 16, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  for ($i = 0; $i -lt $tempos.Count; $i++) {
    $s = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($imgs[$i]); $mm = New-Object System.Drawing.Bitmap $s
    $x = ($i % $cols) * $w; $y = [Math]::Floor($i / $cols) * ($h + 26)
    $g.DrawImage($mm, $x, $y + 26, $w, $h); $g.DrawString(('{0:N1}s' -f $tempos[$i]), $f, [System.Drawing.Brushes]::Yellow, $x + 4, $y + 3); $mm.Dispose(); $s.Close()
  }
  $g.Dispose(); $bmp.Save($saida, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
}
