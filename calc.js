{
const EXT=['zero','um','dois','três','quatro','cinco','seis','sete','oito','nove','dez','onze','doze','treze','quatorze','quinze','dezesseis','dezessete','dezoito','dezenove','vinte','vinte e um','vinte e dois','vinte e três','vinte e quatro','vinte e cinco','vinte e seis','vinte e sete','vinte e oito','vinte e nove','trinta'];
const CLS={
 leve:{k:'L',r:1,nome:'leve',al:'a',base:'advertência',baseF:'a advertência',unit:'impedimento disciplinar',max:10,step:1,faixa:'da advertência ao impedimento disciplinar de até 10 (dez) dias',lim:'10 (dez) dias'},
 media:{k:'M',r:2,nome:'média',al:'b',base:'repreensão',baseF:'a repreensão',unit:'detenção disciplinar',max:30,step:3,faixa:'da repreensão à detenção disciplinar de até 30 (trinta) dias',lim:'30 (trinta) dias'},
 grave:{k:'G',r:3,nome:'grave',al:'c',base:'1 dia de prisão',baseF:'1 (um) dia de prisão disciplinar',unit:'prisão disciplinar',max:30,step:3,faixa:'de 1 (um) a 30 (trinta) dias de prisão disciplinar',lim:'30 (trinta) dias'}
};
const K2C={L:'leve',M:'media',G:'grave'},CN={L:'Leve',M:'Média',G:'Grave'},CHIP={T:'Todas',L:'Leves',M:'Médias',G:'Graves'};
const AGR=[
 ['a1','I','Mau comportamento','O militar está classificado no comportamento mau.'],
 ['a2','II','Duas ou mais faltas juntas','Cometeu faltas ao mesmo tempo ou ligadas entre si.'],
 ['a3','III','Reincidência','Já tem punição anterior válida, de qualquer tipo. Não contam punições canceladas ou anuladas, nem processos em andamento.'],
 ['a4','IV','Conluio','Agiu combinado com outra pessoa.'],
 ['a5','V','Abuso de autoridade','Usou o posto, a graduação ou a função para cometer a falta.'],
 ['a6','VI, a','Durante o serviço','Estava de serviço quando cometeu a falta.'],
 ['a7','VI, b','Na frente de subordinado','Um subordinado presenciou a falta.'],
 ['a8','VI, c','Premeditação','Planejou antes. Não marque se o planejamento é o próprio ato punido.'],
 ['a9','VI, d','Na frente da tropa','A tropa presenciou a falta.'],
 ['a10','VI, e','Na frente do público','Civis ou o público presenciaram a falta.']];
const ATE=[
 ['t1','I','Bom comportamento','Está no comportamento bom, ótimo ou excepcional.'],
 ['t2','II','Serviços relevantes','Tem serviços relevantes reconhecidos, como elogios ou atuação destacada.'],
 ['t3','III','Para evitar mal maior','Cometeu a falta para impedir algo pior.'],
 ['t4','IV','Em defesa própria ou de direitos','Agiu para se defender ou defender direitos, sem chegar a justificar a falta.'],
 ['t5','V','Pouca prática do serviço','Tem pouca experiência na função ou no serviço.']];
const EX={sel:['40'],link:'con',agr:['a3','a10'],ate:['t1'],mode:'arit',motiv:''};
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const n=x=>`${x} (${EXT[x]})`;
const nf=x=>`${x} (${x===1?'uma':x===2?'duas':EXT[x]})`;
const sg=x=>x<0?'−'+(-x):String(x);
const dias=x=>`${n(x)} ${x===1?'dia':'dias'}`;
const join=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' e '+a[a.length-1];
const BYID=Object.fromEntries(ENT.map(x=>[x.id,x]));
const AL='abcdefghijklmnopqrstuvwxyz';
let tamEsc=false,sel=[],clsOf={},ovm={},fItems='T',fTable='T',fDlg='T',prinPick=null,a2Auto=false,semII=false; // semII: a decisão nega agravantes e a II da conexão fica desmarcada
const LS=[];const fire=()=>LS.forEach(f=>{try{f();}catch(e){console.error(e);}});
let EXTRA='';
/* tipo da punição ("de detenção disciplinar"): vermelho e do tamanho dos dias; encolhe só se uma palavra não couber na caixa */
document.head.insertAdjacentHTML('beforeend','<style id="sp-tipo">#rUnit.tipo{font-family:Montserrat,Barlow,sans-serif;font-weight:800;line-height:1.1;color:var(--redt);font-size:clamp(18px,2.4vw,32px);white-space:nowrap;max-width:100%;margin:4px 0 6px}@supports (font-size:1cqi){#rUnit.tipo{font-size:clamp(18px,6cqi,32px)}}</style>');
function fitTipo(){const el=$('rUnit');if(!el)return;el.style.fontSize='';if(!el.classList.contains('tipo')||!el.clientWidth)return;let fs=parseFloat(getComputedStyle(el).fontSize);while(el.scrollWidth>el.clientWidth+1&&fs>16){fs-=1;el.style.fontSize=fs+'px';}}
window.addEventListener('resize',fitTipo);
/* avisos de erro comum: cada módulo manda a sua lista (calc, cmp) e o quadro mostra todas, depois do passo 5 */
const AV={};const avBox=document.createElement('div');avBox.id='avisos';$('w1').after(avBox);
const avBox2=document.createElement('div');avBox2.id='avisos2';if($('decConf2'))$('decConf2').after(avBox2);
function avisos(src,list){AV[src]=list||[];const all=Object.values(AV).flat();avBox.innerHTML=all.map(t=>`<div class="warn on">${esc(t)}</div>`).join('');
 avBox2.innerHTML=all.length?`<p class="dc warn2" style="margin:0 0 10px"><b>Atenção:</b> ${all.length===1?'há 1 aviso':'há '+all.length+' avisos'} de possível erro no fim do passo 5. Confira antes de usar o resultado.</p>`:'';}

/* ---------- listas ---------- */
const box=(arr,host)=>{$(host).innerHTML=arr.map(([id,c,t,h])=>`<label class="chk" id="l-${id}"><input type="checkbox" id="${id}"><b>${c}</b><span>${t}<small id="h-${id}">${h}</small></span></label>`).join('');};
box(AGR,'agr');box(ATE,'ate');
const chipSet=(host,cur,cb)=>{$(host).innerHTML=['T','L','M','G'].map(k=>`<button type="button" data-k="${k}" aria-pressed="${k===cur}">${CHIP[k]}</button>`).join('');$(host).onclick=e=>{const b=e.target.closest('button');if(b)cb(b.dataset.k);};};
const match=(x,q,f)=>(f==='T'||x.c===f)&&(!q||String(x.n)===q.trim()||norm(x.t+' '+x.mod).includes(norm(q)));
const uniq=l=>new Set(l.map(x=>x.n)).size;
const row=(x,name)=>`<label class="it"><input type="checkbox" name="${name}" value="${x.id}"${sel.includes(x.id)?' checked':''}><b>${x.n}</b><span>${esc(x.t)}${x.mod?`<em class="mod">${esc(x.mod)}</em>`:''}</span><span class="cl ${x.c}">${CN[x.c]}</span></label>`;
const EMPTY='<p class="empty">Nada encontrado. Tente outra palavra ou o número do item.</p>';
function drawItems(scroll){
 const list=ENT.filter(x=>match(x,$('q').value,fItems));
 $('items').innerHTML=list.length?list.map(x=>row(x,'item')).join(''):EMPTY;
 chipSet('fchips',fItems,k=>{fItems=k;drawItems();});
 if(scroll){const on=$('items').querySelector('input:checked');if(on)$('items').scrollTop=Math.max(0,on.closest('.it').offsetTop-8);}
}
function drawTable(){
 const list=ENT.filter(x=>match(x,$('tq').value,fTable));
 $('tlist').innerHTML=list.length?list.map(x=>row(x,'item2')).join(''):EMPTY;
 $('tcount').textContent=`${uniq(list)} de 113 itens`;
 chipSet('tchips',fTable,k=>{fTable=k;drawTable();});
}
function drawDlg(){
 const list=ENT.filter(x=>match(x,$('dq').value,fDlg));
 $('wl').innerHTML=list.length?list.map(x=>`<div class="wi"><span class="nn">${x.n}</span><div class="tt"><span>${esc(x.t)}</span><span class="cl ${x.c}">${CN[x.c]}</span></div>${x.mod?`<p class="wy mm">${esc(x.mod)}</p>`:''}<p class="wy"><b>Por quê:</b> ${esc(x.why)}</p><p class="wy"><button type="button" class="linkbtn" data-use="${x.id}">${sel.includes(x.id)?'Marcada na calculadora (desmarcar)':'Marcar na calculadora'}</button></p></div>`).join(''):EMPTY;
 $('dcount').textContent=`${uniq(list)} de 113 itens`;
 chipSet('dchips',fDlg,k=>{fDlg=k;drawDlg();});
}
function syncChecks(){document.querySelectorAll('input[name=item],input[name=item2]').forEach(i=>{i.checked=sel.includes(i.value);});}

/* ---------- seleção ---------- */
function toggle(id,on){
 const has=sel.includes(id);
 if(on===undefined)on=!has;
 if(on&&!has){sel.push(id);clsOf[id]=K2C[BYID[id].c];}
 if(!on&&has){sel=sel.filter(x=>x!==id);delete clsOf[id];delete ovm[id];}
 if(sel.length<2)prinPick=null;
 syncChecks();drawSel();drawSizes();render();
}
function drawSel(){
 const b=$('selBox');
 if(!sel.length){b.innerHTML='<p>Nenhuma transgressão marcada. Você ainda pode usar a calculadora escolhendo o tamanho da falta no passo 2.</p>';}
 else if(sel.length===1){const x=BYID[sel[0]];
  b.innerHTML=`<p><b>Item ${x.n}:</b> ${esc(x.t)}.</p>${x.mod?`<p class="mod" style="margin-top:6px">${esc(x.mod)}</p>`:''}<p style="margin-top:6px">Classificação-base: <span class="cl ${x.c}">${CN[x.c]}</span></p><p class="why"><b>Por quê:</b> ${esc(x.why)} <button type="button" class="linkbtn" data-open>Ver todos</button></p>`;}
 else{b.innerHTML=`<p style="margin-bottom:8px"><b>${sel.length} transgressões marcadas:</b></p><ul class="selist">${sel.map(id=>{const x=BYID[id];return `<li><b>${x.n}</b><span class="t" title="${esc(x.t)}">${esc(x.t)}</span><span class="cl ${x.c}">${CN[x.c]}</span><button type="button" data-rm="${id}" aria-label="Desmarcar item ${x.n}">Tirar</button></li>`;}).join('')}</ul>`;}
 $('linkBox').hidden=sel.length<2;
}
function drawSizes(){
 const keys=sel.length?sel:['_'];
 if(!sel.length&&!clsOf._)clsOf._='media';
 $('sizes').innerHTML=keys.map(k=>{
  const x=BYID[k],cur=clsOf[k],base=x?K2C[x.c]:null,changed=base&&cur!==base;
  return `<div class="szrow"><p>${x?`Item ${x.n} <small>(base: ${CN[x.c].toLowerCase()})</small>`:'Sem transgressão marcada <small>(escolha o tamanho)</small>'}</p><div class="seg" role="radiogroup" aria-label="Tamanho${x?' do item '+x.n:''}">${['leve','media','grave'].map(c=>`<label><input type="radio" name="sz-${k}" value="${c}" data-key="${k}"${cur===c?' checked':''}>${CLS[c].nome[0].toUpperCase()+CLS[c].nome.slice(1)}<small>${c==='leve'?'advertência a 10 dias':c==='media'?'repreensão a 30 dias':'1 a 30 dias de prisão'}</small></label>`).join('')}</div>${changed?`<textarea data-ov="${k}" placeholder="Por que o caso concreto pede outra classificação para este item? Use fatos dos autos." aria-label="Motivo da mudança${x?' do item '+x.n:''}">${esc(ovm[k]||'')}</textarea>${ovm[k]?'':'<div class="warn on">Você mudou a classificação-base. Escreva o motivo: ele entra no texto da decisão.</div>'}`:''}</div>`;
 }).join('');
}

/* ---------- conta ---------- */
function st(){
 return {link:(document.querySelector('input[name=link]:checked')||{}).value||'con',agr:AGR.filter(a=>$(a[0]).checked),ate:ATE.filter(a=>$(a[0]).checked),mode:(document.querySelector('input[name=mode]:checked')||{}).value||'arit',motiv:$('motiv').value.trim()};
}
function one(cls,na,nt,mode){
 const C=CLS[cls],saldo=na-nt;
 let deg=Math.max(saldo,0);
 if(mode==='agr'&&na>0)deg=Math.max(saldo,1);
 if(mode==='ate')deg=0;
 const corte=Math.max(deg-10,0);deg=Math.min(deg,10);
 let big,unit,full,short;
 if(deg===0){
  if(cls==='grave'){big='1 dia';unit='de prisão disciplinar';full='1 (um) dia de prisão disciplinar';short='1 dia de prisão';}
  else{big=C.base[0].toUpperCase()+C.base.slice(1);unit='pena-base, sem degraus';full=C.base;short=C.base;}
 }else{const d=deg*C.step;big=`${d} ${d===1?'dia':'dias'}`;unit=`de ${C.unit}`;full=`${dias(d)} de ${C.unit}`;short=`${d} ${d===1?'dia':'dias'} de ${C.unit.split(' ')[0]}`;}
 return {C,cls,na,nt,saldo,deg,corte,big,unit,full,short};
}
function principal(){
 const max=Math.max(...sel.map(id=>CLS[clsOf[id]].r));
 const top=sel.filter(id=>CLS[clsOf[id]].r===max);
 return top.includes(prinPick)?prinPick:top[0];
}
/* devolve grupos de cálculo */
function compute(s,mode){
 mode=mode||s.mode;
 const plain=s.agr.filter(a=>a[0]!=='a2'),hasII=s.agr.some(a=>a[0]==='a2');
 if(sel.length>=2&&s.link==='con'){
  const P=principal(),others=sel.filter(id=>id!==P),k=others.length;
  const comII=hasII||!semII;
  const na=plain.length+(comII?1:0),r=one(clsOf[P],na,s.ate.length,mode); // art. 20, II: uma agravante só, qualquer que seja o número de faltas conexas
  const codes=AGR.filter(a=>s.agr.includes(a)||(a[0]==='a2'&&comII)).map(a=>a[0]==='a2'?`II, ${k===1?'uma transgressão conexa':nf(k)+' transgressões conexas'}`:a[1]);
  return {kind:'con',P,others,comII,groups:[{key:P,r,codes}]};
 }
 const keys=sel.length?sel:['_'];
 const ag=keys.length>1?plain:s.agr;
 const groups=keys.map(k=>({key:k,r:one(clsOf[k],ag.length,s.ate.length,mode),codes:ag.map(a=>a[1])}));
 return {kind:keys.length>1?'ind':'single',groups};
}
function rungLabel(cls,i){const C=CLS[cls];if(i===0)return cls==='grave'?'1 dia':(cls==='leve'?'Adv.':'Repr.');const d=i*C.step;return `${d} ${d===1?'dia':'dias'}`;}
function behavior(g){
 const r=g.r;
 if(r.cls==='leve')return ['Advertência e impedimento não contam para o comportamento (art. 51, § 5º).',false];
 if(r.cls==='media')return r.deg===0?['Para o comportamento, repreensão vale meia detenção (art. 51, § 4º, II).',false]:['Para o comportamento, detenção vale meia prisão (art. 51, § 4º, I).',false];
 const d=r.deg===0?1:r.deg*3;
 return d>20?['Prisão acima de 20 dias: comportamento MAU automaticamente (art. 51, § 6º).',true]:['Prisão conta inteira para o comportamento (art. 51, § 1º). Confira a ficha do militar.',false];
}
const itemsTxt=ids=>join(ids.map(id=>BYID[id].n));
const whyCls=k=>{const x=BYID[k];if(!x)return '';const ch=clsOf[k]!==K2C[x.c];return ch?(ovm[k]?`, porque ${ovm[k]}`:''):(x.modF?`, ${x.modF}`:'');};
const summary=res=>res.kind==='ind'?res.groups.map(g=>`item ${BYID[g.key].n}: ${g.r.short}`).join('; '):res.groups[0].r.full;

let SEMPUN='';
function render(){
 // trava da agravante II na conexão (antes de ler o estado)
 const conM=sel.length>=2&&((document.querySelector('input[name=link]:checked')||{}).value||'con')==='con',lockII=conM&&!semII;
 if(conM&&semII&&a2Auto){$('a2').checked=false;a2Auto=false;}
 if(lockII&&!$('a2').checked){$('a2').checked=true;a2Auto=true;}
 if(!lockII&&a2Auto){$('a2').checked=false;a2Auto=false;}
 const indII=sel.length>=2&&!conM;
 if(indII&&$('a2').checked){$('a2').checked=false;a2Auto=false;}
 $('a2').disabled=lockII||indII;
 $('l-a2').classList.toggle('dis',indII);
 const s=st(),res=compute(s),g=res.groups[0],r=g.r,C=r.C;
 $('h-a2').textContent=conM&&semII?'Desmarcada porque a decisão diz que não há agravantes. Pela regra, as outras faltas ligadas contam como agravante (art. 37, VII, e art. 20, II): marque se for o caso.':indII?'Não se aplica: faltas independentes recebem uma punição cada (art. 37, VI).':lockII?`Marcada sozinha: ${res.others.length===1?'a outra falta':'as outras '+res.others.length+' faltas, juntas,'} sobe${res.others.length===1?'':'m'} 1 degrau, como uma agravante só (art. 37, VII, e art. 20, II).`:AGR[1][3];
 $('l-a1').classList.toggle('dis',$('t1').checked);$('a1').disabled=$('t1').checked;
 $('l-t1').classList.toggle('dis',$('a1').checked);$('t1').disabled=$('a1').checked;
 // principal
 const pb=$('prinBox');
 if(res.kind==='con'){
  const max=CLS[clsOf[res.P]].r,top=sel.filter(id=>CLS[clsOf[id]].r===max);
  pb.hidden=top.length<2;
  if(top.length>1)$('prin').innerHTML=top.map(id=>`<option value="${id}"${id===res.P?' selected':''}>Item ${BYID[id].n} (${CLS[clsOf[id]].nome})</option>`).join('');
 }else pb.hidden=true;
 if(sel.length>=2){
  const c=compute({...s,link:'con'}),i=compute({...s,link:'ind',agr:a2Auto?s.agr.filter(a=>a[0]!=='a2'):s.agr});
  $('pv-con').textContent=`Neste caso: ${summary(c)}`;$('pv-ind').textContent=`Neste caso: ${summary(i)}`;
 }
 // cabeçalho do resultado
 let head;
 if(res.kind==='con')head=`Itens ${itemsTxt([res.P,...res.others])} · ligados · principal: item ${BYID[res.P].n} (${C.nome})`;
 else if(res.kind==='ind')head=`Itens ${itemsTxt(sel)} · independentes`;
 else head=sel.length?`Item ${BYID[sel[0]].n} do Anexo I · ${C.nome}`:`Sem transgressão marcada · ${C.nome}`;
 $('rItem').textContent=head;
 const multi=$('multi'),cols=document.querySelector('.cols');
 if(res.kind==='ind'){
  $('rBig').textContent=`${res.groups.length} punições`;$('rUnit').textContent='uma para cada falta (art. 37, VI)';$('rUnit').classList.remove('tipo');
  multi.hidden=false;multi.innerHTML=res.groups.map(x=>`<div><span>Item ${BYID[x.key].n} · ${x.r.C.nome}</span><strong>${esc(x.r.big)}</strong><span class="ok">${x.r.deg===0&&x.r.cls!=='grave'?'pena-base':esc(x.r.unit)}</span></div>`).join('');
  cols.classList.add('noladder');
  const alert=res.groups.some(x=>behavior(x)[1]);
  $('rBeh').textContent=alert?'Há prisão acima de 20 dias: comportamento MAU automaticamente (art. 51, § 6º).':'Cada punição conta para o comportamento conforme o art. 51. Confira a ficha do militar.';$('rBeh').classList.toggle('alert',alert);
  $('barTxt').textContent=`${res.groups.length} punições separadas`;
 }else{
  $('rBig').textContent=r.big;$('rUnit').textContent=r.unit;$('rUnit').classList.toggle('tipo',/^de /.test(r.unit));multi.hidden=true;cols.classList.remove('noladder');
  const[bt,ba]=behavior(g);$('rBeh').textContent=bt;$('rBeh').classList.toggle('alert',ba);
  $('barTxt').textContent=r.short[0].toUpperCase()+r.short.slice(1);
  $('lad').innerHTML=Array.from({length:11},(_,k)=>10-k).map(i=>`<div class="rung${i<=r.deg?' on':''}${i===r.deg?' cur':''}"><span class="n">${i}</span><span class="r"></span><span class="v">${rungLabel(r.cls,i)}</span></div>`).join('');
 }
 // prévias do passo 5
 const base=compute(s,'arit');
 ['arit','agr','ate'].forEach(m=>{const x=compute(s,m);const same=summary(x)===summary(base);$('pv-'+m).textContent='Neste caso: '+summary(x)+(m!=='arit'&&same?' (não muda nada)':'');});
 $('motivBox').hidden=s.mode==='arit';
 const w=$('w1');let wt='';
 if(s.mode!=='arit'&&summary(compute(s))===summary(base))wt='Neste caso essa opção não muda o resultado. Prefira “Sim, fica a conta”.';
 else if(s.mode!=='arit'&&!s.motiv)wt='Escreva o motivo: essa escolha precisa estar explicada com fatos dos autos.';
 const cortes=res.groups.filter(x=>x.r.corte);
 if(!wt&&cortes.length)wt=`As agravantes passam do teto de 10 degraus: ${cortes.map(x=>x.r.corte).reduce((p,q)=>p+q,0)===1?'1 degrau ficou':cortes.map(x=>x.r.corte).reduce((p,q)=>p+q,0)+' degraus ficaram'} fora da conta. A punição já está no máximo da faixa.`;
 w.textContent=wt;w.classList.toggle('on',!!wt);
 const av=[];
 if(sel.length<2&&s.agr.some(a=>a[0]==='a2'))av.push('A agravante II (duas ou mais faltas juntas) está marcada, mas só há uma transgressão. Se houve outra falta ligada, marque o item dela no passo 1 (a agravante II entra sozinha); se não houve, desmarque a II.');
 /* bis in idem: agravante que já é elemento do próprio item (texto do Anexo I). Lista fechada e conservadora. */
 const BIS={a4:{16:'aconselhar ou concorrer com outra pessoa',103:'manifestação coletiva',105:'ato coletivo',113:'induzir ou concorrer com outra pessoa'},
  a5:{14:'o uso da posição hierárquica sobre o subordinado'},
  a6:{19:'trabalhar mal em serviço ou instrução',20:'o acidente no serviço ou na instrução',45:'estar em serviço ou em local sob administração militar',52:'estar de sentinela, vigia ou plantão',53:'estar de sentinela, vigia ou plantão',75:'ser comandante da guarda ou responsável pela segurança',110:'estar em ato de serviço'},
  a7:{64:'a presença do subordinado',92:'a presença do subordinado',104:'a presença dos subordinados'},
  a9:{79:'estar com a tropa'},
  a10:{57:'manifestar-se publicamente',68:'estar em via pública',69:'estar em rua ou logradouro público',85:'estar em público'}};
 sel.forEach(id=>{const x=BYID[id];s.agr.forEach(a=>{const e=BIS[a[0]]&&BIS[a[0]][x.n];if(e)av.push(`Possível bis in idem: o item ${x.n} já tem como parte da própria falta ${e}. A agravante ${a[1]} do art. 20 (${a[2].toLowerCase()}) só pode somar se houver fato diferente desse. Se for o mesmo fato, desmarque a agravante.`);});});
 avisos('calc',av);
 // memória de cálculo
 const prep=x=>s.mode==='arit'?'fica a conta':s.mode==='agr'?(x.na?'o que piora pesa mais: mínimo de 1 degrau':'sem agravantes, nada muda'):'o que ajuda pesa mais: pena-base';
 const ateCodes=esc(join(s.ate.map(a=>a[1])));
 if(res.kind==='ind'){
  $('steps').innerHTML=[`<b>Sem conexão:</b> uma punição para cada falta (art. 37, VI).`,`<b>Agravantes:</b> ${s.agr.length}${s.agr.length?' ('+esc(join(s.agr.map(a=>a[1])))+')':''}. <b>Atenuantes:</b> ${s.ate.length}${s.ate.length?' ('+ateCodes+')':''}.`,
   ...res.groups.map(x=>`<b>Item ${BYID[x.key].n} (${x.r.C.nome}):</b> parte de ${x.r.C.base}; ${x.r.na} − ${x.r.nt} = ${sg(x.r.saldo)}; ${prep(x.r)}; ${x.r.deg} ${x.r.deg===1?'degrau':'degraus'}${x.r.corte?' (teto de 10 atingido)':''} → ${esc(x.r.full)}.`)].map(t=>`<li>${t}</li>`).join('');
 }else{
  $('steps').innerHTML=[
   res.kind==='con'?`<b>Conexão:</b> punição única pela principal (item ${BYID[res.P].n}). As outras (${res.others.length===1?'item':'itens'} ${itemsTxt(res.others)}) ${res.comII?(res.others.length===1?'sobe':'sobem, juntas,')+' 1 degrau, como uma agravante só (art. 37, VII, e art. 20, II).':'não foram contadas como agravante, porque a decisão diz que não há agravantes.'}`:null,
   `<b>Tamanho:</b> ${C.nome}${sel.length?` (item ${BYID[g.key].n})`:''}. Faixa: ${C.faixa} (art. 37, I, “${C.al}”).`,
   `<b>Ponto de partida:</b> ${C.base}.`,
   `<b>Degrau:</b> ${C.max} ÷ 10 = ${C.step} ${C.step===1?'dia':'dias'} de ${C.unit}.`,
   `<b>Agravantes:</b> ${r.na}${r.na?' ('+esc(join(g.codes))+')':''}.`,
   `<b>Atenuantes:</b> ${r.nt}${r.nt?' ('+ateCodes+')':''}.`,
   `<b>Conta:</b> ${r.na} − ${r.nt} = ${sg(r.saldo)}.`,
   `<b>Ficou justa?</b> ${prep(r)}. Degraus: ${r.deg}.`,
   r.corte?`<b>Teto:</b> ${r.corte===1?'1 degrau passou':r.corte+' degraus passaram'} do limite de 10 e não ${r.corte===1?'entra':'entram'} na conta; a punição fica no máximo da faixa (art. 24, parágrafo único).`:null,
   `<b>Resultado:</b> ${esc(r.full)}.`].filter(Boolean).map(t=>`<li>${t}</li>`).join('');
 }
 // decisão absolutória: sem punição, a memória de cálculo não mostra conta
 if(SEMPUN&&!sel.length)$('steps').innerHTML=`<li><b>Sem punição:</b> ${esc(SEMPUN)}</li>`;
 // textos
 $('txtF').value=SEMPUN&&!sel.length?'':formal(s,res)+EXTRA;$('txtS').value=SEMPUN&&!sel.length?'':simple(s,res);
 // aviso na seção do Anexo
 $('tsel').innerHTML=sel.length?`<b>Marcado na calculadora:</b> ${sel.length===1?'item':'itens'} ${itemsTxt(sel)}${sel.length>1?(res.kind==='con'?' (ligados)':' (independentes)'):''}. Resultado: ${esc(summary(res))}. <a href="#calculadora">Ver a conta completa</a>`:'Clique nas transgressões cometidas para marcá-las na calculadora. Pode marcar mais de uma.';
 fitTipo();
 fire();
}
function pTxt(s,r){
 if(s.mode==='agr'&&r.na&&r.saldo<1)return ` O cômputo aritmético conduziria à pena-base. Nos termos do art. 37, III, do RDE, contudo, reconhece-se a preponderância das agravantes${s.motiv?', porque '+s.motiv:''}. Considera-se, assim, o saldo de ${r.deg===1?'um patamar':n(r.deg)+' patamares'}.`;
 if(s.mode==='ate'&&r.saldo>0)return ` Nos termos do art. 37, III, do RDE, reconhece-se a preponderância das atenuantes${s.motiv?', porque '+s.motiv:''}, mantendo-se a pena-base.`;
 return '';
}
const regua=C=>`Toma-se como pena-base o mínimo da faixa: ${C.baseF}. Dividindo-se o limite de ${C.lim} pelas dez agravantes previstas no art. 20 do RDE, cada agravante não compensada corresponde a um patamar de ${C.step===1?'1 (um) dia':dias(C.step)} de ${C.unit}, e cada atenuante do art. 19 compensa uma agravante.`;
function formal(s,res){
 const ateT=s.ate.length?`${s.ate.length===1?'uma atenuante':nf(s.ate.length)+' atenuantes'} (art. 19, ${join(s.ate.map(a=>a[1]))})`:'nenhuma atenuante';
 if(res.kind==='ind'){
  const agrT=s.agr.length?`${s.agr.length===1?'uma agravante':nf(s.agr.length)+' agravantes'} (art. 20, ${join(s.agr.map(a=>a[1]))})`:'nenhuma agravante';
  return `Dosimetria. Tratando-se de transgressões sem conexão entre si, impõe-se a cada uma a punição correspondente (art. 37, VI, do RDE). Para cada transgressão, toma-se como pena-base o mínimo da faixa da sua classificação (art. 37, I, e art. 24, parágrafo único, do RDE); cada agravante não compensada corresponde a um patamar equivalente a um décimo do limite da faixa, e cada atenuante compensa uma agravante. Reconhecem-se ${agrT} e ${ateT}. `+res.groups.map((x,i)=>{const E=BYID[x.key],R=x.r;return `${AL[i]}) Item ${E.n} do Anexo I do RDE, classificado como ${R.C.nome}${whyCls(x.key)}: faixa ${R.C.faixa}; pena-base: ${R.C.base}; saldo aritmético de ${sg(R.saldo)}.${pTxt(s,R)} Resultado: ${R.full}.`;}).join(' ');
 }
 const g=res.groups[0],r=g.r,C=r.C,E=BYID[g.key];
 const agrT=r.na?`há ${r.na===1?'uma agravante':nf(r.na)+' agravantes'} (art. 20, ${join(g.codes)})`:'não há agravantes';
 const itT=E?` (item ${E.n} do Anexo I do RDE)`:'';
 const conT=res.kind==='con'&&!res.comII?` Havendo conexão, aplica-se punição única pela transgressão principal (art. 37, VII, do RDE).`:res.kind==='con'?` Havendo conexão, ${res.others.length===1?`a transgressão do item ${BYID[res.others[0]].n} é considerada circunstância agravante`:`as transgressões dos itens ${itemsTxt(res.others)} são consideradas circunstâncias agravantes`} da principal (art. 37, VII, e art. 20, II, do RDE), computando-se a agravante do inciso II uma única vez, qualquer que seja o número de transgressões conexas.`:'';
 return `Dosimetria. Classificada a transgressão${res.kind==='con'?' principal':''}${itT} como ${C.nome}${whyCls(g.key)}, a punição varia ${C.faixa} (art. 37, I, “${C.al}”, e art. 24, parágrafo único, do RDE). ${regua(C)}${conT} No caso, ${agrT} e ${ateT}, com saldo aritmético de ${sg(r.saldo)}.${pTxt(s,r)}${r.corte?' O saldo excede os dez patamares da faixa e fica limitado ao seu máximo (art. 24, parágrafo único, do RDE).':''} Resultado: ${r.full}${r.deg>0&&r.cls!=='grave'?', aplicada como punição única (art. 37, IV, do RDE)':''}.`;
}
function simple(s,res){
 const pr=r=>s.mode==='agr'&&r.na&&r.saldo<1?` Mas a lei manda ver o que pesa mais, e aqui o que piora pesou mais${s.motiv?' ('+s.motiv+')':''}. Por isso ficou ${r.deg===1?'1 degrau':r.deg+' degraus'}.`:s.mode==='ate'&&r.saldo>0?' Mas a lei manda ver o que pesa mais, e aqui o que ajuda pesou mais. Por isso ficou no começo da régua.':'';
 if(res.kind==='ind'){
  return `Ele cometeu ${sel.length} faltas sem ligação entre si. A lei manda dar uma punição para cada uma. Cada falta tem a sua régua: começa no mínimo do seu tamanho e cada coisa que piora sobe um degrau; cada coisa que ajuda apaga um degrau. Aqui houve ${s.agr.length} ${s.agr.length===1?'coisa que piora':'coisas que pioram'} e ${s.ate.length} ${s.ate.length===1?'que ajuda':'que ajudam'}. `+res.groups.map(x=>`Item ${BYID[x.key].n} (${x.r.C.nome}): ${x.r.full}.`).join(' ')+' A mesma régua vale para qualquer militar, e qualquer pessoa pode refazer esta conta.';
 }
 const g=res.groups[0],r=g.r,C=r.C,E=BYID[g.key];
 const conS=res.kind==='con'?`Ele cometeu ${sel.length} faltas ligadas entre si. A lei manda punir pela mais grave (item ${E.n})${res.comII?' e contar as outras, juntas, como uma coisa que piora (uma vez só)':''}. `:'';
 return `${conS}A falta${E&&res.kind!=='con'?' (item '+E.n+' do Anexo I)':res.kind==='con'?' principal':''} foi considerada ${C.nome}. Para esse tamanho de falta, a régua começa em ${C.base} e vai até ${C.max} dias de ${C.unit}. A lei lista 10 coisas que pioram uma falta; dividindo ${C.max} por 10, cada coisa que piora vale um degrau de ${C.step} ${C.step===1?'dia':'dias'}. Cada coisa que ajuda apaga um degrau. Aqui houve ${r.na} ${r.na===1?'coisa que piora':'coisas que pioram'} e ${r.nt} ${r.nt===1?'que ajuda':'que ajudam'}: ${r.na} − ${r.nt} = ${sg(r.saldo)}.${pr(r)} Resultado: ${r.full}. A mesma régua vale para qualquer militar, e qualquer pessoa pode refazer esta conta.`;
}
function restaurar(d){
 d=d||{};
 document.querySelectorAll('#ctl input[type=checkbox]').forEach(i=>{i.checked=false;i.disabled=false;});
 sel=(d.sel||[]).filter(id=>BYID[id]);clsOf={};ovm={};a2Auto=false;SEMPUN='';semII=!!d.semII;tamEsc=!!d.tamEscolhido;
 prinPick=sel.includes(d.prinPick)?d.prinPick:null;
 sel.forEach(id=>{clsOf[id]=d.clsOf&&CLS[d.clsOf[id]]?d.clsOf[id]:K2C[BYID[id].c];if(d.ovm&&d.ovm[id])ovm[id]=String(d.ovm[id]);});
 if(!sel.length)clsOf._=d.clsOf&&CLS[d.clsOf._]?d.clsOf._:'media';
 const link=d.link==='ind'?'ind':'con';
 $('q').value='';fItems='T';drawItems(true);drawTable();drawSel();drawSizes();
 $('lk-'+link).checked=true;
 (d.agr||[]).filter(id=>$(id)&&!(id==='a2'&&sel.length>=2)).forEach(id=>$(id).checked=true);
 (d.ate||[]).filter(id=>$(id)).forEach(id=>$(id).checked=true);
 $('m-'+(['arit','agr','ate'].includes(d.mode)?d.mode:'arit')).checked=true;$('motiv').value=d.motiv||'';render();
}
const load=restaurar;
function estado(){
 const s=st(),res=compute(s);
 return {informada:sel.length>0||tamEsc||s.agr.length>0||s.ate.length>0,tamEscolhido:tamEsc,sel:[...sel],clsOf:{...clsOf},ovm:{...ovm},prinPick,link:s.link,semII,agr:s.agr.map(a=>a[0]),ate:s.ate.map(a=>a[0]),mode:s.mode,motiv:s.motiv,
  kind:res.kind,principal:res.P||sel[0]||null,
  grupos:res.groups.map(g=>({item:g.key,tamanho:g.r.cls,degraus:g.r.deg,dias:g.r.deg===0?(g.r.cls==='grave'?1:0):g.r.deg*g.r.C.step,tipo:g.r.deg===0&&g.r.cls!=='grave'?g.r.C.base:g.r.C.unit,texto:g.r.full})),
  agrCodes:s.agr.map(a=>a[1]),ateCodes:s.ate.map(a=>a[1]),resumo:summary(res),txtF:$('txtF').value,txtS:$('txtS').value};
}
const AGRIDS=Object.fromEntries(AGR.map(a=>[a[1],a[0]])),ATEIDS=Object.fromEntries(ATE.map(a=>[a[1],a[0]]));
window.SYSPAD_CALC={avisos,estado,restaurar,aoMudar:f=>LS.push(f),limpar:()=>restaurar({}),semPunicao:m=>{SEMPUN=m||'';render();},extraTexto:t=>{t=t||'';if(t!==EXTRA){EXTRA=t;render();}},ENT,BYID,CN,CLS,AGRIDS,ATEIDS};
async function copy(id,ok){
 const t=$(id);try{await navigator.clipboard.writeText(t.value);$(ok).textContent='Copiado.';}catch(e){t.focus();t.select();$(ok).textContent='Selecionado: use Ctrl+C.';}
 setTimeout(()=>{$(ok).textContent='';},2500);
}
/* ---------- janela ---------- */
const cnt=k=>ENT.filter(x=>x.c===k&&!x.mod).length;
$('dlgCount').textContent=`dos 113 itens, ${cnt('L')} são leves, ${cnt('M')} médios e ${cnt('G')} graves. Os itens 9 e 19 têm duas modalidades e aparecem duas vezes na lista: uma como média e outra como grave`;
const dlg=$('dlg');
function openDlg(){drawDlg();if(dlg.showModal){if(!dlg.open)dlg.showModal();}else dlg.setAttribute('open','');dlg.querySelector('.db').scrollTop=0;}
function closeDlg(){if(dlg.close)dlg.close();else dlg.removeAttribute('open');}
/* ---------- eventos ---------- */
document.addEventListener('click',e=>{
 if(e.target.closest('[data-open]'))openDlg();
 const u=e.target.closest('[data-use]');
 if(u){toggle(u.dataset.use);u.textContent=sel.includes(u.dataset.use)?'Marcada na calculadora (desmarcar)':'Marcar na calculadora';}
 const rm=e.target.closest('[data-rm]');
 if(rm)toggle(rm.dataset.rm,false);
});
$('dlgX').addEventListener('click',closeDlg);
dlg.addEventListener('click',e=>{if(e.target===dlg)closeDlg();});
$('dq').addEventListener('input',drawDlg);
$('q').addEventListener('input',()=>drawItems());
$('tq').addEventListener('input',drawTable);
$('items').addEventListener('change',e=>{if(e.target.name==='item')toggle(e.target.value,e.target.checked);});
$('tlist').addEventListener('change',e=>{if(e.target.name==='item2')toggle(e.target.value,e.target.checked);});
$('sizes').addEventListener('click',e=>{const t=e.target;if(t.type==='radio'&&t.dataset.key==='_'&&!tamEsc){tamEsc=true;render();}});
$('sizes').addEventListener('change',e=>{const k=e.target.dataset.key;if(k){if(k==='_')tamEsc=true;clsOf[k]=e.target.value;drawSizes();render();}});
$('sizes').addEventListener('input',e=>{const k=e.target.dataset.ov;if(k){ovm[k]=e.target.value.trim();const w=e.target.nextElementSibling;if(w&&w.classList.contains('warn'))w.classList.toggle('on',!ovm[k]);render();}});
$('prin').addEventListener('change',e=>{prinPick=e.target.value;render();});
$('ctl').addEventListener('change',e=>{const t=e.target;if(t.name==='item'||t.dataset.key||t.id==='prin')return;if(t.id==='a2'){a2Auto=false;if(t.checked)semII=false;}render();});
$('ctl').addEventListener('input',e=>{if(e.target.id==='motiv')render();});
$('bEx').addEventListener('click',()=>load(EX));
$('bClr').addEventListener('click',()=>restaurar({}));
$('cF').addEventListener('click',()=>copy('txtF','okF'));
$('cS').addEventListener('click',()=>copy('txtS','okS'));
restaurar({});
}
