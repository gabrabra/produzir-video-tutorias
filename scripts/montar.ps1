# Monta um video final a partir de planos\plano-<Id>.json: cartela narrada + trechos de norm\, na ordem.
# Uso: powershell -File montar.ps1 -Trabalho <pasta> -Id 1 [-Saida <pasta final>] [-Projeto <gcp>] [-Voz Sulafat]
param([Parameter(Mandatory)][string]$Trabalho, [Parameter(Mandatory)][int]$Id, [string]$Saida = '',
      [string]$Projeto = $env:VIDEO_GCP_PROJETO,
      [string]$Voz = 'Sulafat', [string]$Modelo = 'gemini-2.5-pro-tts', [int]$Bitrate = 1400000)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'winrt.ps1')
$utf8 = New-Object System.Text.UTF8Encoding $false
$plano = [IO.File]::ReadAllText((Join-Path $Trabalho "planos\plano-$Id.json"), $utf8) | ConvertFrom-Json
if (-not $Saida) { $Saida = Join-Path (Split-Path $Trabalho) 'Final' }
$NORM = Join-Path $Trabalho 'norm'; $VZ = Join-Path $Trabalho 'vozes'; $CT = Join-Path $Trabalho 'cartelas'
New-Item -ItemType Directory -Force $Saida, $VZ, $CT | Out-Null
$Larg = [int]$plano.formato.largura; $Alt = [int]$plano.formato.altura
if ($Larg -gt $Alt) { $cw = 1600; $ch = 900 } else { $cw = 900; $ch = 1600 }
$cores = $plano.cores
$f1 = if ($cores.fundo1) { $cores.fundo1 } else { '#093D8C' }
$f2 = if ($cores.fundo2) { $cores.fundo2 } else { '#041E4E' }
$fd = if ($cores.destaque) { $cores.destaque } else { '#F5A028' }

# Narracao em cache (gerar-vozes.ps1); se faltar, sintetiza aqui (sem a checagem de pronuncia).
$script:token = $null
function Narrar([string]$chave, [string]$fala, [string]$estilo) {
  $mp3 = Join-Path $VZ "voz-$chave-$Voz.mp3"; $txt = Join-Path $VZ "voz-$chave-$Voz.txt"
  if ((Test-Path $mp3) -and (Test-Path $txt) -and ([IO.File]::ReadAllText($txt, $utf8) -eq $fala)) { return $mp3 }
  "  narrando $chave (sem cache)" | Write-Host
  if (-not $Projeto) { $script:Projeto = (gcloud config get-value project 2>$null) }
  if (-not $Projeto) { throw 'Informe o projeto do Google Cloud: -Projeto <id> ou $env:VIDEO_GCP_PROJETO' }
  if (-not $script:token) { $script:token = (gcloud auth print-access-token 2>$null).Trim() }
  $h = @{ Authorization = "Bearer $($script:token)"; 'x-goog-user-project' = $Projeto }
  $corpo = @{ input = @{ prompt = $estilo; text = $fala }; voice = @{ languageCode = 'pt-BR'; name = $Voz; modelName = $Modelo }; audioConfig = @{ audioEncoding = 'MP3' } } | ConvertTo-Json -Depth 4
  $r = Invoke-RestMethod -Method Post -Uri 'https://texttospeech.googleapis.com/v1/text:synthesize' -Headers $h -ContentType 'application/json; charset=utf-8' -Body ($utf8.GetBytes($corpo))
  [IO.File]::WriteAllBytes($mp3, [Convert]::FromBase64String($r.audioContent)); [IO.File]::WriteAllText($txt, $fala, $utf8)
  $mp3
}

$sw = [Diagnostics.Stopwatch]::StartNew()
$comp = New-Object Windows.Media.Editing.MediaComposition
$t = 0.0; $audios = @(); $itens = @($plano.itens)
for ($i = 0; $i -lt $itens.Count; $i++) {
  $it = $itens[$i]
  if ($it.tipo -eq 'cartela') {
    $trilha = TrilhaAudio (Narrar $it.chave $it.fala $plano.estilo); $durAudio = $trilha.OriginalDuration.TotalSeconds
    $durCap = 0.0; for ($k = $i + 1; $k -lt $itens.Count -and $itens[$k].tipo -eq 'clipe'; $k++) { $durCap += $itens[$k].fim - $itens[$k].ini }
    $dur = [Math]::Max(4.0, $durAudio + 1.2 - $durCap)
    # Imagem misturada com video na mesma composicao sai congelada: renderiza cada cartela como MP4 antes.
    $png = Join-Path $CT "cartela-$($it.chave).png"; Cartela $png $it.titulo $it.texto $plano.rodape $f1 $f2 $fd $cw $ch
    $mp4c = Join-Path $CT "cartela-$($it.chave).mp4"
    $kc = New-Object Windows.Media.Editing.MediaComposition; AddClipe $kc (ClipeImagem $png $dur) | Out-Null
    $null = Renderizar $kc $mp4c $Larg $Alt
    AddClipe $comp (ClipeVideo $mp4c) | Out-Null
    $trilha.Delay = Ts ($t + 0.4); $audios += $trilha
    $t += $dur
  } else {
    $c = ClipeVideo (Join-Path $NORM $it.arquivo)
    $c.TrimTimeFromStart = Ts $it.ini
    $c.TrimTimeFromEnd = $c.OriginalDuration - (Ts $it.fim)
    if ($it.mudo) { $c.Volume = 0 }
    AddClipe $comp $c | Out-Null
    $t += ($it.fim - $it.ini)
  }
}
foreach ($trilhaN in $audios) { AddAudio $comp $trilhaN | Out-Null }
$arq = Join-Path $Saida $plano.saida
$r = Renderizar $comp $arq $Larg $Alt $Bitrate
"video {0}: {1:N1} s, {2:N1} MB, {3} | {4} ({5:N0} s para montar)" -f $Id, $comp.Duration.TotalSeconds, ((Get-Item $arq).Length / 1MB), $r, $arq, $sw.Elapsed.TotalSeconds
