// Agrupa as mudanças de tela de analise\a-<video>.json em eventos (início, fim, maior % de pixels mudados).
// Uso: node eventos.js <a-video.json> [...]   Ex.: 14.2-15.0[12] = a tela mudou de 14,2 s a 15,0 s, no máximo 12%.
const fs = require('fs');
function eventos(arq, lim = 0.0025) {
  const j = JSON.parse(fs.readFileSync(arq, 'utf8').replace(/^﻿/, ''));
  const ev = []; let cur = null;
  for (const x of j.amostras) {
    if (x.d >= lim) {
      if (cur && x.t - cur.fim <= 1.0) { cur.fim = x.t; cur.max = Math.max(cur.max, x.d); }
      else { cur = { ini: x.t, fim: x.t, max: x.d }; ev.push(cur); }
    }
  }
  return { ev, duracao: j.duracao };
}
module.exports = { eventos };
if (require.main === module) for (const a of process.argv.slice(2)) {
  const { ev, duracao } = eventos(a);
  console.log(a, `(${duracao.toFixed(1)} s):`, ev.map(e => `${e.ini.toFixed(1)}${e.fim > e.ini ? '-' + e.fim.toFixed(1) : ''}[${(e.max * 100).toFixed(0)}]`).join(' '));
}
