/* SYSPAD – Leitura da decisão do FATD (Word ou PDF)
   Lê o texto no navegador (nada é enviado), marca itens, tamanho, agravantes, atenuantes e
   preponderância, e confere a punição aplicada com a conta da calculadora. Leitura por regras, sem IA.
   Desenvolvido por: Major QOBM CBMPR Murilo Sinque de Paula */
(() => {
const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const ROM = {I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10};
const NEG = /(afast|nao\s+(?:se\s+)?(?:sao|e|foi|foram|ficou|ficaram|restou|restaram|reconhec|configur|caracteriz|identific|prov|incide|ha\b|houve|se aplica|correspond)|absolv|improced|insubsist|arquiv|exclu[ií]|descaracteriz|rejeit)/;
const POS = /(reconhecendo|amold\w*|subsum\w*|conden[oa]\w*|incorr|cometeu|cometid[oa]|praticou|praticad[oa]|incidi(?:u|ndo|r)\b|reconhece-se|reconhec|configura|caracteriza|incurs|infring|tipific|transgrediu|enquadr|contrari|violou|violacao|pratica da transgressao|(?<!im)procedente|punid|classific)/;

/* ---------- pdf.js: cópia local (vendor/), com o CDN como reserva ---------- */
async function carregaPdfjs() {
  if (window.SYSPAD_PDFJS) return window.SYSPAD_PDFJS;
  const fontes = [new URL('vendor/', document.baseURI).href, 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/'];
  let erro;
  for (const base of fontes) {
    try {
      const pdfjs = await import(base + 'pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
      return (window.SYSPAD_PDFJS = pdfjs);
    } catch (e) { erro = e; }
  }
  throw erro || new Error('leitor de PDF indisponível');
}
window.SYSPAD_PDF = carregaPdfjs;
/* ---------- OCR (PDF escaneado): Tesseract.js em português, cópia local em vendor/tesseract/, roda no navegador ----------
   Só é baixado quando aparece um PDF sem texto. A imagem não sai do computador. */
let ocrWorker = null;
function carregaScript(src) {
  return new Promise((ok, falha) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => falha(new Error('leitor de imagem (OCR) indisponível')); document.head.appendChild(s); });
}
async function ocrPdfDoc(doc, progresso) {
  const base = new URL('vendor/tesseract/', document.baseURI).href;
  if (!window.Tesseract) await carregaScript(base + 'tesseract.min.js');
  if (!ocrWorker) ocrWorker = await window.Tesseract.createWorker('por', 1, {workerPath: base + 'worker.min.js', corePath: base, langPath: base.replace(/\/$/, ''), gzip: true, cacheMethod: 'none'});
  let txt = '';
  const n = Math.min(doc.numPages, 15);
  for (let i = 1; i <= n; i++) {
    if (progresso) progresso(i, n);
    const pg = await doc.getPage(i), vp = pg.getViewport({scale: 1}), esc = Math.min(3, 2400 / Math.max(vp.width, vp.height));
    const v = pg.getViewport({scale: esc}), cv = document.createElement('canvas'); cv.width = Math.ceil(v.width); cv.height = Math.ceil(v.height);
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    await pg.render({canvasContext: cx, viewport: v}).promise;
    const {data} = await ocrWorker.recognize(cv);
    txt += (data.text || '') + '\n';
  }
  return limpaOCR(txt);
}
/* trocas típicas do OCR: "I" lido como "|" ou "l" (incisos, "Anexo |"), rótulo "Comportamento" com letras trocadas */
function limpaOCR(t) {
  return t.replace(/^([ \t]*)(?:\|\|\||lll|Ill|IIl|IlI|lII|\|\|I|I\|\|)(?=\s*[-–—])/gm, '$1III')
    .replace(/^([ \t]*)(?:\|\||Il|lI|ll|I\||\|I)(?=\s*[-–—])/gm, '$1II')
    .replace(/^([ \t]*)[|l](?=\s*[-–—])/gm, '$1I')
    .replace(/\b(Anexo|inciso|incisos|art\.?\s*\d{1,3}\s*,)\s*\|(?![|\w])/gi, '$1 I')
    .replace(/\bComp[o0][a-z]{2,6}ento:/gi, 'Comportamento:');
}
window.SYSPAD_OCR = ocrPdfDoc;
const AVISO_OCR = 'Este PDF é uma imagem (escaneado): o texto foi lido por OCR, que pode trocar letras e números. Confira com atenção os itens, as circunstâncias e a pena e, se houver a versão em Word (.docx), envie-a para confirmar a leitura.';
/* ---------- texto do arquivo ---------- */
async function inflarBrowser(dados) {
  const ds = new DecompressionStream('deflate-raw');
  return new Response(new Blob([dados]).stream().pipeThrough(ds)).arrayBuffer();
}
async function docxTexto(buf, inflar) {
  const u = new Uint8Array(buf), dv = new DataView(u.buffer, u.byteOffset, u.byteLength), dec = new TextDecoder();
  let e = u.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('não é um arquivo Word (.docx)');
  const total = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true), xml = null;
  for (let i = 0; i < total; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const met = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const nome = dec.decode(u.subarray(p + 46, p + 46 + nl));
    if (nome === 'word/document.xml') {
      const ini = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true), dados = u.subarray(ini, ini + csz);
      xml = dec.decode(met === 0 ? dados : new Uint8Array(await (inflar || inflarBrowser)(dados)));
      break;
    }
    p += 46 + nl + el + cl;
  }
  if (!xml) throw new Error('documento sem texto');
  return xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n')
    .replace(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g, '\u0001$1\u0002').replace(/<[^>]+>/g, '')
    .replace(/\u0002[^\u0001\n]*?(?=\u0001|\n|$)/g, '').replace(/[\u0001\u0002]/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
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
/* Agrupa os pedaços de texto em linhas pela altura (y). A camada de OCR de digitalizadores põe cada palavra numa altura
   um pouco diferente: a tolerância é de meia altura de letra, para as palavras da mesma linha não ficarem fora de ordem. */
function agrupaLinhas(its) {
  const ls = [];
  its.slice().sort((a, b) => b.y - a.y).forEach(it => {
    const l = ls[ls.length - 1];
    if (l && Math.abs(l.y - it.y) <= Math.max(1.5, Math.min(l.h, it.h) * 0.5)) l.its.push(it);
    else ls.push({y: it.y, h: it.h, its: [it]});
  });
  return ls.map(l => l.its);
}
async function pdfTexto(buf, progresso) {
  const pdfjs = await carregaPdfjs();
  const doc = await pdfjs.getDocument({data: new Uint8Array(buf)}).promise;
  let txt = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    txt += agrupaLinhas(tc.items.filter(it => it.str).map(it => ({x: it.transform[4], y: it.transform[5], w: it.width || 0, h: it.height || Math.abs(it.transform[3]) || 10, s: it.str})))
      .map(linhaPDF).join('\n') + '\n';
  }
  if (txt.replace(/\s/g, '').length < 20) {
    let ocr = '';
    try { ocr = await ocrPdfDoc(doc, progresso); } catch (e) { ocr = ''; }
    if (ocr.replace(/\s/g, '').length < 40) throw new Error('Este PDF não tem texto: parece escaneado (é uma imagem), e a leitura da imagem (OCR) não achou texto legível. Envie o documento em Word (.docx) ou em PDF gerado pelo editor de texto.');
    const t = new String(juntaLinhas(ocr)); t.ocr = true; return t;
  }
  return juntaLinhas(txt);
}
/* O PDF vem quebrado linha a linha; a análise lê por parágrafo. Junta cada linha à seguinte,
   salvo quando a linha fecha frase (. ; : ! ?) sem ser abreviatura, ou quando a próxima abre item de lista. */
const FIM_ABREV = /\b(arts?|fls?|n[ºo°]s?|incs?|al|Sgt|Ten|Cel|Cap|Maj|Of|Cb|Sd|Asp|Cia|Dr|Sr|Exmo|Ex|p|pág|Gen|Cmt|QPBM|QOBM)\.$/i;
function juntaLinhas(txt) {
  const ls = txt.split('\n').map(l => l.replace(/\s+$/, '')).filter(l => l.trim());
  let out = '';
  ls.forEach((l, i) => {
    const prox = ls[i + 1] || '';
    const fecha = /[.;:!?]["”)]?$/.test(l) && !FIM_ABREV.test(l) && !/\.\.\.\)?$|…\)?$/.test(l);
    const abre = /^\s*(?:[a-z]\)|\d{1,2}\.\s|[IVX]{1,4}\s*[–-]\s|[a-h]\.\s+[A-ZÀ-Ý])/.test(prox);
    if (/-$/.test(l) && /^\s*[a-zà-ú]/.test(prox) && !/\s-$/.test(l)) { out += l; return; } // palavra hifenizada
    const segue = /;$/.test(l) && (/^\s*[a-zà-ú]/.test(prox) || /^\s*(?:incisos?|al[ií]neas?|letras?)\b/i.test(prox)) && !abre; // "inciso II;" + "inciso VI ...": a enumeração continua
    out += l + ((fecha && !segue) || abre || !prox ? '\n' : ' ');
  });
  return out;
}

/* ---------- análise ---------- */
const ABREV = /\b(arts?|fls?|n[ºo°]s?|incs?|al|Sgt|Ten|Cel|Cap|Maj|Of|Cb|Sd|Asp|Cia|Dr|Sr|Exmo|Ex|p|pág|Gen|Cmt|QPBM|QOBM)\./gi;
/* frases; os dois-pontos só separam quando não vêm antes de número ("nos números: 07, 98"), e não separam com semDP */
const clausulas = (t, semDP) => t.replace(ABREV, '$1\u2024').split(semDP ? /(?<=[.;])\s+|\n+/ : /(?<=[.;])\s+|(?<=:)\s+(?!\d)|\n+/).map(s => s.replace(/\u2024/g, '.').trim()).filter(Boolean);
function numeros(lista) { return (lista.match(/\d{1,3}/g) || []).map(Number).filter(n => n >= 1 && n <= 113); }
/* Citações de itens do Anexo I: "item 40", "itens 7, 9 e 17", "itens, 09, 78, e 81", "o item, 40,", "itens nºs 07,40",
   e "nos números 9, 78 e 81" / "anexo I nos números 07, 98" (só com o Anexo citado perto). Número seguido de "/" (ano) não conta. */
const NUM = String.raw`0*\d{1,3}(?!\d|\s*\/\s*\d)`;
const LISTA = String.raw`(?:n[ºo°]s?\.?\s*)?${NUM}(?:\s*(?:,\s*e|,|e)\s*${NUM})*`;
const RX_ITENS = new RegExp(String.raw`(\bite(?:m|ns)|\bn[uú]meros?|\bn[ºo°]s\.?)(?:\s*[,:]\s*|\s+)(${LISTA})`, 'gi');
/* descrição entre parênteses depois do número do item vira espaço (mesmo tamanho, para não mudar as posições) */
const semDescricao = c => c.replace(/(\b\d{1,3})(\s*\(\s*[A-Za-zÀ-ÿ"“](?:[^()]|\([^()]{0,80}\)){2,700}\))(?=(\s*)(\d)?)/g, (m, a, b, sp, dig) => a + (dig ? ',' + ' '.repeat(b.length - 1) : ' '.repeat(b.length)));
function citacoesItens(cl) {
  const out = []; const n = norm(cl);
  /* "itens 7 (Retardar ...), 9 (Deixar de ...) e 40 (...)": a descrição entre parênteses depois do número vira espaço
     (mesmo tamanho, para não mudar as posições) e a lista fica "itens 7, 9 e 40" */
  const semDesc = semDescricao(cl);
  for (const m of semDesc.matchAll(RX_ITENS)) {
    if (/^n/i.test(m[1]) && !/anexo|\brde\b|regulamento disciplinar/.test(n.slice(Math.max(0, m.index - 120), m.index + m[0].length + 60))
      && !/\b(?:n|d|a)[oa]s\s*$/.test(n.slice(Math.max(0, m.index - 6), m.index))) continue;
    out.push({index: m.index, fim: m.index + m[0].length, lista: m[2]});
  }
  return out;
}
function romanos(lista) { return (lista.match(/\b(?:VIII|VII|VI|IV|IX|V|III|II|I|X)\b/g) || []).map(r => ROM[r]); }
function polaridade(cl, ini, fim) {
  const n = norm(semDescricao(cl)); let melhor = null; // palavras do texto do item ("não haja tipificação") não dizem se ele foi reconhecido
  /* verbo depois da citação que já tem o seu próprio item logo em seguida ("... quanto ao item 52 e o condeno pelo item 40"):
     vale para esse outro item, não para o atual */
  const outras = citacoesItens(cl).map(c => c.index).filter(i => i >= fim);
  const temObjeto = e => outras.some(i => i >= e && i - e <= 40);
  const busca = (rx, sinal) => { const g = new RegExp(rx.source, 'g'); let m; while ((m = g.exec(n))) {
    const d = m.index + m[0].length <= ini ? ini - (m.index + m[0].length) : m.index >= fim ? (m.index - fim) * 1.5 : 0;
    if (m.index >= fim && /julg\w*\s+(?:parcialmente\s+)?$/.test(n.slice(Math.max(0, m.index - 25), m.index))) continue; // "julgar (im)procedente" vale para o que vem depois
    if (m.index >= fim && temObjeto(m.index + m[0].length)) continue;
    if (d <= 160 && (!melhor || d < melhor.d)) melhor = {d, sinal}; } };
  busca(NEG, -1);
  { const g = new RegExp(POS.source, 'g'); let m; while ((m = g.exec(n))) {
    const neg = /\bnao\b/.test(n.slice(Math.max(0, m.index - 25), m.index));
    const d = m.index + m[0].length <= ini ? ini - (m.index + m[0].length) : m.index >= fim ? (m.index - fim) * 1.5 : 0;
    if (m.index >= fim && /julg\w*\s+(?:parcialmente\s+)?$/.test(n.slice(Math.max(0, m.index - 25), m.index))) continue;
    if (m.index >= fim && temObjeto(m.index + m[0].length)) continue;
    if (d <= 160 && (!melhor || d < melhor.d)) melhor = {d, sinal: neg ? -1 : 1}; } }
  return melhor ? melhor.sinal : 0;
}
/* Punições citadas num texto já normalizado (dispositivo da decisão ou Nota de Punição) */
function penas(base, exigeCtx) {
  if (!exigeCtx) {
    const v = /\b(decid[oi]\w*|aplic(?:o|ar|ando)\b|resolv[oe]\w*|fica (?:detid|pres|impedid|repreendid|advertid))/.exec(base);
    if (v && v.index > 0) { const depois = penas(base.slice(v.index), true === false); if (depois.length) return depois; }
  }
  /* "10 (dez) dias de DETENÇÃO", "pena de REPREENSÃO", "punição disciplinar de prisão", e o erro comum "REPREESÃO" */
  const rxP = /(prisao disciplinar|pres[oa] disciplinarmente|deten[cs]ao disciplinar|detid[oa] disciplinarmente|impedimento disciplinar|impedid[oa] disciplinarmente|(?<=\bdias? de )(?:prisao|deten[cs]ao|impedimento)\b|(?<=\b(?:pena|punicao|sancao)(?: disciplinar)?(?: de| consistente em| na forma de| aplicada)?\s*[:\-–]?\s*)(?:prisao|deten[cs]ao|impedimento)\b|(?:prisao|deten[cs]ao|impedimento)(?=\s+(?:disciplinar\s+)?(?:de|por|pelo prazo de)\s+0?\d)|(?<=\bfica(?:ra)?\s+)(?:detid[oa]|pres[oa]|impedid[oa])\b|repreensao|repreesao|repreendid[oa]|advertencia|advertid[oa]|(?<=(?:^|[\s:;)\-–])(?:[a-e]\)\s*)?)(?:advertir|repreender)(?=\s+(?:o|a|ao)\s))/g;
  const EXT = {um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30};
  /* Todas as punições citadas no dispositivo. Ignora pedido/recurso e a descrição da faixa ("varia da repreensão à detenção").
     Os dias podem vir depois ("por 03 (três) dias", "de 3 (três) dias", "por 3 dias") ou antes ("3 (três) dias de detenção"). */
  const aps = []; let mp;
  rxP.lastIndex = 0;
  while ((mp = rxP.exec(base))) {
    const antes = base.slice(Math.max(0, mp.index - 160), mp.index);
    /* pena que a decisão deixa de aplicar ("deixando de aplicar a pena de advertência", "não cabe a detenção") */
    if (/\b(?:deix\w+\s+de|nao|sem)\s+(?:se\s+)?(?:aplic\w*|impor|cab\w*|imput\w*)\s+(?:\w+\s+){0,4}$/.test(antes.slice(-60))) continue;
    if (/(pedido de|recurso)\s*$/.test(antes.slice(-30)) || /(varia\w*|faixa)\b[^.;:,]{0,40}$/.test(antes)
      || /(advertencia|repreensao|impedimento disciplinar|deten[cs]ao disciplinar)\s+(?:a|ate a?)\s*$/.test(antes)) continue;
    /* busca na nota inteira: só a pena que está sendo aplicada, nunca punição anterior citada */
    const frase = antes.slice(-140).split(/[.;]\s/).pop();
    if (/\b(?:foi|fora|havia sido|ja) punid|punicoes? anteriores?|punicao anterior|anteriormente punid|reincidente (?:com|por|em)|registrad\w* (?:na|em) (?:sua )?ficha|ja (?:sofreu|recebeu)|\bsendo a (?:primeira|segunda|terceira|quarta|ultima|mais recente)|\b(?:a|e a) (?:primeira|segunda|terceira|quarta|quinta|ultima)\s+(?:uma\s+)?(?:pena|punicao|sancao)|\bfoi condenad|\bpor (?:duas|tres|quatro|cinco|\d+) vezes|\bhistorico\b|\bantecedentes?\b|\bregistra\w*\b[^.;]{0,60}\bpunic|\bassentamentos\b|folha de alteracoes|ficha disciplinar|\bconsta(?:m|va)?\b[^.;]{0,40}\b(?:pena|punic)|\bpossu\w+\b[^.;]{0,30}\b(?:pena|punic)/.test(frase)
      && !/\b(?:fica|aplic\w*|decid\w*|pun(?:o|ir)|resolv\w*|impo(?:nho|r))\b/.test(frase.slice(frase.search(/\b(?:foi|fora|havia sido|ja) punid|anterior|reincidente|registrad|ja (?:sofreu|recebeu)|sendo a |historico|antecedente|registra|assentamentos|folha de alteracoes|ficha disciplinar|\bconsta|\bpossu|\b(?:a|e a) (?:primeira|segunda|terceira|quarta|quinta|ultima)\s|\bfoi condenad|\bpor (?:duas|tres|quatro|cinco|\d+) vezes/)))) continue;
    /* frase inteira sobre antecedentes, sem verbo de aplicar ("Antecedentes: impedimento disciplinar de 2 dias, BI nº 45/2019") */
    { const ini = Math.max(antes.lastIndexOf('.'), antes.lastIndexOf(';'), antes.lastIndexOf('\n')), d0 = base.slice(mp.index), f0 = d0.search(/[.;\n]/);
      const sent = antes.slice(ini + 1) + (f0 < 0 ? d0 : d0.slice(0, f0));
      if (/antecedente|historico|anteriorment|\bja (?:foi|fora|sofreu|recebeu|cumpriu)|assentamentos|folha de alteracoes|ficha disciplinar|\bregistra|\bconsta|\bbi n|boletim|punicoes/.test(sent)
        && !/\b(?:fica|aplic\w*|decid\w*|pun(?:o|ir)|impo(?:nho|r)|resolv\w*)\b/.test(sent)) continue; }
    /* linha de histórico com a data antes da pena ("12/03/2015 – impedimento disciplinar – 2 dias") */
    if (/\b\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{2,4}\s*[-–—:,)]?\s*(?:\w+\s+){0,3}$/.test(antes.slice(-40)) && !/\b(?:fica|aplic\w*|decid\w*|pun(?:o|ir)|impo(?:nho|r)|resolv\w*)\b/.test(antes.slice(-40))) continue;
    /* pena seguida da data em que foi aplicada ("detenção, em 27 jul. 11", "prisão em 10/03/2019"): punição antiga do histórico */
    if (/^\W{0,3}[^.;]{0,40}?(?<!contar |partir |prazo )\b(?:em|de|no dia|na data de)\s+\d{1,2}(?:\s*\/\s*\d{1,2}\s*\/\s*\d{2,4}|\s+(?:de\s+)?(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\w*\.?\s*(?:de\s+)?\d{2,4})/.test(base.slice(mp.index + mp[1].length, mp.index + mp[1].length + 80))) continue;
    if (exigeCtx && (!/\b(aplic\w*|decid\w*|resolv\w*|impon\w*|impost\w*|punid[oa]s?|punir|puno|pena|punicao|sancao)\b/.test(frase)
      || /\b(anterior\w*|reincid\w*|ficha|registrad\w*|ja foi punid|fatd n)/.test(frase))) continue;
    const w = mp[1], tipo = /pris|pres/.test(w) ? 'pri' : /deten|detid/.test(w) ? 'det' : /imped/.test(w) ? 'imp' : /repre/.test(w) ? 'rep' : 'adv';
    const dep = base.slice(mp.index + w.length);
    const ext = /^[\s\S]{0,80}?(?:por|de|pelo prazo de)\s+(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta)\b\s*(?:\(\s*0?\d{1,2}\s*\)\s*)?dias?\b/.exec(dep);
    const dm = ext || /^[\s\S]{0,80}?por\s+0?(\d{1,2})\s*\(/.exec(dep) || /^[\s\S]{0,80}?(?:por|de|pelo prazo de)\s+0?(\d{1,2})\s*(?:\([^)]{0,40}\)\s*)?dias?\b/.exec(dep)
      || /\b0?(\d{1,2})\s*(?:\([^)]{0,40}\)\s*)?dias?\s+de\s+(?:punicao\s+de\s+)?$/.exec(antes.slice(-60))
      || /\(\s*0?(\d{1,2})\s*\)\s*dias?\s+de\s+(?:punicao\s+de\s+)?$/.exec(antes.slice(-60))
      || /\b0?(\d{1,2})\s*\(\s*[a-z\s]{2,20}\s+dias?\s*\)\s*de\s+(?:punicao\s+de\s+)?$/.exec(antes.slice(-60))
      || /\b(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta)\s+dias?\s+de\s+$/.exec(antes.slice(-40));
    const dias = ['pri', 'det', 'imp'].includes(tipo) && dm ? (EXT[dm[1]] || Number(dm[1])) : null;
    const item = /^[^.;]{0,80}?\bite(?:m|ns)\s+(?:n[ºo°]\s*)?(\d{1,3})/.exec(dep);
    const ant = aps.find(a => a.tipo === tipo && (a.dias == null || dias == null || a.dias === dias) && !(a.item && item && a.item !== Number(item[1])));
    if (ant) { if (ant.dias == null) ant.dias = dias; continue; }
    aps.push({tipo, dias, item: item ? Number(item[1]) : null});
  }
  return aps;
}
/* Texto com acentos soltos ("REPREENS Ã O", "transgress õ es", "M É DIA"), de PDF gerado de forma irregular: só corrige
   quando o padrão se repete no documento. ã, õ, ç, â, ê, í, ú, ô nunca são palavras sozinhas; depois de á, â, ê, í, ú, ô o pedaço
   seguinte não é colado quando é uma palavra curta comum ("est á de"). */
function juntaAcentos(s) {
  if ((s.match(/[A-Za-z] [ãõçÃÕÇâêíúôéáóÂÊÍÚÔÉÁÓ]+(?= )/g) || []).length >= 2) {
    const PAR = /^(?:de|do|da|dos|das|a|o|e|as|os|em|no|na|um|uma|se|que|por|foi|com|ser|sem|ao|aos|para|nao|não|mais|ja|já|sao|são)$/i;
    /* palavras que terminam na letra acentuada: o pedaço seguinte é outra palavra ("h á outras", "est á presente") */
    const FIM = /^(?:h|j|est|ser|ter|haver|estar|poder|dever|far|dar|voc)[áâêô]$/i;
    /* repetido até estabilizar: o pedaço deixado separado ("h á circunst â ncias") é juntado na volta seguinte */
    for (let i = 0, ant = ''; i < 4 && ant !== s; i++) ant = s, s = s.replace(/([A-Za-zÀ-ÿ]+)((?: [ãõçÃÕÇâêíúôáóÂÊÍÚÔÁÓ]+(?=[ .,;:)!?\n]|$))+)(?: ([A-Za-zÀ-ÿ]+))?(?=( [ãõçâêíúôáóéÃÕÇÂÊÍÚÔÁÓÉ])?)/g,
      /* depois de á/â/ê/ô (que podem terminar palavra: "há", "está", "você"), o pedaço seguinte não é colado quando é palavra curta
         comum ou quando ele mesmo continua com outra letra acentuada solta ("h á circunst â ncias") */
      /* palavra curta comum antes da letra acentuada ("em á rea", "de á gua"): a letra começa a palavra seguinte */
      (m, a, meio, b, seg) => (PAR.test(a) ? a + ' ' + meio.replace(/ /g, '') + (b === undefined ? '' : b) : null) || a + meio.replace(/ /g, '') + (b === undefined ? '' : !/[ãõçíúÃÕÇÍÚ]$/.test(meio) && (PAR.test(b) || FIM.test(a + meio.replace(/ /g, '')) || (seg && b.length > 2)) ? ' ' + b : b));
    s = s.replace(/(^|[^A-Za-zÀ-ÿ])([B-DF-HJ-NP-TV-Zb-df-hj-np-tv-z]) ([éÉ]) ([A-Za-z]{2,})/g, '$1$2$3$4')
      .replace(/([A-Za-z]{2,}) ([éÉ]) ([a-zA-Z])(?![A-Za-zÀ-ÿ])/g, '$1$2$3') // "algu é m"
      /* "Ex é rcito": nenhuma palavra começa com duas consoantes como "rc", então o "é" está no meio da palavra */
      .replace(/([A-Za-z]{2,}) ([éÉ]) ((?![bcdfgptvBCDFGPTV][lrLR]|[clnCLN][hH])[b-df-hj-np-tv-zB-DF-HJ-NP-TV-Z]{2}[A-Za-zÀ-ÿ]*)/g, '$1$2$3');
  }
  /* sempre: "ç" nunca é palavra nem termina palavra, e "ão", "ões", "ães" nunca são palavras sozinhas ("servi ç os", "execuç ão") */
  return s.replace(/([A-Za-z]) ([üÜ]) ?(?=[A-Za-z])/g, '$1$2').replace(/([A-Za-zÀ-ÿ]) ([çÇ])(?=[A-Za-zÀ-ÿ ])/g, '$1$2').replace(/([çÇ]) (?=[A-Za-zÀ-ÿ])/g, '$1')
    .replace(/([A-Za-zÀ-ÿ]) ((?:ã|Ã)(?:o|O|os|OS|e|E|es|ES)|(?:õ|Õ)(?:es|ES|e|E))(?=[\s.,;:)!?]|$)/g, '$1$2');
}
/* Texto com uma ou duas palavras por linha (camada de OCR de digitalizadores, como o CamScanner): as quebras viram espaço,
   menos depois de pontuação seguida de maiúscula (fim de frase). Também junta a lista de itens quebrada antes da descrição
   entre parênteses ("..., 9\n(Deixar de ...)") e a linha que termina em vírgula seguida de número ("itens 7,\n9 e 40"). */
function achata(texto) {
  const ls = texto.split('\n').filter(l => l.trim());
  if (ls.length >= 15) {
    const pal = ls.reduce((a, l) => a + l.trim().split(/\s+/).length, 0) / ls.length;
    if (pal < 2.2) texto = texto.replace(/(\S)[ \t]*\n[ \t]*(?=(\S))/g, (m, a, b) => /[.!?]/.test(a) && /[A-ZÀ-Ý]/.test(b) ? a + '\n' : a + ' ')
      /* letra de subtítulo ("f. Agravantes") fica no começo da linha seguinte, não no fim da frase anterior */
      .replace(/([.;:])[ \t\n]+([a-h]|[A-H](?=\.\n(?:ATENUANTES|AGRAVANTES|D[AO]S?)\b))\.\n(?=[A-ZÀ-Ý])/g, '$1\n$2. ').replace(/[ \t]([a-h])\)[ \t]+(?=[A-ZÀ-Ý])/g, '\n$1) ');
  }
  /* quebra de linha dentro da descrição de um item entre parênteses ("9 (Deixar de cumprir ...\n... da classe) 40 (...)") */
  for (let k = 0, ant = null; k < 10 && ant !== texto; k++) { ant = texto; texto = texto.replace(/(\b\d{1,3}\s*\(\s*[A-Za-zÀ-ÿ"“][^()\n]{0,700})\n(?=[^()]{0,700}\))/g, '$1 '); }
  texto = texto.replace(/([\d,])[ \t]*\n[ \t]*(?=\(\s*[A-Za-zÀ-ÿ"“])/g, '$1 ');
  /* pontuação dentro da descrição do item entre parênteses não fecha a frase (a lista de itens continua depois) */
  texto = texto.replace(/(\b\d{1,3}\s*\()([A-Za-zÀ-ÿ"“](?:[^()]|\([^()]{0,80}\)){2,700})(\))/g, (m, a, b, c) => a + b.replace(/[.;:](?=\s|$)/g, ',').replace(/\s*\n\s*/g, ' ') + c);
  return texto.replace(/,[ \t]*\n[ \t]*(?=\d{1,3}(?![\d.)–—-]))/g, ', ');
}
function analisar(texto, ent, ehNota) {
  const ocrLido = !!(texto && texto.ocr);
  ent = ent || (typeof ENT !== 'undefined' ? ENT : null) || (typeof window !== 'undefined' && window.SYSPAD_CALC ? window.SYSPAD_CALC.ENT : null);
  texto = achata(String(texto));
  const t = juntaAcentos(texto.replace(/ /g, ' ').replace(/[ \t]+/g, ' ')).replace(/\bartigos?\s+(?=\d)/gi, 'art. ')
    /* leitura óptica (OCR) troca o I por l: "art. 20, li" = II, "Ill" = III, só logo depois de art. 19/20 ou de "inciso" */
    .replace(/((?:art\.?\s*(?:19|20)\s*,?\s*(?:inc(?:iso)?s?\.?\s*)?|\bincisos?\s+))(lll|Ill|IIl|IlI|lII|li|Il|lI|ll)\b/g, (m, a, r) => a + r.replace(/[li]/g, 'I'));
  const T = norm(t).replace(/\bnao (ha|houve|existem|incidem|se verificam) (circunstancias )?(atenuantes?|agravantes?) (?:nem|ou|e) (?:circunstancias )?(atenuantes?|agravantes?)/g, "nao $1 $3; nao $1 $4")
    .replace(/\bsem (?:circunstancias )?(atenuantes|agravantes),? (?:nem|ou|e) (?:circunstancias )?(atenuantes|agravantes)/g, 'sem $1; sem $2');
  let ic = -1; const rc = /\b(conclusao|decido\s*:|resolvo\s*:|ante o exposto|diante do exposto|isto posto|posto isso|pelo exposto|(?:em )?face (?:a|ao) exposto)/g; let mm;
  while ((mm = rc.exec(T))) ic = mm.index;
  if (ic < 0) { const rf = /\b(decido|resolvo|dispositivo)\b/g; while ((mm = rf.exec(T))) ic = mm.index; }
  const concl = ic >= 0 ? t.slice(ic) : '', corpo = ic >= 0 ? t.slice(0, ic) : t;
  const r = {itens: [], afastados: [], tamanho: null, agr: [], ate: [], prep: 'arit', motivo: '', ligacao: null, comportamento: null, aplicada: null, avisos: []};
  if (ocrLido) r.avisos.push(AVISO_OCR);

  /* itens do Anexo I */
  const score = new Map();
  const somar = (txt, pesoPos, pesoNeg) => {
    for (const cl of clausulas(txt)) {
      const n = norm(cl);
      if (/em tese|in thesi/.test(n) && !ehNota) continue; // na Nota de Punição, os itens citados são os da punição, mesmo com "in thesi"
      for (const m of citacoesItens(cl)) {
        const depois = cl.slice(m.fim, m.fim + 40);
        if (/^\s*(?:,\s*)?(?:d[oa]s?\s+)?(?:art|§|inciso|al[ií]nea|parte|documento|despacho|relat|boletim|of[ií]cio|memorando|requerimento|termo|portaria|lei|decreto|edital|nota)/i.test(depois) && !/^\s*(?:,\s*)?(?:d[oa]s?\s+)?anexo/i.test(depois)) continue;
        /* "item 2 desta decisão", "item 3 acima": item do próprio documento, não do Anexo I */
        if (/^\s*(?:,\s*)?(?:dest[ae]|dess[ae]|daquel[ae]|da presente|do presente|acima|abaixo|supra|anterior|seguinte|precedente|retro)\b/i.test(depois)) continue;
        const ctxAnexo = /anexo|\brde\b|regulamento|transgress/.test(norm(cl.slice(Math.max(0, m.index - 150), m.fim + 80)));
        const s = polaridade(cl, m.index, m.fim);
        for (const k of numeros(m.lista)) {
          const v = score.get(k) || {pos: 0, neg: 0, vistos: 0};
          v.vistos++; if (s > 0) v.pos += pesoPos; if (s < 0) v.neg += pesoNeg; if (ctxAnexo) v.anexo = true;
          score.set(k, v);
        }
      }
    }
  };
  somar(concl, 3, 3); somar(corpo, 1, 2);
  /* Itens listados com o texto do Anexo I: "9. Deixar de punir ..." ou "78 – Faltar ...". Só conta quando o texto
     que segue o número é o do próprio item (as primeiras palavras batem), para não confundir com outras listas numeradas. */
  const LISTA_ENT = ent || [];
  /* Esses itens listados só completam a leitura: os do corpo (portaria, imputação, transcrição da acusação) só contam
     se a decisão não cita nenhum item reconhecido do jeito comum ("item 40", "itens 7, 9 e 40"). Na Nota de Punição, a lista
     discriminada é a das transgressões punidas, e conta sempre. */
  const temExplicito = [...score.values()].some(v => v.pos > v.neg && v.anexo); // item solto, sem Anexo/RDE/transgressão por perto, não derruba a leitura da lista
  if (LISTA_ENT.length) for (const [txt, pp, pn] of (temExplicito && !ehNota ? [[concl, 3, 3]] : [[corpo, 1, 2], [concl, 3, 3]])) {
    const nt = norm(txt); let fimLista = -1, sgLista = 0;
    for (const m of nt.matchAll(/(?:^|[\s(;:])0*(\d{1,3})\s*(?:\.|\)|-|–|—)\s+(?=([a-z][^\n]{12,60}))/g)) {
      const k = Number(m[1]); if (k < 1 || k > 113) continue;
      const e = LISTA_ENT.find(x => x.n === k); if (!e) continue;
      const ini = norm(e.t).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 4).join(' ');
      const aqui = m[2].replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
      if (ini.length < 8 || !aqui.startsWith(ini)) continue;
      /* itens seguidos de uma mesma lista: o sinal é o do primeiro (o texto de um item, como "rejeitado", não vale para o seguinte) */
      const pos = m.index + m[0].search(/\d/), ini0 = nt.lastIndexOf('\n', pos) + 1;
      let sg;
      if (fimLista >= 0 && ini0 - fimLista <= 2) sg = sgLista;
      else {
        const jan = nt.slice(Math.max(0, m.index - 200), m.index + m[0].length);
        const it = Math.max(jan.lastIndexOf('em tese'), jan.lastIndexOf('in thesi'));
        /* "em tese" antes da lista, sem verbo de reconhecimento depois dele: a lista é transcrição da imputação */
        sg = it >= 0 && !ehNota && !POS.test(jan.slice(it, jan.length - m[0].length)) ? 'tese' : polaridade(jan, jan.length - m[0].length, jan.length);
      }
      const fimL = nt.indexOf('\n', pos); fimLista = fimL < 0 ? nt.length : fimL; sgLista = sg;
      if (sg === 'tese') continue; // transcrição que segue uma citação "em tese"/"in thesi": não é item reconhecido
      const v = score.get(k) || {pos: 0, neg: 0, vistos: 0};
      v.vistos++; if (sg < 0) v.neg += pn; else v.pos += pp;
      score.set(k, v);
    }
  }
  for (const [k, v] of [...score.entries()].sort((a, b) => a[0] - b[0])) {
    if (v.pos > v.neg) r.itens.push(k); else if (v.neg > 0) r.afastados.push(k);
  }
  if (!r.itens.length && score.size) { r.itens = [...score.keys()].filter(k => !r.afastados.includes(k)).sort((a, b) => a - b); if (r.itens.length) r.avisos.push('Não ficou claro quais itens foram reconhecidos: marquei os citados sem afastamento. Confira.'); }

  /* tamanho */
  const rxT = /(natureza|classificad\w*(?:\s+como)?|classific\w*\s+(?:a\s+)?transgress\w*\s+como(?:\s+de\s+natureza)?)\s*[:\-]?\s*(?:de\s+natureza\s+)?["“]?(leve|media|grave)\b/g;
  const achaT = s => { let m, u = null; const g = new RegExp(rxT.source, 'g'); while ((m = g.exec(norm(s)))) u = m[2]; return u; };
  const rxT2 = /transgress\w*\s+(?:disciplinar\s+)?(?:de natureza\s+|como\s+)?["“']?(leve|media|grave)\b/;
  r.tamanho = achaT(concl) || (rxT2.exec(norm(concl)) || [])[1] || achaT(corpo)
    || (/transgress\w*\s+(?:disciplinar\s+)?(?:de natureza\s+|como\s+)?["“'](leve|media|grave)["”']/.exec(norm(corpo)) || [])[1] || null; // transgressão disciplinar “leve”
  /* tamanho por item: só quando a mesma frase cita um único item e um único tamanho (a conclusão prevalece) */
  r.tamanhos = {};
  const rxTI = /(?:natureza|classificad\w*(?:\s+como)?(?:\s+de\s+natureza)?|classific\w*\s+(?:a\s+)?transgress\w*\s+como(?:\s+de\s+natureza)?)\s*[:\-]?\s*["“]?(leve|media|grave)\b/g;
  for (const txt of [corpo, concl]) for (const cl of clausulas(txt)) {
    const n = norm(cl);
    const tams = [...new Set([...n.matchAll(rxTI)].map(m => m[1]))];
    if (tams.length > 1) {
      /* "o item 40 é de natureza média e o item 15, de natureza leve": pares item → tamanho, na ordem, um a um */
      const tk = [...[...n.matchAll(/\bite(?:m|ns)\s*,?\s+(?:n[ºo°]s?\.?\s*)?(\d{1,3})(\s*(?:,\s*e|,|e)\s*\d{1,3})?/g)].map(m => ({i: m.index, it: m[2] ? null : Number(m[1])})),
        ...[...n.matchAll(rxTI)].map(m => ({i: m.index, tam: m[1]}))].sort((a, b) => a.i - b.i);
      const pares = [];
      for (let k = 0; k + 1 < tk.length; k += 2) { if (!tk[k].it || !tk[k + 1].tam) { pares.length = 0; break; } pares.push([tk[k].it, tk[k + 1].tam]); }
      if (pares.length && pares.length * 2 === tk.length) pares.forEach(([it, tam]) => { if (r.itens.includes(it)) r.tamanhos[it] = tam; });
      else r.tamAmbiguo = true;
      continue;
    }
    if (tams.length !== 1) continue;
    const its = new Set();
    for (const m of citacoesItens(cl)) numeros(m.lista).forEach(k => its.add(k));
    const doc = [...its].filter(k => r.itens.includes(k));
    if (its.size === 1 && doc.length === 1) r.tamanhos[doc[0]] = tams[0];
  }
  /* Classificação declarada pela autoridade ("CLASSIFICO a conduta como transgressão de natureza MÉDIA", "classifico a sua conduta
     como LEVE"): vale para a conduta inteira e prevalece sobre a classificação-base dos itens. A da conclusão prevalece. Se a frase
     cita um único item, vale só para ele. */
  const rxDecl = /\b(?:re)?classific(?:o|a-se|am-se|ando|amos|ou|ar)\b([^;]{0,200}?)\b(leve|media|grave)\b/g;
  for (const [txt, so1] of [[corpo, true], [concl, false]]) for (const cl of clausulas(txt, true)) {
    const n = norm(cl);
    for (const m of n.matchAll(rxDecl)) {
      if (so1 && !/^(?:re)?classifico\b/.test(m[0])) continue;
      if (/\bnao\s+(?:\S+\s+){0,2}$/.test(n.slice(Math.max(0, m.index - 20), m.index))) continue;
      const its = new Set(); citacoesItens(cl).forEach(c => numeros(c.lista).forEach(k => its.add(k)));
      if (its.size === 1 && r.itens.includes([...its][0])) { r.tamanhos[[...its][0]] = m[2]; continue; }
      if (its.size > 1) continue;
      r.tamDecl = m[2];
    }
  }
  /* dispositivo que qualifica a transgressão entre aspas ("transgressão disciplinar “leve”"): é a classificação da autoridade */
  if (!r.tamDecl) for (const cl of [...clausulas(concl, true), ...clausulas(corpo, true)]) {
    /* aspa de abertura basta ("transgressão disciplinar "leve infringindo ..."); itens do próprio documento ("item 2 desta decisão") não contam */
    const m = /transgress\w*\s+(?:disciplinar\s+)?(?:de natureza\s+|como\s+)?["“'](leve|media|grave)\b/.exec(norm(cl));
    const its = new Set(); citacoesItens(cl).forEach(c => numeros(c.lista).forEach(k => { if (r.itens.includes(k)) its.add(k); }));
    if (m && its.size <= 1) { if (its.size === 1 && r.itens.includes([...its][0])) r.tamanhos[[...its][0]] = m[1]; else if (!its.size) r.tamDecl = m[1]; }
  }
  /* Nota de Punição (ou campo "Da classificação:") com um só tamanho e sem tamanho por item: é a classificação da conduta inteira */
  if (!r.tamDecl && r.tamanho && !r.tamAmbiguo && !Object.keys(r.tamanhos).length && (ehNota || /\bclassificacao\s*:\s*[^.;\n]{0,40}\b(?:leve|media|grave)\b/.test(norm(t)))) r.tamDecl = r.tamanho;
  if (r.tamDecl) r.tamanho = r.tamDecl;
  if (r.tamanho) {
    const fr = clausulas(t).map(c => c.trim());
    const i = fr.findIndex(c => new RegExp('(classific\\w*.{0,40}|natureza\\s+)' + r.tamanho).test(norm(c)));
    const mesma = i >= 0 ? /(?:porque|pois|em razao d[aoe]s?|uma vez que)\s+(.*)$/i.exec(fr[i]) : null;
    const just = fr.slice(i + 1, i + 3).filter(c => /^(nao e|porque|pois|em razao)/.test(norm(c)));
    r.motivoTamanho = (mesma ? mesma[1] : just.join(' ')).replace(/\.$/, '');
  }

  /* agravantes e atenuantes */
  const AGR_N = [['a1', /mau comportamento/], ['a2', /pratica simultanea|conexao de duas ou mais/], ['a3', /reincid/], ['a4', /conluio/], ['a5', /abus\w*(?:\s+o\s+transgressor)?\s+d[ae]\s+(?:sua\s+)?autoridade/],
    ['a6', /durante (?:o|a execucao d[oe]) servico|estar de servico|em servico\b/], ['a7', /presenca de subordinad/], ['a8', /premedit/], ['a9', /presenca da tropa|presenca de tropa/], ['a10', /presenca de publico|presenca do publico|em publico/]];
  const ATE_N = [['t1', /bom comportamento|comportamento (?:bom|otimo|excepcional)/], ['t2', /relevancia de servicos|servicos relevantes|servicos prestados/], ['t3', /evitar mal maior/], ['t4', /defesa propria|defesa de direitos|defesa de seus direitos/], ['t5', /falta de pratica|pouca pratica/]];
  const VI = {a: 'a6', b: 'a7', c: 'a8', d: 'a9', e: 'a10'};
  const pos = {agr: new Set(), ate: new Set()}, neg = {agr: new Set(), ate: new Set()};
  /* Listas de circunstâncias em linhas separadas ("São circunstâncias atenuantes:" / "1 - Bom Comportamento"): as linhas da lista
     entram no mesmo bloco do título. Só entram linhas cujo texto é o de uma circunstância do tipo do título (ou um título de inciso
     terminado em ":" e alíneas "a)"), para não puxar parágrafos vizinhos. Lista com todas as circunstâncias é transcrição do artigo. */
  /* cada título de lista ("São circunstâncias agravantes:") começa uma linha, mesmo quando o texto veio numa linha só */
  const linhas = t.split(/\n+/).flatMap(l => l.split(/(?<=[.;])\s+(?=[^.;:\n]{0,40}\b(?:agravantes?|atenuantes?)\b[^.;:\n]{0,60}:)/i)), blocos = [];
  let semAgrLista = false;
  for (let i = 0; i < linhas.length; i++) {
    let nb = norm(linhas[i]);
    let ehA = /agravantes?\b/.test(nb), ehT = /atenuantes?\b/.test(nb);
    /* subtítulo "e. Atenuantes:" / "f) Agravantes -": o tipo é o do subtítulo, mesmo que o texto da linha cite os dois */
    /* com letra ou número de subtítulo, os dois-pontos são dispensáveis ("f. Agravantes Considerando ...") */
    const sub = /^\s*(?:[a-z]\s*[.)]|\d{1,2}\s*[.)]|[ivx]{1,4}\s*[-–.)])?\s*(?:das?\s+|circunstancias\s+)?(atenuantes?|agravantes?)\b\s*[:\-–]/.exec(nb)
      || /^\s*(?:[a-z]|\d{1,2})\s*[.)]\s*(?:das?\s+|circunstancias\s+)?(atenuantes?|agravantes?)\b(?!\s+(?:do|da|de|dos|das|previstas?|reconhecidas?)\b)/.exec(nb);
    if (sub) { ehA = /agrav/.test(sub[1]); ehT = !ehA; }
    /* linha que traz outras frases antes do título da lista ("Não há atenuantes. São circunstâncias agravantes: III - ..."):
       o tipo é o da frase do título, e as frases anteriores seguem como texto comum */
    const mTit = /(agravantes?|atenuantes?)\b[^.;]{0,60}:/i.exec(linhas[i]);
    if (mTit && ehA && ehT) {
      const ini = Math.max(linhas[i].lastIndexOf('.', mTit.index), linhas[i].lastIndexOf(';', mTit.index)) + 1;
      const tit = norm(linhas[i].slice(ini, mTit.index + mTit[0].length));
      if (ini > 0 && /agravante/.test(tit) !== /atenuante/.test(tit)) {
        blocos.push({txt: linhas[i].slice(0, ini)}); linhas[i] = linhas[i].slice(ini); nb = norm(linhas[i]);
        ehA = /agravantes?\b/.test(nb); ehT = /atenuantes?\b/.test(nb);
      }
    }
    if (ehA !== ehT && (sub || /(?:agravantes?|atenuantes?)\b[^.;]{0,60}:/.test(nb))) {
      const RX = ehA ? AGR_N : ATE_N, jun = [linhas[i]]; let achou = 0, j = i + 1;
      if (j < linhas.length && /^\s*(?:\d{1,2}\s*[-–).]\s*)?(?:nao ha|nao houve|nao constam?|nenhuma|inexist|nao se verifica)/.test(norm(linhas[j]))) { if (ehA) semAgrLista = true; blocos.push({txt: linhas[i] + ' ' + linhas[j]}); i = j; continue; }
      let intro = 0;
      for (; j < linhas.length && j <= i + 10; j++) {
        const nl = norm(linhas[j]).trim(), corpoL = nl.replace(/^(?:\d{1,2}|[ivx]{1,4}|[a-e])\s*[-–—).]\s*/, '');
        /* inciso da lista cujo texto é do tipo do título vale mesmo quando a linha seguinte (outra frase) veio colada nele */
        /* o título repetido na linha seguinte ("Circunstâncias agravantes:" / "De acordo com o artigo 20 ..., são circunstâncias
           agravantes: a reincidência ...") continua a mesma lista */
        const outro = ehA ? /atenuante/ : /agravante/, mesmo = ehA ? /agravantes?\b[^.;]{0,60}:/ : /atenuantes?\b[^.;]{0,60}:/;
        if (mesmo.test(nl) && !outro.test(nl)) { const dp = nl.slice(nl.search(mesmo)).replace(/^[^:]*:/, ''); if (RX.some(([, rx]) => rx.test(dp))) achou++; jun.push(linhas[j]); continue; }
        if (/agravante|atenuante/.test(nl) && !(/^(?:[ivx]{1,4}|\d{1,2})\s*[-–—).]/.test(nl) && RX.some(([, rx]) => rx.test(corpoL.slice(0, 80))))) break;
        /* subtítulo ("e. Atenuantes:") seguido de uma ou duas frases de introdução ("Em conformidade com o Art. 19 do RDE,
           considerando ...") antes dos incisos: a introdução não entra na lista nem a encerra */
        /* frase que já traz o texto de uma circunstância ("a reincidência de transgressão, ... uma III - advertência") não é introdução */
        if (sub && !achou && jun.length === 1 && intro < 2 && !/^(?:[ivx]{1,4}|\d{1,2}|[a-z])\s*[-–—).]/.test(nl) && !RX.some(([, rx]) => rx.test(nl))
          && !/\b(?:fica|decido|aplico|classific|puno|nao ha|nao houve|nenhuma|inexist)/.test(nl)
          && linhas.slice(j + 1, j + 3 - intro).some(l => /^(?:[ivx]{1,4}|\d{1,2})\s*[-–—).]/.test(norm(l).trim()))) { intro++; continue; }
        /* número do inciso que não corresponde ao texto ("V - ter praticado a transgressão: a) durante..." é o VI, a): vale o texto */
        const nr = /^([ivx]{1,4})\s*[-–—).]/.exec(nl);
        const corpoLinha = corpoL;
        if (nr && ROM[nr[1].toUpperCase()]) {
          /* só o texto deste inciso (a linha pode trazer os seguintes: "II - ...; VI - ter praticado ...") */
          const corpoL = corpoLinha.split(/;\s*(?=[ivx]{1,4}\s*[-–—).])/)[0];
          const k = ROM[nr[1].toUpperCase()], ids = RX.filter(([, rx]) => rx.test(corpoL.slice(0, 80))).map(([id]) => id);
          const certo = ehA ? (k === 6 ? /^a(?:[6-9]|10)$/ : new RegExp('^a' + k + '$')) : new RegExp('^t' + k + '$');
          if ((ids.length && !ids.some(id => certo.test(id))) || (ehA && k !== 6 && /praticado a transgressao/.test(corpoL)))
            r.avisos.push(`A lista de ${ehA ? 'agravantes' : 'atenuantes'} numera como inciso ${nr[1].toUpperCase()} um texto de outro inciso ("${linhas[j].trim().slice(0, 60)}"). Segui o texto. Confira no passo 3.`);
        }
        if (RX.some(([, rx]) => rx.test(corpoL.slice(0, 80)))) {
          /* frase seguinte colada no inciso sem ponto ("... de outrem O acusado não possui agravantes"): ganha o ponto que faltou */
          let lj = linhas[j]; const io = lj.search(ehA ? /atenuante/i : /agravante/i);
          if (io > 0) { const k = lj.slice(0, io).search(/\s[A-ZÀ-Ý][^\s]*(?:\s+[a-zà-ÿ][^\s]*)*\s*$/); if (k > 0 && !/[.;]\s*$/.test(lj.slice(0, k))) lj = lj.slice(0, k) + '.' + lj.slice(k); }
          achou++; jun.push(lj); continue;
        }
        /* número de inciso deslocado pelo OCR para o fim do texto legal ("... tenha sido uma" / "III - advertência;"): pedaço curto, segue a lista */
        if ((achou || RX.some(([, rx]) => rx.test(norm(jun[jun.length - 1])))) && /^[ivx]{1,4}\s*[-–—).]\s*[^:]{1,25}[;.]?$/.test(nl)) { jun.push(linhas[j]); continue; }
        if (/\b(?:fica|decido|aplic|classific|puni)/.test(nl)) break;
        if (/^(?:[ivx]{1,4}|\d{1,2})\s*[-–—).]\s*[^:]{3,60}:/.test(nl) || /^[a-e]\s*\)/.test(nl)) { jun.push(linhas[j]); if (RX.some(([, rx]) => rx.test(nl))) achou++; continue; }
        break;
      }
      if (achou >= (ehA ? 6 : 5)) { r.avisos.push(`A ${ehA ? 'lista de agravantes' : 'lista de atenuantes'} parece transcrever o artigo inteiro: não marquei nenhuma por ela. Confira no passo 3.`); i = j - 1; continue; }
      if (achou) { blocos.push({txt: jun.join('; '), lista: ehA ? 'A' : 'T'}); i = j - 1; continue; }
      /* a própria linha do título traz a lista ("são circunstâncias agravantes: III - a reincidência...; VI - ... a) Durante...") */
      const depoisDoisPontos = sub && !/^[^:]*(?:agravantes?|atenuantes?)\b[^.;]{0,60}:/.test(nb) ? nb.slice(sub.index + sub[0].length)
        : nb.slice(nb.search(/(?:agravantes?|atenuantes?)\b[^.;]{0,60}:/)).replace(/^[^:]*:/, '');
      const naLinha = RX.filter(([, rx]) => rx.test(depoisDoisPontos)).length;
      if (naLinha >= (ehA ? 6 : 5)) { r.avisos.push(`A ${ehA ? 'lista de agravantes' : 'lista de atenuantes'} parece transcrever o artigo inteiro: não marquei nenhuma por ela. Confira no passo 3.`); continue; }
      if (naLinha) { blocos.push({txt: linhas[i], lista: ehA ? 'A' : 'T'}); continue; }
    }
    blocos.push({txt: linhas[i]});
  }
  for (const {txt: par0, lista} of blocos) {
    const par = par0.replace(/;\s*(?=incisos?\b)/gi, ', '); // "art. 20, inciso III; inciso V"
    const P = norm(par);
    const temA = /agravante|art\.?\s*20\b/.test(P), temT = /atenuante|art\.?\s*19\b/.test(P);
    if (!temA && !temT) continue;
    /* "reconheço a atenuante do art. 19, I, mas não a do inciso II": a parte depois de "mas/porém/todavia/contudo/entretanto"
       tem polaridade própria; se não diz o tipo (agravante/atenuante), herda o da parte anterior */
    const cls = clausulas(par).flatMap(c => c.split(/,?\s+(?=(?:mas|por[eé]m|todavia|contudo|entretanto)\b)/i));
    let tipoAnt = null;
    for (let ci = 0; ci < cls.length; ci++) {
      const cl = cls[ci], seg = norm(cls.slice(ci + 1).join(' ')).trim();
      /* pedido da defesa que a autoridade rejeita na cláusula seguinte ("..., o que não se acolhe") */
      const rejeitadaDepois = /^[\s,;]*(?:o que|o qual|pedido que|tese que)\s+(?:nao\s+(?:se\s+)?(?:acolh|procede|merece|prospera|reconhe)|se\s+(?:rejeita|indefere)|(?:rejeito|indefiro))/.test(seg);
      const n = norm(cl), negada = rejeitadaDepois || /^(?:mas|porem|todavia|contudo|entretanto)\s+(?:nao|sem|afast|rejeit|deixo)\b/.test(n) || /\bnao\s+(?:se\s+)?(?:reconhec|incide|ha\b|houve|se aplica|configur|caracteriz|possui|existe|existem|vislumbr|verific|constam?\b|estao presentes|esta presente|incidem)|\bnenhuma (?:circunstancia )?(?:agravante|atenuante)|\binexist|\bausen[ct]|afast|deixa de (?:se\s+)?reconhecer|rejeit|nao\s+(?:se\s+)?acolh|indefir/.test(n);
      const alvo = negada ? neg : pos;
      /* incisos citados sem o artigo ao lado ("agravantes do inciso II e III", "inciso VI, alíneas a e b"): valem para o tipo
         citado na frase, se a frase fala só de agravantes (art. 20) ou só de atenuantes (art. 19). Inciso de outro artigo não conta. */
      let fA = /agravante|art\.?\s*20\b/.test(n), fT = /atenuante|art\.?\s*19\b/.test(n);
      if (!fA && !fT && tipoAnt && /^(?:mas|por[eé]m|todavia|contudo|entretanto)\b/.test(n)) { fA = tipoAnt === 'A'; fT = tipoAnt === 'T'; }
      tipoAnt = fA !== fT ? (fA ? 'A' : 'T') : null;
      if (fA !== fT) for (const m of cl.matchAll(/\b(?:incisos?|inc\.)\s*((?:VIII|VII|VI|IV|IX|V|III|II|I|X)\b(?:\s*(?:,\s*e|,|e)\s*(?:VIII|VII|VI|IV|IX|V|III|II|I|X)\b)*)((?:\s*,?\s*(?:d?[ao]s?\s+)?(?:al[ií]neas?|letras?)\s*(?:["“'(]?[a-e]\b["”')]?(?:\s*(?:,\s*e|,|e)\s*)?)+)?)/gi)) {
        const antes = norm(cl.slice(Math.max(0, m.index - 25), m.index)), depois = norm(cl.slice(m.index + m[0].length, m.index + m[0].length + 25));
        const artAntes = /art\.?\s*(\d+)\s*,?\s*(?:§\s*\d+\S*\s*,?\s*)?$/.exec(antes), artDep = /^\s*,?\s*(?:d[oa]\s+)?art\.?\s*(\d+)/.exec(depois);
        const art = artAntes ? artAntes[1] : artDep ? artDep[1] : null;
        if (art && art !== (fA ? '20' : '19')) continue;
        const al = m[2].replace(/al[ií]neas?|letras?/gi, ''), q = [...al.matchAll(/["“'(]\s*([a-e])\s*["”')]/gi)].map(x => x[1].toLowerCase());
        const rs = romanos(m[1].toUpperCase()), letras = (q.length ? q : al.split(/,|\s+e\s+/i).map(x => x.trim()).filter(x => /^[a-e]$/i.test(x))).map(x => x.toLowerCase());
        if (fA) rs.forEach(k => { if (k >= 1 && k <= 5) alvo.agr.add('a' + k); if (k === 6) letras.forEach(l => alvo.agr.add(VI[l])); });
        else rs.forEach(k => { if (k >= 1 && k <= 5) alvo.ate.add('t' + k); });
      }
      if (temA || /agravante|art\.?\s*20\b/.test(n)) {
        for (const m of cl.matchAll(/art\.?\s*20\s*,?\s*(?:inc(?:iso)?s?\.?\s*)?((?:[^;.)]|;(?=\s*inc)){0,90})/gi)) {
          let ult = 0;
          for (const tk of m[1].matchAll(/\b(VIII|VII|VI|IV|IX|V|III|II|I|X)\b(?:\s*,\s*([a-eA-E])\b)?|(?:al[ií]neas?|letras?)\s*["“']?([a-eA-E])\b["”']?((?:\s*(?:,\s*e|,|\se)\s*["“']?[a-eA-E]\b(?!\s+(?:inc|al[ií]n|art|letra))["”']?)*)|["“'(]([a-eA-E])["”')]/gi)) {
            if (tk[1]) { ult = ROM[tk[1].toUpperCase()]; if (ult >= 1 && ult <= 5) alvo.agr.add('a' + ult); if (ult === 6 && tk[2]) alvo.agr.add(VI[tk[2].toLowerCase()]); }
            else {
              const ls = [tk[3] || tk[5], ...[...(tk[4] || '').matchAll(/["“']?([a-eA-E])\b(?!\s+(?:inc|al[ií]n|art|letra))/g)].map(x => x[1]).filter((x, k, a) => !/^e$/i.test(x) || k === a.length - 1)];
              if (ult === 6) ls.filter(Boolean).forEach(l => alvo.agr.add(VI[l.toLowerCase()]));
            }
          }
        }
        for (const m of cl.matchAll(/(?:incisos?|itens?|agravantes?)\s+((?:VIII|VII|VI|IV|IX|V|III|II|I|X)(?:\s*(?:,|e)\s*(?:VIII|VII|VI|IV|IX|V|III|II|I|X))*)\s*,?\s*(?:d[oa]\s+)?art\.?\s*20\b/gi)) romanos(m[1]).forEach(k => { if (k >= 1 && k <= 5) alvo.agr.add('a' + k); });
        if (/agravante/.test(n) || lista === 'A') AGR_N.forEach(([id, rx]) => { if (rx.test(n)) alvo.agr.add(id); });
      }
      if (temT || /atenuante|art\.?\s*19\b/.test(n)) {
        for (const m of cl.matchAll(/art\.?\s*19\s*,?\s*(?:inc(?:iso)?s?\.?\s*)?((?:IV|V|III|II|I)\b(?:\s*(?:,\s*e|,|e)\s*(?:IV|V|III|II|I)\b)*)/gi)) romanos(m[1]).forEach(k => k <= 5 && alvo.ate.add('t' + k));
        for (const m of cl.matchAll(/(?:incisos?|itens?|atenuantes?)\s+((?:IV|V|III|II|I)(?:\s*(?:,|e)\s*(?:IV|V|III|II|I))*)\s*,?\s*(?:d[oa]\s+)?art\.?\s*19\b/gi)) romanos(m[1]).forEach(k => k <= 5 && alvo.ate.add('t' + k));
        if (/atenuante/.test(n) || temT) {
          ATE_N.forEach(([id, rx]) => { if (rx.test(n) && (temT || /atenuante/.test(n))) alvo.ate.add(id); });
          if (negada) for (const m of cl.matchAll(/inciso\s+((?:IV|V|III|II|I))\b/g)) neg.ate.add('t' + ROM[m[1]]);
        }
      }
    }
  }
  /* "Não há circunstâncias agravantes", "não possui agravantes", "sem agravantes": a decisão nega todas */
  r.semAgr = /\b(?:nao\s+(?:ha|houve|possui|possuia|existem?|incidem?|incide|constam?|se verificam?|se vislumbram?|foram (?:verificadas|reconhecidas|identificadas)|se reconhecem|ha que se falar em)\s+(?:quaisquer\s+|nenhuma\s+)?(?:circunstancias?\s+)?agravantes?|sem\s+(?:circunstancias?\s+)?agravantes|nenhuma\s+(?:circunstancia\s+)?agravante|inexist\w*\s+(?:de\s+)?(?:circunstancias?\s+)?agravantes?|ausen\w*\s+(?:de\s+)?(?:circunstancias?\s+)?agravantes?)\b/.test(T);
  if (semAgrLista) r.semAgr = true;
  r.agr = [...pos.agr].filter(x => !neg.agr.has(x)).sort((a, b) => +a.slice(1) - +b.slice(1));
  r.ate = [...pos.ate].filter(x => !neg.ate.has(x)).sort((a, b) => +a.slice(1) - +b.slice(1));
  if (r.semAgr && r.agr.length) r.semAgr = false; // nega só algumas: vale o que foi reconhecido
  if (r.agr.includes('a1') && r.ate.includes('t1')) r.ate = r.ate.filter(x => x !== 't1');
  /* leitura incompleta: o texto fala em atenuante/agravante, mas nenhuma foi identificada e nenhuma foi negada */
  const NEGA = tipo => new RegExp(`\\b(?:nao\\s+(?:ha|houve|possui|existem?|incidem?|constam?|se verificam?|se vislumbram?|foram (?:verificadas|reconhecidas|identificadas)|se reconhecem?|se acolhe)\\s+(?:quaisquer\\s+|nenhuma\\s+|outras\\s+)?(?:circunstancias?\\s+)?${tipo}s?|sem\\s+(?:circunstancias?\\s+)?${tipo}s|nenhuma\\s+(?:circunstancia\\s+)?${tipo}|inexist\\w*\\s+(?:de\\s+)?(?:circunstancias?\\s+)?${tipo}s?|ausen\\w*\\s+(?:de\\s+)?(?:circunstancias?\\s+)?${tipo}s?)`);
  const falaAte = /\batenuantes?\b|\bart\.?\s*19\b/.test(T), falaAgr = /\bagravantes?\b|\bart\.?\s*20\b/.test(T);
  if (falaAte && !r.ate.length && !r.avisos.some(a => /lista de atenuantes parece transcrever/.test(a)) && !NEGA('atenuante').test(T)) r.avisos.push('O texto fala em atenuante (art. 19 do RDE), mas não identifiquei qual inciso foi reconhecido. Confira e marque no passo 3.');
  /* "sendo reincidente" sem citar a agravante: avisa (não marca sozinho) */
  if (!r.agr.includes('a3')) for (const m of T.matchAll(/reincid\w*/g)) {
    const jan = T.slice(Math.max(0, m.index - 70), m.index + 40);
    if (/\b(?:nao|sem|afast\w*|cancelad\w*|inexist\w*|primari\w*|deixo de|rejeit\w*)\b/.test(jan)) continue;
    if (/em tese|in thesi|alega|pede|requer/.test(jan)) continue;
    if (/(?:^|[\s;:])(?:[ivx]{1,4}|\d{1,2})\s*[-–—)]\s*(?:a\s+)?$/.test(T.slice(Math.max(0, m.index - 12), m.index))) continue; // transcrição do art. 20 ("III - a reincidência")
    r.avisos.push('O texto fala em reincidência, mas não identifiquei a agravante do art. 20, III. Confira e marque no passo 3.'); break;
  }
  if (falaAgr && !r.agr.length && !r.semAgr && !r.avisos.some(a => /lista de agravantes parece transcrever/.test(a)) && !NEGA('agravante').test(T)) r.avisos.push('O texto fala em agravante (art. 20 do RDE), mas não identifiquei qual inciso foi reconhecido. Confira e marque no passo 3.');

  /* preponderância */
  const fr = clausulas(t);
  const ip = fr.findIndex(c => /preponder\w*\s+(?:d[aoe]s?\s+)?(?:a\s+)?(agravante|atenuante)|prepondera\w*\s+(?:a|as|o|os)\s+(agravante|atenuante)/.test(norm(c)) && !/\bnao\b/.test(norm(c).split('preponder')[0].slice(-20)));
  if (ip >= 0) {
    const n = norm(fr[ip]);
    r.prep = /atenuante/.test(n.slice(n.indexOf('preponder'))) && !/agravante/.test(n.slice(n.indexOf('preponder'), n.indexOf('preponder') + 40)) ? 'ate' : 'agr';
    /* o motivo é a frase seguinte da fundamentação; nunca o dispositivo nem um título de seção */
    const fimMot = fr.slice(ip + 1, ip + 4).findIndex(c => /^(?:[IVX]+\s*[–-]|conclusao|dispositivo)|\b(?:ante o exposto|diante do exposto|isto posto|posto isso|pelo exposto|face (?:a|ao) exposto|decido|resolvo)\b/.test(norm(c).trim()));
    const prox = fr.slice(ip + 1, fimMot >= 0 ? ip + 1 + fimMot : ip + 4).filter(c => !/^[a-z]\)/i.test(c) && c.length > 40 && !/^\d+\.\s/.test(c))[0] || '';
    r.motivo = prox ? prox.replace(/\.$/, '').replace(/^./, c => c.toLowerCase()) : '';
  }

  /* ligação, comportamento e punição aplicada */
  if (r.itens.length > 1) {
    const semCon = /sem conexao|(?:nao|inexiste|inexistindo)\s+(?:ha|havendo|houve|existe|existindo|se verifica)?\s*(?:qualquer\s+)?conexao|ausencia de conexao|(?<!nao (?:sao|foram|sendo) )independentes|art\.?\s*37\s*,?\s*(?:inciso\s*)?vi\b/.test(T);
    const comCon = /(?<!nao\s)(?<!nao se\s)\b(?:ha|havendo|houve|existe|existindo)\s+conexao|(?<!nao (?:sao|foram|sendo|estao) )\bconex[ao]s?\b|conexao entre/.test(T);
    r.ligacao = semCon && !comCon ? 'ind' : 'con';
    if (semCon && comCon) r.avisos.push('A decisão fala em conexão e também em falta de conexão: tratei as faltas como ligadas. Confira a ligação no passo 1.');
  }
  for (const cb of T.matchAll(/comportamento\s+(?:atual\s+)?(?:e\s+|no\s+|:\s*)?["“]?(excepcional|otimo|bom|insuficiente|mau)\b/g)) {
    if (/(passa|passara|ingressa|ingressara|reclassific\w*|cai|caira|para)\s+(?:a|ao|no|para o|para)?\s*$/.test(T.slice(Math.max(0, cb.index - 30), cb.index))) continue;
    r.comportamento = cb[1]; break;
  }
  const base = norm(concl || t);
  let aps = penas(base);
  /* Nota de Punição: se o trecho final não traz a pena, procura nas frases que aplicam a sanção, em qualquer parte da nota
     (nunca nas que citam punições anteriores) */
  if (!aps.length && ehNota) aps = penas(norm(t), true);
  if (aps.length) r.aplicada = {tipo: aps[0].tipo, dias: aps[0].dias};
  /* Absolvição ou arquivamento no dispositivo, sem punição aplicada e sem "julgar procedente" (condenação parcial não é absolvição) */
  /* "Arquive-se na Subseção de Pessoal", "arquivem-se os autos na P/1": ordem de guardar os autos, não arquivamento do processo.
     Arquivamento só vale como absolvição quando o dispositivo não pune ninguém (nenhuma pena, nenhum verbo de punir). */
  const baseArq = base.replace(/\barquiv(?:e|em)-se\b[^.;\n]{0,80}?\b(?:n[ao]s?|em)\s+(?:sub)?se[cç]|\barquiv(?:e|em)-se\b[^.;\n]{0,60}\b(?:cartorio|pasta|arquivo|p\/1|b\/1|s\/1|s1|secretaria|pessoal|prontuario|assentamentos)/g, ' ');
  const punitivo = /\b(?:pun(?:o|ir|indo|ido|ida)|aplic(?:o|ar|ando)|conden\w*|advert\w*|repreen\w*|deten\w*|detid[oa]|pris(?:ao|oes)|pres[oa]\b|imped\w*)/.test(base.replace(/\b(?:deix\w+ de|nao|sem|nenhuma?)\s+(?:se\s+)?(?:aplic\w*|pun\w*)(?:\s+(?:a\s+|qualquer\s+)?(?:pena|punicao|sancao)\w*)?/g, ' '));
  const absol = /\b(absolv(?:o|er|id[oa]s?|e-se|endo)|nao (?:restou|restaram|ficou|ficaram) (?:caracterizad|configurad|comprovad)\w*|julg(?:ar|o|a-se|ando)\s+improcedentes?)\b/.test(base)
    || (/\barquiv(?:amento|o o|e-se|em-se|ar o)\b/.test(baseArq) && !punitivo)
    /* arquivamento do próprio processo ou decisão de não punir: vale mesmo que o texto cite penas (faixa, pedido, histórico) */
    || /\barquivamento\s+d[oae]s?\s+(?:present\w+\s+|referid\w+\s+|respectiv\w+\s+|mencionad\w+\s+)?(?:fatd|feito|processo|procedimento|formulario|autos|apuracao)|\b(?:deix\w+|deixo)\s+de\s+(?:imputar|punir|aplicar\s+(?:qualquer\s+)?(?:pena|punicao|sancao))|\bisent[oa]s?\s+de\s+(?:pena|punicao|responsabilidade)|\bdetermin\w*\s+o\s+arquivamento\b/.test(baseArq)
    /* "Arquivar sem resolução do mérito o FATD", "arquivo, por perda do objeto, o presente processo": complemento entre o verbo e o objeto */
    || /\barquiv(?:ar|o|a-se|ando)\b[^.;\n]{0,80}?\b(?:o|a|os|as)\s+(?:present\w+\s+|referid\w+\s+|respectiv\w+\s+|mencionad\w+\s+)?(?:fatd|feito|processo|procedimento|formulario|autos|apuracao)\b/.test(baseArq)
    || /\bsem\s+(?:resolucao|julgamento|analise|exame)\s+d[oe]\s+merito\b|\bperda\s+(?:superveniente\s+)?d[oe]\s+(?:objeto|interesse\s+(?:processual|de agir))\b/.test(baseArq);
  const proced = /\bjulg(?:ar|o|a-se|ando)\s+(?:parcialmente\s+)?procedentes?\b|\b(?<!im)procedentes?\s+em parte\b/.test(base);
  r.absolvicao = absol && !aps.length && !proced;
  r.apartado = !aps.length && /\b(em apartado|em separado|nota de punicao)\b/.test(base);
  /* nº do FATD julgado: no cabeçalho ou em "decisão do FATD nº ..." (nunca um FATD só citado no texto) */
  const fm = /\bFATD\s*(?:n[ºo°.]*\s*)?(\d(?:\s*\d){0,4}\s*\/\s*\d{4})/i.exec(t.slice(0, 400))
    || /(?:decis[ãa]o|solu[çc][ãa]o)\s+(?:do|no|de)\s+(?:FATD|Formul[áa]rio\s+de\s+Apura[çc][ãa]o\s+de\s+Transgress[ãa]o\s+Disciplinar)\s*(?:n[ºo°.]*\s*)?(\d(?:\s*\d){0,4}\s*\/\s*\d{4})/i.exec(t);
  r.fatd = fm ? fm[1].replace(/\s/g, '') : null;
  /* mais de uma punição só conta quando cada uma vem ligada a um item ("pelo item 40") */
  if (r.aplicada && ['det', 'pri', 'imp'].includes(r.aplicada.tipo) && !r.aplicada.dias) r.avisos.push(`Achei a punição (${{det: 'detenção', pri: 'prisão', imp: 'impedimento'}[r.aplicada.tipo]}), mas não os dias. Confira a pena aplicada antes de usar a conferência.`);
  if (!aps.length && !r.absolvicao && !r.apartado && /\b(?:repreen|advert|deten|detid|pris|pres[oa]|imped)/.test(base)) r.avisos.push('O dispositivo cita uma punição, mas não consegui ler qual pena foi aplicada. Confira a pena e use a Nota de Punição, se houver.');
  r.aplicadas = aps.length > 1 && aps.every(a => a.item) ? aps.map(a => ({tipo: a.tipo, dias: a.dias, item: a.item})) : (r.aplicada ? [r.aplicada] : []);
  return r;
}

/* ---------- interface ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CALC = window.SYSPAD_CALC;
window.SYSPAD_DEC = {analisar, docxTexto, juntaLinhas, achata, citacoesItens, clausulas, pdfTexto};
if (!CALC || !$('decArq')) return;
const TIPO = {pri: 'prisão disciplinar', det: 'detenção disciplinar', imp: 'impedimento disciplinar', rep: 'repreensão', adv: 'advertência'};
const NIVEL = {excepcional: 'Excepcional', otimo: 'Ótimo', bom: 'Bom', insuficiente: 'Insuficiente', mau: 'Mau'};
const AGRT = {a1: 'I (mau comportamento)', a2: 'II (faltas juntas)', a3: 'III (reincidência)', a4: 'IV (conluio)', a5: 'V (abuso de autoridade)', a6: 'VI, a (em serviço)', a7: 'VI, b (frente a subordinado)', a8: 'VI, c (premeditação)', a9: 'VI, d (frente à tropa)', a10: 'VI, e (frente ao público)'};
const ATET = {t1: 'I (bom comportamento)', t2: 'II (serviços relevantes)', t3: 'III (evitar mal maior)', t4: 'IV (defesa própria ou de direitos)', t5: 'V (pouca prática do serviço)'};
let lido = null, nota = null, fatdAuto = null, iiAuto = false;
const descreve = a => a ? `${a.dias ? a.dias + ' (' + a.dias + ') ' : ''}${a.dias ? (a.dias === 1 ? 'dia de ' : 'dias de ') : ''}${TIPO[a.tipo]}`.replace(/^(\d+) \(\d+\) /, '$1 ') : '';
function tipoDaConta(g) {
  if (g.degraus === 0) return {tipo: g.tamanho === 'grave' ? 'pri' : g.tamanho === 'media' ? 'rep' : 'adv', dias: g.tamanho === 'grave' ? 1 : null};
  return {tipo: g.tamanho === 'grave' ? 'pri' : g.tamanho === 'media' ? 'det' : 'imp', dias: g.dias};
}
function confere() {
  const est = CALC.estado();
  /* Agravante II somada pela conexão sem que a decisão a reconheça: a conta a inclui (art. 37, VII, e art. 20, II, do RDE)
     e o SYSPAD recomenda que a decisão a reconheça expressamente (decisão do autor, 7 dez. 2026) */
  const its = est.sel.map(id => (CALC.BYID[id] || {}).n).filter(Boolean);
  const recII = iiAuto && (lido || nota) && est.kind === 'con' && its.length > 1 && est.agr.includes('a2')
    ? `<div class="dc rec"><p><b>Recomendação de correção (agravante II).</b> A decisão reconhece mais de uma transgressão ligada entre si (itens ${its.join(', ').replace(/, (\d+)$/, ' e $1')}), mas não cita a circunstância agravante do art. 20, II, do RDE (prática simultânea ou conexão de duas ou mais transgressões). Na conexão, aplica-se punição única pela transgressão mais grave, e as demais funcionam como uma circunstância agravante (art. 37, VII, e art. 20, II, do RDE); por isso a conta do SYSPAD inclui a agravante II. Recomenda-se que a decisão reconheça expressamente essa agravante na dosimetria. Se a autoridade entender que as faltas não têm conexão, elas devem ser tratadas como independentes, com uma punição para cada uma (art. 37, VI).</p><p class="hint">A fixação da pena dentro da faixa legal cabe à autoridade, de forma motivada (art. 37 do RDE). Esta recomendação é apenas uma referência de conferência.</p></div>` : '';
  /* a conferência aparece uma vez só: no painel do resultado (decConf2); no atalho só se o painel não existir */
  const box = {set innerHTML(h) { h += recII; if ($('decConf2')) { $('decConf2').innerHTML = h; $('decConf').innerHTML = h ? '<p class="hint">Conferência da pena: veja no quadro do resultado, ao lado.</p>' : ''; } else $('decConf').innerHTML = h; }};
  const daDec = lido && lido.aplicada, daNota = nota && nota.aplicada;
  if ((!daDec && !daNota) || (lido && lido.absolvicao)) { box.innerHTML = ''; return; } // absolvição: não há pena a conferir
  const igual0 = (c, a) => c.tipo === a.tipo && (c.dias || null) === (a.dias || null);
  /* penas diferentes na decisão e na nota: vale a da Nota de Punição, que é o ato do qual cabe recurso (decisão do autor, 7 dez. 2026) */
  const difere = daDec && daNota && !igual0(lido.aplicada, nota.aplicada) && !(lido.aplicada.tipo === nota.aplicada.tipo && !lido.aplicada.dias);
  const fonte = daDec && !difere ? lido : nota;
  let aps = fonte.aplicadas && fonte.aplicadas.length ? fonte.aplicadas : [fonte.aplicada];
  /* a decisão cita a punição sem os dias ("aplicar a detenção") e a nota traz os dias da mesma punição: valem os dias da nota */
  const diasDaNota = daDec && daNota && aps.length === 1 && lido.aplicada.tipo === nota.aplicada.tipo && !lido.aplicada.dias && nota.aplicada.dias;
  if (diasDaNota) aps = [{...lido.aplicada, dias: nota.aplicada.dias}];
  const notaTxt = !daDec ? `<p class="dc">Pena tirada da Nota de Punição (a decisão não traz a pena).</p>`
    : diasDaNota ? `<p class="dc">A decisão não traz os dias da ${esc(TIPO[lido.aplicada.tipo])}: usei os da Nota de Punição (${esc(descreve(nota.aplicada))}).</p>`
    : difere ? `<p class="dc warn2"><b>A decisão e a Nota de Punição trazem penas diferentes.</b> Decisão: ${esc(descreve(lido.aplicada))}. Nota de Punição: ${esc(descreve(nota.aplicada))}. A conferência abaixo usa a pena da Nota de Punição, que é o ato do qual cabe recurso. Recomenda-se retificar o documento que estiver em desacordo.</p>` : '';
  const box0 = box; const boxN = {set innerHTML(h) { box0.innerHTML = notaTxt + h; }};
  const igual = (c, a) => c.tipo === a.tipo && (c.dias || null) === (a.dias || null);
  /* limites legais, valem para qualquer decisão: impedimento até 10 dias; detenção e prisão até 30 (art. 24, parágrafo único, do RDE) */
  const lim = aps.filter(a => a.dias && a.dias > (a.tipo === 'imp' ? 10 : 30)).map(a => `<p class="dc warn2"><b>Acima do limite legal.</b> A decisão aplicou ${esc(descreve(a))}; ${a.tipo === 'imp' ? 'o impedimento disciplinar vai até 10 (dez) dias' : `a ${TIPO[a.tipo]} vai até 30 (trinta) dias`} (art. 24, parágrafo único, do RDE).</p>`).join('');
  const FAIXA = {leve: ['adv', 'imp'], media: ['rep', 'det'], grave: ['pri']}, FTXT = {leve: 'da advertência ao impedimento disciplinar', media: 'da repreensão à detenção disciplinar', grave: 'de 1 a 30 dias de prisão disciplinar'}, NT = {leve: 'leve', media: 'média', grave: 'grave'};
  const foraFaixa = (g, a) => g && !FAIXA[g.tamanho].includes(a.tipo) ? `<p class="dc warn2"><b>Fora da faixa da classificação.</b> A ${TIPO[a.tipo]} não cabe em transgressão ${NT[g.tamanho]}, cuja punição vai ${FTXT[g.tamanho]} (art. 37, I, do RDE). Confira a classificação ou a punição.</p>` : '';
  if (est.grupos.length !== 1) {
    if (aps.length === est.grupos.length) {
      const pares = est.grupos.map(g => ({g, c: tipoDaConta(g), a: aps.find(a => a.item === (CALC.BYID[g.item] || {}).n)}));
      const ok = pares.every(p => p.a && igual(p.c, p.a));
      const recs = ok ? '' : pares.filter(p => p.a && !igual(p.c, p.a)).map(p => recomenda(p.g, p.a).replace('<b>Recomendação de correção.</b>', `<b>Recomendação de correção (item ${(CALC.BYID[p.g.item] || {}).n}).</b>`)).join('');
      boxN.innerHTML = lim + (ok
        ? `<p class="dc ok2"><b>Confere.</b> A decisão aplicou uma punição para cada falta, o mesmo resultado da conta.</p>`
        : `<p class="dc warn2"><b>Não confere.</b> A decisão aplicou ${esc(aps.map(a => descreve(a) + (a.item ? ' (item ' + a.item + ')' : '')).join('; '))}; a conta dá ${esc(est.grupos.map(g => g.texto + ' (item ' + (CALC.BYID[g.item] || {}).n + ')').join('; '))}. Confira.</p>`) + recs;
    } else boxN.innerHTML = lim + `<p class="dc warn2">A decisão aplicou ${aps.length === 1 ? 'uma punição' : aps.length + ' punições'}; a conta atual tem ${est.grupos.length}, uma para cada falta (art. 37, VI). Confira a ligação entre as faltas no passo 1.</p>`;
    return;
  }
  const g = est.grupos[0], c = tipoDaConta(g), a = aps[0];
  if (aps.length > 1) {
    boxN.innerHTML = lim + `<p class="dc warn2"><b>Não confere.</b> A decisão aplicou ${aps.length} punições separadas (${esc(aps.map(x => descreve(x) + ' pelo item ' + x.item).join('; '))}); com as faltas ligadas, a conta dá uma só: ${esc(g.texto)}. Faltas conexas recebem punição única, e as outras contam como uma agravante só (art. 37, VII, e art. 20, II). Se as faltas não têm ligação, marque “independentes” no passo 1.</p>`;
    return;
  }
  boxN.innerHTML = lim + (igual(c, a)
    ? `<p class="dc ok2"><b>Confere.</b> A decisão aplicou ${esc(descreve(a))}, o mesmo resultado da conta.</p>`
    : `<p class="dc warn2"><b>Não confere.</b> A decisão aplicou ${esc(descreve(a))}; a conta dá ${esc(g.texto)}. Confira as circunstâncias marcadas ou a fundamentação da decisão.</p>` + foraFaixa(g, a) + recomenda(g, a));
}
/* Recomendação de correção: quando a pena aplicada difere da conta, mostra a diferença em degraus na régua da
   classificação e o que a fundamentação precisaria explicitar. Texto de apoio: a fixação da pena dentro da faixa
   cabe à autoridade, de forma motivada; a calculadora é só referência de conferência. */
function recomenda(g, a) {
  const C = CALC.CLS[g.tamanho]; if (!C) return '';
  const FX = {leve: {adv: 0, imp: 1}, media: {rep: 0, det: 1}, grave: {pri: 1}};
  /* espécie de punição fora da faixa da classificação (ex.: prisão em transgressão média): recomenda a espécie e a pena da conta */
  if (!(a.tipo in FX[g.tamanho])) {
    const ORD = {adv: 0, rep: 1, imp: 1, det: 2, pri: 3}, acima = (ORD[a.tipo] || 0) > Math.max(...Object.keys(FX[g.tamanho]).map(k => ORD[k]));
    return `<div class="dc rec"><p><b>Recomendação de correção.</b> A transgressão foi classificada como ${C.nome}, cuja punição vai ${C.faixa} (art. 37, I, e art. 24, parágrafo único, do RDE); a pena aplicada, ${esc(descreve(a))}, é de espécie ${acima ? 'mais grave' : 'mais branda'} que essa faixa permite. Pela conta do SYSPAD (${g.degraus ? (g.degraus === 1 ? '1 degrau' : g.degraus + ' degraus') + ' acima da pena-base' : 'pena-base'}), a pena é ${esc(g.texto)}. Se a autoridade entender que a conduta é ${acima ? (g.tamanho === 'leve' ? 'média ou grave' : 'grave') : (g.tamanho === 'grave' ? 'média ou leve' : 'leve')}, a decisão deve classificá-la assim e motivar essa classificação; mantida a classificação, recomenda-se ajustar a punição.</p>
<p class="hint">A fixação da pena dentro da faixa legal cabe à autoridade, de forma motivada (art. 37 do RDE). Esta recomendação é apenas uma referência de conferência: confira as circunstâncias marcadas nos passos 1 a 5 antes de ajustar a decisão.</p></div>`;
  }
  let dA;
  if (g.tamanho === 'grave') dA = a.dias && a.dias > 1 ? a.dias / 3 : 0;
  else dA = FX[g.tamanho][a.tipo] ? (a.dias ? a.dias / C.step : null) : 0;
  if (dA == null) return '';
  const dC = g.degraus, inteiro = Number.isInteger(dA), dif = dA - dC, n = x => x === 1 ? '1 degrau' : String(+x.toFixed(2)).replace('.', ',') + ' degraus';
  const lo = Math.floor(dA), hi = Math.ceil(dA), dd = k => k * (g.tamanho === 'grave' ? 3 : C.step);
  const deg = k => k === 0 ? 'a pena-base' : `o ${k}º degrau (${dd(k)} ${dd(k) === 1 ? 'dia' : 'dias'})`;
  const posA = inteiro ? (dA ? `a ${n(dA)} acima da pena-base` : 'à própria pena-base') : `a um ponto entre ${deg(lo)} e ${deg(hi)} da régua, sem coincidir com um degrau (cada degrau vale ${C.step} ${C.step === 1 ? 'dia' : 'dias'})`;
  const difTxt = inteiro ? n(Math.abs(dif)) : (() => { const a1 = Math.floor(Math.abs(dif)), a2 = Math.ceil(Math.abs(dif)); return a1 === 0 ? 'menos de 1 degrau' : `entre ${a1} e ${a2} degraus`; })();
  const sentido = dA > 10
    ? `A pena aplicada passa do limite máximo da faixa (art. 24, parágrafo único, do RDE), que nenhuma circunstância permite ultrapassar; a pena pela conta é ${esc(g.texto)}.`
    : dif > 0
    ? `A pena aplicada está ${difTxt} acima da conta. Para mantê-la, recomenda-se que a decisão explicite ${Math.abs(dif) > 1 ? 'as circunstâncias agravantes correspondentes' : 'a circunstância agravante correspondente'} (art. 20 do RDE) ou declare e motive a preponderância das agravantes (art. 37, III); se não houver, a pena pela conta é ${esc(g.texto)}.`
    : `A pena aplicada está ${difTxt} abaixo da conta. Para mantê-la, recomenda-se que a decisão explicite ${Math.abs(dif) > 1 ? 'as circunstâncias atenuantes correspondentes' : 'a circunstância atenuante correspondente'} (art. 19 do RDE) ou declare e motive a preponderância das atenuantes (art. 37, III); se não houver, a pena pela conta é ${esc(g.texto)}.`;
  return `<div class="dc rec"><p><b>Recomendação de correção.</b> Na régua da transgressão ${C.nome} (${C.faixa}), a conta do SYSPAD chega ${dC ? 'a ' + n(dC) + ' acima da pena-base' : 'à própria pena-base'} (${esc(g.texto)}); a pena aplicada, ${esc(descreve(a))}, corresponde ${posA}. ${dif ? sentido : ''}</p>
<p class="hint">A fixação da pena dentro da faixa legal cabe à autoridade, de forma motivada (art. 37 do RDE). Esta recomendação é apenas uma referência de conferência: confira as circunstâncias marcadas nos passos 1 a 5 antes de ajustar a decisão.</p></div>`;
}
/* Decisão + Nota de Punição: o que a decisão omite vem da nota; o que as duas trazem e diverge gera aviso (vale a decisão). */
function mesclar(d, n) {
  const r = {...d, avisos: [...d.avisos], tamanhos: {...n.tamanhos, ...d.tamanhos}, daNota: []};
  const NT = {leve: 'leve', media: 'média', grave: 'grave'}, lista = a => a.join(', ');
  const igual = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  /* Itens, agravantes e atenuantes: vale a SOMA da decisão e da nota (nenhum pode ficar de fora); a diferença é avisada.
     Item que a decisão afasta expressamente não entra pela nota. */
  const uniao = (a, b) => [...new Set([...a, ...b])];
  const soNota = n.itens.filter(k => !d.itens.includes(k) && !d.afastados.includes(k)), barrados = n.itens.filter(k => d.afastados.includes(k));
  if (soNota.length) { r.itens = uniao(d.itens, soNota).sort((x, y) => x - y); r.daNota.push('itens'); }
  if (d.itens.length && n.itens.length && !igual(d.itens, n.itens)) r.avisos.push(`A decisão e a Nota de Punição citam itens diferentes (decisão: ${lista(d.itens) || 'nenhum'}; nota: ${lista(n.itens)}). Foram considerados todos: ${lista(r.itens)}.${barrados.length ? ` O item ${lista(barrados)}, afastado na decisão, ficou de fora.` : ''} Confira no passo 1.`);
  else if (barrados.length) r.avisos.push(`A Nota de Punição cita o item ${lista(barrados)}, que a decisão afasta: ficou de fora. Confira no passo 1.`);
  const tD = d.tamDecl || d.tamanho, tN = n.tamDecl || n.tamanho;
  if (!tD && tN) { r.tamDecl = n.tamDecl; r.tamanho = n.tamanho; r.motivoTamanho = n.motivoTamanho; r.daNota.push('tamanho'); }
  /* a classificação DECLARADA pela autoridade ("Classifico ... como MÉDIA") vale mais que um tamanho só citado no texto */
  else if (!d.tamDecl && n.tamDecl) { if (tD !== n.tamDecl) r.avisos.push(`A Nota de Punição classifica a falta como ${NT[n.tamDecl]}; a decisão só cita ${NT[tD]} sem a classificar. Ficou a da nota.`); r.tamDecl = n.tamDecl; r.tamanho = n.tamDecl; r.motivoTamanho = n.motivoTamanho; r.daNota.push('tamanho'); }
  else if (tD && tN && tD !== tN) r.avisos.push(`A decisão classifica a falta como ${NT[tD]} e a Nota de Punição, como ${NT[tN]}. Ficou a da decisão.`);
  const nomesA = a => a.map(x => AGRT[x]).join('; '), nomesT = a => a.map(x => ATET[x]).join('; ');
  const agrN = n.agr.filter(x => !d.agr.includes(x)), agrD = d.agr.filter(x => !n.agr.includes(x));
  if (agrN.length) {
    r.agr = uniao(d.agr, agrN).sort((x, y) => +x.slice(1) - +y.slice(1)); r.semAgr = false; r.daNota.push('agravantes');
    if (d.semAgr) r.avisos.push(`A decisão diz que não há agravantes, mas a Nota de Punição reconhece ${nomesA(agrN)}. Foram consideradas as da nota. Confira no passo 3.`);
    else if (d.agr.length) r.avisos.push(`A decisão e a Nota de Punição reconhecem agravantes diferentes (só na nota: ${nomesA(agrN)}${agrD.length ? '; só na decisão: ' + nomesA(agrD) : ''}). Foram consideradas todas. Confira no passo 3.`);
  } else if (agrD.length && n.agr.length) r.avisos.push(`A decisão reconhece agravantes que a Nota de Punição não cita (${nomesA(agrD)}). Foram consideradas todas. Confira no passo 3.`);
  if (!r.agr.length) r.semAgr = d.semAgr || n.semAgr;
  const ateN = n.ate.filter(x => !d.ate.includes(x)), ateD = d.ate.filter(x => !n.ate.includes(x));
  if (ateN.length) {
    r.ate = uniao(d.ate, ateN).sort((x, y) => +x.slice(1) - +y.slice(1)); r.daNota.push('atenuantes');
    if (d.ate.length) r.avisos.push(`A decisão e a Nota de Punição reconhecem atenuantes diferentes (só na nota: ${nomesT(ateN)}${ateD.length ? '; só na decisão: ' + nomesT(ateD) : ''}). Foram consideradas todas. Confira no passo 3.`);
  } else if (ateD.length && n.ate.length) r.avisos.push(`A decisão reconhece atenuantes que a Nota de Punição não cita (${nomesT(ateD)}). Foram consideradas todas. Confira no passo 3.`);
  if (r.agr.includes('a1') && r.ate.includes('t1')) r.ate = r.ate.filter(x => x !== 't1');
  if (d.prep === 'arit' && n.prep !== 'arit') { r.prep = n.prep; r.motivo = n.motivo; r.daNota.push('preponderância'); }
  if (!d.ligacao && r.itens.length > 1) r.ligacao = n.ligacao || 'con';
  if (!d.comportamento && n.comportamento) r.comportamento = n.comportamento;
  if (!d.aplicada && n.aplicada) { r.aplicada = n.aplicada; r.aplicadas = n.aplicadas; r.penaDaNota = true; r.daNota.push('pena'); }
  /* avisos de leitura incompleta da decisão que a Nota de Punição já resolveu */
  r.avisos = r.avisos.filter(a => !(/mas não os dias/.test(a) && n.aplicada && n.aplicada.dias) && !(/fala em atenuante/.test(a) && r.ate.length)
    && !(/fala em agravante/.test(a) && r.agr.length) && !(/fala em reincidência/.test(a) && r.agr.includes('a3')));
  return r;
}
/* Preenche os passos 1 a 5 com o que foi lido (decisão, nota, ou as duas juntas) */
function aplicar(r, texto) {
  const li = (rot, val) => `<li><b>${rot}:</b> ${val}</li>`;
  if (!r.itens.length) {
    const fora = [...norm(texto).matchAll(/\bite(?:m|ns)\s+(?:n[ºo°]s?\.?\s*)?(\d{3,})/g)].map(m => Number(m[1])).filter(k => k > 113);
    if (r.afastados.length) throw new Error(`A decisão afasta ${r.afastados.length === 1 ? 'o item' : 'os itens'} ${r.afastados.join(', ')} e não reconhece transgressão: não há punição a calcular.`);
    if (fora.length) throw new Error(`A decisão cita ${fora.length === 1 ? 'o item' : 'os itens'} ${[...new Set(fora)].join(', ')}, mas o Anexo I do RDE vai só do item 1 ao 113. Confira o enquadramento.`);
    throw new Error('Não encontrei itens do Anexo I na decisão.');
  }
  const ids = [];
  const multi = r.itens.length > 1;
  r.itens.forEach(n => {
    const vs = CALC.ENT.filter(x => x.n === n), tam = r.tamanhos[n] || (multi ? null : r.tamanho);
    if (vs.length > 1) ids.push(vs.find(x => tam && x.c === {grave: 'G', media: 'M'}[tam])?.id || vs[0].id);
    else if (vs.length) ids.push(vs[0].id);
  });
  const clsOf = {}, ovm = {}, K = {L: 'leve', M: 'media', G: 'grave'}, R = {L: 1, M: 2, G: 3};
  const marca = (id, tam) => {
    const base = K[CALC.BYID[id].c];
    clsOf[id] = tam;
    if (tam !== base) ovm[id] = tam === r.tamanho && r.motivoTamanho ? r.motivoTamanho.replace(/^./, c => c.toLowerCase()) : '';
  };
  ids.forEach(id => { const t = r.tamanhos[CALC.BYID[id].n]; if (t) marca(id, t); });
  if (r.tamDecl && ids.length) {
    // classificação declarada pela autoridade para a conduta: vale para todos os itens, sobre a classificação-base
    ids.forEach(id => marca(id, r.tamDecl));
    if (multi) r.avisos.push(`A decisão classifica a conduta como “${{leve: 'leve', media: 'média', grave: 'grave'}[r.tamDecl]}”: apliquei esse tamanho a todos os itens (${ids.map(id => CALC.BYID[id].n).join(', ')}). Confira no passo 2.`);
  } else if (!Object.keys(clsOf).length && r.tamanho && ids.length && multi && r.tamAmbiguo) {
    r.avisos.push('A decisão cita mais de um tamanho de falta sem ligar cada um ao seu item: ficou a classificação-base de cada item. Confira no passo 2.');
  } else if (!Object.keys(clsOf).length && r.tamanho && ids.length) {
    // sem tamanho por item: vale para a falta mais grave pela classificação-base (a principal na conexão)
    const princ = ids.reduce((a, b) => (R[CALC.BYID[b].c] > R[CALC.BYID[a].c] ? b : a));
    marca(princ, r.tamanho);
    if (multi) r.avisos.push(`A decisão não liga o tamanho “${{leve: 'leve', media: 'média', grave: 'grave'}[r.tamanho]}” a um item: apliquei ao item ${CALC.BYID[princ].n}, o mais grave pela classificação-base. Confira.`);
  }
  const NT = {leve: 'leve', media: 'média', grave: 'grave'};
  const tamTxt = ids.length > 1 && Object.keys(clsOf).length
    ? ids.map(id => `item ${CALC.BYID[id].n}: ${NT[clsOf[id] || K[CALC.BYID[id].c]]}${clsOf[id] ? '' : ' (classificação-base)'}`).join('; ')
    : ids.length === 1 && clsOf[ids[0]] ? NT[clsOf[ids[0]]] : r.tamanho ? NT[r.tamanho] : 'não encontrado: ficou a classificação-base';
  const semII = multi && (r.ligacao || 'con') === 'con' && r.semAgr;
  iiAuto = multi && (r.ligacao || 'con') === 'con' && !semII && !r.agr.includes('a2');
  if (semII) r.avisos.push((r.daNota && r.daNota.length ? 'A decisão ou a Nota de Punição diz' : 'A decisão diz') + ' que não há agravantes: a agravante II (faltas ligadas) ficou desmarcada. Pela regra do art. 37, VII, as outras faltas ligadas contam como agravante; se for o caso, marque a II no passo 3.');
  CALC.restaurar({sel: ids, clsOf, ovm, link: r.ligacao || 'con', agr: r.agr, ate: r.ate, mode: r.prep, motiv: r.prep === 'arit' ? '' : r.motivo, semII});
  if (r.comportamento && $('cmpAtual') && !$('cmpAtual').value) { $('cmpAtual').value = r.comportamento; $('cmpAtual').dispatchEvent(new Event('change')); }
  $('decLista').innerHTML = [
    li('Itens reconhecidos', r.itens.map(n => 'item ' + n).join(', ')),
    r.afastados.length ? li('Itens afastados', r.afastados.map(n => 'item ' + n).join(', ')) : '',
    li('Tamanho', tamTxt),
    li('Agravantes (art. 20)', [...r.agr.map(a => AGRT[a]), ...(iiAuto ? ['II (faltas juntas), somada pela conexão: a decisão não a cita'] : [])].join('; ') || 'nenhuma encontrada'),
    li('Atenuantes (art. 19)', r.ate.length ? r.ate.map(a => ATET[a]).join('; ') : 'nenhuma encontrada'),
    li('A conta ficou justa?', r.prep === 'agr' ? 'a decisão reconhece a preponderância das agravantes' : r.prep === 'ate' ? 'a decisão reconhece a preponderância das atenuantes' : 'sem preponderância declarada'),
    r.comportamento ? li('Comportamento citado', NIVEL[r.comportamento]) : '',
    li(r.aplicadas && r.aplicadas.length > 1 ? 'Punições aplicadas na decisão' : r.penaDaNota ? 'Punição aplicada (da Nota de Punição)' : 'Punição aplicada na decisão', r.aplicadas && r.aplicadas.length > 1 ? r.aplicadas.map(x => descreve(x) + ' (item ' + x.item + ')').join('; ') : r.aplicada ? descreve(r.aplicada) + (r.penaDaNota ? ' (a decisão não traz a pena)' : '') : r.apartado ? 'não consta na decisão (aplicada à parte): envie a Nota de Punição abaixo' : 'não encontrada: se ela estiver na Nota de Punição, envie a nota abaixo'),
    r.daNota && r.daNota.length ? li('Completado com a Nota de Punição', r.daNota.join('; ')) : ''
  ].join('') + r.avisos.map(a => `<li class="warn2">${esc(a)}</li>`).join('');
}
$('decArq').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  const st = $('decLido'); st.textContent = 'Lendo a decisão…'; $('decRes').hidden = true;
  lido = null; confere();
  try {
    const buf = await f.arrayBuffer();
    const nome = f.name.toLowerCase();
    const texto = nome.endsWith('.pdf') ? await pdfTexto(buf, (i, n) => { st.textContent = `PDF escaneado: lendo a imagem por OCR, página ${i} de ${n}… (pode levar alguns segundos)`; }) : nome.endsWith('.docx') ? await docxTexto(buf) : nome.endsWith('.txt') ? new TextDecoder().decode(buf) : null;
    if (texto === null) throw new Error('Use um arquivo Word (.docx) ou PDF.');
    const r = analisar(texto); lido = r; const porOCR = texto.ocr ? ' (PDF escaneado, lido por OCR: pode haver erro de leitura; confira com atenção e, se houver, envie a versão em Word .docx para confirmar)' : '';
    /* a Nota de Punição aplica pena: a decisão não é absolutória (o que vale é a nota) */
    if (r.absolvicao && nota && nota.aplicada) { r.absolvicao = false; r.avisos.push('A decisão parece absolutória, mas a Nota de Punição aplica pena: segui a nota. Confira o dispositivo da decisão.'); }
    const li = (rot, val) => `<li><b>${rot}:</b> ${val}</li>`;
    window.dispatchEvent(new CustomEvent('syspad-dec', {detail: {lida: true, fatd: r.fatd}}));
    /* nº do FATD e ano do caso: sempre os da decisão lida (não ficam os de um caso anterior) */
    if ($('sFatd') && (r.fatd || $('sFatd').value === fatdAuto)) { $('sFatd').value = r.fatd || ''; fatdAuto = $('sFatd').value; $('sFatd').dispatchEvent(new Event('input')); }
    if (r.fatd && $('sAno')) $('sAno').value = r.fatd.split('/')[1];
    if (r.absolvicao) {
      iiAuto = false; CALC.limpar(); CALC.semPunicao('decisão absolutória (absolvição ou arquivamento): não há punição a calcular.'); lido = r;
      $('decLista').innerHTML = [
        li('Resultado', '<b>decisão absolutória: sem punição</b>'),
        r.itens.length || r.afastados.length ? li('Itens citados', [...r.itens, ...r.afastados].sort((a, b) => a - b).map(n => 'item ' + n).join(', ')) : ''
      ].join('');
      $('decRes').hidden = false;
      st.textContent = `Decisão lida: ${f.name}${porOCR}. Decisão absolutória (absolvição ou arquivamento): sem punição, não há conta a fazer. Confira o dispositivo.`;
      confere();
      return;
    }
    aplicar(nota ? mesclar(r, nota) : r, texto);
    $('decRes').hidden = false;
    st.textContent = `Decisão lida: ${f.name}${porOCR}. Os passos abaixo foram preenchidos. Confira cada um.`;
    confere();
  } catch (er) {
    const msg = er && er.message ? (/invalid pdf|unexpected|password|corrupt|missing pdf/i.test(er.message) ? 'O PDF está corrompido, protegido por senha ou não é um PDF válido.' : er.message) : '';
    lido = null; window.dispatchEvent(new CustomEvent('syspad-dec', {detail: {lida: false}}));
    /* decisão sem texto (escaneada) ou ilegível, com Nota de Punição já lida: os passos vêm da nota (itens, tamanho, circunstâncias e pena) */
    if (nota && nota.itens.length) {
      aplicar({...nota, penaDaNota: !!nota.aplicada}, ''); $('decRes').hidden = false;
      st.textContent = 'Não foi possível ler a decisão. ' + msg + ' Os passos foram preenchidos pela Nota de Punição. Confira cada um.';
    } else st.textContent = 'Não foi possível ler a decisão. ' + msg + ' Preencha os passos à mão.';
    confere();
  } finally { e.target.value = ''; }
});
/* Nota de Punição: quando a pena não está na decisão ("sanção aplicada em apartado"), a pena vem da nota */
async function textoArquivo(f, progresso) {
  const buf = await f.arrayBuffer(), nome = f.name.toLowerCase();
  const texto = nome.endsWith('.pdf') ? await pdfTexto(buf, progresso) : nome.endsWith('.docx') ? await docxTexto(buf) : nome.endsWith('.txt') ? new TextDecoder().decode(buf) : null;
  if (texto === null) throw new Error('Use um arquivo Word (.docx) ou PDF.');
  return texto;
}
if ($('notaArq')) $('notaArq').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  const st = $('notaLido'); st.textContent = 'Lendo a Nota de Punição…'; nota = null;
  try {
    const texto = await textoArquivo(f, (i, n) => { st.textContent = `PDF escaneado: lendo a imagem por OCR, página ${i} de ${n}… (pode levar alguns segundos)`; }), r = analisar(texto, null, true);
    if (!r.aplicada && !r.itens.length) throw new Error('Não encontrei a pena aplicada nem os itens nesta nota.');
    nota = r;
    /* com a decisão já lida: completa o que ela omite; sem a decisão: a nota preenche os passos sozinha */
    if (lido && lido.absolvicao && r.aplicada) { lido.absolvicao = false; lido.avisos.push('A decisão parece absolutória, mas a Nota de Punição aplica pena: segui a nota. Confira o dispositivo da decisão.');  if ($('decLido')) $('decLido').textContent = 'A decisão parecia absolutória, mas a Nota de Punição aplica pena: os passos foram preenchidos com a decisão e a nota. Confira cada um.'; }
    if (lido && !lido.absolvicao) aplicar(mesclar(lido, nota), texto);
    else if (!lido && r.itens.length) { aplicar({...r, penaDaNota: !!r.aplicada}, texto); $('decRes').hidden = false; $('decLido').textContent = 'Passos preenchidos pela Nota de Punição (sem decisão lida). Confira cada um.'; }
    const dif = lido && lido.fatd && r.fatd && Number(lido.fatd.split('/')[0]) + '/' + lido.fatd.split('/')[1] !== Number(r.fatd.split('/')[0]) + '/' + r.fatd.split('/')[1];
    st.textContent = `Nota de Punição lida: ${f.name}${texto.ocr ? " (PDF escaneado, lido por OCR: pode haver erro de leitura; confira com atenção e, se houver, envie a versão em Word .docx para confirmar)" : ""}. ` + (r.aplicada ? `Pena: ${descreve(r.aplicada)}.` : 'Não encontrei a pena aplicada nesta nota.') + (dif ? ` Atenção: a nota é do FATD nº ${r.fatd} e a decisão, do FATD nº ${lido.fatd}. Confira se são do mesmo processo.` : '') + (!r.aplicada ? '' : lido && lido.aplicada ? ' A decisão já traz a pena; a nota serve para conferir.' : ' A conferência usa esta pena.');
  } catch (er) {
    const msg = er && er.message ? (/invalid pdf|unexpected|password|corrupt|missing pdf/i.test(er.message) ? 'O PDF está corrompido, protegido por senha ou não é um PDF válido.' : er.message) : '';
    st.textContent = 'Não foi possível ler a Nota de Punição. ' + msg;
  } finally { e.target.value = ''; confere(); }
});
$('decLimpar').addEventListener('click', () => { lido = null; nota = null; iiAuto = false; if ($('notaLido')) $('notaLido').textContent = ''; window.dispatchEvent(new CustomEvent('syspad-dec', {detail: {lida: false}})); $('decRes').hidden = true; $('decLido').textContent = ''; CALC.limpar(); });
CALC.aoMudar(confere);
})();
