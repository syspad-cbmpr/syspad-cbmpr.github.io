/* SYSPAD – Comportamento do militar (RDE, art. 51, 59 e 63; Portaria nº 072-Cmt Ex por analogia)
   Lê a ficha do SysCoger no próprio navegador (nada é enviado) ou recebe os dados à mão,
   e prevê se o militar permanece ou cai de comportamento e quando pode melhorar.
   Desenvolvido por: Major QOBM CBMPR Murilo Sinque de Paula */
(() => {
const NIV = ['mau', 'insuficiente', 'bom', 'otimo', 'excepcional'];
const NOME = {mau: 'Mau', insuficiente: 'Insuficiente', bom: 'Bom', otimo: 'Ótimo', excepcional: 'Excepcional'};
const TIPOS = {adv: 'Advertência', imp: 'Impedimento', rep: 'Repreensão', det: 'Detenção', pri: 'Prisão'};
const UNID = {adv: 0, imp: 0, rep: 1, det: 2, pri: 4}; // art. 51, §§ 4º e 5º: prisão = 2 detenções = 4 repreensões
const DIA = 864e5;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const nivel = s => { const t = norm(s); return t.startsWith('exc') ? 'excepcional' : t.startsWith('ot') ? 'otimo' : t.startsWith('bo') ? 'bom' : t.startsWith('ins') ? 'insuficiente' : t.startsWith('ma') ? 'mau' : null; };
const ix = n => NIV.indexOf(n);
const piorDe = (a, b) => (ix(a) <= ix(b) ? a : b);

/* ---------- datas ---------- */
const hoje = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const deBR = s => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s || ''); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; };
const deISO = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const br = d => d ? d.toLocaleDateString('pt-BR') : '—';
const addAnos = (d, a) => { const r = new Date(d); r.setFullYear(r.getFullYear() + a); return r; };
const addDias = (d, n) => new Date(d.getTime() + n * DIA);
function distancia(de, ate) {
  let m = (ate.getFullYear() - de.getFullYear()) * 12 + (ate.getMonth() - de.getMonth());
  if (ate.getDate() < de.getDate()) m--;
  if (m < 0) return 'já cumprido';
  const a = Math.floor(m / 12), r = m % 12;
  const pa = a ? `${a} ${a === 1 ? 'ano' : 'anos'}` : '', pm = r ? `${r} ${r === 1 ? 'mês' : 'meses'}` : '';
  return (pa && pm ? `${pa} e ${pm}` : pa || pm || 'menos de 1 mês');
}

