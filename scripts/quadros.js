// Lê os tempos dos quadros de um MP4 (tabela stts) e lista os "surtos" de atividade e as esperas.
// Serve para ver se a gravação tem quadros variáveis (esperas sem quadro) antes de normalizar.
// Uso: node quadros.js <arquivo.mp4> [esperaMin=1.0]
const fs = require('fs');
function caixas(buf, ini, fim) {
  const out = []; let p = ini;
  while (p + 8 <= fim) {
    let tam = buf.readUInt32BE(p); const tipo = buf.toString('latin1', p + 4, p + 8); let cab = 8;
    if (tam === 1) { tam = Number(buf.readBigUInt64BE(p + 8)); cab = 16; } else if (tam === 0) tam = fim - p;
    out.push({ tipo, ini: p + cab, fim: p + tam }); p += tam;
  }
  return out;
}
const acha = (buf, cx, tipo) => caixas(buf, cx.ini, cx.fim).find(c => c.tipo === tipo);
function tempos(arq) {
  const buf = fs.readFileSync(arq);
  const moov = caixas(buf, 0, buf.length).find(c => c.tipo === 'moov');
  for (const trak of caixas(buf, moov.ini, moov.fim).filter(c => c.tipo === 'trak')) {
    const mdia = acha(buf, trak, 'mdia'); const hdlr = acha(buf, mdia, 'hdlr');
    if (buf.toString('latin1', hdlr.ini + 8, hdlr.ini + 12) !== 'vide') continue;
    const mdhd = acha(buf, mdia, 'mdhd'); const v = buf[mdhd.ini];
    const escala = v ? buf.readUInt32BE(mdhd.ini + 20) : buf.readUInt32BE(mdhd.ini + 12);
    const stbl = acha(buf, acha(buf, mdia, 'minf'), 'stbl'); const stts = acha(buf, stbl, 'stts');
    const n = buf.readUInt32BE(stts.ini + 4); const t = []; let acc = 0;
    for (let i = 0; i < n; i++) {
      const cnt = buf.readUInt32BE(stts.ini + 8 + i * 8), delta = buf.readUInt32BE(stts.ini + 12 + i * 8);
      for (let k = 0; k < cnt; k++) { t.push(acc / escala); acc += delta; }
    }
    return { quadros: t, duracao: acc / escala };
  }
}
module.exports = { tempos };
if (require.main === module) {
  const arq = process.argv[2]; const lim = Number(process.argv[3] || 1.0);
  const { quadros, duracao } = tempos(arq);
  console.log(`${arq.split(/[\\/]/).pop()}: ${quadros.length} quadros, ${duracao.toFixed(1)} s (${(quadros.length / duracao).toFixed(1)} q/s em média)`);
  let ini = quadros[0], ant = quadros[0]; const linhas = [];
  for (let i = 1; i <= quadros.length; i++) {
    const q = i < quadros.length ? quadros[i] : Infinity;
    if (q - ant >= lim) { linhas.push(`  ${ini.toFixed(1)}–${ant.toFixed(1)}  (espera ${(q === Infinity ? duracao - ant : q - ant).toFixed(1)} s)`); ini = q; }
    ant = q;
  }
  console.log(linhas.join('\n'));
}
