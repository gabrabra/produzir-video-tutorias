// Executa um roteiro de gravação (JSON) no BlueStacks e grava a tela em $VIDEO_TRABALHO\gravacoes\video<id>.mp4.
// Uso: node executar-roteiro.js <gravacao.json> <id> [--sem-gravar]
// gravacao.json: { "videos": { "<id>": [ passo, ... ] } }. Passos (um campo por passo, mais "espera" opcional depois):
//   {"toca": "rótulo", "n": 1}   {"tocaxy": [x, y]}   {"escreve": "ascii"}   {"cola": "texto com acento"}
//   {"enter": true}   {"voltar": true}   {"rola": "baixo"|"cima"}   {"abre": "https://..."}
//   {"digita": "ascii"} / {"digitaCola": "com acento"}   (WhatsApp: escreve e envia)
//   {"espera": 2.5}   (pode vir junto de qualquer passo: espera depois dele)
// O screenrecord grava no máximo 180 s. Roteiro mais longo: grave com gravador.js e rode este com --sem-gravar.
const { spawn } = require('child_process'); const path = require('path'); const fs = require('fs');
const bs = require('./bs');
const { adb, acha, toca, escreve, cola, copia, caixaWhats, enviaWhats, dorme, DIR, ADB, DEV } = bs;

const [arq, id] = process.argv.slice(2); const grava = !process.argv.includes('--sem-gravar');
const rot = JSON.parse(fs.readFileSync(arq, 'utf8').replace(/^﻿/, ''));
const passos = rot.videos && rot.videos[id];
if (!passos) { console.log('vídeos no arquivo:', Object.keys(rot.videos || {}).join(', ')); process.exit(1); }
const t0 = Date.now(); const log = m => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s  ${m}`);

function executa(p) {
  if (p.toca) { const x = acha(p.toca, p.n || 1); toca(x.x, x.y); log('tocou: ' + p.toca); }
  else if (p.tocaxy) { toca(...p.tocaxy); log('tocou em ' + p.tocaxy.join(',') + (p.nota ? ' (' + p.nota + ')' : '')); }
  else if (p.escreve) { escreve(p.escreve); log('escreveu: ' + p.escreve); }
  else if (p.cola) { copia(p.cola); dorme(0.3); cola(); log('colou: ' + p.cola); }
  else if (p.enter) { adb('shell', 'input keyevent 66'); log('enter'); }
  else if (p.voltar) { adb('shell', 'input keyevent 4'); log('voltar'); }
  else if (p.rola) { if (p.rola === 'cima') adb('shell', 'input swipe 450 500 450 1300 300'); else adb('shell', 'input swipe 450 1300 450 500 300'); log('rolou ' + p.rola); }
  else if (p.abre) { adb('shell', `am start -a android.intent.action.VIEW -d '${p.abre}'`); log('abriu ' + p.abre); }
  else if (p.digita) { const c = caixaWhats(); if (c) toca(c.x, c.y); escreve(p.digita); dorme(0.5); enviaWhats(); log('enviou: ' + p.digita); }
  else if (p.digitaCola) { copia(p.digitaCola); const c = caixaWhats(); if (c) toca(c.x, c.y); cola(); dorme(0.6); enviaWhats(); log('enviou: ' + p.digitaCola); }
  if (p.espera) dorme(p.espera);
}

const nome = `video${id}`;
if (!grava) { for (const p of passos) executa(p); log('fim (sem gravar)'); process.exit(0); }
try { adb('shell', `rm -f /sdcard/${nome}.mp4`); } catch (e) {}
const rec = spawn(ADB, [...DEV, 'shell', `screenrecord --time-limit 180 /sdcard/${nome}.mp4`], { stdio: 'ignore' });
dorme(2.5); log('gravando');
try { for (const p of passos) executa(p); } catch (e) { log('ERRO: ' + e.message); }
dorme(2);
if ((Date.now() - t0) / 1000 > 178) log('AVISO: passou de 180 s; o fim ficou fora da gravação. Use gravador.js.');
try { adb('shell', 'pkill -INT screenrecord'); } catch (e) {}
dorme(3); rec.kill();
const destino = path.join(DIR, nome + '.mp4');
adb('pull', `/sdcard/${nome}.mp4`, destino); log('salvo: ' + destino);
