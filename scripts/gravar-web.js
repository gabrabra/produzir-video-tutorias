// Grava um sistema web no computador (Playwright + Edge ou Chrome), seguindo os passos de um JSON.
// A janela grava sem aparecer (headless), por isso o script desenha o cursor e um círculo a cada clique.
//
// Uso:
//   node gravar-web.js <gravacao-web.json> <id> [--ensaio] [--ver] [--trabalho <pasta>]
//
//   --ensaio   não grava: salva um print depois de cada passo em <trabalho>\ensaio\<nome>\ e lista títulos,
//              botões e campos da tela (para descobrir os textos que os passos usam)
//   --ver      abre a janela do navegador (para acompanhar; a gravação continua)
//   --trabalho pasta de trabalho (padrão: $env:VIDEO_TRABALHO)
//
// Saída: <trabalho>\gravacoes\<nome>.webm e marcas-<nome>.json (segundo em que começa cada passo com "marca").
// Depois passe por normalizar.ps1 -Largura 1280 -Altura 720 (WebM -> MP4 H.264, 30 quadros/s).
//
// Arquivo de gravação:
//   { "base": "https://sistema.exemplo.gov.br", "navegador": "msedge", "largura": 1280, "altura": 720,
//     "idioma": "pt-BR", "corClique": "#F5A028", "sessao": "sessao.json",
//     "videos": [ { "id": 1, "nome": "video1", "usarSessao": false, "salvarSessao": true, "passos": [ ... ] } ] }
//
// Passos (uma ação por passo; "pausa" em ms muda a espera depois dele; "marca" registra o início do passo):
//   {"ir": "/caminho"}                      abre base + caminho (ou URL completa)
//   {"clicar": ALVO}                        leva o cursor até o alvo e clica
//   {"apontar": ALVO}                       leva o cursor até o alvo e para (destaque sem clicar)
//   {"digitar": ALVO, "texto": "...", "limpar": true, "atraso": 30}   clica no campo e digita ("\n" = Enter)
//   {"escrever": "..."}                     digita onde o cursor de texto está
//   {"tecla": "Enter"} ou {"tecla": ["Control+A", "Backspace"]}
//   {"rolar": 600, "em": [640, 420] | ALVO} rola com a roda do mouse (negativo sobe)
//   {"anexar": "arquivo.pdf", "campo": ALVO} põe o arquivo no input de arquivo (padrão: o primeiro input[type=file])
//   {"selecionar": ALVO, "opcao": "Texto da opção" | 2}
//   {"esperar": 1500}                       espera em ms
//   {"esperarTexto": "Salvo com sucesso"}   espera o texto aparecer
//   {"marca": "nome"}                       só registra o tempo
//   {"captura": "nome"}                     salva um print em <trabalho>\capturas\
//   {"salvarSessao": true}                  guarda o login (cookies) no arquivo "sessao" da pasta de trabalho
//   {"js": "document.querySelector('x').remove()"}   executa JavaScript na página
//
// ALVO: "Texto visível" ou { "texto" | "sel" (CSS) | "papel" + "nome" | "rotulo" | "placeholder",
//        "dentro": "CSS do contêiner", "comTexto": "filtra o contêiner", "exato": true, "indice": 0, "ultimo": true }
// Senhas e e-mails nunca no JSON: use {{env:NOME}} em qualquer texto e defina $env:NOME antes de rodar.
// Chaves que começam com "_" (ex.: "_nota") são ignoradas.
const fs = require('fs');
const path = require('path');

let chromium;
try { ({ chromium } = require('playwright-core')); } catch {
  console.error('Falta o playwright-core. Rode "npm install" na pasta scripts.'); process.exit(1);
}

