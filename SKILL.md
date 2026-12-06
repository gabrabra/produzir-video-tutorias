---
name: produzir-video-tutorial
description: Produz vídeo tutorial narrado de um sistema (site ou sistema web no computador, ou app e site no celular) no Windows, sem ffmpeg. Escreve o roteiro, grava a tela sozinho (Playwright no navegador ou BlueStacks pelo ADB), corta as esperas, gera a narração com o Gemini TTS em português do Brasil com voz neutra, põe cartelas de texto e monta o vídeo no editor de vídeo do próprio Windows. Use quando pedirem vídeo tutorial, vídeo de treinamento, demonstração ou apresentação gravada de uma funcionalidade.
---

# Produzir vídeo tutorial narrado

Tudo roda numa máquina Windows, com os scripts de `scripts/`. **Não usa ffmpeg:** a edição é feita pelo
`Windows.Media.Editing`, o editor de vídeo do próprio Windows, chamado pelo Windows PowerShell 5.1.

Fluxo: **combinar → roteiro → gravação → normalização → análise → plano → narração → montagem → revisão.**

O resultado é um MP4 com cartelas narradas (título, texto e voz) intercaladas com a gravação da tela, sem as
esperas. Um vídeo de 3 minutos fica com cerca de 30 MB.

## 0. Antes de começar

- **Combine com quem pediu:**
  - o público (quem vai assistir) e o que cada vídeo mostra;
  - a duração: prefira **no máximo 3 vídeos de 2 a 4 minutos**, com cartelas entre as partes;
  - a tela: **computador** (sistema web, 1280x720) ou **celular** (app ou site em visão de celular, 720x1280);
  - a voz: o padrão é **português do Brasil com sotaque neutro** (§6). Sotaque regional só se pedirem.
- **Dados pessoais:** no vídeo não pode aparecer CPF, senha, telefone, e-mail, nome real nem registro real.
  - Grave no **ambiente de teste ou homologação**, com **usuário de teste** e **dados fictícios**.
  - Crie antes os registros que o vídeo vai mostrar (ex.: pedidos `TESTE-0001`), com nomes inventados.
  - Senha e e-mail do usuário de teste ficam em variáveis de ambiente, nunca no JSON (§3).
  - Confira a tela também contra notificações, listas de contatos e nomes de colegas.