/* ---------- leitura da ficha (texto) ---------- */
function lerTexto(txt) {
  const t = txt.replace(/ /g, ' ');
  const r = {atual: null, inclusao: null, registros: [], desde: null, oficial: false, ficha: false};
  // é ficha do SysCoger (mesmo sem comportamento, como a de oficial): campos rotulados do cabeçalho
  r.ficha = /\bNome:/i.test(t) && /Data\s+de\s+inclus[ãa]o:|Comportamento\s+atual:|\bRG:/i.test(t) && /Ficha\s+(Disciplinar\s+)?Individual|SYSCOGER/i.test(t);
  // Oficial: posto ou quadro de oficial no campo Nome (oficial não tem comportamento: art. 51 do RDE é só para praças)
  const nome = /Nome:\s*([^\n]*\n?[^\n]*)/i.exec(t);
  if (nome && /\b(ASP(IRANTE)?|(?:[12][ºo°]?\s*)?TEN(ENTE)?|CAP(ITAO|ITÃO)?|MAJ(OR)?|TEN\.?\s*CEL|CEL|CORONEL|QOBM|QOA|QOE|QOS|QOC)\b/i.test(nome[1]) && !/\b(SUB\s*TEN|SUBTEN\w*|SD|CB|SGT|SARGENTO|SOLDADO|CABO|QPBM|QPM)\b/i.test(nome[1])) r.oficial = true;
  const ca = /Comportamento\s+atual:([\s\S]{0,160})/i.exec(t);
  if (ca) { const m = /(Excepcional|[ÓO]timo|Bom|Insuficiente|Mau)\b/i.exec(ca[1]); if (m) r.atual = nivel(m[1]); }
  const di = /Data\s+de\s+inclus[ãa]o:([\s\S]{0,160})/i.exec(t);
  if (di) { const m = /(\d{2}\/\d{2}\/\d{4})/.exec(di[1]); if (m) r.inclusao = deBR(m[1]); }
  const fdi = t.search(/Ficha\s+Disciplinar\s+Individual/i);
  const fim = t.search(/\n\s*Elogios\b/i);
  const corpo = t.slice(fdi >= 0 ? fdi : 0, fim > fdi ? fim : undefined);
  const partes = corpo.split(/\bData\s*:\s*(?=\d{2}\/\d{2}\/\d{4})/).slice(1);
  for (const p of partes) {
    const data = deBR(p.slice(0, 10));
    const nc = /Novo\s+Comportamento:\s*(Excepcional|[ÓO]timo|Bom|Insuficiente|Mau)/i.exec(p);
    const s = /S[ií]ntese\s*:([\s\S]*?)(Publica[çc][ãa]o\s*:|$)/i.exec(p);
    // sem o rótulo "Síntese" (há fichas sem ele), lê o texto da entrada inteira, tirando data, comportamento e publicação
    const sint = (s ? s[1] : p.slice(10).replace(/Novo\s+Comportamento:\s*\S+/i, '').replace(/Publica[çc][ãa]o\s*:[\s\S]*$/i, '')).replace(/\s+/g, ' ').trim();
    const N = norm(sint);
    // Ato de punição: decisão, FATD, "foi punido", "fica preso/detido/...", "punição cancelada".
    // Nota de reclassificação: texto que só cita a regra do art. 51 ou o ingresso em comportamento.
    // Uma nota de reclassificação nunca é punição, mesmo que cite "detenção" ou "prisão" ao transcrever a regra.
    const ato = /\bfatd\b|\brepreendid[oa]|\badvertid[oa]|\bdetid[oa]|\bimpedid[oa]|\bpres[oa]s? disciplinarmente|transgressao disciplinar de natureza|\bfoi punid[oa]|\bpunid[oa] (em razao|por|com a pena de \d)|\bfica (pres|detid|impedid|repreendid|advertid)|\bpunir\b|nota de punicao|\bpunicao cancelada|cancelad[oa] a? ?(punicao|advertencia|repreensao|detencao|prisao|impedimento)|cancelamento d[ao]s? (registro|punicao)/.test(N)
      || /\b(decid\w*|resolv\w*|aplic(?:ar|o|ada|ou))\b[^.;]{0,60}\b(punicao|pena|sancao)\b[^.;]{0,60}\b(advertencia|repreensao|repreesao|deten[cs]ao|prisao|impedimento)\b/.test(N);
    const reclassNota = !ato && /deve ser classificad[oa]|reclassifica|melhoria de comportamento|ao ser incorporad|incluid[oa] no estado efetivo|ingressou no comportamento|completou .{0,40}?anos de efetivo servico/.test(N);
    let tipo = null;
    if (reclassNota) tipo = null;
    else if (/\bpres[oa]s?\s+disciplinarmente|prisao disciplinar|\bfica preso\b|\bdias? de prisao\b/.test(N)) tipo = 'pri';
    else if (/\bdetid[oa]s?\b|deten[cs]ao disciplinar|\bdias? de deten[cs]ao\b/.test(N)) tipo = 'det';
    else if (/\bimpedid[oa]s?\b|impedimento disciplinar|\bdias? de impedimento\b/.test(N)) tipo = 'imp';
    else if (/repreendid[oa]|\brepreensao\b|\brepreesao\b/.test(N)) tipo = 'rep';
    else if (/advertencia|\badvertid[oa]/.test(N)) tipo = 'adv';
    const dm = /por\s+(\d{1,2})\s*\(/i.exec(sint) || /(\d{1,2})\s*\([a-zà-ú\s]+\)\s*dias/i.exec(sint) || /\(\s*(\d{1,2})\s*\)\s*dias/i.exec(sint) || /\b(\d{1,2})\s+dias?\s+de\s+(?:pris|deten|imped)/i.exec(sint);
    const fatd = /(?:FATD|Transgress[ãa]o\s+Disciplinar)\s*(?:n[ºo°.]*\s*)?(\d(?:\s*\d){0,4}\s*\/\s*\d{4})/i.exec(sint);
    const cancelada = /\bcancelad[oa]\b|cancelamento d[ao]s? (registro|punicao)/.test(N);
    // Nota de cancelamento costuma citar só o nome da punição ("detenção", sem "disciplinar").
    if (cancelada && !tipo && !reclassNota) tipo = /\bprisao\b/.test(N) ? 'pri' : /\bdeten[cs]ao\b/.test(N) ? 'det' : /\bimpedimento\b/.test(N) ? 'imp' : /\brepreensao\b/.test(N) ? 'rep' : /\badvertencia\b/.test(N) ? 'adv' : null;
    // Na nota de cancelamento, a punição tem a data em que foi aplicada (a que vem no texto), não a do cancelamento.
    let dataPun = data, dataCanc = null;
    if (cancelada && tipo) {
      const md = /(?:advert[eê]ncia|impedimento|repreens[ãa]o|deten[çc][ãa]o|pris[ãa]o|puni[çc][ãa]o)[^0-9]{0,60}?(?:de|em|aplicada em|datada de)\s+(\d{2}\/\d{2}\/\d{4})/i.exec(sint);
      const dp = md && deBR(md[1]);
      if (dp && (!data || dp <= data)) { dataPun = dp; dataCanc = data; }
    }
    r.registros.push({
      data: dataPun, dataCanc, novo: nc ? nivel(nc[1]) : null, tipo, dias: dm ? Number(dm[1]) : null,
      relevada: /\brelev[oa]\b|\brelevad[oa]\b|relevo o cumprimento/.test(N),
      cancelada,
      reclass: (reclassNota || /reclassifica|ingressou/.test(N)) && !tipo,
      fatd: fatd ? fatd[1].replace(/\s/g, '') : null
    });
  }
  // Se a ficha mantém o registro original e também a nota de cancelamento, marca o original como cancelado
  // (mesmo tipo e mesma data, ou mesmo FATD) e tira a nota repetida.
  r.registros = r.registros.filter(c => {
    if (!c.cancelada || !c.tipo) return true;
    const orig = r.registros.find(o => o !== c && !o.cancelada && o.tipo === c.tipo &&
      ((c.dataCanc && o.data && c.data && o.data.getTime() === c.data.getTime()) || (o.fatd && c.fatd && o.fatd === c.fatd)));
    if (!orig) return true;
    orig.cancelada = true; orig.dataCanc = c.dataCanc || c.data;
    return false;
  });
  r.registros.sort((a, b) => (a.data || 0) - (b.data || 0));
  // desde quando está no comportamento atual
  if (r.atual) {
    let desde = null;
    for (let i = r.registros.length - 1; i >= 0; i--) {
      const g = r.registros[i];
      if (g.novo && g.novo !== r.atual) break;
      if (g.novo === r.atual) desde = g.data;
    }
    r.desde = desde;
    const antes = r.registros.filter(g => g.novo && desde && g.data < desde);
    if (antes.length && antes[antes.length - 1].novo !== r.atual) r.anterior = {nivel: antes[antes.length - 1].novo, ate: desde};
  }
  return r;
}

/* Junta os pedaços de uma linha do PDF. Pedaços colados (sem espaço visível entre eles) são partes da mesma palavra:
   o editor às vezes grava o acento ou um dígito à parte ("REPREENS Ã O", "Nº 04 4 /2025"). */
function linhaPDF(its) {
  its.sort((a, b) => a.x - b.x);
  let out = '', fim = null;
  for (const it of its) {
    if (fim === null) out = it.s;
    else {
      const cola = it.x - fim < it.h * 0.12 && /[A-Za-zÀ-ÿ0-9]$/.test(out) && /^[A-Za-zÀ-ÿ0-9]/.test(it.s);
      out += (cola ? '' : ' ') + it.s;
    }
    fim = it.x + it.w;
  }
  return out;
}
async function lerPDF(file) {
  const pdfjs = await window.SYSPAD_PDF();
  const doc = await pdfjs.getDocument({data: new Uint8Array(await file.arrayBuffer())}).promise;
  let txt = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i), tc = await pg.getTextContent();
    const linhas = new Map();
    tc.items.forEach(it => { if (!it.str) return; const y = Math.round(it.transform[5] / 3) * 3; if (!linhas.has(y)) linhas.set(y, []); linhas.get(y).push({x: it.transform[4], w: it.width || 0, h: it.height || Math.abs(it.transform[3]) || 10, s: it.str}); });
    [...linhas.entries()].sort((a, b) => b[0] - a[0]).forEach(([, its]) => { txt += linhaPDF(its) + '\n'; });
  }
  if (txt.replace(/\s/g, '').length < 20) {
    /* ficha escaneada: leitura da imagem por OCR (no navegador); sem texto legível, segue o aviso de PDF escaneado */
    let ocr = '';
    try { if (window.SYSPAD_OCR) ocr = await window.SYSPAD_OCR(doc, (i, n) => { const m = document.getElementById('cmpLido'); if (m) m.textContent = `Ficha escaneada: lendo a imagem por OCR, página ${i} de ${n}… (pode levar alguns segundos)`; }); } catch (e) { ocr = ''; }
    if (ocr.replace(/\s/g, '').length < 40) throw new Error('escaneado');
    const r = lerTexto(ocr); r.ocr = true; return r;
  }
  return lerTexto(txt);
}