const args = process.argv.slice(2);
const opc = (nome) => { const i = args.indexOf(nome); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const flag = (nome) => { const i = args.indexOf(nome); if (i >= 0) args.splice(i, 1); return i >= 0; };
const TRAB = opc('--trabalho') || process.env.VIDEO_TRABALHO;
const ENSAIO = flag('--ensaio');
const VER = flag('--ver');
const [arq, id] = args;
if (!arq || !id || !TRAB) {
  console.log('Uso: node gravar-web.js <gravacao-web.json> <id> [--ensaio] [--ver] [--trabalho <pasta>]');
  console.log('Defina $env:VIDEO_TRABALHO ou passe --trabalho.'); process.exit(1);
}
const DIR_JSON = path.dirname(path.resolve(arq));
const cfg = JSON.parse(fs.readFileSync(arq, 'utf8').replace(/^﻿/, ''));
const video = (cfg.videos || []).find(v => String(v.id) === String(id) || v.nome === id);
if (!video) { console.log('vídeos no arquivo:', (cfg.videos || []).map(v => `${v.id} (${v.nome || ''})`).join(', ')); process.exit(1); }

const NOME = video.nome || `video${video.id}`;
const L = cfg.largura || 1280, A = cfg.altura || 720;
const COR = cfg.corClique || '#F5A028';
const SESSAO = path.join(TRAB, cfg.sessao || 'sessao.json');
const GRAV = path.join(TRAB, 'gravacoes');
const DIR_ENSAIO = path.join(TRAB, 'ensaio', NOME);
fs.mkdirSync(ENSAIO ? DIR_ENSAIO : GRAV, { recursive: true });

// {{env:NOME}} -> valor da variável de ambiente (sem mostrar no console)
const segredos = new Set();
const valor = (s) => typeof s !== 'string' ? s : s.replace(/\{\{env:([A-Za-z0-9_]+)\}\}/g, (_, n) => {
  if (process.env[n] === undefined) throw new Error(`variável de ambiente ${n} não definida`);
  segredos.add(process.env[n]); return process.env[n];
});
const ocultar = (s) => { let r = String(s); for (const x of segredos) if (x) r = r.split(x).join('***'); return r; };

// Cursor desenhado na página e círculo no clique (a gravação headless não mostra o mouse)
const CURSOR = `(() => { if (window.__cursorOk) return; window.__cursorOk = true;
  const make = () => {
    const c = document.createElement('div');
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l6.5 18 2.6-7.4L20.5 10z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, { position: 'fixed', left: (window.__cx || ${L / 2}) + 'px', top: (window.__cy || ${A / 2}) + 'px', zIndex: 2147483647, pointerEvents: 'none', transform: 'translate(-4px,-2px)' });
    document.documentElement.appendChild(c);
    document.addEventListener('mousemove', e => { window.__cx = e.clientX; window.__cy = e.clientY; c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    document.addEventListener('mousedown', e => {
      const r = document.createElement('div');
      Object.assign(r.style, { position: 'fixed', left: (e.clientX - 16) + 'px', top: (e.clientY - 16) + 'px', width: '32px', height: '32px', borderRadius: '50%', border: '3px solid ${COR}', zIndex: 2147483646, pointerEvents: 'none', transition: 'transform .4s ease-out, opacity .4s ease-out' });
      document.documentElement.appendChild(r);
      requestAnimationFrame(() => { r.style.transform = 'scale(1.9)'; r.style.opacity = '0'; });
      setTimeout(() => r.remove(), 450);
    }, true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', make); else make();
})();`;

// Títulos, botões e campos visíveis (modo ensaio)
const resumo = (page) => page.evaluate(() => {
  const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const txt = el => (el.innerText || el.value || el.getAttribute('aria-label') || el.getAttribute('title') || el.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const lista = (sel) => [...document.querySelectorAll(sel)].filter(vis).map(txt).filter(Boolean);
  return {
    titulos: lista('h1,h2,h3').slice(0, 15),
    botoes: [...new Set(lista('button,[role=button],a'))].slice(0, 60),
    campos: [...document.querySelectorAll('input,textarea,select')].filter(vis)
      .map(e => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}[${e.name || e.type || ''}] ${e.placeholder || e.getAttribute('aria-label') || ''}`.trim()).slice(0, 25),
  };
});

(async () => {
  const canal = cfg.navegador || 'msedge';
  const browser = await chromium.launch({
    headless: !VER,
    ...(cfg.executavel ? { executablePath: cfg.executavel } : canal === 'chromium' ? {} : { channel: canal }),
  });
  const usar = video.usarSessao && fs.existsSync(SESSAO);
  if (video.usarSessao && !usar) console.log(`aviso: sessão ${SESSAO} não existe; o vídeo começa sem login`);
  const ctx = await browser.newContext({
    viewport: { width: L, height: A }, deviceScaleFactor: 1, locale: cfg.idioma || 'pt-BR',
    ...(ENSAIO ? {} : { recordVideo: { dir: GRAV, size: { width: L, height: A } } }),
    ...(usar ? { storageState: SESSAO } : {}),
  });
  await ctx.addInitScript(CURSOR);
  const page = await ctx.newPage();
  page.setDefaultTimeout(cfg.tempoLimite || 15000);
  const t0 = Date.now();
  const seg = () => Number(((Date.now() - t0) / 1000).toFixed(2));
  const marcas = [];
  const espera = (ms) => page.waitForTimeout(ms);

  // Movimento suave do cursor (aceleração e freio)
  let cx = L / 2, cy = A / 2;
  const moverPara = async (x, y) => {
    const d = Math.hypot(x - cx, y - cy); const n = Math.max(10, Math.round(d / 18));
    for (let i = 1; i <= n; i++) {
      const k = i / n; const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      await page.mouse.move(cx + (x - cx) * e, cy + (y - cy) * e); await espera(10);
    }
    cx = x; cy = y;
  };

  const localizar = (alvo) => {
    if (typeof alvo === 'string') return page.getByText(valor(alvo)).filter({ visible: true }).first();
    const a = alvo || {};
    let raiz = page;
    if (a.dentro) raiz = page.locator(a.dentro, a.comTexto ? { hasText: valor(a.comTexto) } : {}).filter({ visible: true }).first();
    let l;
    if (a.sel) l = raiz.locator(a.sel);
    else if (a.papel) l = raiz.getByRole(a.papel, a.nome ? { name: valor(a.nome), exact: !!a.exato } : {});
    else if (a.rotulo) l = raiz.getByLabel(valor(a.rotulo), { exact: !!a.exato });
    else if (a.placeholder) l = raiz.getByPlaceholder(valor(a.placeholder), { exact: !!a.exato });
    else if (a.texto) l = raiz.getByText(valor(a.texto), { exact: !!a.exato });
    else throw new Error('alvo sem texto, sel, papel, rotulo ou placeholder: ' + JSON.stringify(a));
    l = l.filter({ visible: true });
    return a.ultimo ? l.last() : a.indice !== undefined ? l.nth(a.indice) : l.first();
  };
  const irAte = async (loc) => {
    await loc.waitFor({ state: 'visible' }); await loc.scrollIntoViewIfNeeded();
    const b = await loc.boundingBox(); await moverPara(b.x + b.width / 2, b.y + b.height / 2);
  };
  const clicar = async (loc) => { await irAte(loc); await espera(250); await page.mouse.down(); await page.mouse.up(); };
  const escrever = async (texto, atraso = 30) => {
    const linhas = valor(texto).split('\n');
    for (let i = 0; i < linhas.length; i++) {
      if (i) await page.keyboard.press('Enter');
      if (linhas[i]) await page.keyboard.type(linhas[i], { delay: atraso });
    }
  };

  const executar = async (p) => {
    if (p.ir !== undefined) {
      const url = /^[a-z]+:/i.test(p.ir) ? p.ir : (cfg.base || '').replace(/\/$/, '') + p.ir;
      await page.goto(valor(url), { waitUntil: 'load' });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      return 1500;
    }
    if (p.clicar !== undefined) { await clicar(localizar(p.clicar)); return 900; }
    if (p.apontar !== undefined) { await irAte(localizar(p.apontar)); return 1500; }
    if (p.digitar !== undefined) {
      await clicar(localizar(p.digitar)); await espera(250);
      if (p.limpar) { await page.keyboard.press('Control+A'); await page.keyboard.press('Backspace'); }
      await escrever(p.texto || '', p.atraso); return 500;
    }
    if (p.escrever !== undefined) { await escrever(p.escrever, p.atraso); return 500; }
    if (p.tecla !== undefined) { for (const t of [].concat(p.tecla)) { await page.keyboard.press(t); await espera(120); } return 600; }
    if (p.rolar !== undefined) {
      if (Array.isArray(p.em)) await moverPara(p.em[0], p.em[1]);
      else if (p.em) await irAte(localizar(p.em));
      else await moverPara(L / 2, A * 0.58);
      const passo = p.passo || 90;
      for (let f = 0; f < Math.abs(p.rolar); f += passo) { await page.mouse.wheel(0, Math.sign(p.rolar) * passo); await espera(70); }
      return 1000;
    }
    if (p.anexar !== undefined) {
      const arquivo = path.resolve(DIR_JSON, valor(p.anexar));
      if (!fs.existsSync(arquivo)) throw new Error('arquivo para anexar não existe: ' + arquivo);
      const campo = p.campo ? localizar(p.campo) : page.locator('input[type=file]').first();
      await campo.setInputFiles(arquivo); return 1800;
    }
    if (p.selecionar !== undefined) {
      const loc = localizar(p.selecionar); await irAte(loc);
      await loc.selectOption(typeof p.opcao === 'number' ? { index: p.opcao } : { label: valor(p.opcao) }); return 900;
    }
    if (p.esperar !== undefined) { await espera(p.esperar); return 0; }
    if (p.esperarTexto !== undefined) { await page.getByText(valor(p.esperarTexto)).filter({ visible: true }).first().waitFor(); return 800; }
    if (p.captura !== undefined) {
      const dir = path.join(TRAB, 'capturas'); fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, p.captura + '.png') }); return 0;
    }
    if (p.salvarSessao) { await ctx.storageState({ path: SESSAO }); return 0; }
    if (p.js !== undefined) { await page.evaluate(p.js); return 500; }
    if (p.marca !== undefined) return 0;
    throw new Error('passo sem ação conhecida: ' + JSON.stringify(p));
  };

  let erro = null;
  const passos = video.passos || [];
  for (let i = 0; i < passos.length; i++) {
    const p = passos[i];
    const desc = ocultar(JSON.stringify(Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith('_'))))).slice(0, 110);
    if (p.marca !== undefined) { marcas.push({ nome: p.marca, t: seg() }); }
    console.log(`${String(seg().toFixed(1)).padStart(6)}s  ${desc}`);
    try {
      const pausaPadrao = await executar(p);
      await espera(p.pausa ?? pausaPadrao);
    } catch (e) {
      erro = e; console.log(`\n!! falhou no passo ${i + 1}: ${ocultar(e.message.split('\n')[0])}`);
      const dir = ENSAIO ? DIR_ENSAIO : GRAV;
      await page.screenshot({ path: path.join(dir, `erro-${NOME}.png`) }).catch(() => {});
      marcas.push({ nome: 'erro', t: seg() });
      break;
    }
    if (ENSAIO) {
      const n = String(i + 1).padStart(2, '0');
      await page.screenshot({ path: path.join(DIR_ENSAIO, `${n}.png`) }).catch(() => {});
      const r = await resumo(page).catch(() => null);
      if (r) console.log(`        títulos: ${r.titulos.join(' | ')}\n        botões: ${r.botoes.join(' | ')}\n        campos: ${r.campos.join(' | ')}`);
    }
  }
  marcas.push({ nome: 'fim', t: seg() });
  if (video.salvarSessao && !erro) await ctx.storageState({ path: SESSAO }).catch(() => {});

  const v = page.video();
  await ctx.close();
  if (v) {
    const destino = path.join(GRAV, `${NOME}.webm`);
    if (fs.existsSync(destino)) fs.unlinkSync(destino);
    await v.saveAs(destino); await v.delete().catch(() => {});
    fs.writeFileSync(path.join(GRAV, `marcas-${NOME}.json`), JSON.stringify(marcas, null, 1));
    console.log(`\ngravado: ${destino}${erro ? ' (parcial, até o erro)' : ''}`);
  } else {
    console.log(`\nensaio: prints em ${DIR_ENSAIO}`);
  }
  await browser.close();
  if (erro) process.exit(1);
})();
