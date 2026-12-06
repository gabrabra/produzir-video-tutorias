// Grava a tela do BlueStacks em partes de ~175 s até existir o arquivo <saída>/parar-<nome>; depois baixa as partes.
// Uso: node gravador.js <nome>     (para parar: New-Item "$env:VIDEO_TRABALHO\gravacoes\parar-<nome>")
// Saída: <nome>-1.mp4, <nome>-2.mp4... em $VIDEO_TRABALHO\gravacoes (ou na pasta atual).
const { spawn } = require('child_process'); const path = require('path'); const fs = require('fs');
const { adb, dorme, DIR, ADB, DEV } = require('./bs');
const nome = process.argv[2]; if (!nome) { console.log('uso: node gravador.js <nome>'); process.exit(1); }
const parar = path.join(DIR, 'parar-' + nome);
try { fs.unlinkSync(parar); } catch (e) {}
const log = m => console.log(new Date().toTimeString().slice(0, 8), m);
let parte = 0; const partes = [];
log(`gravando; para parar crie ${parar}`);
while (!fs.existsSync(parar)) {
  parte++; const arq = `/sdcard/${nome}-${parte}.mp4`; partes.push(arq);
  const p = spawn(ADB, [...DEV, 'shell', `screenrecord --time-limit 175 ${arq}`], { stdio: 'ignore' });
  log('parte ' + parte); const fim = Date.now() + 174000;
  while (Date.now() < fim && !fs.existsSync(parar)) dorme(1);
  if (fs.existsSync(parar)) { try { adb('shell', 'pkill -INT screenrecord'); } catch (e) {} }
  dorme(2.5); p.kill();
}
for (const arq of partes) { const dst = path.join(DIR, path.basename(arq)); adb('pull', arq, dst); log('salvo ' + dst); }
fs.unlinkSync(parar); log('fim');