- **Pasta de trabalho fora do git:** vídeo e áudio não vão para repositório. Crie, por exemplo,
  `$HOME\Videos\<projeto>\trabalho` e defina `$env:VIDEO_TRABALHO` com esse caminho. Os scripts criam e usam:

  | Subpasta | Conteúdo |
  |---|---|
  | `gravacoes\` | gravação bruta (`.webm` do navegador ou `.mp4` do Android) e `marcas-<nome>.json` |
  | `norm\` | gravações normalizadas (MP4 H.264, 30 quadros/s constantes) e folhas de miniaturas |
  | `analise\` | `a-<video>.json`: quanto a tela muda a cada 0,25 s |
  | `planos\` | `plano-<id>.json`: cartelas e trechos, na ordem |
  | `vozes\` | `voz-<chave>-<Voz>.mp3/.txt` (cache da narração) |
  | `cartelas\` | PNG e MP4 de cada cartela |
  | `ensaio\` | prints de cada passo no modo `--ensaio` |
  | `sessao.json` | login salvo do navegador (cookies): **não compartilhe** |

## 1. Pré-requisitos (confira uma vez)

```powershell
node -v                                              # Node 18 ou mais novo
gcloud auth print-access-token | Out-Null; $?        # True
gcloud config get-value project                      # projeto com as APIs de voz ativas
cd <pasta desta skill>\scripts; npm install          # só para gravar no navegador (playwright-core)
```

- **Narração:** usa as APIs **Cloud Text-to-Speech** e **Speech-to-Text** do Google Cloud. As duas precisam estar
  ativas, com faturamento, no projeto informado em `-Projeto`, em `$env:VIDEO_GCP_PROJETO` ou no
  `gcloud config get-value project` (nessa ordem).
- **Gravação no navegador:** Microsoft Edge (padrão) ou Google Chrome instalado. O `playwright-core` não baixa
  navegador: ele usa o que já está na máquina.
- **Gravação no celular (opcional):** BlueStacks 5 com o ADB ligado em Configurações → Avançado → Android Debug
  Bridge. Outro endereço ou outro adb: defina `$env:BS_DEVICE` e `$env:BS_ADB`.
- **Edição:** use o **Windows PowerShell 5.1** (`powershell.exe`), não o `pwsh`. O WinRT só carrega no 5.1.

## 2. Roteiro (`roteiro.json`)

Modelo em [exemplo/roteiro.json](exemplo/roteiro.json). Copie para `<trabalho>\roteiro.json`. Um arquivo descreve
todos os vídeos:

```json
{
  "estilo": "instrução de voz para o Gemini TTS (ver §6)",
  "rodape": "Nome do sistema  |  Vídeo de treinamento",
  "cores": { "fundo1": "#093D8C", "fundo2": "#041E4E", "destaque": "#F5A028" },
  "formato": { "largura": 1280, "altura": 720 },
  "conferir": [],
  "videos": [
    { "id": 1, "saida": "1 - Primeiro acesso.mp4",
      "capitulos": [
        { "titulo": "...", "texto": "...", "fala": "...",
          "trechos": [["video1.mp4", 0, 14.2], ["video1.mp4", 14.2, 53.1, "fixo"]] }
      ],
      "final": { "titulo": "...", "texto": "...", "fala": "..." } }
  ]
}
```

- **Capítulo** = uma cartela narrada (`titulo`, `texto` e `fala`), seguida dos trechos da gravação que ela
  apresenta. A narração começa na cartela e continua por cima dos trechos.
- **Trecho** = `[arquivo em norm\, início s, fim s]`. O nome é sempre `.mp4`, mesmo que a gravação tenha sido
  `.webm` (a normalização converte). Com `"fixo"`, o trecho entra inteiro, sem cortar esperas.
- **`formato`:** `1280x720` para tela de computador e `720x1280` para celular.
- **`cores`:** fundo da cartela (degradê de `fundo1` para `fundo2`) e a cor de destaque. Use as cores do sistema.
- **`conferir`:** palavras que o TTS costuma errar (nomes próprios, siglas). A fala que contém uma delas é gerada
  várias vezes, e o script fica com a versão que o reconhecimento de fala ouve melhor (§6).
- **Texto da fala:** tom de conversa ("a gente", "pra"), frases curtas, sem siglas soletradas, sem ler a tela
  palavra por palavra. Cada fala com cerca de 15 a 25 s. A fala precisa bater com o que aparece nos trechos.

Os tempos dos trechos só são conhecidos depois da gravação (§5). Escreva o roteiro com tempos aproximados e
ajuste depois.

## 3. Gravação

### Sistema web no computador (Playwright)

`scripts/gravar-web.js` abre o Edge sem janela, segue os passos de um JSON e grava a tela em 1280x720. Como a
gravação sem janela não mostra o mouse, o script **desenha o cursor**, move-o com suavidade e mostra **um círculo
no clique** (cor em `corClique`).

Modelo em [exemplo/gravacao-web.json](exemplo/gravacao-web.json). A lista completa de passos está no cabeçalho do
script. Os principais:

| Passo | Faz |
|---|---|
| `{"ir": "/caminho"}` | abre `base` + caminho |
| `{"clicar": ALVO}` / `{"apontar": ALVO}` | leva o cursor até o alvo e clica / só aponta |
| `{"digitar": ALVO, "texto": "...", "limpar": true}` | clica no campo e digita (`\n` = Enter) |
| `{"escrever": "..."}` / `{"tecla": "Enter"}` | digita onde está o foco / aperta teclas |
| `{"rolar": 600}` | rola com a roda do mouse (negativo sobe) |
| `{"anexar": "arquivo.pdf"}` | põe um arquivo no campo de anexo (caminho relativo ao JSON) |
| `{"esperarTexto": "..."}` / `{"esperar": 1500}` | espera o texto aparecer / espera em ms |
| `{"salvarSessao": true}` | guarda o login para os próximos vídeos |

- **ALVO:** um texto visível (`"Entrar"`) ou um objeto: `{"papel": "button", "nome": "Salvar"}`,
  `{"rotulo": "E-mail"}`, `{"placeholder": "Buscar"}`, `{"sel": "css"}`. Para escolher entre iguais, use
  `"indice"`, `"ultimo": true` ou `"dentro": "tr", "comTexto": "TESTE-0001"` (o botão daquela linha).
- **`pausa`** (ms) em qualquer passo muda a espera depois dele. As esperas viram cortes no plano, então não
  economize: 1,5 a 2,5 s depois de abrir uma tela ajuda quem assiste.
- **`marca`** em qualquer passo registra o segundo em que ele começa, em `gravacoes\marcas-<nome>.json`. Use para
  achar os trechos do roteiro.
- **Senhas e e-mails:** escreva `{{env:VIDEO_SENHA}}` no JSON e defina `$env:VIDEO_SENHA` antes de rodar. O
  script não mostra esses valores no console.

```powershell
cd <pasta desta skill>\scripts
$env:VIDEO_USUARIO = 'usuario.teste'; $env:VIDEO_SENHA = '...'   # do usuário de teste
node gravar-web.js $env:VIDEO_TRABALHO\gravacao-web.json 1 --ensaio   # sem gravar: print e lista de botões por passo
node gravar-web.js $env:VIDEO_TRABALHO\gravacao-web.json 1            # grava gravacoes\video1.webm
```

- **Ensaie sempre antes.** O `--ensaio` salva um print depois de cada passo em `ensaio\<nome>\` e lista os títulos,
  botões e campos da tela. Use esses textos nos alvos. Leia os prints com a ferramenta Read.
- **Login:** o vídeo 1 faz o login e guarda a sessão (`"salvarSessao": true`). Os outros usam
  `"usarSessao": true` e já começam logados. Se o login for por um provedor externo (SSO), grave o login só se
  ele fizer parte do tutorial.
- **Erro num passo:** o script para, salva `erro-<nome>.png` e guarda a gravação até ali. Corrija o passo e grave
  de novo.
- `--ver` abre a janela do navegador para acompanhar.

### App ou site no celular (BlueStacks + ADB)

`scripts/bs.js` controla o Android:
- **Ver e navegar:** `tela <nome>` tira print; `textos` lista o que está na tela, com a coordenada y de cada item;
  `toca "<rótulo>"` toca pelo texto, e `tocaxy x y` pela coordenada; `rola baixo`, `voltar`, `enter` e
  `abre-url <url>`.
- **Escrever:** `escreve "<texto>"` digita, só sem acento (ASCII); `cola` cola o texto copiado no Windows (para
  acento, rode `Set-Clipboard` antes); `digita` e `colaenvia` escrevem e já enviam no WhatsApp.

```powershell
cd <pasta desta skill>\scripts
node bs.js textos            # descubra rótulos e coordenadas antes de roteirizar
node executar-roteiro.js ..\exemplo\gravacao-android.json 1 --sem-gravar   # ensaio
node executar-roteiro.js ..\exemplo\gravacao-android.json 1                # grava gravacoes\video1.mp4
```

- Modelo de passos em [exemplo/gravacao-android.json](exemplo/gravacao-android.json).
- O `screenrecord` do Android grava **até 180 s**. Para cenas mais longas, ou para operar à mão, use
  `node gravador.js <nome>`: ele grava em partes de ~175 s até existir o arquivo `gravacoes\parar-<nome>`.
- Link aberto **dentro** do WhatsApp usa o navegador interno, e páginas com login externo podem abrir em branco.
  Use ⋮ → "Abrir no navegador".

## 4. Normalizar

A gravação do navegador sai em WebM, e a do Android tem quadros variáveis (tela parada não gera quadro). Cortar
esses arquivos direto dá erro de tempo. Renderize uma vez para MP4 com 30 quadros/s constantes:

```powershell
cd <pasta desta skill>\scripts
powershell -File normalizar.ps1 -Trabalho $env:VIDEO_TRABALHO -Largura 1280 -Altura 720   # computador
powershell -File normalizar.ps1 -Trabalho $env:VIDEO_TRABALHO                             # celular (720x1280)
```

Gravou de novo? Use `-Refazer`, ou apague o arquivo de `norm\` (e o de `analise\`) daquela gravação.

## 5. Analisar e planejar

```powershell
powershell -File analisar.ps1 -Trabalho $env:VIDEO_TRABALHO       # analise\a-<video>.json
node eventos.js $env:VIDEO_TRABALHO\analise\a-video1.json          # mudanças de tela: 14.2-15.0[12] ...
powershell -File folha.ps1 -Video $env:VIDEO_TRABALHO\norm\video1.mp4 -Passo 2   # folha de miniaturas
node plano.js $env:VIDEO_TRABALHO                                  # planos\plano-<id>.json
```

- **`marcas-<nome>.json`**, **`eventos.js`** e a **folha de miniaturas** (`norm\folha-<video>.png`, com o tempo
  em cada quadro) mostram onde cada parte começa. Use-os para acertar os `trechos` do roteiro. Leia a folha com a
  ferramenta Read para ver as imagens.
- **`plano.js`** corta as esperas longas dentro de cada trecho. Ele mantém 0,5 s antes e 2,2 s depois de cada
  mudança de tela, o que tira o tempo em que a página carrega ou nada acontece.

## 6. Narração (Gemini TTS)

```powershell
powershell -File gerar-vozes.ps1 -Trabalho $env:VIDEO_TRABALHO [-Projeto <gcp>] [-Voz Sulafat] [-Modelo gemini-2.5-pro-tts]
powershell -File ritmo.ps1 -Trabalho $env:VIDEO_TRABALHO          # fala x tela por capítulo
```

- **Padrão:** voz **`Sulafat`**, modelo **`gemini-2.5-pro-tts`**, `languageCode pt-BR`. Use **a mesma voz em
  todos os vídeos** de uma série. Vozes Chirp3-HD soam mais robóticas.
- **`estilo`** (o prompt da voz). Padrão, sotaque neutro:

  > Fale em português do Brasil, nunca em português de Portugal. Use sotaque neutro, sem marcas regionais: nada
  > de sotaque nordestino, carioca, paulista ou gaúcho. Soe como uma apresentadora de vídeo institucional
  > explicando o sistema a servidores públicos: voz calma, simpática e clara, ritmo tranquilo, com pausas
  > naturais, sem soar robótica.

  Para um sotaque regional, troque a segunda frase (ex.: "Use sotaque nordestino de Pernambuco, falando de forma
  natural e calorosa") e ponha os nomes de lugares em `conferir`.
- **Pronúncia:** para as falas com palavras de `conferir`, o script gera até 4 versões, mede a confiança com o
  Speech-to-Text e fica com a melhor (para quando passa de 0,95). Mesmo assim, ouça.
- **Cache:** o áudio fica em `vozes\`. Mudou a fala, só ela é refeita.
- **`ritmo.ps1`** mostra, por capítulo, a duração da fala e da tela. Fala muito maior que a tela deixa a cartela
  parada por muito tempo: encurte a fala ou aumente os trechos.

## 7. Montar

```powershell
powershell -File montar.ps1 -Trabalho $env:VIDEO_TRABALHO -Id 1 -Saida "$HOME\Videos\<projeto>\Final"
```

- Cada cartela vira um MP4 próprio. A duração é a maior entre 4 s e (áudio + 1,2 s − trechos do capítulo).
- A narração entra como trilha de áudio, 0,4 s depois do início da cartela.
- Saída em H.264, no `formato` do roteiro, 1,4 Mbps.
- Se faltar áudio em cache, o `montar.ps1` narra (mesma voz e estilo). Mesmo assim, rode o passo 6 antes, para a
  checagem de pronúncia.

## 8. Revisar

- Gere a folha de miniaturas do **vídeo final** (`folha.ps1 -Video <final.mp4> -Passo 3`) e confira:
  - se não ficou dado pessoal;
  - se nenhuma cartela cortou;
  - se a tela não congelou.
- **Peça para uma pessoa assistir e ouvir inteiro antes de divulgar.** A fala precisa bater com a tela, e só um
  ouvido humano pega pronúncia estranha. Se não bater, ajuste `trechos` ou `fala` e rode de novo os passos 5 a
  7. Só o que mudou é refeito.
- Depois de entregar, apague os dados fictícios criados no ambiente de teste, se quem pediu concordar.

## Armadilhas (aprendidas)

- **O vídeo muda o sistema.** Responder, salvar ou enviar algo no vídeo altera os dados de teste. Para gravar de
  novo, desfaça a mudança ou use outro registro fictício.
- **Recarregar a página** (passo `ir`) em sistema de página única (SPA) pode voltar à tela inicial ou ao login.
  Prefira navegar pelos menus, como a pessoa faria.
- **Texto que aparece em mais de um lugar** (menu e título, por exemplo): o alvo pega o primeiro visível. Use
  `papel` + `nome`, `dentro` ou `ultimo`.
- **Imagem misturada com vídeo numa composição sai congelada.** Por isso cada cartela é renderizada como MP4
  antes (`montar.ps1` já faz isso).
- **Coleções WinRT** (`Clips`, `BackgroundAudioTracks`) não aparecem no PowerShell 5.1. O `winrt.ps1` adiciona
  itens por reflexão (`AddClipe`, `AddAudio`).
- **Variáveis do PowerShell não diferenciam maiúsculas:** `$n` sobrescreve `$N`.
- **Tarefa em segundo plano** não resolve caminhos relativos como a de primeiro plano. Passe caminhos absolutos.
- **`input text` do ADB** não aceita acento nem alguns símbolos. Para acento, use `cola`.
- **Coordenadas mudam** com a resolução do BlueStacks (o padrão é 900x1600). Prefira `toca "<rótulo>"`.
- **Arquivos `.ps1` com acento** precisam de UTF-8 **com BOM** no PowerShell 5.1. Os desta skill são só ASCII,
  e os textos vêm do JSON.

## Arquivos

| Script | Faz |
|---|---|
| `scripts/gravar-web.js` | Grava sistema web no navegador (Playwright), com cursor e clique visíveis; `--ensaio` |
| `scripts/bs.js` | Controle do Android pelo ADB (print, textos, toque, texto, gravação avulsa) |
| `scripts/executar-roteiro.js` | Executa `gravacao-android.json` no BlueStacks e grava (até 180 s) |
| `scripts/gravador.js` | Grava o Android em partes até mandar parar (cenas longas ou manuais) |
| `scripts/winrt.ps1` | Ajudas do editor do Windows: clipe, áudio, render, miniaturas, cartela, folha |
| `scripts/normalizar.ps1` | `gravacoes\` (`.webm`/`.mp4`) → `norm\` (MP4, 30 quadros/s constantes) |
| `scripts/analisar.ps1` | `norm\` → `analise\a-*.json` (mudança de tela a cada 0,25 s) |
| `scripts/eventos.js` | Agrupa as mudanças em eventos (usado pelo plano) |
| `scripts/plano.js` | `roteiro.json` → `planos\plano-<id>.json` (corta esperas) |
| `scripts/gerar-vozes.ps1` | Narração Gemini TTS + checagem de pronúncia |
| `scripts/ritmo.ps1` | Fala x tela por capítulo, para ajustar o ritmo |
| `scripts/montar.ps1` | Monta e renderiza o vídeo final |
| `scripts/folha.ps1` | Folha de miniaturas com o tempo, para revisar |
| `scripts/quadros.js` | Lista os tempos dos quadros de um MP4 (diagnóstico de quadros variáveis) |
| `scripts/package.json` | Marca os scripts como CommonJS e declara o `playwright-core` |

## O que já foi testado

- **Web:** o motor do `gravar-web.js` gravou uma série de 3 vídeos reais (dez/2026). A versão genérica foi
  testada numa página local fictícia, em ensaio e gravação, com os principais tipos de passo, seguida de
  normalizar, analisar, eventos, folha e plano. Não testados: `--ver`, `"navegador": "chrome"` e `usarSessao`.
- **Narração e montagem:** `gerar-vozes.ps1` e `montar.ps1` fizeram 6 vídeos (celular e computador). Depois de
  tirar o projeto fixo do Google Cloud, só a sintaxe foi checada.
- **Celular:** `bs.js`, `gravador.js` e a montagem em retrato foram usados num vídeo real. `executar-roteiro.js`
  e os comandos `escreve`, `cola`, `enter` e `abre-url` não foram testados de ponta a ponta.
