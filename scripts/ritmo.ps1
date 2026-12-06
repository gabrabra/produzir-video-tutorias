# Mede, por capitulo, a duracao da fala e da tela (planos) e a cartela resultante: max(4, fala + 1,2 - tela).
# Use depois de gerar-vozes.ps1, para ver onde a fala sobra (cartela longa) e encurtar a fala ou alongar o trecho.
# Uso: powershell -File ritmo.ps1 -Trabalho <pasta> [-Voz Sulafat]
param([Parameter(Mandatory)][string]$Trabalho, [string]$Voz = 'Sulafat')
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'winrt.ps1')
foreach ($p in Get-ChildItem (Join-Path $Trabalho 'planos') -Filter 'plano-*.json') {
  $pl = Get-Content $p.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
  $itens = @($pl.itens)
  for ($i = 0; $i -lt $itens.Count; $i++) {
    $it = $itens[$i]
    if ($it.tipo -ne 'cartela') { continue }
    $tela = 0.0; $j = $i + 1
    while ($j -lt $itens.Count -and $itens[$j].tipo -eq 'clipe') { $tela += ($itens[$j].fim - $itens[$j].ini); $j++ }
    $mp3 = Join-Path $Trabalho ("vozes\voz-{0}-{1}.mp3" -f $it.chave, $Voz)
    $fala = (TrilhaAudio $mp3).OriginalDuration.TotalSeconds
    $cart = [Math]::Max(4, $fala + 1.2 - $tela)
    "{0,-6} fala {1,5:N1}s  tela {2,5:N1}s  cartela {3,5:N1}s" -f $it.chave, $fala, $tela, $cart
  }
}
