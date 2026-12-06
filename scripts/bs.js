// Controle de um app Android no BlueStacks pelo ADB: prints, leitura da tela, toques, texto e gravação.
// Saída (prints e gravações avulsas): $VIDEO_TRABALHO\gravacoes, ou a pasta atual.
// Uso: node bs.js <comando> [args]
//   tela <nome>            print em <saída>/<nome>.png
//   textos                 lista o que está na tela: y, [c]=clicável, texto, {descrição}, <id>
//   toca "<rótulo>" [n]    toca no n-ésimo elemento (de baixo para cima, padrão 1) com esse texto/descrição
//   tocaxy <x> <y>         toca na coordenada
//   escreve "<texto>"      digita no campo em foco (só ASCII; com acento use "cola")
//   cola                   cola no campo em foco o que está copiado no Windows (Set-Clipboard antes)
//   enter | voltar         teclas
//   rola <cima|baixo>      rola a tela
//   abre-url <url>         abre a URL no navegador do Android
//   digita "<texto>"       WhatsApp: escreve na caixa de mensagem e envia (só ASCII)
//   colaenvia              WhatsApp: cola o que está copiado no Windows e envia
//   grava-inicia <nome>    começa a gravar (até 180 s) em /sdcard/<nome>.mp4
//   grava-para <nome>      para a gravação e baixa para <saída>/<nome>.mp4
//   espera <segundos>
const { execFileSync, spawn } = require('child_process');
const fs = require('fs'); const path = require('path');
const ADB = process.env.BS_ADB || 'C:\\Program Files\\BlueStacks_nxt\\HD-Adb.exe';
const DEV = ['-s', process.env.BS_DEVICE || '127.0.0.1:5555'];
const DIR = process.env.VIDEO_TRABALHO ? path.join(process.env.VIDEO_TRABALHO, 'gravacoes') : process.cwd();
fs.mkdirSync(DIR, { recursive: true });
const adb = (...a) => execFileSync(ADB, [...DEV, ...a], { encoding: 'utf8', maxBuffer: 64 << 20 });
const dorme = s => execFileSync(process.execPath, ['-e', `setTimeout(()=>{}, ${Math.round(s * 1000)})`]);

