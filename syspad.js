/* SYSPAD – Sistema de Processos Administrativos Disciplinares
   Camada do piloto: login, histórico, casos semelhantes, painel e administração.
   Desenvolvido por: Major QOBM CBMPR Murilo Sinque de Paula */
(() => {
const VERSAO = '0.2.24-piloto';
const CFG = window.SYSPAD_CONFIG || {};
const CALC = window.SYSPAD_CALC;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const PAPEIS = {pendente:'Aguardando liberação', comandante:'Comandante (própria unidade)', sjd:'SJD (própria unidade)', admin:'Administrador', bloqueado:'Bloqueado'};
/* CPF: só números, com os dois dígitos verificadores conferidos (o banco confere de novo). */
const soNum = s => String(s || '').replace(/\D/g, '');
function cpfValido(c) {
  const d = soNum(c);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}
const cpfFmt = c => { const d = soNum(c); return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d; };
function mascaraCpf(el) {
  el.addEventListener('input', () => { const d = soNum(el.value).slice(0, 11);
    el.value = d.length > 9 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d.length > 6 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}` : d.length > 3 ? `${d.slice(0, 3)}.${d.slice(3)}` : d; });
}
window.SYSPAD_CPF = {valido: cpfValido, formata: cpfFmt};
const LIG = {unica:'Falta única', conexao:'Ligadas (conexão)', independentes:'Independentes'};
const PREP = {arit:'Fica a conta', agr:'O que piora pesa mais', ate:'O que ajuda pesa mais'};
const TAM = {leve:'leve', media:'média', grave:'grave'};
const NIVEL = {excepcional:'Excepcional', otimo:'Ótimo', bom:'Bom', insuficiente:'Insuficiente', mau:'Mau'};
const dataBR = d => new Date(d).toLocaleString('pt-BR', {dateStyle:'short', timeStyle:'short'});
const itemN = id => (CALC.BYID[id] ? String(CALC.BYID[id].n) + (CALC.BYID[id].mod ? (CALC.BYID[id].c === 'G' ? ' (grave)' : ' (média)') : '') : id);
$('ver').textContent = 'versão ' + VERSAO;
if ($('ver2')) $('ver2').textContent = 'versão ' + VERSAO;

let sb = null, me = null, unidades = [], histRows = [], painelCache = null, salvoId = null;
const VIEWS = ['vCarregando', 'vCfg', 'vLogin', 'vPend', 'vCalc', 'vHist', 'vPainel', 'vAdmin', 'vSobre'];
function show(v) {
  VIEWS.forEach(id => { const el = $(id); if (el) el.hidden = id !== v; });
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === v ? 'page' : 'false'));
  document.body.classList.toggle('na-calc', v === 'vCalc');
  window.scrollTo(0, 0);
}
function msg(el, texto, tipo) { el.textContent = texto || ''; el.className = 'msg' + (tipo ? ' ' + tipo : ''); }

/* ---------- configuração ---------- */
if (CFG.demo) { // versão de demonstração: só a calculadora, sem login e sem histórico
  $('saveBox').hidden = true; $('tabs').hidden = true;
  document.querySelector('.hd .tag').textContent = 'CBMPR · Demonstração da calculadora (sem login e sem histórico) · versão ' + VERSAO;
  show('vCalc'); return;
}
if (!CFG.url || !CFG.chave || !window.supabase) { show('vCfg'); return; }
if ($('aDemo')) $('aDemo').addEventListener('click', e => { e.preventDefault(); location.hash = 'demo'; location.reload(); });
const RECUPERA = /type=recovery/.test(location.hash); // veio do link de nova senha
sb = window.supabase.createClient(CFG.url, CFG.chave, {auth: {persistSession: true, autoRefreshToken: true}});

const ERROS = [
  [/invalid login credentials/i, 'E-mail ou senha incorretos. Se esqueceu a senha, clique em "Esqueci a senha" (pedir acesso de novo não troca a senha).'],
  [/email not confirmed/i, 'Seu pedido de acesso ainda aguarda a liberação do administrador do SYSPAD. Assim que ele liberar, entre com este e-mail e a sua senha.'],
  [/user already registered/i, 'Já existe um cadastro com este e-mail. Use "Entrar".'],
  [/password should be at least/i, 'A senha é curta demais. Use pelo menos 8 caracteres.'],
  [/rate limit|too many/i, 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.'],
  [/failed to fetch|network/i, 'Sem conexão com o servidor. Confira a internet e tente de novo.'],
  [/row-level security|permission denied/i, 'Você não tem permissão para fazer isso.'],
  [/CPF_JA_CADASTRADO|perfis_cpf_key/i, 'Já existe um cadastro com este CPF. Fale com o administrador do SYSPAD.'],
  [/CPF_INVALIDO|cpf_valido|cpf_check/i, 'CPF inválido. Confira os números.'],
  [/database error saving new user/i, 'Não foi possível criar o cadastro. Confira o CPF (ele pode já estar cadastrado) e tente de novo.'],
  [/pre_cadastros_pkey/i, 'Este e-mail já está cadastrado.'],
  [/próprio papel|pelo menos um administrador/i, null],
];
const traduz = e => { const t = (e && (e.message || e.error_description)) || String(e); const m = ERROS.find(([r]) => r.test(t)); return m ? (m[1] || t) : 'Algo deu errado: ' + t; };

/* ---------- unidades ---------- */
async function carregaUnidades() {
  const {data, error} = await sb.from('unidades').select('id,nome,ativa').order('nome');
  if (error) throw error;
  unidades = data || [];
}
const nomeUn = id => (unidades.find(u => u.id === id) || {}).nome || '—';
const opcoesUn = (sel, soAtivas, vazio) => (vazio ? `<option value="">${esc(vazio)}</option>` : '') +
  unidades.filter(u => !soAtivas || u.ativa).map(u => `<option value="${u.id}"${u.id === sel ? ' selected' : ''}>${esc(u.nome)}</option>`).join('');

/* ---------- entrada ---------- */
async function iniciar() {
  show('vCarregando');
  try {
    const {data: {session}} = await sb.auth.getSession();
    if (!session) return telaLogin();
    if (RECUPERA) { await telaLogin(); $('cNova').hidden = false; return; }
    await carregaPerfil();
  } catch (e) { telaLogin(traduz(e)); }
}
async function telaLogin(aviso) {
  me = null; $('userBar').hidden = true; $('tabs').hidden = true;
  try { await carregaUnidades(); } catch (e) { /* lista de unidades fica vazia */ }
  $('pUn').innerHTML = opcoesUn(null, true, 'Escolha a sua unidade');
  $('cNova').hidden = true;
  show('vLogin'); msg($('lMsg'), aviso || '', aviso ? 'erro' : '');
}
async function carregaPerfil() {
  const {data: {user}} = await sb.auth.getUser();
  if (!user) return telaLogin();
  await carregaUnidades();
  const {data, error} = await sb.from('perfis').select('*').eq('id', user.id).maybeSingle();
  if (error) throw error;
  me = data || {id: user.id, email: user.email, papel: 'pendente', nome: ''};
  if ((me.papel === 'comandante' || me.papel === 'sjd') && !me.unidade_id) me = Object.assign({}, me, {papel: 'pendente'}); // comandante sem unidade aguarda o admin
  $('ubTxt').textContent = `${me.posto ? me.posto + ' ' : ''}${me.nome || me.email} · ${PAPEIS[me.papel] || me.papel}${me.unidade_id ? ' · ' + nomeUn(me.unidade_id) : ''}`;
  $('userBar').hidden = false;
  if (me.papel === 'pendente' || me.papel === 'bloqueado') {
    $('tabs').hidden = true;
    $('pendTxt').textContent = me.papel === 'bloqueado'
      ? 'Seu acesso ao SYSPAD está bloqueado. Fale com o administrador.'
      : 'Seu pedido foi registrado. O administrador do SYSPAD precisa liberar o seu acesso e vincular você à sua unidade. Depois disso, entre de novo.';
    return show('vPend');
  }
  document.querySelectorAll('#tabs [data-role]').forEach(b => {
    b.hidden = me.papel !== b.dataset.role;
  });
  $('tabs').hidden = false;
  prepararSalvar(); recuperaRascunho();
  show('vCalc');
}
$('fLogin').addEventListener('submit', async e => {
  e.preventDefault();
  const b = e.submitter || $('fLogin').querySelector('button'); b.disabled = true; msg($('lMsg'), 'Entrando…');
  const {error} = await sb.auth.signInWithPassword({email: $('lEmail').value.trim(), password: $('lSenha').value});
  b.disabled = false;
  if (error) return msg($('lMsg'), traduz(error), 'erro');
  $('lSenha').value = ''; msg($('lMsg'), '');
  try { await carregaPerfil(); } catch (er) { msg($('lMsg'), traduz(er), 'erro'); }
});
$('bPedir').addEventListener('click', () => { $('cPedir').hidden = false; $('cPedir').scrollIntoView && $('cPedir').scrollIntoView({behavior: 'smooth'}); });
$('bEsqueci').addEventListener('click', async () => {
  const email = $('lEmail').value.trim();
  if (!email) { $('lEmail').focus(); return msg($('lMsg'), 'Escreva o seu e-mail no campo acima e clique de novo em "Esqueci a senha".', ''); }
  msg($('lMsg'), 'Enviando…');
  const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo: location.origin + location.pathname});
  msg($('lMsg'), error ? traduz(error) : 'Se este e-mail tiver cadastro, chegará uma mensagem com o link para criar uma nova senha. Confira também a caixa de spam.', error ? 'erro' : 'ok');
});
$('fNova').addEventListener('submit', async e => {
  e.preventDefault();
  const s1 = $('nSenha').value, s2 = $('nSenha2').value;
  if (s1.length < 8) return msg($('nMsg'), 'Use uma senha com pelo menos 8 caracteres.', 'erro');
  if (s1 !== s2) return msg($('nMsg'), 'As duas senhas não são iguais.', 'erro');
  const b = $('fNova').querySelector('button'); b.disabled = true; msg($('nMsg'), 'Salvando…');
  const {error} = await sb.auth.updateUser({password: s1});
  b.disabled = false;
  if (error) return msg($('nMsg'), traduz(error), 'erro');
  $('fNova').reset(); $('cNova').hidden = true;
  try { await carregaPerfil(); } catch (er) { telaLogin(traduz(er)); }
});
mascaraCpf($('pCpf'));
$('fPedir').addEventListener('submit', async e => {
  e.preventDefault();
  const s1 = $('pSenha').value, s2 = $('pSenha2').value;
  if (s1.length < 8) return msg($('pMsg'), 'Use uma senha com pelo menos 8 caracteres.', 'erro');
  if (s1 !== s2) return msg($('pMsg'), 'As duas senhas não são iguais.', 'erro');
  if (!cpfValido($('pCpf').value)) return msg($('pMsg'), 'CPF inválido. Confira os números.', 'erro');
  const b = $('fPedir').querySelector('button[type=submit]'); b.disabled = true; msg($('pMsg'), 'Enviando…');
  const {data, error} = await sb.auth.signUp({email: $('pEmail').value.trim(), password: s1,
    options: {data: {nome: $('pNome').value.trim(), posto: $('pPosto').value.trim(), funcao: $('pFuncao').value.trim(), unidade_id: $('pUn').value, cpf: soNum($('pCpf').value)},
      emailRedirectTo: location.origin + location.pathname}});
  b.disabled = false;
  if (error) return msg($('pMsg'), traduz(error), 'erro');
  /* E-mail que já tem cadastro: o Supabase responde como se fosse novo, mas não muda a senha. */
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0)
    return msg($('pMsg'), 'Este e-mail já tem cadastro no SYSPAD. Pedir acesso de novo não troca a senha. Use "Entrar" com a senha do primeiro pedido. Se não lembra, escreva o e-mail no campo de login e clique em "Esqueci a senha".', 'erro');
  $('fPedir').reset();
  if (data.session) { try { await carregaPerfil(); } catch (er) { msg($('pMsg'), traduz(er), 'erro'); } }
  else msg($('pMsg'), 'Pedido registrado. O administrador do SYSPAD recebe o aviso e libera o seu acesso. Depois disso, é só entrar com o seu e-mail e a sua senha (não precisa clicar em nenhum link).', 'ok');
});
async function sair() { await sb.auth.signOut(); telaLogin(); }
$('bSair').addEventListener('click', sair);
$('bSair2').addEventListener('click', sair);
sb.auth.onAuthStateChange(ev => {
  if (ev === 'SIGNED_OUT' && me) { me = null; telaLogin(); }
  if (ev === 'PASSWORD_RECOVERY' && !RECUPERA) setTimeout(() => { show('vLogin'); $('cNova').hidden = false; }, 0);
});

/* ---------- abas ---------- */
$('tabs').addEventListener('click', e => {
  const b = e.target.closest('button[data-tab]'); if (!b) return;
  const v = b.dataset.tab; show(v);
  if (v === 'vHist') abrirHistorico();
  if (v === 'vPainel') abrirPainel();
  if (v === 'vAdmin') abrirAdmin();
});

/* ---------- rascunho no aparelho ---------- */
const chaveRasc = () => 'syspad-rascunho-' + (me ? me.id : 'x');
let rascTimer = null;
function guardaRascunho() {
  if (!me) return;
  clearTimeout(rascTimer);
  rascTimer = setTimeout(() => {
    try {
      const d = CALC.estado();
      const vazio = !d.sel.length && !d.agr.length && !d.ate.length;
      if (vazio) localStorage.removeItem(chaveRasc());
      else localStorage.setItem(chaveRasc(), JSON.stringify({quando: Date.now(), d: {sel: d.sel, tamEscolhido: d.tamEscolhido, clsOf: d.clsOf, ovm: d.ovm, prinPick: d.prinPick, link: d.link, agr: d.agr, ate: d.ate, mode: d.mode, motiv: d.motiv},
        extra: {ano: $('sAno').value, fatd: $('sFatd').value, obs: $('sObs').value}}));
    } catch (e) { /* armazenamento indisponível */ }
  }, 600);
}
function recuperaRascunho() {
  let r = null;
  try { r = JSON.parse(localStorage.getItem(chaveRasc()) || 'null'); } catch (e) { r = null; }
  const bar = $('draftBar');
  if (!r || !r.d) { bar.hidden = true; return; }
  CALC.restaurar(r.d);
  if (r.extra) { $('sAno').value = r.extra.ano || $('sAno').value; $('sFatd').value = r.extra.fatd || ''; $('sObs').value = r.extra.obs || ''; }
  bar.innerHTML = `Rascunho recuperado deste aparelho (${esc(dataBR(r.quando))}). <button type="button" class="linkbtn" id="bDescarta">Começar do zero</button>`;
  bar.hidden = false;
  $('bDescarta').onclick = novoCaso;
}
function novoCaso() {
  try { localStorage.removeItem(chaveRasc()); } catch (e) {}
  if ($('cmpLimpar')) $('cmpLimpar').click();
  CALC.limpar(); $('sFatd').value = ''; $('sObs').value = ''; $('sOk').checked = false; salvoId = null;
  msg($('sMsg'), ''); $('draftBar').hidden = true; window.scrollTo(0, 0);
}
['sAno', 'sFatd', 'sObs'].forEach(id => $(id).addEventListener('input', guardaRascunho));

/* ---------- casos semelhantes ---------- */
let simTimer = null, simUlt = '';
function pedeSemelhantes() {
  if (!me) return;
  const ids = CALC.estado().sel, k = ids.join(',');
  if (k === simUlt) return; simUlt = k;
  clearTimeout(simTimer);
  const box = $('simBox');
  if (!ids.length) { box.hidden = true; return; }
  simTimer = setTimeout(async () => {
    const {data, error} = await sb.rpc('casos_semelhantes', {ids});
    if (error || !Array.isArray(data)) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = '<h3>Casos anteriores no SYSPAD</h3>' + data.map(x => {
      const res = (x.resultados || []).map(r => `${esc(r.texto)} (${r.vezes}×)`).join('; ');
      return `<p><b>Item ${esc(itemN(x.item))}:</b> ${x.total ? `${x.total} ${x.total === 1 ? 'caso' : 'casos'} no CBMPR, ${x.na_unidade} na sua unidade.` : 'nenhum caso registrado ainda.'}${x.sozinho ? ` Quando foi a única falta: ${res}.` : ''}</p>`;
    }).join('') + '<p class="hint">Serve de referência. Cada caso tem as suas circunstâncias.</p>';
  }, 400);
}

/* ---------- salvar no histórico ---------- */
function prepararSalvar() {
  $('sAno').value = $('sAno').value || new Date().getFullYear();
  const un = $('sUn');
  if (me.papel === 'admin') { un.innerHTML = opcoesUn(me.unidade_id, true, 'Escolha a unidade'); un.disabled = false; }
  else { un.innerHTML = me.unidade_id ? `<option value="${me.unidade_id}">${esc(nomeUn(me.unidade_id))}</option>` : '<option value="">Sem unidade vinculada</option>'; un.disabled = true; }
}
/* documentos de outro FATD: o administrador escolhe de novo a unidade do caso (não fica a do caso anterior) */
let fatdUlt = null;
window.addEventListener('syspad-dec', e => {
  const d = e.detail || {}; if (!d.lida || !me || me.papel !== 'admin') return;
  const f = d.fatd ? d.fatd.replace(/\s/g, '') : null;
  if (f !== fatdUlt && $('sUn') && !$('sUn').disabled) $('sUn').value = '';
  fatdUlt = f;
});
const RX_CPF = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/;
const RX_RG = /\bRG\b\s*(n[ºo°.]*\s*)?[:\-]?\s*\d/i;
$('bSalvar').addEventListener('click', async () => {
  const d = CALC.estado(), m = $('sMsg');
  if (!d.sel.length) return msg(m, 'Marque pelo menos uma transgressão no passo 1 antes de salvar.', 'erro');
  if (!$('sUn').value) return msg(m, me.papel === 'admin' ? 'Escolha a unidade do caso.' : 'Peça ao administrador para vincular você a uma unidade.', 'erro');
  if (!$('sOk').checked) return msg(m, 'Confirme que não escreveu dados que identifiquem o militar.', 'erro');
  const textos = [$('sObs').value, $('sFatd').value, d.motiv, ...Object.values(d.ovm)].join(' \n ');
  if (RX_CPF.test(textos) || RX_RG.test(textos)) return msg(m, 'Parece haver um CPF ou RG em algum campo. Tire esse dado antes de salvar.', 'erro');
  const caso = {
    unidade_id: Number($('sUn').value), criado_por: me.id,
    ano: Number($('sAno').value) || null, fatd: $('sFatd').value.trim() || null,
    itens: d.sel.map(id => ({id, n: CALC.BYID[id].n, base: {L: 'leve', M: 'media', G: 'grave'}[CALC.BYID[id].c], tamanho: d.clsOf[id], motivo: d.ovm[id] || ''})),
    itens_ids: d.sel,
    ligacao: d.sel.length < 2 ? 'unica' : (d.link === 'con' ? 'conexao' : 'independentes'),
    principal: d.principal, agravantes: d.agrCodes, atenuantes: d.ateCodes,
    preponderancia: d.mode, motivo_preponderancia: d.motiv || null,
    resultado: d.grupos, resultado_texto: d.resumo.slice(0, 600), texto_decisao: d.txtF,
    observacao: $('sObs').value.trim() || null, versao: VERSAO,
    comportamento: (window.SYSPAD_CMP && window.SYSPAD_CMP.estado && window.SYSPAD_CMP.estado()) || null
  };
  const b = $('bSalvar'); b.disabled = true; msg(m, 'Salvando…');
  const {data, error} = await sb.from('casos').insert(caso).select('id').single();
  b.disabled = false;
  if (error) return msg(m, traduz(error), 'erro');
  salvoId = data.id; painelCache = null;
  try { localStorage.removeItem(chaveRasc()); } catch (e) {}
  $('draftBar').hidden = true;
  msg(m, `Caso salvo no histórico em ${dataBR(Date.now())}.`, 'ok');
  abrirAvaliacao();
});
$('bNovo').addEventListener('click', novoCaso);

/* ---------- avaliação do piloto ---------- */
const dlgA = $('dlgAval');
function abrirAvaliacao() { $('fAval').reset(); msg($('aMsg'), ''); if (dlgA.showModal) dlgA.showModal(); else dlgA.setAttribute('open', ''); }
const fechaA = () => { if (dlgA.close) dlgA.close(); else dlgA.removeAttribute('open'); };
$('aFechar').addEventListener('click', fechaA);
$('aPular').addEventListener('click', fechaA);
$('fAval').addEventListener('submit', async e => {
  e.preventDefault();
  const nota = (document.querySelector('input[name=aNota]:checked') || {}).value;
  if (!nota) return msg($('aMsg'), 'Escolha uma nota de 1 a 5.', 'erro');
  const {error} = await sb.from('avaliacoes').insert({caso_id: salvoId, usuario_id: me.id, unidade_id: me.unidade_id || null,
    ajudou: Number(nota), minutos: Number($('aMin').value) || null, comentario: $('aCom').value.trim() || null});
  if (error) return msg($('aMsg'), traduz(error), 'erro');
  fechaA(); msg($('sMsg'), $('sMsg').textContent + ' Obrigado pela avaliação.', 'ok');
});

/* ---------- histórico ---------- */
function abrirHistorico() {
  const todos = me.papel === 'admin';
  $('hUnWrap').hidden = !todos;
  if (todos && !$('hUn').options.length) $('hUn').innerHTML = opcoesUn(null, false, 'Todas as unidades');
  $('hLead').textContent = todos ? 'Casos de todas as unidades. Clique em "Ver" para abrir a dosimetria completa.' : `Casos da sua unidade (${nomeUn(me.unidade_id)}). Clique em "Ver" para abrir a dosimetria completa.`;
  buscarHistorico();
}
async function buscarHistorico() {
  const body = $('hBody'); body.innerHTML = '<tr><td colspan="7">Carregando…</td></tr>';
  let q = sb.from('casos').select('*').order('criado_em', {ascending: false}).limit(500);
  if (!$('hUnWrap').hidden && $('hUn').value) q = q.eq('unidade_id', Number($('hUn').value));
  const it = $('hItem').value.trim();
  if (it) { const ids = CALC.ENT.filter(x => String(x.n) === it).map(x => x.id); q = q.overlaps('itens_ids', ids.length ? ids : ['-']); }
  if ($('hAno').value) q = q.eq('ano', Number($('hAno').value));
  if ($('hFatd').value.trim()) q = q.ilike('fatd', '%' + $('hFatd').value.trim().replace(/[%_]/g, '') + '%');
  const {data, error} = await q;
  if (error) { body.innerHTML = `<tr><td colspan="7">${esc(traduz(error))}</td></tr>`; return; }
  histRows = data || [];
  $('hCount').textContent = histRows.length ? `${histRows.length} ${histRows.length === 1 ? 'caso' : 'casos'}${histRows.length === 500 ? ' (os 500 mais recentes)' : ''}.` : '';
  body.innerHTML = histRows.length ? histRows.map(c => `<tr>
    <td data-l="Data">${esc(dataBR(c.criado_em))}</td><td data-l="Unidade">${esc(nomeUn(c.unidade_id))}</td>
    <td data-l="FATD">${esc(c.fatd || '—')}</td><td data-l="Itens">${esc(c.itens_ids.map(itemN).join(', '))}</td>
    <td data-l="Ligação">${esc(LIG[c.ligacao] || c.ligacao)}</td><td data-l="Resultado">${esc(c.resultado_texto)}</td>
    <td class="acts"><button type="button" data-ver="${c.id}">Ver</button>${podeApagar(c) ? `<button type="button" data-apagar="${c.id}">Apagar</button>` : ''}</td></tr>`).join('')
    : '<tr><td colspan="7">Nenhum caso encontrado.</td></tr>';
}
const podeApagar = c => me.papel === 'admin' || c.criado_por === me.id;
$('hBuscar').addEventListener('click', buscarHistorico);
$('fHist').addEventListener('submit', e => { e.preventDefault(); buscarHistorico(); });
$('hBody').addEventListener('click', async e => {
  const v = e.target.closest('[data-ver]'), a = e.target.closest('[data-apagar]');
  if (v) verCaso(histRows.find(c => c.id === v.dataset.ver));
  if (a) {
    const c = histRows.find(x => x.id === a.dataset.apagar);
    if (!c || !confirmar(`Apagar do histórico o caso de ${dataBR(c.criado_em)} (${c.itens_ids.map(itemN).join(', ')})? Isso não pode ser desfeito.`)) return;
    const {error} = await sb.from('casos').delete().eq('id', c.id);
    if (error) return alertaMsg(traduz(error));
    painelCache = null; buscarHistorico();
  }
});
function confirmar(t) { try { return window.confirm(t); } catch (e) { return false; } }
function alertaMsg(t) { $('hCount').textContent = t; }

const dlgC = $('dlgCaso'); let casoAberto = null;
function verCaso(c) {
  if (!c) return; casoAberto = c;
  const itens = (c.itens || []).map(i => {
    const E = CALC.BYID[i.id];
    return `<li><b>Item ${esc(itemN(i.id))}</b> – ${esc(E ? E.t : '')}. Tamanho: ${esc(TAM[i.tamanho] || i.tamanho)}${i.tamanho !== i.base ? ` (base: ${esc(TAM[i.base] || i.base)}; motivo: ${esc(i.motivo || 'não informado')})` : ''}.</li>`;
  }).join('');
  $('cBody').innerHTML = `
    <p class="meta">${esc(nomeUn(c.unidade_id))} · ${esc(dataBR(c.criado_em))}${c.ano ? ' · ano ' + esc(c.ano) : ''}${c.fatd ? ' · FATD ' + esc(c.fatd) : ''} · versão ${esc(c.versao || '')}</p>
    <h3>Transgressões</h3><ul>${itens}</ul>
    <p><b>Ligação:</b> ${esc(LIG[c.ligacao] || c.ligacao)}${c.ligacao === 'conexao' && c.principal ? ` · principal: item ${esc(itemN(c.principal))}` : ''}</p>
    <p><b>Agravantes (art. 20):</b> ${esc((c.agravantes || []).join('; ') || 'nenhuma')} · <b>Atenuantes (art. 19):</b> ${esc((c.atenuantes || []).join('; ') || 'nenhuma')}</p>
    <p><b>A conta ficou justa?</b> ${esc(PREP[c.preponderancia] || c.preponderancia)}${c.motivo_preponderancia ? ' – ' + esc(c.motivo_preponderancia) : ''}</p>
    <p class="res"><b>Resultado:</b> ${esc(c.resultado_texto)}</p>
    ${c.comportamento ? `<p><b>Comportamento:</b> ${esc(NIVEL[c.comportamento.antes] || '')}${c.comportamento.depois !== c.comportamento.antes ? ' → ' + esc(NIVEL[c.comportamento.depois] || '') + ' (caiu)' : ' (permaneceu)'}${c.comportamento.volta ? ' · volta em ' + esc(new Date(c.comportamento.volta + 'T12:00').toLocaleDateString('pt-BR')) : c.comportamento.proximo ? ' · pode melhorar em ' + esc(new Date(c.comportamento.proximo.quando + 'T12:00').toLocaleDateString('pt-BR')) : ''}</p>` : ''}
    <h3>Texto da dosimetria</h3><textarea readonly id="cTxt">${esc(c.texto_decisao)}</textarea>
    ${c.observacao ? `<h3>Observação</h3><p>${esc(c.observacao)}</p>` : ''}`;
  if (dlgC.showModal) dlgC.showModal(); else dlgC.setAttribute('open', '');
}
const fechaC = () => { if (dlgC.close) dlgC.close(); else dlgC.removeAttribute('open'); };
$('cFechar').addEventListener('click', fechaC);
dlgC.addEventListener('click', e => { if (e.target === dlgC) fechaC(); });
$('cCopiar').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('cTxt').value); $('cCopiar').textContent = 'Copiado'; } catch (e) { $('cTxt').select(); } setTimeout(() => { $('cCopiar').textContent = 'Copiar texto'; }, 2000); });
$('cAbrir').addEventListener('click', () => {
  const c = casoAberto; if (!c) return;
  const clsOf = {}, ovm = {};
  (c.itens || []).forEach(i => { clsOf[i.id] = i.tamanho; if (i.motivo) ovm[i.id] = i.motivo; });
  CALC.restaurar({sel: c.itens_ids, tamEscolhido: true, clsOf, ovm, prinPick: c.principal, link: c.ligacao === 'independentes' ? 'ind' : 'con',
    agr: (c.agravantes || []).map(x => CALC.AGRIDS[x]).filter(Boolean),
    ate: (c.atenuantes || []).map(x => CALC.ATEIDS[x]).filter(Boolean), mode: c.preponderancia, motiv: c.motivo_preponderancia || ''});
  fechaC(); show('vCalc');
  $('draftBar').innerHTML = 'Caso do histórico aberto na calculadora para estudo. Ele não será salvo de novo, a não ser que você clique em "Salvar no histórico".';
  $('draftBar').hidden = false;
});
function csv(rows, cols) {
  const q = v => { const s = v == null ? '' : String(v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '﻿' + [cols.map(c => c[0]).join(';'), ...rows.map(r => cols.map(c => q(c[1](r))).join(';'))].join('\n');
}
function baixar(nome, texto) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], {type: 'text/csv;charset=utf-8'}));
  a.download = nome; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const COLS_CASOS = [
  ['data', c => dataBR(c.criado_em)], ['unidade', c => nomeUn(c.unidade_id)], ['ano', c => c.ano], ['fatd', c => c.fatd],
  ['itens', c => c.itens_ids.map(itemN).join(', ')], ['tamanhos', c => (c.itens || []).map(i => `${itemN(i.id)}:${i.tamanho}`).join(', ')],
  ['ligacao', c => LIG[c.ligacao]], ['agravantes', c => (c.agravantes || []).join(' | ')], ['atenuantes', c => (c.atenuantes || []).join(' | ')],
  ['conta', c => PREP[c.preponderancia]], ['resultado', c => c.resultado_texto],
  ['comportamento_antes', c => c.comportamento ? NIVEL[c.comportamento.antes] : ''], ['comportamento_depois', c => c.comportamento ? NIVEL[c.comportamento.depois] : ''], ['texto_dosimetria', c => c.texto_decisao], ['observacao', c => c.observacao]];
$('hCsv').addEventListener('click', () => baixar(`syspad-historico-${new Date().toISOString().slice(0, 10)}.csv`, csv(histRows, COLS_CASOS)));

/* ---------- painel ---------- */
async function abrirPainel(forcar) {
  if (painelCache && !forcar) return desenhaPainel(painelCache);
  $('pTiles').innerHTML = '<p>Carregando…</p>';
  const [c, p, a] = await Promise.all([
    sb.from('casos').select('*').order('criado_em', {ascending: false}).limit(5000),
    sb.from('perfis').select('id,papel,unidade_id'),
    sb.from('avaliacoes').select('*').order('criado_em', {ascending: false}).limit(5000)]);
  const err = c.error || p.error || a.error;
  if (err) { $('pTiles').innerHTML = `<p>${esc(traduz(err))}</p>`; return; }
  painelCache = {casos: c.data || [], perfis: p.data || [], aval: a.data || []};
  desenhaPainel(painelCache);
}
function barras(lista, total) {
  if (!lista.length) return '<p class="hint">Ainda sem dados.</p>';
  const max = Math.max(...lista.map(x => x[1]));
  return `<table class="bars"><tbody>${lista.map(([rot, v]) => `<tr><th scope="row">${esc(rot)}</th><td><span class="bar-t" title="${esc(rot)}: ${v}"><span class="bar-f" style="width:${Math.max(2, Math.round(v / max * 100))}%"></span></span></td><td class="num">${v}${total ? ` <small>(${Math.round(v / total * 100)}%)</small>` : ''}</td></tr>`).join('')}</tbody></table>`;
}
const conta = (arr, f) => { const m = new Map(); arr.forEach(x => [].concat(f(x)).forEach(k => m.set(k, (m.get(k) || 0) + 1))); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
function desenhaPainel({casos, perfis, aval}) {
  const ativos = perfis.filter(x => ['comandante', 'sjd', 'admin'].includes(x.papel)).length, pend = perfis.filter(x => x.papel === 'pendente').length;
  const notas = aval.filter(x => x.ajudou), media = notas.length ? (notas.reduce((s, x) => s + x.ajudou, 0) / notas.length) : null;
  const mins = aval.filter(x => x.minutos), mmin = mins.length ? Math.round(mins.reduce((s, x) => s + x.minutos, 0) / mins.length) : null;
  const itensTodos = casos.flatMap(c => c.itens || []), mantidos = itensTodos.filter(i => i.tamanho === i.base).length;
  const tile = (v, r, s) => `<div class="tile"><p class="tv">${v}</p><p class="tr">${r}</p>${s ? `<p class="ts">${s}</p>` : ''}</div>`;
  $('pTiles').innerHTML = [
    tile(casos.length, casos.length === 1 ? 'caso no histórico' : 'casos no histórico', casos.length ? (n => `${n} ${n === 1 ? 'unidade' : 'unidades'} com casos`)(new Set(casos.map(c => c.unidade_id)).size) : ''),
    tile(ativos, ativos === 1 ? 'usuário liberado' : 'usuários liberados', pend ? `${pend} aguardando liberação` : 'nenhum pedido pendente'),
    tile(itensTodos.length ? Math.round(mantidos / itensTodos.length * 100) + '%' : '—', 'classificações-base mantidas', itensTodos.length ? `${itensTodos.length - mantidos} de ${itensTodos.length} itens mudados com motivo` : ''),
    tile(media ? media.toFixed(1).replace('.', ',') : '—', 'nota média dos usuários (1 a 5)', notas.length ? `${notas.length} ${notas.length === 1 ? 'avaliação' : 'avaliações'}${mmin ? ` · ${mmin} min por caso, em média` : ''}` : 'sem avaliações ainda')].join('');
  $('pPorUn').innerHTML = barras(conta(casos, c => nomeUn(c.unidade_id)), casos.length);
  $('pItens').innerHTML = barras(conta(casos, c => [...new Set(c.itens_ids.map(id => 'Item ' + CALC.BYID[id].n))]).slice(0, 10));
  const cls = conta(itensTodos, i => TAM[i.tamanho] || i.tamanho), lig = conta(casos, c => LIG[c.ligacao]), prep = conta(casos, c => PREP[c.preponderancia]);
  $('pCls').innerHTML = barras(cls, itensTodos.length);
  $('pModo').innerHTML = barras([...lig, ...prep], 0);
  const comCmp = casos.filter(c => c.comportamento && c.comportamento.antes);
  $('pCmp').innerHTML = barras(conta(comCmp, c => c.comportamento.depois === c.comportamento.antes ? 'Permaneceu no ' + NIVEL[c.comportamento.antes] : 'Caiu para ' + NIVEL[c.comportamento.depois]), comCmp.length);
  const unicas = casos.filter(c => c.itens_ids.length === 1), porItem = new Map();
  unicas.forEach(c => { const k = c.itens_ids[0]; if (!porItem.has(k)) porItem.set(k, []); porItem.get(k).push(c.resultado_texto); });
  const linhas = [...porItem.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 30);
  $('pCons').innerHTML = linhas.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>Item</th><th>Casos</th><th>Resultado mais comum</th><th>Resultados diferentes</th></tr></thead><tbody>${linhas.map(([k, rs]) => {
    const top = conta(rs, r => r)[0], dif = new Set(rs).size;
    return `<tr><td data-l="Item">${esc(itemN(k))}</td><td data-l="Casos">${rs.length}</td><td data-l="Mais comum">${esc(top[0])} (${top[1]}×)</td><td data-l="Diferentes">${dif}</td></tr>`;
  }).join('')}</tbody></table></div>` : '<p class="hint">Ainda sem casos de falta única.</p>';
  const com = aval.filter(x => x.comentario).slice(0, 30);
  $('pAval').innerHTML = com.length ? `<ul class="coms">${com.map(x => `<li><span class="cl ${x.ajudou >= 4 ? 'L' : x.ajudou >= 3 ? 'M' : 'G'}">Nota ${x.ajudou || '—'}</span> ${esc(x.comentario)} <small>${esc(nomeUn(x.unidade_id))} · ${esc(dataBR(x.criado_em))}</small></li>`).join('')}</ul>` : '<p class="hint">Nenhum comentário ainda.</p>';
}
$('pAtual').addEventListener('click', () => abrirPainel(true));
$('pCsvCasos').addEventListener('click', () => painelCache && baixar(`syspad-casos-${new Date().toISOString().slice(0, 10)}.csv`, csv(painelCache.casos, COLS_CASOS)));
$('pCsvAval').addEventListener('click', () => painelCache && baixar(`syspad-avaliacoes-${new Date().toISOString().slice(0, 10)}.csv`, csv(painelCache.aval,
  [['data', x => dataBR(x.criado_em)], ['unidade', x => nomeUn(x.unidade_id)], ['nota', x => x.ajudou], ['minutos', x => x.minutos], ['comentario', x => x.comentario]])));

/* ---------- administração ---------- */
let perfisAdm = [];
async function abrirAdmin() {
  $('aUsers').innerHTML = '<tr><td colspan="5">Carregando…</td></tr>';
  await carregaUnidades();
  const {data, error} = await sb.from('perfis').select('*').order('criado_em', {ascending: false});
  if (error) { $('aUsers').innerHTML = `<tr><td colspan="5">${esc(traduz(error))}</td></tr>`; return; }
  const ordem = {pendente: 0, comandante: 1, sjd: 1, admin: 2, bloqueado: 3};
  perfisAdm = (data || []).sort((a, b) => ordem[a.papel] - ordem[b.papel]);
  $('aUsers').innerHTML = perfisAdm.map(p => `<tr${p.papel === 'pendente' ? ' class="pend"' : ''}>
    <td data-l="Pessoa"><b>${esc(p.posto ? p.posto + ' ' : '')}${esc(p.nome || '(sem nome)')}</b><br><small>${esc(p.email)}${p.funcao ? ' · ' + esc(p.funcao) : ''}</small></td>
    <td data-l="CPF" class="nw">${esc(cpfFmt(p.cpf))}</td>
    <td data-l="Unidade"><select data-un="${p.id}" aria-label="Unidade de ${esc(p.email)}">${opcoesUn(p.unidade_id, false, 'Sem unidade')}</select></td>
    <td data-l="Papel"><select data-papel="${p.id}" aria-label="Papel de ${esc(p.email)}"${p.id === me.id ? ' disabled' : ''}>${Object.entries(PAPEIS).map(([k, v]) => `<option value="${k}"${k === p.papel ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
    <td class="acts">${p.papel === 'pendente'
      ? `<button type="button" class="pri" data-salvar="${p.id}" data-libera="1">Autorizar e liberar acesso</button>`
      : `<button type="button" class="pri" data-salvar="${p.id}">Salvar</button>`}<span class="ok" id="ok-${p.id}"></span></td></tr>`).join('') || '<tr><td colspan="5">Nenhum usuário.</td></tr>';
  $('prUn').innerHTML = opcoesUn(null, true, 'Unidade (escolha)');
  carregaPre();
  $('aUns').innerHTML = unidades.map(u => `<li><span>${esc(u.nome)}</span><label class="ck"><input type="checkbox" data-ativa="${u.id}"${u.ativa ? ' checked' : ''}> ativa</label></li>`).join('');
}
$('aUsers').addEventListener('click', async e => {
  const b = e.target.closest('[data-salvar]'); if (!b) return;
  const id = b.dataset.salvar, un = document.querySelector(`[data-un="${id}"]`).value, pa = document.querySelector(`[data-papel="${id}"]`).value;
  const upd = {unidade_id: un ? Number(un) : null};
  if (id !== me.id) upd.papel = pa;
  /* Pedido pendente: "Autorizar e liberar acesso" libera como comandante, salvo se o administrador escolheu outro papel. */
  if (b.dataset.libera && upd.papel === 'pendente') upd.papel = 'comandante';
  if ((upd.papel === 'comandante' || upd.papel === 'sjd') && !upd.unidade_id) { $('ok-' + id).textContent = 'Escolha a unidade (para quem é de fora do CBMPR, use "Testador").'; return; }
  b.disabled = true;
  const {error} = await sb.from('perfis').update(upd).eq('id', id);
  b.disabled = false;
  if (error) { $('ok-' + id).textContent = traduz(error); return; }
  if (id === me.id) { me.unidade_id = upd.unidade_id; prepararSalvar(); }
  if (b.dataset.libera && upd.papel !== 'pendente') {
    const p = perfisAdm.find(x => x.id === id), em = p ? p.email : 'a pessoa';
    await abrirAdmin();
    $('ok-' + id) && ($('ok-' + id).textContent = `Acesso liberado. Avise ${em} que já pode entrar com o e-mail e a senha que criou.`);
  } else $('ok-' + id).textContent = 'Salvo.';
});
$('aUns').addEventListener('change', async e => {
  const c = e.target.closest('[data-ativa]'); if (!c) return;
  const {error} = await sb.from('unidades').update({ativa: c.checked}).eq('id', Number(c.dataset.ativa));
  if (error) { c.checked = !c.checked; $('aUnMsg').textContent = traduz(error); }
});
$('fUn').addEventListener('submit', async e => {
  e.preventDefault();
  const nome = $('aUnNome').value.trim(); if (!nome) return;
  const {error} = await sb.from('unidades').insert({nome});
  $('aUnMsg').textContent = error ? (/duplicate|unique/i.test(error.message) ? 'Essa unidade já existe.' : traduz(error)) : `Unidade "${nome}" adicionada.`;
  if (!error) { $('aUnNome').value = ''; abrirAdmin(); }
});

/* ---------- cadastro prévio (comandante ou administrador) ---------- */
async function carregaPre() {
  const {data, error} = await sb.from('pre_cadastros').select('*').order('criado_em', {ascending: false});
  if (error) { $('aPre').innerHTML = `<tr><td colspan="6">${esc(traduz(error))}</td></tr>`; return; }
  $('aPre').innerHTML = (data || []).map(x => `<tr><td data-l="E-mail">${esc(x.email)}</td><td data-l="CPF" class="nw">${esc(x.cpf ? cpfFmt(x.cpf) : '—')}</td>
    <td data-l="Unidade">${esc(x.unidade_id ? nomeUn(x.unidade_id) : '—')}</td><td data-l="Papel">${esc(PAPEIS[x.papel] || x.papel)}</td>
    <td data-l="Situação">${x.usado_em ? 'Cadastro feito em ' + esc(dataBR(x.usado_em)) : 'Aguardando a pessoa se cadastrar'}</td>
    <td class="acts"><button type="button" data-tirapre="${esc(x.email)}">Remover</button></td></tr>`).join('') || '<tr><td colspan="6">Nenhum cadastro prévio.</td></tr>';
}
mascaraCpf($('prCpf'));
$('fPre').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('prEmail').value.trim().toLowerCase(), cpf = soNum($('prCpf').value), papel = $('prPapel').value, un = $('prUn').value;
  if (cpf && !cpfValido(cpf)) return msg($('prMsg'), 'CPF inválido. Confira os números ou deixe em branco.', 'erro');
  if ((papel === 'comandante' || papel === 'sjd') && !un) return msg($('prMsg'), papel === 'sjd' ? 'Escolha a unidade da SJD.' : 'Escolha a unidade do comandante.', 'erro');
  const {data: novo, error} = await sb.from('pre_cadastros').insert({email, cpf: cpf || null, papel, unidade_id: un ? Number(un) : null}).select('usado_em').maybeSingle();
  if (error) return msg($('prMsg'), traduz(error), 'erro');
  $('fPre').reset();
  if (novo && novo.usado_em) { msg($('prMsg'), `${email} já tinha pedido acesso e foi liberado agora. Avise que já pode entrar com o e-mail e a senha que criou.`, 'ok'); abrirAdmin(); }
  else msg($('prMsg'), `Cadastrado. Avise ${email} para entrar no SYSPAD, clicar em "Pedir acesso" e criar a própria senha. Ao pedir, entra liberado.`, 'ok');
  carregaPre();
});
$('aPre').addEventListener('click', async e => {
  const b = e.target.closest('[data-tirapre]'); if (!b) return;
  const {error} = await sb.from('pre_cadastros').delete().eq('email', b.dataset.tirapre);
  if (error) return msg($('prMsg'), traduz(error), 'erro');
  carregaPre();
});

/* ---------- ligação com a calculadora ---------- */
CALC.aoMudar(() => { guardaRascunho(); pedeSemelhantes(); });
iniciar();
})();
