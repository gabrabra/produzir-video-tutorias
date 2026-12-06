// Gera planos\plano-<id>.json a partir do roteiro.json: uma cartela narrada por capítulo, seguida dos trechos de
// tela, cortando as esperas longas (mantém 0,5 s antes e 2,2 s depois de cada mudança de tela).
// Trecho com modo "fixo" entra inteiro e mudo (ex.: pedaço de um vídeo já editado).
// Uso: node plano.js <trabalho> [roteiro.json = <trabalho>\roteiro.json]
const fs = require('fs'); const path = require('path');
const { eventos } = require('./eventos');
const H1 = 2.2, H2 = 0.5, LIM = 0.0025;
const TRAB = process.argv[2]; if (!TRAB) { console.log('uso: node plano.js <trabalho> [roteiro.json]'); process.exit(1); }
const ROT = process.argv[3] || path.join(TRAB, 'roteiro.json');
const rot = JSON.parse(fs.readFileSync(ROT, 'utf8').replace(/^﻿/, ''));
const PL = path.join(TRAB, 'planos'); fs.mkdirSync(PL, { recursive: true });
const cache = {};
const ev = f => {
  const a = path.join(TRAB, 'analise', 'a-' + f.replace(/\.mp4$/i, '') + '.json');
  if (!fs.existsSync(a)) throw new Error(`falta ${a}: rode normalizar.ps1 e analisar.ps1`);
  return cache[f] || (cache[f] = eventos(a, LIM));
};

function manter(lista, ini, fim) {
  const dentro = lista.filter(e => e.fim >= ini && e.ini <= fim).map(e => ({ a: Math.max(ini, e.ini - 0.25), b: Math.min(fim, e.fim + 0.25) }));
  const segs = []; let segIni = ini, ativoFim = ini;
  for (const e of dentro) {
    if (e.a - ativoFim > H1 + H2) { segs.push([segIni, ativoFim + H1]); segIni = e.a - H2; }
    ativoFim = Math.max(ativoFim, e.b);
  }
  segs.push([segIni, Math.min(fim, ativoFim + H1)]);
  return segs.filter(s => s[1] - s[0] > 0.1).map(s => [Number(s[0].toFixed(2)), Number(s[1].toFixed(2))]);
}

for (const v of rot.videos) {
  const itens = []; let tela = 0, bruto = 0;
  const cartela = (chave, c) => itens.push({ tipo: 'cartela', chave, titulo: c.titulo, texto: c.texto, fala: c.fala });
  v.capitulos.forEach((c, i) => {
    cartela(`v${v.id}c${i + 1}`, c);
    for (const [f, a, b, modo] of c.trechos || []) {
      bruto += b - a;
      if (modo === 'fixo') { itens.push({ tipo: 'clipe', arquivo: f, ini: a, fim: b, mudo: true }); tela += b - a; continue; }
      const e = ev(f); const fimReal = Math.min(b, e.duracao);
      for (const [x, y] of manter(e.ev, a, fimReal)) { itens.push({ tipo: 'clipe', arquivo: f, ini: x, fim: y }); tela += y - x; }
    }
  });
  if (v.final) cartela(`v${v.id}fim`, v.final);
  const plano = { id: v.id, saida: v.saida, estilo: rot.estilo, rodape: rot.rodape || '', cores: rot.cores || {}, formato: rot.formato || { largura: 720, altura: 1280 }, conferir: rot.conferir || [], itens };
  fs.writeFileSync(path.join(PL, `plano-${v.id}.json`), JSON.stringify(plano, null, 1));
  console.log(`vídeo ${v.id}: ${tela.toFixed(0)} s de tela (de ${bruto.toFixed(0)} s gravados), ${itens.filter(x => x.tipo === 'clipe').length} trechos, ${itens.filter(x => x.tipo === 'cartela').length} cartelas`);
}
