# Gera a narracao das cartelas (Gemini TTS pela API Cloud Text-to-Speech) para planos\plano-*.json.
# Falas com palavras de "conferir" (ex.: nomes proprios) sao geradas ate -Tentativas vezes; fica a versao que o
# Speech-to-Text ouve com maior confianca (para quando passa de 0,95). Cache em vozes\voz-<chave>-<Voz>.mp3/.txt.
# Uso: powershell -File gerar-vozes.ps1 -Trabalho <pasta> [-Id 1] [-Projeto <gcp>] [-Voz Sulafat] [-Modelo gemini-2.5-pro-tts]
param([Parameter(Mandatory)][string]$Trabalho, [int]$Id = 0,
      [string]$Projeto = $env:VIDEO_GCP_PROJETO,
      [string]$Voz = 'Sulafat', [string]$Modelo = 'gemini-2.5-pro-tts', [int]$Tentativas = 4)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding $false
$VZ = Join-Path $Trabalho 'vozes'; New-Item -ItemType Directory -Force $VZ | Out-Null
if (-not $Projeto) { $Projeto = (gcloud config get-value project 2>$null) }
if (-not $Projeto) { throw 'Informe o projeto do Google Cloud: -Projeto <id> ou $env:VIDEO_GCP_PROJETO' }
$tok = (gcloud auth print-access-token 2>$null).Trim()
if (-not $tok) { throw 'gcloud sem login: rode gcloud auth login' }
$h = @{ Authorization = "Bearer $tok"; 'x-goog-user-project' = $Projeto }

function Sintetizar([string]$fala, [string]$estilo) {
  $corpo = @{ input = @{ prompt = $estilo; text = $fala }; voice = @{ languageCode = 'pt-BR'; name = $Voz; modelName = $Modelo }; audioConfig = @{ audioEncoding = 'MP3' } } | ConvertTo-Json -Depth 4
  $r = Invoke-RestMethod -Method Post -Uri 'https://texttospeech.googleapis.com/v1/text:synthesize' -Headers $h -ContentType 'application/json; charset=utf-8' -Body ($utf8.GetBytes($corpo))
  [Convert]::FromBase64String($r.audioContent)
}
# Menor confianca entre as ocorrencias das palavras conferidas (0 se nao ouviu nenhuma).
function Confianca([byte[]]$mp3, [string[]]$palavras) {
  $corpo = @{ config = @{ encoding = 'MP3'; sampleRateHertz = 24000; languageCode = 'pt-BR'; enableWordConfidence = $true }; audio = @{ content = [Convert]::ToBase64String($mp3) } } | ConvertTo-Json -Depth 4
  $r = Invoke-RestMethod -Method Post -Uri 'https://speech.googleapis.com/v1p1beta1/speech:recognize' -Headers $h -ContentType 'application/json; charset=utf-8' -Body ($utf8.GetBytes($corpo))
  $c = @()
  foreach ($res in $r.results) { foreach ($w in $res.alternatives[0].words) { foreach ($p in $palavras) { if ($w.word -match ('^' + [regex]::Escape($p))) { $c += [double]$w.confidence } } } }
  if ($c.Count -eq 0) { return 0.0 }
  ($c | Measure-Object -Minimum).Minimum
}

$planos = Get-ChildItem (Join-Path $Trabalho 'planos') -Filter 'plano-*.json' | Where-Object { $Id -eq 0 -or $_.BaseName -eq "plano-$Id" }
foreach ($arq in $planos) {
  $plano = [IO.File]::ReadAllText($arq.FullName, $utf8) | ConvertFrom-Json
  $palavras = @($plano.conferir)
  foreach ($it in @($plano.itens | Where-Object { $_.tipo -eq 'cartela' })) {
    $mp3 = Join-Path $VZ "voz-$($it.chave)-$Voz.mp3"; $txt = Join-Path $VZ "voz-$($it.chave)-$Voz.txt"
    if ((Test-Path $mp3) -and (Test-Path $txt) -and ([IO.File]::ReadAllText($txt, $utf8) -eq $it.fala)) { "{0}: em cache" -f $it.chave; continue }
    $alvo = @($palavras | Where-Object { $_ -and $it.fala -match [regex]::Escape($_) })
    if ($alvo.Count -gt 0) {
      $melhor = $null; $melhorC = -1.0
      for ($n = 1; $n -le $Tentativas; $n++) {
        $a = Sintetizar $it.fala $plano.estilo; $c = Confianca $a $alvo
        "  {0} tentativa {1}: {2} {3:N2}" -f $it.chave, $n, ($alvo -join '/'), $c
        if ($c -gt $melhorC) { $melhor = $a; $melhorC = $c }
        if ($c -ge 0.95) { break }
      }
      [IO.File]::WriteAllBytes($mp3, $melhor); "{0}: escolhida com confianca {1:N2}" -f $it.chave, $melhorC
    } else {
      [IO.File]::WriteAllBytes($mp3, (Sintetizar $it.fala $plano.estilo)); "{0}: ok" -f $it.chave
    }
    [IO.File]::WriteAllText($txt, $it.fala, $utf8)
  }
}
