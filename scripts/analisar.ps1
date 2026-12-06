# Mede quanto a tela muda a cada passo de tempo (miniaturas pequenas, diferenca de luminancia).
# norm\*.mp4 -> analise\a-<video>.json  { video, duracao, passo, amostras: [{ t, d }] }  (d = fracao de pixels que mudou)
# Uso: powershell -File analisar.ps1 -Trabalho <pasta> [-Passo 0.25] [-Refazer]
param([Parameter(Mandatory)][string]$Trabalho, [double]$Passo = 0.25, [switch]$Refazer)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'winrt.ps1')
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class Dif {
  public static byte[] Luma(Bitmap b) {
    var r = new Rectangle(0, 0, b.Width, b.Height);
    var d = b.LockBits(r, ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
    var raw = new byte[d.Stride * b.Height]; Marshal.Copy(d.Scan0, raw, 0, raw.Length); b.UnlockBits(d);
    var l = new byte[b.Width * b.Height];
    for (int y = 0; y < b.Height; y++) for (int x = 0; x < b.Width; x++) {
      int i = y * d.Stride + x * 3; l[y * b.Width + x] = (byte)((raw[i] * 29 + raw[i + 1] * 150 + raw[i + 2] * 77) >> 8);
    }
    return l;
  }
  public static double Fracao(byte[] a, byte[] b, int lim) {
    if (a == null || b == null) return 1.0; int n = 0;
    for (int i = 0; i < a.Length; i++) if (Math.Abs(a[i] - b[i]) > lim) n++;
    return (double)n / a.Length;
  }
}
'@

function Analisar([string]$video, [string]$saida, [double]$passo) {
  $comp = New-Object Windows.Media.Editing.MediaComposition
  $clipe = ClipeVideo $video; AddClipe $comp $clipe | Out-Null
  $p = $clipe.GetVideoEncodingProperties()
  if ($p.Width -gt $p.Height) { $mw = 80; $mh = 45 } else { $mw = 45; $mh = 80 }
  $dur = $comp.Duration.TotalSeconds
  $tempos = @(); for ($t = 0.0; $t -lt $dur - 0.05; $t += $passo) { $tempos += $t }
  $res = New-Object System.Collections.Generic.List[object]; $ant = $null
  for ($i = 0; $i -lt $tempos.Count; $i += 80) {
    $lote = $tempos[$i..([Math]::Min($i + 79, $tempos.Count - 1))]
    $lista = New-Object 'System.Collections.Generic.List[TimeSpan]'; foreach ($t in $lote) { $lista.Add((Ts $t)) }
    $op = $comp.GetThumbnailsAsync($lista, $mw, $mh, [Windows.Media.Editing.VideoFramePrecision]::NearestFrame)
    $imgs = Esperar $op ([System.Collections.Generic.IReadOnlyList[Windows.Graphics.Imaging.ImageStream]])
    for ($k = 0; $k -lt $lote.Count; $k++) {
      $s = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($imgs[$k])
      $bmp = New-Object System.Drawing.Bitmap $s; $l = [Dif]::Luma($bmp); $bmp.Dispose(); $s.Close()
      $res.Add([ordered]@{ t = [Math]::Round($lote[$k], 2); d = [Math]::Round([Dif]::Fracao($ant, $l, 24), 4) }); $ant = $l
    }
  }
  [IO.File]::WriteAllText($saida, (@{ video = $video; duracao = $dur; passo = $passo; amostras = $res } | ConvertTo-Json -Depth 4 -Compress), (New-Object System.Text.UTF8Encoding $false))
  "{0}: {1} amostras, {2:N1} s" -f (Split-Path $video -Leaf), $res.Count, $dur
}

$N = Join-Path $Trabalho 'norm'; $A = Join-Path $Trabalho 'analise'
New-Item -ItemType Directory -Force $A | Out-Null
foreach ($v in Get-ChildItem $N -Filter *.mp4) {
  $dst = Join-Path $A ('a-' + [IO.Path]::GetFileNameWithoutExtension($v.Name) + '.json')
  if ((Test-Path $dst) -and -not $Refazer) { "ja analisado: $($v.Name)"; continue }
  Analisar $v.FullName $dst $Passo
}