/* ---------- regras ---------- */
function unidades(lista, ini, fim) { // soma no intervalo (ini, fim]
  return lista.filter(p => !p.cancelada && UNID[p.tipo] && p.data > ini && p.data <= fim).reduce((s, p) => s + UNID[p.tipo], 0);
}
function apos(antes, hist, novas, data) {
  const todas = [...hist, ...novas];
  const motivos = [];
  if (novas.some(p => p.tipo === 'pri' && (p.dias || 0) > 20)) return {depois: 'mau', motivos: ['prisão disciplinar superior a 20 dias leva automaticamente ao comportamento MAU (art. 51, § 6º)']};
  const u1 = unidades(todas, addAnos(data, -1), data), u2 = unidades(todas, addAnos(data, -2), data), u5 = unidades(todas, addAnos(data, -5), data);
  const novasU = novas.reduce((s, p) => s + (UNID[p.tipo] || 0), 0);
  const pe = u => { const v = u / 4; return `${String(+v.toFixed(2)).replace('.', ',')} ${v > 0 && v <= 1 ? 'prisão equivalente' : 'prisões equivalentes'}`; };
  let cand = antes;
  if (u1 > 8) { cand = 'mau'; motivos.push(`no último ano, as punições somam mais de duas prisões (${pe(u1)}; art. 51, § 1º, V, “a”, e § 4º)`); }
  else if (u1 >= 8 || u2 > 8) { cand = 'insuficiente'; motivos.push(`${u1 >= 8 ? 'no último ano, as punições chegam a duas prisões equivalentes' : 'nos últimos dois anos, as punições passam de duas prisões equivalentes'} (art. 51, § 1º, IV, “a”, e § 4º)`); }
  else if (antes === 'excepcional' && novasU > 0) { cand = u5 <= 2 ? 'otimo' : 'bom'; motivos.push(u5 <= 2 ? 'o excepcional não admite punição; com até uma detenção equivalente em cinco anos, vai para o ÓTIMO (art. 51, § 1º, I e II)' : 'o excepcional não admite punição e o ótimo só admite até uma detenção equivalente em cinco anos; vai para o BOM (art. 51, § 1º, II e III)'); }
  else if (antes === 'otimo' && novasU > 0 && u5 > 2) { cand = 'bom'; motivos.push(`nos últimos cinco anos, as punições passam de uma detenção equivalente (${u5} repreensões equivalentes; art. 51, § 1º, II, “a”, e § 4º)`); }
  const depois = piorDe(antes, cand);
  if (depois === antes) {
    motivos.length = 0;
    if (!novasU) motivos.push('advertência e impedimento não contam para o comportamento (art. 51, § 5º)');
    else if (antes === 'otimo') motivos.push(`nos últimos cinco anos, as punições somam até uma detenção equivalente, limite do ÓTIMO (art. 51, § 1º, II, “a”, e § 4º)`);
    else if (antes === 'bom') motivos.push(`nos últimos dois anos, as punições somam ${pe(u2)}, dentro do limite de duas prisões do BOM (art. 51, § 1º, III, “a”, e § 4º)`);
    else motivos.push(`uma nova punição não melhora o comportamento; a melhoria depende de tempo sem punição (art. 51, § 7º)`);
  }
  return {depois, motivos, u1, u2, u5};
}
/* Marco do art. 63: repreensão, da publicação; detenção e prisão, do último dia de cumprimento.
   A data informada é a da publicação (no CBMPR, a Nota de Cumprimento, art. 21, § 3º, da Portaria CG 235/2024);
   sem relevação, o último dia é a data + dias − 1. Relevada (art. 45, I), o marco é a própria data. */