const decod = s => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#10;/g, '\n').replace(/&amp;/g, '&');
function arvore() {
  for (let i = 0; i < 4; i++) {
    try {
      adb('shell', 'uiautomator dump /sdcard/ui.xml');
      const xml = adb('shell', 'cat /sdcard/ui.xml');
      const nos = [];
      for (const m of xml.matchAll(/<node ([^>]*?)\/?>/g)) {
        const at = {}; for (const a of m[1].matchAll(/([\w-]+)="([^"]*)"/g)) at[a[1]] = decod(a[2]);
        const b = (at.bounds || '').match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/); if (!b) continue;
        const [x1, y1, x2, y2] = b.slice(1).map(Number);
        nos.push({ texto: at.text || '', desc: at['content-desc'] || '', id: at['resource-id'] || '', classe: at.class || '', clicavel: at.clickable === 'true', x: (x1 + x2) >> 1, y: (y1 + y2) >> 1, y1, y2 });
      }
      return nos;
    } catch (e) { dorme(1); }
  }
  throw new Error('uiautomator dump falhou');
}
const normal = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
function acha(rotulo, n = 1) {
  const r = normal(rotulo);
  const nos = arvore();
  const exatos = nos.filter(x => normal(x.texto) === r || normal(x.desc) === r).sort((a, b) => b.y - a.y);
  const alvo = exatos[n - 1] || nos.filter(x => normal(x.texto).includes(r) || normal(x.desc).includes(r)).sort((a, b) => b.y - a.y)[n - 1];
  if (!alvo) throw new Error(`não achei "${rotulo}" na tela`);
  return alvo;
}
const toca = (x, y) => adb('shell', `input tap ${x} ${y}`);
const escapa = t => t.split('').map(c => c === ' ' ? '%s' : (/[\\'"`$&|;<>()*?~#!{}\[\]]/.test(c) ? '\\' + c : c)).join('');
const escreve = t => { if (/[^\x20-\x7e]/.test(t)) throw new Error('input text só aceita ASCII: use "cola" para acento'); adb('shell', `input text ${escapa(t)}`); };
const cola = () => adb('shell', 'input keyevent 279');
// Copia um texto (com acento) para a área de transferência do Windows; o BlueStacks a compartilha com o Android.
const copia = t => execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Set-Clipboard -Value $env:TEXTO_COPIA'], { env: { ...process.env, TEXTO_COPIA: t } });
const caixaWhats = () => arvore().find(x => /:id\/entry$/.test(x.id));
const enviaWhats = () => { const env = arvore().find(x => /:id\/send$/.test(x.id)); if (!env) throw new Error('botão enviar não achado'); toca(env.x, env.y); };

module.exports = { adb, arvore, acha, toca, escapa, escreve, cola, copia, caixaWhats, enviaWhats, dorme, DIR, ADB, DEV };
if (require.main === module) cli();
function cli() {
const [cmd, ...a] = process.argv.slice(2);
const acoes = {
  tela() { adb('shell', 'screencap -p /sdcard/tela.png'); adb('pull', '/sdcard/tela.png', path.join(DIR, (a[0] || 'tela') + '.png')); console.log('ok', path.join(DIR, (a[0] || 'tela') + '.png')); },
  textos() { for (const x of arvore()) if (x.texto || x.desc) console.log(`${x.y}\t${x.clicavel ? '[c] ' : ''}${(x.texto || '').replace(/\n/g, ' ⏎ ').slice(0, 160)}${x.desc ? ' {' + x.desc.slice(0, 60) + '}' : ''}${x.id ? ' <' + x.id.replace(/^[\w.]+:id\//, '') + '>' : ''}`); },
  toca() { const x = acha(a[0], Number(a[1] || 1)); toca(x.x, x.y); console.log('tocou', JSON.stringify(x.texto || x.desc), 'em', x.x, x.y); },
  tocaxy() { toca(a[0], a[1]); console.log('tocou', a[0], a[1]); },
  escreve() { escreve(a.join(' ')); console.log('escreveu'); },
  cola() { cola(); console.log('colou'); },
  enter() { adb('shell', 'input keyevent 66'); console.log('enter'); },
  voltar() { adb('shell', 'input keyevent 4'); console.log('voltar'); },
  rola() { if (a[0] === 'cima') adb('shell', 'input swipe 450 500 450 1300 300'); else adb('shell', 'input swipe 450 1300 450 500 300'); console.log('rolou', a[0] || 'baixo'); },
  'abre-url'() { adb('shell', `am start -a android.intent.action.VIEW -d '${a[0]}'`); console.log('abriu', a[0]); },
  digita() {
    const c = caixaWhats(); if (c) toca(c.x, c.y);
    escreve(a.join(' ')); dorme(0.4); enviaWhats(); console.log('enviado');
  },
  colaenvia() { const c = caixaWhats(); if (c) toca(c.x, c.y); cola(); dorme(0.6); enviaWhats(); console.log('enviado'); },
  'grava-inicia'() {
    const p = spawn(ADB, [...DEV, 'shell', `screenrecord --time-limit 180 /sdcard/${a[0]}.mp4`], { detached: true, stdio: 'ignore' });
    p.unref(); console.log('gravando', a[0]);
  },
  'grava-para'() {
    try { adb('shell', 'pkill -INT screenrecord'); } catch (e) {}
    dorme(2); adb('pull', `/sdcard/${a[0]}.mp4`, path.join(DIR, a[0] + '.mp4')); console.log('salvo', path.join(DIR, a[0] + '.mp4'));
  },
  espera() { dorme(Number(a[0] || 1)); console.log('esperou', a[0]); }
};
if (!acoes[cmd]) { console.log('comandos:', Object.keys(acoes).join(', ')); process.exit(1); }
acoes[cmd]();
}
