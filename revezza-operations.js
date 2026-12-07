const renderDesign = render;
const clickWorkspace = $('app').onclick;
const formatMoney = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
let operationDay = null;
let templatePreview = null;
let salesPreview = null;
let salesWindow = 0;
let savedScenario = null;
const operationDefaults = () => ({absences:[], publications:{}, templates:[], costs:{}, sales:[]});

function operations() {
  db.operations ??= operationDefaults();
  return db.operations;
}

const validDatabase = valid;
valid = function(data) {
  if(!validDatabase(data)) return false;
  if(data.operations===undefined) return true;
  const o = data.operations;
  const object = v => v && typeof v==='object' && !Array.isArray(v);
  const date = v => typeof v==='string' && /^\d{4}-\d\d-\d\d$/.test(v) && parts(new Date(v+'T12:00:00'))===v;
  const id = v => typeof v==='string' && /^[\w-]{1,80}$/.test(v);
  const money = v => Number.isFinite(v) && v>=0 && v<=1e9;
  const snapshot = w => validDatabase({current:'2026-12-07',weeks:{'2026-12-07':w}});
  return object(o) && Array.isArray(o.absences) && o.absences.every(a=>object(a)&&id(a.id)&&id(a.person)&&date(a.date)&&object(a.shift)&&validShift(a.shift)&&typeof a.name==='string'&&typeof a.role==='string'&&(a.coveredBy===null||id(a.coveredBy))) &&
    object(o.publications)&&Object.entries(o.publications).every(([k,items])=>date(k)&&Array.isArray(items)&&items.every(item=>object(item)&&typeof item.at==='string'&&snapshot(item.week))) &&
    Array.isArray(o.templates)&&o.templates.every(t=>object(t)&&id(t.id)&&typeof t.name==='string'&&snapshot(t.week)) &&
    object(o.costs)&&Object.entries(o.costs).every(([k,v])=>id(k)&&money(v)) &&
    Array.isArray(o.sales)&&o.sales.every(s=>object(s)&&date(s.date)&&Number.isInteger(s.minute)&&s.minute>=0&&s.minute<1440&&Number.isInteger(s.orders)&&s.orders>=0&&money(s.revenue));
};

function weekPublications() { return operations().publications[week] || []; }
function operationDate() { return operationDay && monday(operationDay)===week ? operationDay : week===monday()?parts(new Date()):week; }
function absenceFor(pid,date) { return operations().absences.find(a=>a.person===pid && a.date===date); }

const isAvailableForRule = regularShift;
const oldConsecutive = consecutiveOK;
consecutiveOK = function(w,p,d) {
  if(absenceFor(p.id,monday(week,d))) return false;
  return oldConsecutive(w,p,d);
};

function candidateReason(w,p,d,s,original) {
  if(p.id===original || p.off.includes(d) || absenceFor(p.id,monday(week,d))) return 'Indisponível';
  if(get(w,p.id,d)) return 'Já tem turno ou folga marcada';
  if(dateInfo(monday(week,d)).mode==='closed') return 'Operação fechada';
  if(!isAvailableForRule(s)) return 'Revisar duração ou intervalo';
  if(!restOK(w,p,d,s) || !consecutiveOK(w,p,d)) return 'Descanso ou sequência de dias';
  if(totals(w,p)[0]>=Math.min(policy().days,w.daysLimit||5)) return 'Limite de dias';
  if(counted(w,p)+legalMinutes(s)>Math.min(p.limit,policy().hours)*60+.001) return 'Limite de horas';
  return '';
}

function dayRoster(w,date) {
  const day = (new Date(date+'T12:00:00').getDay()+6)%7;
  return [day-1,day].flatMap(startDay=>{
    const source = atWeek(w,Math.floor(startDay/7));
    if(!source) return [];
    return source.people.flatMap(p=>{
      const s = allocated(w,p.id,startDay);
      if(!s) return [];
      const r=range(s);
      if(startDay!==day && r.end<=1440) return [];
      return [{p,s,day:startDay,relative:r.start+(startDay-day)*1440,finish:r.end+(startDay-day)*1440}];
    });
  }).sort((a,b)=>a.relative-b.relative);
}