const marco = p => (['det', 'pri'].includes(p.tipo) && !p.relevada && (p.dias || 0) > 1 ? addDias(p.data, p.dias - 1) : p.data);
/* previsão de melhoria, sem novas punições (art. 51, § 7º, e art. 63) */
function melhoria(nivelIni, desdeIni, todas, data) {
  const pun = todas.filter(p => !p.cancelada && UNID[p.tipo]).sort((a, b) => a.data - b.data);
  const ultima = pun.length ? new Date(Math.max(...pun.map(marco))) : null;
  const passos = [];
  let n = nivelIni, desde = desdeIni || data, t = data;
  let inicioBomOtimo = ['bom', 'otimo', 'excepcional'].includes(n) ? (ultima || desde) : null;
  for (let guard = 0; guard < 5 && n !== 'excepcional'; guard++) {
    let alvo, quando, base;
    if (n === 'mau') { alvo = 'insuficiente'; quando = addAnos(ultima || t, 2); base = 'dois anos de efetivo serviço sem punição (art. 51, § 7º, I, “a”)'; }
    else if (n === 'insuficiente') { alvo = 'bom'; const ini = new Date(Math.max(desde, ultima || 0)); quando = addAnos(ini, 1); base = 'um ano sem punição, contado do ingresso no insuficiente (art. 51, § 7º, II, “a”)'; }
    else if (n === 'bom') {
      alvo = 'otimo'; base = 'cinco anos no bom com até uma detenção equivalente (art. 51, § 1º, II, “a”, e § 7º, III)';
      const cands = [addAnos(desde, 5), ...pun.map(p => addAnos(p.data, 5))].filter(d => d >= addAnos(desde, 5)).sort((a, b) => a - b);
      quando = cands.find(d => unidades(pun, addAnos(d, -5), d) <= 2) || addAnos(ultima || desde, 5);
    } else if (n === 'otimo') {
      alvo = 'excepcional'; base = 'nove anos no bom ou no ótimo sem qualquer punição (art. 51, § 1º, I, “a”, e § 7º, IV)';
      quando = addAnos(new Date(Math.max(ultima || 0, inicioBomOtimo || desde)), 9);
    }
    if (quando < t) quando = t;
    passos.push({de: n, para: alvo, quando, base});
    if (alvo === 'bom') inicioBomOtimo = quando;
    n = alvo; desde = quando; t = quando;
  }
  return passos;
}
/* previsão de cancelamento (art. 59; Portaria nº 072-Cmt Ex por analogia) */
function cancelamentos(todas) {
  const vale = todas.filter(p => p.tipo && !p.cancelada).sort((a, b) => a.data - b.data);
  return vale.map(p => {
    if (p.tipo === 'adv') return {p, quando: addAnos(p.data, 1), como: 'de ofício, 1 ano após a aplicação (art. 59, § 8º)'};
    if (p.tipo === 'imp') return {p, quando: addAnos(p.data, 2), como: 'de ofício, 2 anos após a aplicação (art. 59, § 7º)'};
    const anos = p.tipo === 'pri' ? 6 : 4;
    // art. 59, IV: prazo a contar do cumprimento da punição a cancelar, sem qualquer punição depois (art. 63)
    const ultimaDepois = vale.filter(q => q.data >= p.data).reduce((m, q) => { const d = ['adv', 'imp'].includes(q.tipo) ? q.data : marco(q); return d > m ? d : m; }, marco(p));
    return {p, quando: addAnos(ultimaDepois, anos), como: `a pedido, após ${anos} anos sem qualquer punição (art. 59, IV, “${p.tipo === 'pri' ? 'a' : 'b'}”)`};
  });
}

/* em que casos uma nova punição faz cair de comportamento (art. 51, §§ 1º, 4º, 5º e 6º) */
const HIP = [
  {k: 'rep', nome: 'Repreensão', p: {tipo: 'rep'}},
  {k: 'det', nome: 'Detenção (qualquer número de dias)', p: {tipo: 'det', dias: 1}},
  {k: 'pri', nome: 'Prisão de até 20 dias', p: {tipo: 'pri', dias: 1}},
  {k: 'pri21', nome: 'Prisão acima de 20 dias', p: {tipo: 'pri', dias: 21}}
];
function limites(nivel, todas, data, ate) {
  const conta = todas.filter(p => !p.cancelada && UNID[p.tipo] && p.data);
  const ms = new Set([data.getTime()]);
  conta.forEach(p => [1, 2, 5].forEach(a => { const m = addAnos(p.data, a); if (m > data && m < ate) ms.add(m.getTime()); }));
  const marcos = [...ms].sort((a, b) => a - b).map(t => new Date(t));
  return HIP.map(h => {
    const segs = [];
    for (const m of marcos) {
      const res = apos(nivel, conta, [{...h.p, data: m}], m).depois;
      if (!segs.length || segs[segs.length - 1].nivel !== res) segs.push({desde: m, nivel: res});
    }
    return {k: h.k, nome: h.nome, segs};
  });
}
/* ---------- cancelamento e retorno de comportamento (RDE, art. 59; Portaria nº 072-Cmt Ex, art. 7º) ----------
   Art. 7º: com o cancelamento, o militar volta ao grau em que estava por ocasião da punição, ou fica no atual se
   mais benéfico, salvo se outra punição impedir a reclassificação. Para a ressalva, refaz o histórico sem a punição
   cancelada: parte do comportamento da época, aplica as outras punições na ordem (art. 51) e a melhoria pelo tempo
   (art. 51, § 7º, e art. 63) até a data do cancelamento. */
