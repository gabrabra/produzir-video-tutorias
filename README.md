# produzir-video-tutorial

Skill do [Claude Code](https://claude.com/claude-code) que produz **vídeos tutoriais narrados de sistemas**:
roteiro, gravação automática da tela, corte das esperas, narração com voz em português do Brasil, cartelas de
texto e montagem. Tudo no Windows, **sem ffmpeg** (a edição usa o editor de vídeo do próprio Windows).

Você pede ao Claude, por exemplo, *"faça um vídeo tutorial de como o atendente responde um pedido no sistema X"*,
e ele combina o público e as partes, escreve o roteiro, grava o sistema, gera a voz e entrega o MP4 para você
revisar.

## Como funciona

```
roteiro.json ──► gravação da tela ──► normalizar ──► analisar ──► plano ──► narração ──► montar ──► vídeo.mp4
                 (navegador ou celular)  (MP4 30 fps)  (onde a tela muda)  (corta esperas)  (Gemini TTS)
```

- **Sistema web:** `gravar-web.js` (Playwright) abre o Edge ou o Chrome, segue os passos de um JSON (clicar,
  digitar, rolar, anexar…) e grava em 1280x720, com cursor e clique visíveis.
- **App ou site no celular:** `bs.js` e `executar-roteiro.js` controlam o BlueStacks pelo ADB e gravam em
  720x1280.
- **Narração:** Gemini TTS (voz `Sulafat`, modelo `gemini-2.5-pro-tts`), com sotaque neutro por padrão. Palavras
  difíceis são conferidas pelo Speech-to-Text, e o script fica com a melhor versão.
- **Montagem:** cada capítulo começa com uma cartela narrada, seguida dos trechos da gravação. Saída em MP4 H.264.

Detalhes do processo, dos passos e das armadilhas em [SKILL.md](SKILL.md).

## Requisitos

- **Windows 10 ou 11** com o **Windows PowerShell 5.1** (`powershell.exe`, que já vem no Windows).
- **Node.js 18** ou mais novo.
- **Microsoft Edge** ou **Google Chrome**, para gravar sistemas web.
- **Google Cloud CLI** (`gcloud`) com login feito e um projeto com as APIs **Cloud Text-to-Speech** e
  **Speech-to-Text** ativas e faturamento ligado. As duas são cobradas por uso (veja a tabela de preços do
  Google Cloud). O áudio fica em cache e só é refeito quando a fala muda.
- **BlueStacks 5** com ADB ligado, só para gravar no celular.

## Instalação

Clone na pasta de skills do Claude Code, para usar em todos os projetos:

```powershell
git clone https://github.com/gabrabra/produzir-video-tutorias.git "$HOME\.claude\skills\produzir-video-tutorial"
cd "$HOME\.claude\skills\produzir-video-tutorial\scripts"
npm install
```

Ou, para um projeto só, em `<projeto>\.claude\skills\produzir-video-tutorial`.

Defina o projeto do Google Cloud da narração, se não for o padrão do `gcloud`:

```powershell
[Environment]::SetEnvironmentVariable('VIDEO_GCP_PROJETO', '<id do projeto>', 'User')
```

## Uso

**Com o Claude Code:** peça o vídeo em linguagem natural. A skill é ativada quando o pedido fala em vídeo
tutorial, vídeo de treinamento ou demonstração gravada. Tenha à mão:

- o endereço do **ambiente de teste** do sistema;
- um **usuário de teste** (a senha vai em variável de ambiente, nunca no arquivo);
- os **dados fictícios** que o vídeo vai mostrar, ou permissão para o Claude criá-los no ambiente de teste.

**Sem o Claude:** siga os passos do [SKILL.md](SKILL.md). Em resumo:

```powershell
$env:VIDEO_TRABALHO = "$HOME\Videos\meu-tutorial\trabalho"
cd "$HOME\.claude\skills\produzir-video-tutorial\scripts"
# 1. copie exemplo\roteiro.json e exemplo\gravacao-web.json para a pasta de trabalho e ajuste
$env:VIDEO_USUARIO = 'usuario.teste'; $env:VIDEO_SENHA = '...'
node gravar-web.js $env:VIDEO_TRABALHO\gravacao-web.json 1 --ensaio      # confere os passos
node gravar-web.js $env:VIDEO_TRABALHO\gravacao-web.json 1               # grava
powershell -File normalizar.ps1 -Trabalho $env:VIDEO_TRABALHO -Largura 1280 -Altura 720
powershell -File analisar.ps1 -Trabalho $env:VIDEO_TRABALHO
powershell -File folha.ps1 -Video $env:VIDEO_TRABALHO\norm\video1.mp4    # ajuste os tempos do roteiro
node plano.js $env:VIDEO_TRABALHO
powershell -File gerar-vozes.ps1 -Trabalho $env:VIDEO_TRABALHO
powershell -File montar.ps1 -Trabalho $env:VIDEO_TRABALHO -Id 1 -Saida "$HOME\Videos\meu-tutorial"
```

## Privacidade

- Grave só em **ambiente de teste**, com **usuário de teste** e **dados fictícios**. Nada de CPF, telefone,
  e-mail, nome ou registro real na tela.
- Senhas entram por variável de ambiente (`{{env:NOME}}` no JSON). O login salvo (`sessao.json`) fica na pasta de
  trabalho, fora do repositório.
- A pasta de trabalho (vídeos, áudios, prints) não deve ir para o git. O [.gitignore](.gitignore) já bloqueia os
  formatos de mídia e os arquivos de sessão.
- As falas do roteiro são enviadas à API de voz do Google Cloud. Não ponha dados pessoais nas falas.
- **Revise o vídeo final inteiro, com áudio, antes de divulgar.**

## Estrutura

```
SKILL.md                    instruções que o Claude segue (processo completo)
exemplo/roteiro.json        modelo de roteiro (capítulos, falas, trechos)
exemplo/gravacao-web.json   modelo de passos para gravar um sistema web
exemplo/gravacao-android.json  modelo de passos para o BlueStacks
scripts/                    gravação, normalização, análise, plano, narração e montagem
```