function todayView(w) {
  const date = operationDate();
  const now = new Date();
  const isToday = date===parts(now);
  const minute = now.getHours()*60+now.getMinutes();
  const people = dayRoster(w,date);
  const status = r => !isToday?'':minute>=r.finish?'Encerrado':minute>=r.relative?'Em horário escalado':'A entrar';
  const absences = operations().absences.filter(a=>a.date===date);
  const canReviewCoverage = people.some(p=>p.day>=0) || W().needs.length>0;
  const list = people.map(r=>`<article class="ops-roster-row"><div><strong>${escape(r.p.name)}</strong><small>${escape(r.p.role)}</small></div><div><strong>${escape(r.s.name)}</strong><small>${hoursLabel(r.s)}${monday(week,r.day)!==date?' · começou no dia anterior':''}</small></div><span>${status(r)}</span>${r.day>=0?`<button data-absence-person="${escape(r.p.id)}" data-absence-day="${r.day}">Registrar falta</button>`:''}</article>`).join('');
  return pageTitle(isToday?'Hoje':'Operação do dia',escape(new Date(date+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'})))+
    `<div class="ops-date-bar"><label>Data <input type="date" id="operationDate" value="${date}"></label><button id="opsToday">Ir para hoje</button><span>${weekPublications().length?'Trabalhando sobre a escala da semana':'Escala ainda em rascunho'}</span></div>
    <div class="ops-layout"><section class="ops-roster"><h2>Turnos do dia</h2>${list || '<p>Nenhum turno escalado para o dia.</p>'}</section>
    <section class="ops-incidents"><h2>Faltas e substituições</h2>${absences.length?absences.map(a=>`<article><strong>${escape(a.name)} · ${escape(a.role)}</strong><p>${hoursLabel(a.shift)} · ${a.coveredBy?'Cobertura registrada':'Precisa de cobertura'}</p>${a.coveredBy?'':`<button data-cover-absence="${escape(a.id)}">Quem pode cobrir?</button>`}</article>`).join(''):'<p>Nenhuma falta registrada.</p>'}${canReviewCoverage?'<button data-go="Cobertura">Abrir cobertura da semana</button>':''}</section></div>`;
}

function registerAbsence(pid,d) {
  const person = W().people.find(p=>p.id===pid);
  const s = person && allocated(W(),pid,d);
  const date = monday(week,d);
  if(!s || absenceFor(pid,date)) return;
  openDialog('Registrar falta',`<p>${escape(person.name)} · ${hoursLabel(s)}. O turno ficará disponível para substituição.</p><div class="dialog-actions"><button class="primary" id="confirmAbsence">Registrar falta</button></div>`);
  $('confirmAbsence').onclick=()=>{
    const entry={id:uid(),date,person:pid,name:person.name,role:person.role,shift:clone(s),coveredBy:null};
    operations().absences.push(entry);
    set(W(),pid,d,'');
    $('nivraDialog').close();
    update('Falta registrada. Escolha uma pessoa para cobrir.');
    showCandidates(entry.id);
  };
}

function showCandidates(id) {
  const a = operations().absences.find(item=>item.id===id);
  if(!a||a.coveredBy||monday(a.date)!==week) return;
  const d = (new Date(a.date+'T12:00:00').getDay()+6)%7;
  const w = W();
  const candidates = w.people.filter(p=>p.role===a.role).map(p=>({p,reason:candidateReason(w,p,d,a.shift,a.person)}));
  candidates.sort((x,y)=>Number(Boolean(x.reason))-Number(Boolean(y.reason))||counted(w,x.p)-counted(w,y.p));
  openDialog('Quem pode cobrir?',`<p>${escape(a.role)} · ${shortDate(a.date)} · ${hoursLabel(a.shift)}</p>
    <div class="candidate-list">${candidates.map(({p,reason})=>`<div><strong>${escape(p.name)}</strong>${reason?`<small>${reason}</small>`:`<button data-use-person="${escape(p.id)}">Escolher</button>`}</div>`).join('') || '<p>Ninguém cadastrado nessa função.</p>'}</div>`);
  $('nivraDialog').querySelectorAll('[data-use-person]').forEach(b=>b.onclick=()=>{
    const selected = w.people.find(p=>p.id===b.dataset.usePerson);
    if(!selected || candidateReason(w,selected,d,a.shift,a.person)) return;
    const fields=['name','start','end','bs','be'];
    const existing = w.shifts.find(s=>fields.every(k=>s[k]===a.shift[k]));
    const s = existing || {...a.shift,id:uid()};
    if(!existing) w.shifts.push(s);
    set(w,selected.id,d,s.id);
    a.coveredBy=selected.id;
    $('nivraDialog').close();
    update(`${selected.name} vai cobrir o turno. Publique a atualização para gerar o aviso.`);
  });
}

function scheduleEntries(w) {
  return new Map(w.people.flatMap(p=>days.flatMap((_,d)=>{
    const value=get(w,p.id,d), s=shift(w,value);
    return value ? [[`${p.id}:${d}`, {d,name:p.name,text:s?s.name+' '+hoursLabel(s):'Folga'}]] : [];
  })));
}

function publicationDiff(before,after) {
  const previous=before?scheduleEntries(before):new Map();
  const current=scheduleEntries(after);
  return [...new Set([...previous.keys(),...current.keys()])].flatMap(key=>{
    const a=previous.get(key), b=current.get(key);
    if(a?.text===b?.text && a?.name===b?.name) return [];
    const d=(b||a).d;
    return [{d,name:(b||a).name,from:a?.text,to:b?.text}];
  }).sort((a,b)=>a.d-b.d||a.name.localeCompare(b.name,'pt-BR'));
}

function publicationMessage(publications,index) {
  const current=publications[index];
  const lines=publicationDiff(publications[index-1]?.week,current.week);
  return [`${index?'Atualização da escala':'Escala da semana'} · ${shortDate(week)} a ${shortDate(monday(week,6))}`,
    ...lines.map(change=>`${days[change.d]} ${shortDate(monday(week,change.d))} · ${change.name}: ${change.from ? change.from+' → ' : ''}${change.to||'turno removido'}`)].join('\n');
}

function publicationCenter() {
  const publications=weekPublications();
  const previous=publications.at(-1);
  const changes=publicationDiff(previous?.week,W());
  const revisions=publications.map((item,i)=>`<li><button data-revision="${i}">${i===0?'Primeira publicação':'Atualização '+i} · ${escape(new Date(item.at).toLocaleString('pt-BR'))}</button></li>`).reverse().join('');
  openDialog('Publicar escala',`<p>Salve uma versão da semana para compartilhar. Alterações depois da publicação ficam no rascunho até a próxima revisão.</p><p><strong>${changes.length}</strong> alocações ${previous?'alteradas':'na primeira versão'}.</p>${issueList(review(W()))}<div class="dialog-actions"><button class="primary" id="publishRevision" ${!changes.length?'disabled':''}>${previous?'Publicar atualização':'Publicar versão'}</button></div>${revisions?`<h3>Histórico</h3><ul class="revision-list">${revisions}</ul>`:''}`);
  $('publishRevision').onclick=()=>{
    const next=operations().publications[week]??=[];
    next.push({at:new Date().toISOString(),week:clone(W())});
    $('nivraDialog').close();
    update('Versão salva. Copie o texto para a equipe.');
    showPublication(next.length-1);
  };
  $('nivraDialog').querySelectorAll('[data-revision]').forEach(b=>b.onclick=()=>{
    $('nivraDialog').close();
    showPublication(Number(b.dataset.revision));
  });
}

function showPublication(index) {
  const value=publicationMessage(weekPublications(),index);
  openDialog('Aviso para a equipe',`<label class="dialog-field">Texto da publicação<textarea id="publicationText" readonly rows="8">${escape(value)}</textarea></label><p id="publicationFeedback" role="status"></p><div class="dialog-actions"><button class="primary" id="copyPublication">Copiar aviso para WhatsApp</button></div>`);
  $('copyPublication').onclick=async()=>{
    try {await navigator.clipboard.writeText(value);$('publicationFeedback').textContent='Aviso copiado.';}
    catch {const text=$('publicationText');text.focus();text.select();$('publicationFeedback').textContent=document.execCommand('copy')?'Aviso copiado.':'Texto selecionado. Use Ctrl+C ou a opção Copiar.';}
  };
}

function templateLibrary() {
  const models=operations().templates;
  openDialog('Modelos de semana',`<p>Guarde padrões como Semana normal ou Evento para aplicar em outras semanas.</p><form id="saveTemplate"><label>Nome do modelo<input name="name" required maxlength="60" placeholder="Semana normal"></label><label class="template-check"><input type="checkbox" name="withGrid"> Incluir os turnos escalados</label><button>Salvar modelo da semana atual</button></form><ul class="revision-list">${models.map(t=>`<li><button data-model="${escape(t.id)}">Usar ${escape(t.name)}</button></li>`).join('')}</ul>`);
  $('saveTemplate').onsubmit=e=>{
    e.preventDefault();
    const data=new FormData(e.target), name=data.get('name').trim();
    if(!name) return;
    const w=clone(W());
    if(data.has('withGrid')) {
      for(const row of Object.values(w.grid)) for(let d=0;d<7;d++) if(row[d]==='folga') row[d]='';
    } else w.grid={};
    operations().templates.push({id:uid(),name,week:w});
    $('nivraDialog').close();
    update('Modelo salvo.');
    templateLibrary();
  };
  $('nivraDialog').querySelectorAll('[data-model]').forEach(b=>b.onclick=()=>{
    $('nivraDialog').close();
    previewTemplate(b.dataset.model);
  });
}

function previewTemplate(id) {
  const t=operations().templates.find(item=>item.id===id);
  if(!t) return;
  const w=clone(W());
  let added=0, skipped=0;
  const fields=['name','start','end','bs','be'];
  const shifts=new Map(t.week.shifts.map(s=>{
    const match=w.shifts.find(item=>fields.every(f=>item[f]===s[f]));
    if(match) return [s.id,match];
    const next={...s,id:uid()};w.shifts.push(next);return [s.id,next];
  }));
  for(const person of t.week.people) for(let d=0;d<7;d++) {
    const s=shifts.get(get(t.week,person.id,d));
    if(!s) continue;
    const p=w.people.find(item=>item.id===person.id && item.role===person.role);
    if(!p || candidateReason(w,p,d,s,null)) {skipped++;continue;}
    set(w,p.id,d,s.id);added++;
  }
  const modelNeeds=clone(t.week.needs);
  modelNeeds.forEach(n=>{n.id=uid();});
  templatePreview={week,w,source:JSON.stringify(W())};
  openDialog('Aplicar modelo',`<p><strong>${escape(t.name)}</strong> · ${added} novos turnos e ${skipped} turnos ignorados por conflito, ocupação ou falta do cadastro.</p><p>${w.shifts.length-W().shifts.length} novos tipos de turno.</p><label class="template-check"><input type="checkbox" id="modelNeeds"> Substituir as faixas de demanda desta semana pelas ${modelNeeds.length} do modelo</label><div class="dialog-actions"><button id="applyTemplate" class="primary">Aplicar modelo</button></div>`);
  $('applyTemplate').onclick=()=>{
    if(templatePreview?.week!==week||templatePreview.source!==JSON.stringify(W())) return;
    if($('modelNeeds').checked) w.needs=modelNeeds;
    db.weeks[week]=w;
    templatePreview=null;
    $('nivraDialog').close();
    update('Modelo aplicado. Você pode desfazer.');
  };
}

function costForWeek(w) {
  const daily=days.map(()=>({known:0,hours:0,missing:0,roles:new Map()}));
  const costs=operations().costs;
  for(let startDay=-1;startDay<7;startDay++) {
    const source=atWeek(w,Math.floor(startDay/7));
    if(!source) continue;
    for(const p of source.people) {
      const s=allocated(w,p.id,startDay);
      if(!s) continue;
      const r=range(s);
      for(let m=r.start;m<r.end;m+=15) {
        if(!inside(s,m)) continue;
        const d=startDay+Math.floor(m/1440);
        if(d<0||d>6) continue;
        const row=daily[d];
        const rate=Object.hasOwn(costs,p.id)?costs[p.id]:null;
        const role=row.roles.get(p.role)||{known:0,hours:0,missing:0};
        for(const target of [row,role]) {
          target.hours+=.25;
          if(rate===null) target.missing+=.25;
          else target.known+=rate/4;
        }
        row.roles.set(p.role,role);
      }
    }
  }
  return {daily,known:daily.reduce((n,x)=>n+x.known,0),missing:daily.reduce((n,x)=>n+x.missing,0)};
}

function salesByDate(data,date) {
  const historical=data.filter(row=>row.date<week && new Date(row.date+'T12:00:00').getDay()===new Date(date+'T12:00:00').getDay());
  const latest=[...new Set(historical.map(r=>r.date))].sort().slice(-6);
  const actual=data.filter(row=>row.date===date);
  const previous=historical.filter(row=>latest.includes(row.date));
  return {actual:actual.length?actual.reduce((n,r)=>n+r.revenue,0):null,average:latest.length?previous.reduce((n,r)=>n+r.revenue,0)/latest.length:null,samples:latest.length};
}

function hourlyComparison(w,d,rows) {
  const date=monday(week,d);
  const weekday=new Date(date+'T12:00:00').getDay();
  const samples=rows.filter(row=>row.date<week && new Date(row.date+'T12:00:00').getDay()===weekday);
  const latest=[...new Set(samples.map(row=>row.date))].sort().slice(-6);
  const roster=dayRoster(w,date);
  const report=[];
  for(let hour=0;hour<24;hour++) {
    const inHour=row=>Math.floor(row.minute/60)===hour;
    const actual=rows.filter(row=>row.date===date&&inHour(row));
    const historical=samples.filter(row=>latest.includes(row.date)&&inHour(row));
    const dates=new Set(historical.map(row=>row.date));
    let staffing=0;
    for(let min=hour*60;min<(hour+1)*60;min+=15) {
      const within=roster.filter(r=>inside(r.s,min+(r.day<d?1440:0))).length;
      staffing+=within/4;
    }
    if(!staffing&&!actual.length&&!historical.length) continue;
    report.push([String(hour).padStart(2,'0')+'h',actual.length?String(actual.reduce((n,r)=>n+r.orders,0)):'—',dates.size?(historical.reduce((n,r)=>n+r.orders,0)/dates.size).toLocaleString('pt-BR',{maximumFractionDigits:1})+' · '+dates.size+' dias':'—',staffing.toLocaleString('pt-BR')]);
  }
  return report;
}

function budgetView(w) {
  const o=operations(), cost=costForWeek(w);
  const report=days.map((day,d)=>{
    const date=monday(week,d), s=salesByDate(o.sales,date), c=cost.daily[d];
    const ratio=s.average>0&&!c.missing&&c.hours?((100*c.known/s.average).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%'):'—';
    return [day+' '+shortDate(date),formatMoney.format(c.known)+(c.missing?` <small>+ ${fmt(c.missing*60)} sem custo</small>`:''),s.actual===null?'—':formatMoney.format(s.actual),s.average===null?'—':formatMoney.format(s.average)+` <small>· ${s.samples} dias</small>`,ratio];
  });
  const totals=new Map();
  cost.daily.forEach(row=>row.roles.forEach((role,key)=>{
    const total=totals.get(key)||{known:0,hours:0,missing:0};
    for(const prop of Object.keys(total)) total[prop]+=role[prop];
    totals.set(key,total);
  }));
  const hourReport=hourlyComparison(w,salesWindow,o.sales);
  return pageTitle('Custos e vendas','Compare a mão de obra escalada com as vendas importadas.')+
    `<div class="budget-summary"><div><span>Custo conhecido da semana</span><strong>${formatMoney.format(cost.known)}</strong>${cost.missing?`<small>${fmt(cost.missing*60)} ainda sem custo por hora</small>`:''}</div><div class="row"><button id="editRates">Configurar custos por hora</button><button id="importSales">Importar vendas em CSV</button></div></div>
    <section class="budget-panel"><h2>Comparação por dia</h2><div class="table-scroll" tabindex="0" aria-label="Comparação por dia">${tbl(['Dia','Custo previsto','Venda registrada','Média histórica de vendas','Custo / média'],report)}</div></section>
    <section class="budget-panel"><h2>Custo por função</h2>${totals.size?`<div class="table-scroll" tabindex="0" aria-label="Custos por função">${tbl(['Função','Horas escaladas','Custo conhecido','Horas sem custo'],[...totals].map(([role,c])=>[escape(role),fmt(c.hours*60),formatMoney.format(c.known),fmt(c.missing*60)]))}</div>`:'<p>Adicione turnos à escala para calcular o custo por função.</p>'}</section>
    <section class="budget-panel"><div class="row"><h2>Pedidos por hora e equipe escalada</h2><label>Dia <select id="salesWindow">${days.map((day,d)=>opt(d,day,d===salesWindow)).join('')}</select></label></div>${hourReport.length?`<div class="table-scroll" tabindex="0" aria-label="Pedidos e equipe por hora">${tbl(['Hora','Pedidos no dia','Média histórica · amostra','Pessoas em média'],hourReport)}</div>`:'<p>Importe o histórico de vendas ou adicione turnos para comparar horários.</p>'}<p class="view-note">A média usa até seis datas anteriores do mesmo dia da semana. Horários sem registros não entram na média por hora. O custo usa horas líquidas de relógio e o valor por hora informado.</p></section>`;
}

function rateEditor() {
  const people=W().people;
  const costs=operations().costs;
  openDialog('Custos por hora',people.length?`<form id="costEditor"><p>Informe o custo estimado por hora para o negócio. Campos vazios ficam fora do total.</p>${people.map(p=>`<label>${escape(p.name)} · ${escape(p.role)}<input type="number" min="0" max="1000000" step="0.01" name="${escape(p.id)}" value="${Object.hasOwn(costs,p.id)?costs[p.id]:''}"></label>`).join('')}<button>Salvar custos</button></form>`:'<p>Cadastre a equipe para informar custos por hora.</p>');
  if($('costEditor')) $('costEditor').onsubmit=e=>{
    e.preventDefault();
    const next={...costs};
    for(const [id,rate] of new FormData(e.target)) {
      if(rate==='') delete next[id];
      else Object.defineProperty(next,id,{value:Number(rate),writable:true,enumerable:true,configurable:true});
    }
    operations().costs=next;
    $('nivraDialog').close();
    update('Custos salvos.');
  };
}

function parseDelimited(text,delimiter) {
  const data=[];
  let row=[], value='', quoted=false;
  const push=()=>{row.push(value.trim());value='';};
  for(let i=0;i<text.length;i++) {
    const token=text[i];
    if(token==='"') {
      if(quoted&&text[i+1]==='"') {value+='"';i++;}
      else quoted=!quoted;
    } else if(!quoted&&token===delimiter) push();
    else if(!quoted&&(token==='\r'||token==='\n')) {
      if(token==='\r'&&text[i+1]==='\n') i++;
      push();if(row.some(Boolean))data.push(row);row=[];
    } else value+=token;
  }
  if(quoted) throw Error('Há aspas sem fechar no CSV.');
  push();if(row.some(Boolean))data.push(row);
  return data;
}

function parseSales(text) {
  const clean=text.replace(/^\ufeff/,'').trim();
  const delimiter=clean.split(/\r?\n/)[0].includes(';')?';':',';
  const [header,...rows]=parseDelimited(clean,delimiter);
  if(!header||!rows.length) throw Error('Inclua o cabeçalho e pelo menos uma linha de vendas.');
  const columns=header.map(v=>normalize(v));
  const indexes=['data','hora','pedidos','vendas'].map(name=>columns.indexOf(name));
  if(indexes.some(i=>i<0)) throw Error('Use as colunas data, hora, pedidos e vendas.');
  const result=new Map();
  for(const [i,row] of rows.entries()){
    const [rawDate,time,orders,revenue]=indexes.map(k=>row[k]||'');
    const br=rawDate.match(/^(\d\d)\/(\d\d)\/(\d{4})$/);
    const date=br?`${br[3]}-${br[2]}-${br[1]}`:rawDate;
    const parsedTime=time.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/);
    const value=revenue.includes(',')?revenue.replace(/\./g,'').replace(',','.'):revenue;
    if(!/^\d{4}-\d\d-\d\d$/.test(date)||parts(new Date(date+'T12:00:00'))!==date||!parsedTime||!/^\d+$/.test(orders)||!Number.isSafeInteger(Number(orders))||!/^\d+(?:\.\d{1,2})?$/.test(value)||Number(value)>1e9) throw Error(`Revise a linha ${i+2}. Use uma data válida, hora HH:MM, pedidos inteiros e valor positivo ou zero.`);
    const minute=Number(parsedTime[1])*60+Number(parsedTime[2]);
    const key=date+':'+minute;
    if(result.has(key)) throw Error(`Data e hora repetidas na linha ${i+2}. Some os pedidos e as vendas do mesmo horário antes de importar.`);
    result.set(key,{date,minute,orders:Number(orders),revenue:Number(value)});
  }
  return [...result.values()];
}

function salesImporter() {
  salesPreview=null;
  const example='data;hora;pedidos;vendas\n07/12/2026;18:00;26;1240,50\n';
  openDialog('Importar vendas',`<p>Exporte do caixa e ajuste o CSV para as colunas abaixo. Use uma linha por data e horário, com os totais desse intervalo.</p><pre class="csv-example">${escape(example)}</pre><a download="revezza-modelo-vendas.csv" href="data:text/csv;charset=utf-8,${encodeURIComponent(example)}">Baixar CSV de exemplo</a><label class="dialog-field">Arquivo CSV<input type="file" id="salesFile" accept=".csv,text/csv"></label><p id="salesResult" role="status"></p><div class="dialog-actions"><button id="saveSales" class="primary" disabled>Confirmar importação</button></div>`);
  const fileInput=$('salesFile');
  fileInput.onchange=async()=>{
    const file=fileInput.files[0];
    salesPreview=null;
    $('saveSales').disabled=true;
    if(!file) { $('salesResult').textContent=''; return; }
    try {
      if(file.size>5_000_000) throw Error('Use um arquivo de até 5 MB por importação.');
      const parsed=parseSales(await file.text());
      if($('salesFile')!==fileInput||fileInput.files[0]!==file) return;
      const keys=new Set(operations().sales.map(s=>s.date+':'+s.minute));
      const repeated=parsed.filter(s=>keys.has(s.date+':'+s.minute)).length;
      salesPreview=parsed;
      $('salesResult').textContent=`${parsed.length} registros válidos. ${repeated} horários existentes serão atualizados.`;
      $('saveSales').disabled=false;
    } catch(error) {if($('salesFile')===fileInput&&fileInput.files[0]===file) $('salesResult').textContent=error.message;}
  };
  $('saveSales').onclick=()=>{
    if(!salesPreview) return;
    const map=new Map(operations().sales.map(s=>[s.date+':'+s.minute,s]));
    salesPreview.forEach(s=>map.set(s.date+':'+s.minute,s));
    operations().sales=[...map.values()];
    salesPreview=null;
    $('nivraDialog').close();
    update('Histórico de vendas atualizado.');
  };
}

function plannerComparison() {
  const preview=$('preview')?.querySelector('section:not(.planner-placeholder)');
  if(!preview||!draft||draft.week!==week) return;
  const scenarios=[['Escala atual',W()],['Prévia',draft.w]];
  if(savedScenario?.week===week) scenarios.push(['Prévia guardada',savedScenario.plan]);
  const rows=scenarios.map(([label,plan])=>{
    const cost=costForWeek(plan);
    return [label,formatMoney.format(cost.known)+(cost.missing?` <small>+ ${fmt(cost.missing*60)} sem custo</small>`:''),metrics(plan).missing.toLocaleString('pt-BR')+' h'];
  });
  preview.querySelector('.proposal-cost')?.remove();
  preview.insertAdjacentHTML('beforeend',`<section class="proposal-cost"><h3>Comparar propostas</h3><div class="table-scroll">${tbl(['Versão','Custo conhecido','Horas-pessoa em aberto'],rows)}</div><button id="keepScenario">Guardar prévia para comparar</button></section>`);
}

function openOperationDate(date) {
  if(!date) {render();return;}
  const wanted=monday(date);
  if(!db.weeks[wanted]) {render();say('Ainda não há escala para essa semana. Crie uma em Dados e backup ou pelo seletor de semana.');return;}
  operationDay=date;
  if(wanted!==week) {week=wanted;update('Data aberta.');}
  else render();
  $('operationDate')?.focus({preventScroll:true});
  animateFeedback($('app').querySelector('.ops-roster'),[{opacity:.65,transform:'translateY(5px)'},{opacity:1,transform:'none'}]);
}

const teamIssues = personIssues;
personIssues = function(w,p,d) {
  const issues=teamIssues(w,p,d);
  if(shift(w,get(w,p.id,d))&&absenceFor(p.id,monday(week,d))) issues.push('Falta registrada neste dia');
  return issues;
};

distinctViews.set('Hoje','today');
distinctViews.set('Custos e vendas','budget');
const todayIcon='M3 12h5l2-5 4 10 2-5h5';
const costIcon='M3 4h18v16H3z M3 9h18 M7 14h3 M14 14h3';
$('tabs').querySelector('[data-tab="Escala"]').insertAdjacentHTML('beforebegin',`<button data-tab="Hoje">${icon(todayIcon)}Hoje</button>`);
$('tabs').querySelector('[data-tab="Cobertura"]').insertAdjacentHTML('afterend',`<button data-tab="Custos e vendas">${icon(costIcon)}Custos e vendas</button>`);

render=function(){
  operations();
  renderDesign();
  const app=$('app');
  if(tab==='Hoje') app.innerHTML=todayView(W());
  if(tab==='Custos e vendas') app.innerHTML=budgetView(W());
  if(tab==='Escala') {
    const publications=weekPublications();
    const changed=publicationDiff(publications.at(-1)?.week,W()).length;
    const status=publications.length?(changed?`${changed} mudanças no rascunho`:'Versão publicada'):'Rascunho';
    const header=app.querySelector('.page-heading');
    header.querySelector('h1').insertAdjacentHTML('afterend',`<small class="publication-state">${status}</small>`);
    const generate=header.querySelector('button');
    const actions=document.createElement('div');
    actions.className='schedule-commands';
    generate.before(actions);
    actions.append(generate);
    actions.insertAdjacentHTML('afterbegin','<button id="scheduleTemplates">Modelos</button><button id="schedulePublish">Publicação e histórico</button>');
  }
  if(tab==='Semanas e backup') $('tools').querySelector('.backup-plan .row').insertAdjacentHTML('beforeend','<button id="backupTemplates">Modelos de semana</button>');
};

$('tools').addEventListener('click',e=>{if(e.target.id==='backupTemplates')templateLibrary();});
$('app').onclick=e=>{
  const button=e.target.closest('button');
  const id=button?.id;
  if(id==='scheduleTemplates') return templateLibrary();
  if(id==='schedulePublish') return publicationCenter();
  if(id==='editRates') return rateEditor();
  if(id==='importSales') return salesImporter();
  if(id==='opsToday') return openOperationDate(parts(new Date()));
  if(button?.dataset.absencePerson) return registerAbsence(button.dataset.absencePerson,Number(button.dataset.absenceDay));
  if(button?.dataset.coverAbsence) return showCandidates(button.dataset.coverAbsence);
  if(id==='keepScenario'&&draft?.week===week) {
    savedScenario={week,plan:clone(draft.w)};
    plannerComparison();
    $('keepScenario').focus({preventScroll:true});
    return say('Prévia guardada para comparar com a próxima nesta sessão.');
  }
  clickWorkspace(e);
  if(id==='visualGenerate'||id==='generate') plannerComparison();
};

$('app').addEventListener('change',e=>{
  if(e.target.id==='operationDate') openOperationDate(e.target.value);
  if(e.target.id==='salesWindow') {
    salesWindow=Number(e.target.value);
    render();
    $('salesWindow').focus({preventScroll:true});
  }
});