const nivelEm = (passos, ini, d) => { let n = ini; for (const s of passos) if (s.quando <= d) n = s.para; return n; };
function semAPunicao(p, ep, todas, ate) {
  const resto = todas.filter(q => q !== p && !q.cancelada && UNID[q.tipo] && q.data);
  let lvl = ep.nivel, desde = ep.desde || p.data, t = p.data;
  const avanca = lim => { for (const s of melhoria(lvl, desde, resto.filter(q => q.data <= t), t)) if (s.quando <= lim) { lvl = s.para; desde = s.quando; } };
  for (const q of resto.filter(q => q.data >= p.data && q.data <= ate).sort((a, b) => a.data - b.data)) {
    avanca(q.data); t = q.data > t ? q.data : t;
    const res = apos(lvl, resto.filter(x => x !== q && x.data <= q.data), [q], q.data).depois;
    if (ix(res) < ix(lvl)) { lvl = res; desde = q.data; }
  }
  avanca(ate);
  return lvl;
}
/* ep = comportamento da época da punição ({nivel, desde}) ou null; ctx = {depois, passos, todas} */
function retorno(c, ep, ctx) {
  const p = c.p;
  if (!UNID[p.tipo]) return {k: 'nao_conta', nivel: null};
  if (!ep) return {k: 'sem_dado', nivel: null};
  const atual = nivelEm(ctx.passos, ctx.depois, c.quando);
  const sem = semAPunicao(p, ep, ctx.todas, c.quando);
  const impedido = ix(sem) < ix(ep.nivel), alvo = impedido ? sem : ep.nivel;
  if (ix(atual) >= ix(alvo)) return {k: 'permanece', nivel: atual, epoca: ep.nivel, impedido};
  return {k: impedido ? 'parcial' : 'volta', nivel: alvo, epoca: ep.nivel, impedido};
}
/* ---------- interface ---------- */
const CALC = window.SYSPAD_CALC;
if (!CALC || !$('cmpBox')) { window.SYSPAD_CMP = {lerTexto, apos, melhoria, cancelamentos, limites, marco, retorno, semAPunicao}; return; }
let hist = [], estadoUlt = null, anterior = null, fichaLida = false, linha = [], msgFicha = '', oficial = false;
/* nº do FATD da decisão lida: a punição desse mesmo FATD, se já estiver na ficha, não é punição anterior */
let fatdDec = null, decLida = false, tiradas = [];
const numFatd = s => { const m = /(\d{1,5})\s*\/\s*(\d{4})/.exec(s || ''); return m ? `${Number(m[1])}/${m[2]}` : null; };
/* A ficha já traz a punição deste FATD: ela sai da tabela de anteriores, a data dela passa a ser a "data desta punição" e,
   se o comportamento mudou com ela, o comportamento atual volta a ser o de antes dela (a conta refaz a mudança). */
let ajusteProprio = null;
function tiraProprio() {
  if (!fichaLida || !fatdDec) return;
  const ex = hist.filter(p => p.fatd && numFatd(p.fatd) === fatdDec);
  if (!ex.length) return;
  hist = hist.filter(p => !ex.includes(p)); tiradas.push(...ex);
  const pr = ex.filter(p => p.data).sort((a, b) => b.data - a.data)[0];
  if (!pr || ajusteProprio) return;
  ajusteProprio = {data: $('cmpData').value, atual: $('cmpAtual').value, desde: $('cmpDesde').value, anterior, mudou: false};
  $('cmpData').value = iso(pr.data);
  const desdeAt = deISO($('cmpDesde').value);
  if (anterior && desdeAt && desdeAt >= pr.data && $('cmpAtual').value) {
    const antes = linha.filter(g => g.data < desdeAt);
    let k = antes.length - 1;
    while (k > 0 && antes[k - 1].nivel === anterior.nivel) k--;
    $('cmpAtual').value = anterior.nivel;
    $('cmpDesde').value = k >= 0 && antes[k] && antes[k].nivel === anterior.nivel ? iso(antes[k].data) : '';
    const prev = k > 0 ? antes[k - 1] : null;
    anterior = prev && prev.nivel !== anterior.nivel ? {nivel: prev.nivel, ate: antes[k].data} : null;
    ajusteProprio.mudou = true;
  }
}
function desfazProprio() {
  if (!ajusteProprio) return;
  $('cmpData').value = ajusteProprio.data;
  if (ajusteProprio.mudou) { $('cmpAtual').value = ajusteProprio.atual; $('cmpDesde').value = ajusteProprio.desde; anterior = ajusteProprio.anterior; }
  ajusteProprio = null;
}
function notaFicha() {
  if (!fichaLida) return;
  let n = msgFicha;
  if (tiradas.length) n += ` A punição do próprio FATD nº ${fatdDec} já está na ficha e foi tirada da tabela: ela não conta como punição anterior.`
    + (ajusteProprio ? ` A data desta punição passou a ser a da ficha (${br(deISO(ajusteProprio && $('cmpData').value))})${ajusteProprio.mudou ? ` e o comportamento atual passou a ser o de antes dela (${NOME[$('cmpAtual').value].toUpperCase()}${$('cmpDesde').value ? ' desde ' + br(deISO($('cmpDesde').value)) : ''}), para a conta não contar a punição duas vezes` : ''}.` : '');
  else if (decLida && !fatdDec && hist.length) n += ' Atenção: a decisão não traz o número do FATD. Se a punição deste FATD já aparece na tabela abaixo, apague-a: ela não conta como punição anterior.';
  $('cmpLido').textContent = n;
}
window.addEventListener('syspad-dec', e => {
  const d = e.detail || {}; decLida = !!d.lida; const novo = numFatd(d.fatd);
  if (novo !== fatdDec && tiradas.length) { hist.push(...tiradas); hist.sort((a, b) => (a.data || 0) - (b.data || 0)); tiradas = []; desfazProprio(); }
  fatdDec = novo; tiraProprio(); notaFicha(); if (fichaLida) desenhaHist();
});
function linhaHist(p, i) {
  return `<tr><td data-l="Data"><input type="date" data-h="${i}" data-c="data" value="${p.data ? iso(p.data) : ''}" aria-label="Data"></td>
  <td data-l="Punição"><select data-h="${i}" data-c="tipo" aria-label="Tipo">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}"${k === p.tipo ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
  <td data-l="Dias"><input type="number" min="0" max="30" data-h="${i}" data-c="dias" value="${p.dias ?? ''}" aria-label="Dias"${['det', 'pri', 'imp'].includes(p.tipo) ? '' : ' disabled'}></td>
  <td data-l="Relevada"><input type="checkbox" data-h="${i}" data-c="relevada"${p.relevada ? ' checked' : ''} aria-label="Relevada"></td>
  <td data-l="Cancelada"><input type="checkbox" data-h="${i}" data-c="cancelada"${p.cancelada ? ' checked' : ''} aria-label="Cancelada"></td>
  <td class="acts"><button type="button" data-rmh="${i}" aria-label="Tirar esta punição">Tirar</button></td></tr>`;
}
function desenhaHist() {
  $('cmpHist').innerHTML = hist.length ? hist.map(linhaHist).join('') : '<tr><td colspan="6" class="hint">Nenhuma punição anterior informada.</td></tr>';
  calcular();
}
$('cmpArq').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  const m = $('cmpLido'); m.textContent = 'Lendo a ficha…';
  try {
    const r = await lerPDF(f);
    if (!r.atual && !r.registros.length && !r.ficha) throw new Error('formato');
    oficial = r.oficial && !r.atual; tiradas = []; if (ajusteProprio) { $('cmpData').value = ajusteProprio.data; ajusteProprio = null; }
    if (r.atual) $('cmpAtual').value = r.atual; else if (oficial) $('cmpAtual').value = '';
    $('cmpDesde').value = r.desde ? iso(r.desde) : '';
    anterior = r.anterior || null; fichaLida = true;
    linha = r.registros.filter(g => g.novo && g.data).map(g => ({data: g.data, nivel: g.novo})).sort((a, b) => a.data - b.data);
    hist = r.registros.filter(g => g.tipo).map(g => ({data: g.data, tipo: g.tipo, dias: g.dias, relevada: g.relevada, cancelada: g.cancelada, fatd: g.fatd}));
    tiraProprio();
    const n = hist.length + tiradas.length;
    msgFicha = oficial
      ? `Ficha lida: ficha de OFICIAL. Oficial não tem comportamento: a classificação do art. 51 do RDE vale só para praças, e por isso o quadro de comportamento não se aplica. ${n ? n + (n === 1 ? ' punição encontrada' : ' punições encontradas') + (n === 1 ? ' (serve' : ' (servem') + ' para conferir reincidência, agravante III)' : 'Nenhuma punição encontrada'}. Confira a tabela abaixo antes de usar.`
      : `Ficha lida: comportamento atual ${r.atual ? NOME[r.atual].toUpperCase() : 'não encontrado'}${r.desde ? ' desde ' + br(r.desde) : ''}${anterior ? ` (antes, ${NOME[anterior.nivel].toUpperCase()})` : ''}; ${n} ${n === 1 ? 'punição encontrada' : 'punições encontradas'}. Confira a tabela abaixo antes de usar.`;
    if (r.ocr) msgFicha += ' Atenção: a ficha é uma imagem (escaneada) e foi lida por OCR, que pode trocar letras e números. Confira datas, tipos e dias de cada punição e, se possível, gere a ficha direto do SysCoger (imprimir em PDF) para confirmar.';
    notaFicha();
    desenhaHist();
  } catch (er) {
    m.textContent = er && er.message === 'escaneado'
      ? 'Este PDF não tem texto: parece escaneado (é uma imagem), e a leitura da imagem (OCR) não achou texto legível. Gere a ficha direto do SysCoger (imprimir em PDF) ou preencha o comportamento e as punições à mão.'
      : 'Não foi possível ler esta ficha. Preencha o comportamento e as punições à mão.';
  } finally { e.target.value = ''; }
});
$('cmpAdd').addEventListener('click', () => { hist.push({data: null, tipo: 'rep', dias: null, relevada: false, cancelada: false}); desenhaHist(); });
$('cmpHist').addEventListener('change', e => {
  const i = e.target.dataset.h; if (i === undefined) return;
  const p = hist[+i], c = e.target.dataset.c;
  if (c === 'data') p.data = deISO(e.target.value);
  else if (c === 'tipo') { p.tipo = e.target.value; desenhaHist(); return; }
  else if (c === 'dias') p.dias = Number(e.target.value) || null;
  else p[c] = e.target.checked;
  calcular();
});
$('cmpHist').addEventListener('click', e => { const b = e.target.closest('[data-rmh]'); if (b) { hist.splice(+b.dataset.rmh, 1); desenhaHist(); } });
['cmpAtual', 'cmpDesde', 'cmpData'].forEach(id => $(id).addEventListener('change', calcular));
$('cmpLimpar').addEventListener('click', () => { if (ajusteProprio) { $('cmpData').value = ajusteProprio.data; ajusteProprio = null; } hist = []; anterior = null; fichaLida = false; oficial = false; tiradas = []; msgFicha = ''; linha = []; $('cmpAtual').value = ''; $('cmpDesde').value = ''; $('cmpLido').textContent = ''; desenhaHist(); });
$('cmpData').value = iso(hoje());

