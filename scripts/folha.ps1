# Folha de miniaturas de um video, com o tempo escrito em cada quadro (para escolher cortes e revisar).
# Uso: powershell -File folha.ps1 -Video <arquivo.mp4> [-Passo 2] [-Saida <png>]
param([Parameter(Mandatory)][string]$Video, [double]$Passo = 2, [string]$Saida = '', [int]$Colunas = 6)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'winrt.ps1')
$Video = (Resolve-Path $Video).Path
if (-not $Saida) { $Saida = Join-Path (Split-Path $Video) ('folha-' + [IO.Path]::GetFileNameWithoutExtension($Video) + '.png') }
$k = New-Object Windows.Media.Editing.MediaComposition; $c = ClipeVideo $Video; AddClipe $k $c | Out-Null
$dur = $k.Duration.TotalSeconds; $p = $c.GetVideoEncodingProperties()
if ($p.Width -gt $p.Height) { $w = 400; $h = 225 } else { $w = 225; $h = 400 }
$tempos = @(); for ($t = 0.0; $t -lt $dur; $t += $Passo) { $tempos += $t }
if ($tempos.Count -gt 120) { throw "muitos quadros ($($tempos.Count)); aumente -Passo" }
Folha $Video $tempos $Saida $Colunas $w $h
"folha: {0} ({1} quadros, {2:N1} s)" -f $Saida, $tempos.Count, $dur
