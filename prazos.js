/* SYSPAD – prazos recursais (pedido de reconsideração de ato e recursos disciplinares).
   Base: RDE (Decreto nº 4.346/2002), arts. 53 e 54; Portaria do Comando-Geral nº 235/2024, arts. 20, 21 (red. Port. CG 376/2024) e 23, parágrafo único.
   Dias úteis = segunda a sexta, menos feriados (art. 23, parágrafo único, da Port. 235). Cada prazo conta a partir do dia seguinte ao fato que o abre.
   Não depende de calc.js nem de decisao.js. Expõe window.SYSPAD_PRAZOS. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const LS = 'syspad-prazos-extra';

  /* ---------- datas ---------- */
  const d0 = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
  const add = (dt, n) => new Date(dt.getTime() + n * 864e5);
  const iso = dt => dt.toISOString().slice(0, 10);
  const deIso = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? d0(+m[1], +m[2], +m[3]) : null; };
  const SEM = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const br = dt => String(dt.getUTCDate()).padStart(2, '0') + '/' + String(dt.getUTCMonth() + 1).padStart(2, '0') + '/' + dt.getUTCFullYear();
  const brS = dt => br(dt) + ' (' + SEM[dt.getUTCDay()] + ')';

  function pascoa(y) { /* algoritmo de Meeus/Jones/Butcher */
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
      g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
      l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return d0(y, mes, dia);
  }

  /* Feriados nacionais (Lei 662/1949, Lei 6.802/1980, Lei 14.759/2023) e Sexta-feira da Paixão.
     O Paraná não tem feriado estadual fixo (o de 19 de dezembro foi revogado). */
  const cacheF = {};
  function feriados(y) {
    if (cacheF[y]) return cacheF[y];
    const p = pascoa(y), m = new Map();
    [[1, 1, 'Confraternização Universal'], [4, 21, 'Tiradentes'], [5, 1, 'Dia do Trabalho'], [9, 7, 'Independência'],
      [10, 12, 'Nossa Senhora Aparecida'], [11, 2, 'Finados'], [11, 15, 'Proclamação da República'], [12, 25, 'Natal']]
      .forEach(([mm, dd, n]) => m.set(iso(d0(y, mm, dd)), n));
    if (y >= 2024) m.set(iso(d0(y, 11, 20)), 'Dia Nacional de Zumbi e da Consciência Negra');
    m.set(iso(add(p, -2)), 'Sexta-feira da Paixão');
    return (cacheF[y] = m);
  }
  /* Pontos facultativos usuais do Estado (dependem de decreto anual): só entram se o usuário marcar. */
  function facultativos(y) {
    const p = pascoa(y), m = new Map();
    m.set(iso(add(p, -48)), 'Carnaval (segunda)'); m.set(iso(add(p, -47)), 'Carnaval (terça)');
    m.set(iso(add(p, 60)), 'Corpus Christi'); m.set(iso(d0(y, 10, 28)), 'Dia do Servidor Público');
    m.set(iso(d0(y, 12, 19)), 'Emancipação Política do Paraná');
    return m;
  }

  function lerExtras(txt) {
    const m = new Map(), ruins = [];
    String(txt || '').split(/[\s,;]+/).filter(Boolean).forEach(t => {
      const r = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
      const dt = r && d0(+r[3], +r[2], +r[1]);
      if (dt && dt.getUTCDate() === +r[1] && dt.getUTCMonth() + 1 === +r[2]) m.set(iso(dt), 'data informada (feriado local/militar ou expediente suspenso)');
      else ruins.push(t);
    });
    return { m, ruins };
  }

  function naoUtil(dt, opt) {
    const w = dt.getUTCDay();
    if (w === 0 || w === 6) return 'fim de semana';
    const k = iso(dt), y = dt.getUTCFullYear();
    return feriados(y).get(k) || (opt.facult && facultativos(y).get(k)) || (opt.extras && opt.extras.get(k)) || '';
  }

  /* n dias úteis contados a partir do dia seguinte a "inicio". Devolve o último dia e os dias não úteis pulados. */
  function somaUteis(inicio, n, opt) {
    let dt = inicio, c = 0; const pulados = [];
    while (c < n) {
      dt = add(dt, 1);
      const nu = naoUtil(dt, opt);
      if (nu) { if (nu !== 'fim de semana') pulados.push(br(dt) + ' – ' + nu); } else c++;
    }
    return { fim: dt, pulados };
  }

  /* ---------- etapas ----------
     Cada etapa: prazo de n dias úteis a partir do dia seguinte a uma data-base.
     Se o usuário informar a data real que abre a etapa seguinte, ela substitui a estimativa. */
  function calcular(ent) {
    const opt = { facult: !!ent.facult, extras: ent.extras || new Map() };
    const ci = ent.ciencia; if (!ci) return null;
    const et = [];
    const push = (o) => { et.push(o); return o; };

    const cg = !!ent.cg; /* punição aplicada pelo Comandante-Geral: só cabe reconsideração */
    const pr = somaUteis(ci, 5, opt);
    push({ k: 'pr', t: 'Pedido de reconsideração de ato', quem: 'à autoridade que aplicou a punição (uma vez só)', base: 'art. 53, § 2º, do RDE',
      de: ci, deTxt: 'ciente do militar na Nota de Punição', n: 5, fim: pr.fim, pulados: pr.pulados, real: ent.prProt, realTxt: 'protocolado em' });
    if (ent.prProt && ent.prProt > pr.fim) et[et.length - 1].fora = true;

    /* decisão do pedido: 10 dias úteis do dia seguinte ao protocolo */
    const baseDec = ent.prProt || pr.fim;
    const dp = somaUteis(baseDec, 10, opt);
    push({ k: 'dp', t: 'Decisão do pedido de reconsideração', quem: 'pela autoridade que aplicou a punição; despacho publicado em boletim', base: 'art. 53, §§ 3º e 4º, do RDE',
      de: baseDec, deTxt: ent.prProt ? 'protocolo do pedido' : 'último dia do pedido (estimativa)', n: 10, fim: dp.fim, pulados: dp.pulados,
      real: ent.dpCi, realTxt: 'ciência da decisão em', estim: !ent.prProt });

    if (cg) return { etapas: et, opt, fimCadeia: 'cg' };
    let baseRec = ent.dpCi || dp.fim, est = !ent.dpCi, fimCadeia = '';
    const recs = ent.recursos && ent.recursos.length ? ent.recursos : [{}];
    recs.forEach((r, i) => {
      if (fimCadeia) return;
      const nome = (i + 1) + 'º recurso disciplinar';
      const ap = somaUteis(baseRec, 5, opt);
      push({ k: 'r' + i, t: nome, quem: i ? 'à autoridade seguinte no canal de comando' : 'à autoridade imediatamente superior à que aplicou a punição',
        base: 'art. 54, caput e §§ 1º e 2º, do RDE', de: baseRec,
        deTxt: i ? (est ? 'decisão do recurso anterior (estimativa)' : 'ciência da decisão do recurso anterior') : (est ? 'decisão do pedido (estimativa)' : 'ciência da decisão do pedido'),
        n: 5, fim: ap.fim, pulados: ap.pulados, real: r.prot, realTxt: 'protocolado em', estim: est, fora: r.prot && r.prot > ap.fim });
      const bE = r.prot || ap.fim;
      const en = somaUteis(bE, 3, opt);
      push({ k: 'e' + i, t: 'Encaminhamento do ' + nome, quem: 'pela autoridade a quem o recorrente está subordinado, até o destinatário', base: 'art. 54, § 5º, do RDE',
        de: bE, deTxt: r.prot ? 'protocolo do recurso' : 'último dia do recurso (estimativa)', n: 3, fim: en.fim, pulados: en.pulados,
        real: r.receb, realTxt: 'recebido pela autoridade recursal em', estim: !r.prot });
      const bD = r.receb || en.fim;
      const de = somaUteis(bD, 10, opt);
      push({ k: 'd' + i, t: 'Decisão do ' + nome, quem: 'pela autoridade recursal; decisão publicada em boletim', base: 'art. 54, §§ 6º e 7º, do RDE',
        de: bD, deTxt: r.receb ? 'recebimento do recurso' : 'último dia do encaminhamento (estimativa)', n: 10, fim: de.fim, pulados: de.pulados,
        real: r.ci, realTxt: 'ciência da decisão em', estim: !r.receb });
      if (r.cg) { et[et.length - 1].t += ' (Comandante-Geral, última instância)'; fimCadeia = 'cgRec'; }
      baseRec = r.ci || de.fim; est = !r.ci;
    });
    return { etapas: et, opt, fimCadeia };
  }

  /* ---------- tela ---------- */
  let nRec = 1;
  const val = id => deIso(($(id) || {}).value);

  function lerTela() {
    const ex = lerExtras($('przExtra').value);
    const recursos = [];
    for (let i = 0; i < nRec; i++) recursos.push({ prot: val('przR' + i + 'p'), receb: val('przR' + i + 'r'), ci: val('przR' + i + 'c'), cg: !!($('przR' + i + 'g') || {}).checked });
    return { cg: $('przCg').checked, ciencia: val('przCi'), prProt: val('przPrP'), dpCi: val('przDpC'), recursos, facult: $('przFac').checked, extras: ex.m, ruins: ex.ruins };
  }

  function campoRec(i) {
    const n = (i + 1) + 'º recurso';
    return '<fieldset class="przR" data-i="' + i + '"><legend>' + n + ' disciplinar (se houver)</legend><div class="g3">' +
      '<label>Protocolo do ' + n + '<input type="date" id="przR' + i + 'p"></label>' +
      '<label>Recebido pela autoridade recursal<input type="date" id="przR' + i + 'r"></label>' +
      '<label>Ciência da decisão do ' + n + '<input type="date" id="przR' + i + 'c"></label></div>' +
      '<label class="ck"><input type="checkbox" id="przR' + i + 'g"> Este recurso é dirigido ao Comandante-Geral (última instância)</label></fieldset>';
  }

  function texto(r) {
    const e = r.etapas;
    const pr = e[0];
    const l = ['Prazos recursais (RDE, arts. 53 e 54; Portaria do Comando-Geral nº 235/2024, arts. 20 e 23):',
      '- Pedido de reconsideração de ato: até ' + brS(pr.fim) + ', 5 (cinco) dias úteis contados do dia seguinte ao ciente do militar em ' + br(pr.de) + ' (art. 53, § 2º, do RDE).'];
    e.slice(1).forEach(x => {
      if (x.k === 'dp' || x.k[0] === 'r' || x.k[0] === 'd') l.push('- ' + x.t + ': até ' + brS(x.fim) + (x.estim ? ' (estimativa, se as etapas anteriores usarem o prazo todo)' : '') + ' (' + x.base + ').');
    });
    if (r.fimCadeia) l.push('- Da decisão do Comandante-Geral não cabe recurso: ' + (r.fimCadeia === 'cg' ? 'resta apenas o pedido de reconsideração de ato.' : 'é a última instância recursal.'));
    l.push('A reconsideração de ato e os recursos têm efeito suspensivo (art. 20 da Port. CG 235/2024); a Nota de Cumprimento de Punição só é publicada depois de exauridos os recursos (art. 21, § 3º).');
    return l.join('\n');
  }

  function render() {
    const ent = lerTela(), out = $('przOut');
    $('przAviso').textContent = ent.ruins.length ? 'Não entendi estas datas: ' + ent.ruins.join(', ') + '. Use dd/mm/aaaa.' : '';
    try { localStorage.setItem(LS, JSON.stringify({ extra: $('przExtra').value, fac: $('przFac').checked })); } catch (e) { /* sem armazenamento */ }
    $('przRecWrap').hidden = ent.cg;
    const r = calcular(ent);
    if (!r) { out.innerHTML = '<p class="hint">Informe a data da ciência oficial da Nota de Punição para ver os prazos.</p>'; $('przTxt').value = ''; return; }
    const linhas = r.etapas.map(x => {
      const real = x.real ? '<br><small>' + x.realTxt + ' ' + br(x.real) + '</small>' : '';
      const fora = x.fora ? '<br><b class="cai">Protocolado depois do prazo: o recurso pode ser considerado prejudicado (art. 57 do RDE).</b>' : '';
      const pul = x.pulados.length ? '<br><small>Não contados: ' + x.pulados.join('; ') + '</small>' : '';
      return '<tr' + (x.estim ? ' class="est"' : '') + '><th scope="row">' + x.t + '<br><small>' + x.quem + '</small></th>' +
        '<td>' + x.n + ' dias úteis a partir do dia seguinte a ' + br(x.de) + '<br><small>' + x.deTxt + '</small>' + pul + '</td>' +
        '<td><b>' + brS(x.fim) + '</b>' + (x.estim ? '<br><small>estimativa</small>' : '') + real + fora + '</td>' +
        '<td><small>' + x.base + '</small></td></tr>';
    }).join('');
    const pr = r.etapas[0];
    const semPedido = ent.prProt ? '' :
      '<p class="przFim">Sem pedido de reconsideração até <b>' + brS(pr.fim) + '</b>, a punição fica definitiva a partir de <b>' + brS(add(pr.fim, 1)) +
      '</b>, e a Nota de Cumprimento de Punição pode ser publicada (Port. CG 235/2024, art. 21, § 3º).</p>';
    const fimTxt = r.fimCadeia === 'cg' ? '<p class="przFim">Punição aplicada pelo Comandante-Geral: cabe só o pedido de reconsideração de ato; da decisão dele não cabe recurso.</p>'
      : r.fimCadeia ? '<p class="przFim">O Comandante-Geral é a última instância recursal: da decisão dele não cabe recurso. Exauridos os recursos, publica-se a Nota de Cumprimento de Punição (Port. CG 235/2024, art. 21, § 3º).</p>' : '';
    out.innerHTML = semPedido + fimTxt +
      '<div class="przT"><table><thead><tr><th scope="col">Etapa</th><th scope="col">Como conta</th><th scope="col">Último dia</th><th scope="col">Base</th></tr></thead><tbody>' + linhas + '</tbody></table></div>' +
      '<p class="hint">Linhas em itálico são estimativas: supõem que cada etapa anterior usou o prazo inteiro. Informe as datas reais acima para trocar a estimativa pelo prazo certo. Os recursos sobem pelo canal de comando até o Comandante-Geral, última instância: marque no recurso dirigido a ele.</p>';
    $('przTxt').value = texto(r);
  }

  function iniciar() {
    if (!$('przBox')) return;
    $('przRecs').innerHTML = campoRec(0);
    try { const s = JSON.parse(localStorage.getItem(LS) || '{}'); if (s.extra) $('przExtra').value = s.extra; if (s.fac) $('przFac').checked = true; } catch (e) { /* ignora */ }
    $('przBox').addEventListener('input', render);
    $('przBox').addEventListener('change', render);
    $('przMais').addEventListener('click', () => { if (nRec >= 5) return; $('przRecs').insertAdjacentHTML('beforeend', campoRec(nRec)); nRec++; render(); });
    $('przMenos').addEventListener('click', () => { if (nRec <= 1) return; nRec--; const f = $('przRecs').querySelector('[data-i="' + nRec + '"]'); if (f) f.remove(); render(); });
    $('przCp').addEventListener('click', () => {
      const t = $('przTxt'); if (!t.value) return;
      const ok = () => { $('przOk').textContent = 'Copiado.'; setTimeout(() => { $('przOk').textContent = ''; }, 2500); };
      if (navigator.clipboard) navigator.clipboard.writeText(t.value).then(ok, () => { t.select(); document.execCommand('copy'); ok(); });
      else { t.select(); document.execCommand('copy'); ok(); }
    });
    $('przLimpa').addEventListener('click', () => {
      ['przCi', 'przPrP', 'przDpC'].forEach(id => { $(id).value = ''; });
      $('przCg').checked = false; $('przRecs').innerHTML = campoRec(0); nRec = 1; render();
    });
    render();
  }

  window.SYSPAD_PRAZOS = { calcular, somaUteis, feriados, facultativos, pascoa, lerExtras, deIso, br, render };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