function novasPunicoes(est, data) {
  return (est.grupos || []).map(g => {
    let tipo;
    if (g.degraus === 0) tipo = g.tamanho === 'grave' ? 'pri' : g.tamanho === 'media' ? 'rep' : 'adv';
    else tipo = g.tamanho === 'grave' ? 'pri' : g.tamanho === 'media' ? 'det' : 'imp';
    return {data, tipo, dias: g.dias || null, nova: true};
  });
}
function calcular() {
  const est = CALC.estado(), box = $('cmpRes'), antes = $('cmpAtual').value;
  estadoUlt = null;
  if (!antes) { box.hidden = true; CALC.avisos && CALC.avisos('cmp', []); CALC.extraTexto && CALC.extraTexto(''); window.dispatchEvent(new Event('syspad-cmp')); return; }
  const data = deISO($('cmpData').value) || hoje();
  const desde = deISO($('cmpDesde').value);
  const h = hist.filter(p => p.data && p.tipo);
  // Sem nada informado nos passos 1 a 5, não simula punição: mostra só o comportamento atual.
  const semPun = est.informada === false;
  const novas = semPun ? [] : novasPunicoes(est, data);
  const r = apos(antes, h, novas, data);
  if (semPun) r.motivos = ['nenhuma punição foi informada nos passos 1 a 5; aqui aparece só o comportamento atual, sem simular nova punição'];
  const todas = [...h, ...novas];
  const passos = melhoria(r.depois, r.depois === antes ? (desde || null) : data, todas, data);
  const canc = cancelamentos(todas);
  const caiu = ix(r.depois) < ix(antes);
  const alvoVolta = caiu ? antes : null;
  const volta = alvoVolta ? passos.find(p => p.para === alvoVolta) : null;
  const prox = passos[0];
  /* avisos de erro comum: circunstâncias marcadas que não batem com o comportamento ou as punições do passo 6 */
  const av = [], A = new Set(est.agr || []), Tt = new Set(est.ate || []), NA = NOME[antes].toUpperCase();
  const semData = hist.filter(p => p.tipo && !p.data).length;
  if (semData) av.push(`${semData === 1 ? '1 punição da tabela está' : semData + ' punições da tabela estão'} sem data e não ${semData === 1 ? 'entra' : 'entram'} na conta do comportamento. Preencha a data.`);
  if (!semPun) {
    const validas = h.filter(p => !p.cancelada && p.data < data);
    if (A.has('a3') && (fichaLida || hist.length) && !validas.length) av.push('A agravante III (reincidência) está marcada, mas o passo 6 (ficha) não tem punição anterior válida: punição cancelada ou anulada não gera reincidência. Confira a ficha.');
    if (A.has('a1') && antes !== 'mau') av.push(`A agravante I (mau comportamento) está marcada, mas o comportamento informado é ${NA}.`);
    if (!A.has('a1') && antes === 'mau') av.push('O comportamento informado é MAU e a agravante I do art. 20 não está marcada.');
    if (Tt.has('t1') && ['mau', 'insuficiente'].includes(antes)) av.push(`A atenuante I (bom comportamento) está marcada, mas o comportamento informado é ${NA}.`);
    if (!Tt.has('t1') && !A.has('a1') && ['bom', 'otimo', 'excepcional'].includes(antes)) av.push(`O comportamento informado é ${NA} e a atenuante I do art. 19 (bom comportamento) não está marcada. Se ela não se aplica, explique o motivo na decisão.`);
    if (av.length && av.some(x => /comportamento informado/.test(x))) av.push('Vale o comportamento da data da falta: se ele mudou depois, ajuste o passo 6.');
  }
  CALC.avisos && CALC.avisos('cmp', av);
  estadoUlt = {avisos: av, semPunicao: semPun, antes, depois: r.depois, volta: volta ? iso(volta.quando) : null, proximo: prox ? {nivel: prox.para, quando: iso(prox.quando)} : null};
  box.hidden = false;
  $('cmpHead').innerHTML = semPun
    ? `<span class="cb res ${antes}">${NOME[antes]}</span> <b>comportamento atual:&nbsp;${NOME[antes].toUpperCase()}</b>`
    : caiu
    ? `<span class="cb ${antes}">${NOME[antes]}</span> → <span class="cb res ${r.depois}">${NOME[r.depois]}</span> <b>cai para o comportamento&nbsp;${NOME[r.depois].toUpperCase()}</b>`
    : `<span class="cb res ${antes}">${NOME[antes]}</span> <b>permanece no comportamento&nbsp;${NOME[antes].toUpperCase()}</b>`;
  $('cmpPorque').textContent = r.motivos.length ? 'Porque ' + r.motivos.join('; ') + '.' : '';
  $('cmpVolta').innerHTML = volta
    ? `<b>Volta ao ${NOME[antes].toUpperCase()}</b> a partir de <b>${br(volta.quando)}</b>, em cerca de <b>${distancia(data, volta.quando)}</b>, se não sofrer nova punição.`
    : prox ? `<b>${anterior && anterior.nivel === prox.para && $('cmpAtual').value === antes ? `Volta ao ${NOME[prox.para].toUpperCase()}</b>, comportamento que tinha até ${br(anterior.ate)},` : `Pode melhorar para o ${NOME[prox.para].toUpperCase()}</b>`} a partir de <b>${br(prox.quando)}</b>, em cerca de <b>${distancia(data, prox.quando)}</b>, se não sofrer nova punição.` : '<b>Já está no comportamento mais alto.</b>';
  // em que casos cai de comportamento com uma nova punição
  const horiz = new Date(Math.min(addAnos(data, 5), prox ? prox.quando : addAnos(data, 5)));
  const lim = r.depois === 'mau' ? [] : limites(r.depois, todas, data, horiz);
  const um = d => addDias(d, -1);
  const fraseSeg = segs => segs.map((s, i) => {
    const txt = s.nivel === r.depois ? `permanece no comportamento ${NOME[s.nivel].toUpperCase()}` : `<b class="cai">cai para o comportamento ${NOME[s.nivel].toUpperCase()}</b>`;
    const fim = segs[i + 1] ? ` até ${br(um(segs[i + 1].desde))}` : '';
    return (i ? `a partir de ${br(s.desde)}, ` : '') + txt + fim;
  }).join('; ');
  const pe = u => String(+(u / 4).toFixed(2)).replace('.', ',');
  const u1 = unidades(todas, addAnos(data, -1), data), u2 = unidades(todas, addAnos(data, -2), data), u5 = unidades(todas, addAnos(data, -5), data);
  $('cmpLim').innerHTML = r.depois === 'mau'
    ? `<p class="lt">Em que casos cai de comportamento</p><p>Já está no comportamento <b>MAU</b>, o mais baixo. Uma nova punição não o faz cair mais, mas adia a melhoria, que exige tempo sem punição (art. 51, § 7º).</p>`
    : `<p class="lt">Em que casos cai de comportamento</p><p>${semPun ? 'Hoje o militar está' : 'Com esta punição, o militar fica'} no comportamento <b>${NOME[r.depois].toUpperCase()}</b>. Se sofrer <b>uma nova punição</b>, contada da data da publicação:</p>
<ul>${lim.map(l => `<li><b>${l.nome}:</b> ${fraseSeg(l.segs)}.</li>`).join('')}<li><b>Advertência ou impedimento:</b> permanece (não contam para o comportamento, art. 51, § 5º).</li></ul>
<p class="hint">Já contam hoje, em prisões equivalentes (2 repreensões = 1 detenção; 2 detenções = 1 prisão, art. 51, § 4º): <b>${pe(u1)}</b> no último ano, <b>${pe(u2)}</b> nos últimos 2 anos e <b>${pe(u5)}</b> nos últimos 5 anos. Referências: 2 no último ano levam ao INSUFICIENTE e mais de 2, ao MAU; mais de 2 em 2 anos tiram do BOM; o ÓTIMO admite até 0,5 em 5 anos; prisão acima de 20 dias leva sempre ao MAU (art. 51, § 6º). Considera uma nova punição de cada vez, sem outra no meio. ${horiz < addAnos(data, 5) ? `Vale até ${br(um(horiz))}; depois disso o militar pode melhorar de comportamento e os limites mudam.` : `Cobre os próximos 5 anos, até ${br(um(horiz))}.`}</p>`;
  /* quadro: quando cada punição pode ser cancelada e se o militar volta ao comportamento anterior */
  const epocaDe = p => {
    if (p.nova) return {nivel: antes, desde: desde || null};
    const prev = linha.filter(t => t.data < p.data);
    return prev.length ? {nivel: prev[prev.length - 1].nivel, desde: prev[prev.length - 1].data} : null;
  };
  const ctxR = {depois: r.depois, passos, todas};
  const retL = canc.map(c => ({c, ret: retorno(c, epocaDe(c.p), ctxR)}));
  const fraseRet = ({c, ret}) => {
    const N = n => NOME[n].toUpperCase();
    if (ret.k === 'nao_conta') return 'não muda o comportamento (advertência e impedimento não contam, art. 51, § 5º)';
    if (ret.k === 'sem_dado') return 'para saber se volta ao comportamento anterior, falta o comportamento da época da punição: leia a ficha do SysCoger';
    if (ret.k === 'volta') return `<b>volta ao comportamento ${N(ret.nivel)}</b>, que tinha por ocasião da punição`;
    if (ret.k === 'parcial') return `<b class="cai">não volta ao ${N(ret.epoca)}</b>, que tinha por ocasião da punição, porque outra punição impede; passa ao ${N(ret.nivel)}`;
    if (ret.impedido) return `permanece no comportamento ${N(ret.nivel)}: <b class="cai">não volta ao ${N(ret.epoca)}</b>, que tinha por ocasião da punição, porque outra punição impede`;
    return ret.nivel === ret.epoca ? `fica no comportamento ${N(ret.nivel)}, o mesmo que tinha por ocasião da punição` : `permanece no comportamento ${N(ret.nivel)}, mais benéfico que o da época da punição (${N(ret.epoca)})`;
  };
  let boxR = $('cmpRet');
  if (!boxR) { boxR = document.createElement('div'); boxR.id = 'cmpRet'; boxR.className = 'lim'; $('cmpLim').after(boxR); }
  boxR.innerHTML = `<p class="lt">Cancelamento e volta ao comportamento anterior</p>` + (retL.length
    ? `<ul>${retL.map(x => `<li><b>${TIPOS[x.c.p.tipo]}${x.c.p.dias ? ' de ' + x.c.p.dias + ' ' + (x.c.p.dias === 1 ? 'dia' : 'dias') : ''}</b> de ${br(x.c.p.data)}${x.c.p.nova ? ' (esta punição)' : ''}${x.c.p.fatd ? ' – FATD ' + esc(x.c.p.fatd) : ''}: ${x.c.quando <= data ? 'já pode ser cancelada' : 'pode ser cancelada a partir de <b>' + br(x.c.quando) + '</b>'}, ${x.c.como}. Com o cancelamento, ${fraseRet(x)}.</li>`).join('')}</ul>
<p class="hint">Portaria nº 072-Cmt Ex, art. 7º: o cancelamento devolve o comportamento que o militar tinha por ocasião da punição, ou mantém o atual se for mais benéfico, salvo se outra punição impedir. Para isso, a calculadora refaz o histórico sem a punição cancelada. Supõe que não haverá nova punição. O cancelamento a pedido também exige bons serviços e parecer favorável do comandante (art. 59, II e III).</p>`
    : '<p>Nenhuma punição a cancelar.</p>');
  estadoUlt.cancelamentos = retL.map(x => ({tipo: x.c.p.tipo, data: iso(x.c.p.data), nova: !!x.c.p.nova, quando: iso(x.c.quando), retorno: x.ret.k, nivel: x.ret.nivel, epoca: x.ret.epoca || null}));
  estadoUlt.limites = lim.map(l => ({hipotese: l.k, faixas: l.segs.map(s => ({desde: iso(s.desde), nivel: s.nivel}))}));
  $('cmpPassos').innerHTML = passos.map(p => `<li><b>${NOME[p.de]} → ${NOME[p.para]}:</b> a partir de ${br(p.quando)} (${distancia(data, p.quando)}). <small>${p.base}.</small></li>`).join('');
  $('cmpCanc').innerHTML = canc.map(c => `<li><b>${TIPOS[c.p.tipo]}${c.p.dias ? ' de ' + c.p.dias + ' ' + (c.p.dias === 1 ? 'dia' : 'dias') : ''}</b> de ${br(c.p.data)}${c.p.nova ? ' (esta punição)' : ''}${c.p.fatd ? ' – FATD ' + esc(c.p.fatd) : ''}: ${br(c.quando)}, ${c.como}.</li>`).join('') + (canc.some(c => UNID[c.p.tipo]) ? '<li><small>Com o cancelamento, o militar volta ao comportamento que tinha na data da punição cancelada, se for mais benéfico, salvo se outra punição impedir a reclassificação (Portaria nº 072-Cmt Ex, art. 7º).</small></li>' : '') || '<li>Nenhuma punição a cancelar.</li>';
  const frase = caiu
    ? ` Para fins de comportamento, o militar cai do comportamento ${NOME[antes].toUpperCase()} para o comportamento ${NOME[r.depois].toUpperCase()} (art. 51 do RDE).`
    : ` Para fins de comportamento, o militar permanece no comportamento ${NOME[antes].toUpperCase()} (art. 51 do RDE).`;
  CALC.extraTexto && CALC.extraTexto(semPun ? '' : frase);
  window.dispatchEvent(new Event('syspad-cmp'));
}
CALC.aoMudar(() => { if ($('cmpAtual').value) calcular(); });
window.SYSPAD_CMP = {lerTexto, apos, melhoria, cancelamentos, limites, marco, estado: () => estadoUlt};
})();
