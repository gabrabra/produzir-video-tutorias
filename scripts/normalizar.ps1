# Normaliza as gravacoes: gravacoes\*.mp4 e *.webm -> norm\<nome>.mp4 (H.264, 30 quadros/s constantes, tamanho fixo).
# O screenrecord do Android grava com quadros variaveis, e o Playwright grava em WebM: os dois passam por aqui.
# Celular: -Largura 720 -Altura 1280 (padrao). Computador: -Largura 1280 -Altura 720.
# Uso: powershell -File normalizar.ps1 -Trabalho <pasta> [-Largura 720 -Altura 1280] [-Refazer]
param([Parameter(Mandatory)][string]$Trabalho, [int]$Largura = 720, [int]$Altura = 1280, [switch]$Refazer)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'winrt.ps1')
$G = Join-Path $Trabalho 'gravacoes'; $N = Join-Path $Trabalho 'norm'
New-Item -ItemType Directory -Force $N | Out-Null
foreach ($v in Get-ChildItem (Join-Path $G '*') -Include *.mp4, *.webm | Where-Object { $_.Name -notlike 'page@*' }) {
  $dst = Join-Path $N ($v.BaseName + '.mp4')
  if ((Test-Path $dst) -and -not $Refazer) { "ja normalizado: $($v.Name)"; continue }
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $k = New-Object Windows.Media.Editing.MediaComposition; AddClipe $k (ClipeVideo $v.FullName) | Out-Null
  $r = Renderizar $k $dst $Largura $Altura
  "normalizado: {0} ({1:N1} s de video, {2:N0} s para renderizar, resultado {3})" -f $v.Name, $k.Duration.TotalSeconds, $sw.Elapsed.TotalSeconds, $r
}
