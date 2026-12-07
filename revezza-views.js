const renderWorkspace = render;
let coverageDay = null;
let demandFocus = null;

function pageTitle(title, context = '') {
  return `<header class="view-heading"><h1 tabindex="-1">${title}</h1>${context ? `<p>${context}</p>` : ''}</header>`;
}

function recordActions(kind, id) {
  const value = escape(id);
  return `<div class="record-actions"><button data-edit-kind="${kind}" data-edit-id="${value}">Editar</button>${btn('Remover',kind,id)}</div>`;
}

function catalogPanel(title, fields, action, note = '') {
  return `<aside class="record-form"><h2>${title}</h2><form id="add">${fields}<button>${action}</button></form>${note ? `<p>${note}</p>` : ''}</aside>`;
}

function teamView(w) {
  const roles = [...new Set(w.people.map(p => p.role))];
  const form = catalogPanel('Nova pessoa', input('Nome','name','text','required maxlength="60"')+
    input('Função','role','text','required list="roles" maxlength="60"')+
    input('Limite semanal (h)','limit','number','value="40" min="1" max="80" required'), 'Adicionar pessoa');
  const roster = roles.map(role => {
    const people = w.people.filter(p => p.role === role);
    return `<section class="role-roster"><h2>${escape(role)} <small>${people.length}</small></h2>${people.map(p => {
      const initials = p.name.trim().split(/\s+/).slice(0,2).map(t => t[0]).join('').toLocaleUpperCase('pt-BR');
      return `<article class="person-record"><div class="person-identity"><span class="initials" aria-hidden="true">${escape(initials)}</span><h3>${escape(p.name)}</h3></div>
        <label class="person-limit">Limite semanal (h)<input type="number" min="1" max="80" data-limit="${escape(p.id)}" value="${p.limit}"></label>
        <fieldset class="availability"><legend>Dias indisponíveis</legend>${days.map((day,i) => `<label><input type="checkbox" data-off="${escape(p.id)}" data-d="${i}" aria-label="${escape(p.name+' · '+fullDays[i])}" ${p.off.includes(i)?'checked':''}><span>${day}</span></label>`).join('')}</fieldset>${recordActions('people',p.id)}</article>`;
    }).join('')}</section>`;
  }).join('');
  return pageTitle('Equipe',`${w.people.length} pessoas em ${roles.length} funções`) + `<div class="catalog-layout"><div>${roster || '<p>Adicione a primeira pessoa da equipe.</p>'}</div>${form}</div>`;
}

function shiftTrack(s) {
  const r = range(s);
  const end = r.end > 1440 ? 1800 : 1440;
  const pct = n => n/end*100;
  return `<div class="shift-axis" aria-hidden="true"><span class="shift-bar" style="--from:${pct(r.start)}%;--size:${pct(r.end-r.start)}%"></span>${r.bs===null?'':`<span class="shift-break" style="--from:${pct(r.bs)}%;--size:${pct(r.be-r.bs)}%"></span>`}</div><div class="axis-captions" aria-hidden="true"><span>00h</span><span>${r.end>1440?'06h · dia seguinte':'24h'}</span></div>`;
}

function shiftsView(w) {
  const fields = input('Nome do turno','name','text','required maxlength="50"')+fieldTime('Entrada','start')+
    fieldTime('Saída','end')+fieldTime('Início do intervalo','bs',false)+fieldTime('Fim do intervalo','be',false);
  const items = w.shifts.map(s => `<article class="shift-record"><header><h2>${escape(s.name)}</h2><span>${fmt(duration(s))} líquidas</span></header><p class="shift-time">${hoursLabel(s)}</p>${shiftTrack(s)}<footer><span>${s.bs?'Intervalo '+s.bs+'–'+s.be:'Sem intervalo cadastrado'}</span>${recordActions('shifts',s.id)}</footer></article>`).join('');
  return pageTitle('Turnos')+`<div class="catalog-layout"><div class="shift-ledger">${items || '<p>Cadastre o primeiro horário da operação.</p>'}</div>${catalogPanel('Novo turno',fields,'Adicionar turno','Uma saída anterior à entrada indica término no dia seguinte. Use horários em múltiplos de 15 minutos.')}</div>`;
}

function demandView(w) {
  const roles = [...new Set(w.needs.map(n => n.role))];
  const rows = w.needs.map(n => [`${escape(n.role)}<small>${n.start}–${n.end}${n.end<n.start?' (+1 dia)':''}</small>`,...n.qty.map((q,d) => `<input class="demand-qty" style="--intensity:${Math.min(q,8)}" type="number" min="0" max="99" aria-label="${escape(n.role+' · '+n.start+' · '+fullDays[d])}" data-need="${escape(n.id)}" data-d="${d}" value="${q}">`),recordActions('needs',n.id)]);
  const peak = roles.map(role => `<div><dt>${escape(role)}</dt><dd>${Math.max(...w.needs.filter(n=>n.role===role).flatMap(n=>n.qty))} no pico <small>· ${w.people.filter(p=>p.role===role).length} na equipe</small></dd></div>`).join('');
  const fields = input('Função','role','text','required list="roles" maxlength="60"')+fieldTime('Das','start')+fieldTime('Até','end');
  const form = `<details class="demand-add"${!rows.length||demandFocus==='add'?' open':''}><summary>Adicionar faixa de horário</summary><form id="add">${fields}<button>Adicionar faixa</button></form></details>`;
  return pageTitle('Demanda','Quantas pessoas precisam trabalhar ao mesmo tempo, por função e horário?')+form+`<section class="demand-matrix" tabindex="0" aria-label="Demanda por dia">${rows.length?tbl(['Função e horário',...days,'Ações'],rows):'<p>Adicione uma faixa para definir quantas pessoas você precisa por dia.</p>'}</section>${peak?`<dl class="demand-peaks" aria-label="Dimensionamento mínimo">${peak}</dl>`:''}<p class="view-note">Faixas sobrepostas da mesma função usam a quantidade mais alta. O pico simultâneo não inclui a necessidade de folgas.</p>`;
}

function coverageView(w) {
  const groups = days.map(() => ({required:0, filled:0, gaps:[]}));
  for(const slot of slots(w)) {
    const have = coverage(w,slot);
    const group = groups[slot.d];
    group.required += slot.want;
    group.filled += Math.min(have,slot.want);
    if(have<slot.want) group.gaps.push({...slot,have});
  }
  const active = coverageDay===null ? groups : [groups[coverageDay]];
  const runs = [];
  for(const gap of active.flatMap(g=>g.gaps).sort((a,b)=>a.d-b.d||a.role.localeCompare(b.role)||a.m-b.m)){
    const last = runs.at(-1);
    if(last && last.d===gap.d && last.role===gap.role && last.end===gap.m && last.have===gap.have && last.want===gap.want) last.end+=15;
    else runs.push({...gap,end:gap.m+15});
  }
  const {pct,missing} = metrics(w);
  const bars = groups.map((g,i)=>{
    const percent = g.required ? Math.round(g.filled/g.required*100) : 0;
    return `<button class="coverage-bar-row" data-cover-day="${i}" aria-pressed="${coverageDay===i}"><span>${days[i]} ${shortDate(monday(week,i))}</span><span class="coverage-track" aria-hidden="true"><i style="--coverage:${percent}%"></i></span><strong>${g.required?percent+'%':'—'}</strong><span class="sr-only">${g.required?' da demanda coberta':' sem demanda'}</span></button>`;
  }).join('');
  return pageTitle('Cobertura')+`<div class="coverage-layout"><section class="coverage-overview"><h2>Cobertura da semana</h2><strong class="coverage-total">${pct===null?'—':pct+'%'}</strong><p>${missing.toLocaleString('pt-BR')} horas-pessoa em aberto</p><div class="coverage-bars">${bars}</div></section><section class="coverage-gaps"><header><h2 id="gap-title">${coverageDay===null?'Onde faltam pessoas':'Lacunas · '+days[coverageDay]}</h2>${coverageDay===null?'':'<button data-cover-day="all">Ver semana</button>'}</header><div class="gap-list">${runs.length?runs.map(g=>`<article><div><strong>${escape(g.role)}</strong><small>${days[g.d]} · ${fmt(g.m)}–${fmt(g.end)}</small></div><span>${g.have} de ${g.want}</span></article>`).join(''):`<p>${active.some(g=>g.required)?'Nenhuma lacuna de cobertura neste período.':'Nenhuma demanda cadastrada neste período.'}</p>`}</div></section></div><details class="coverage-warnings"><summary>Alertas de jornada (${review(w).length})</summary>${issueList(review(w))}</details>`;
}

function arrangeCalendar(app) {
  const panels = [...app.querySelectorAll(':scope > section.box')];
  if(panels.length !== 2) return;
  const layout = document.createElement('div');
  layout.className='calendar-layout';
  panels[0].before(layout);
  panels[0].classList.add('calendar-month');
  panels[1].classList.add('calendar-agenda');
  layout.append(...panels);
  const form = panels[1].querySelector('form');
  const details = document.createElement('details');
  details.innerHTML='<summary>Editar funcionamento e data</summary>';
  form.before(details);
  details.append(form);
}

function arrangePlanner(app) {
  app.querySelectorAll(':scope > h1').forEach(h=>h.remove());
  const form = app.querySelector('.planner-fields')?.closest('section');
  if(!form) return;
  const layout = document.createElement('div');
  layout.className='planner-layout';
  form.before(layout);
  const controls = document.createElement('div');
  controls.className='planner-controls';
  layout.append(controls, $('preview'));
  controls.append(form, app.querySelector(':scope > details'));
  form.insertAdjacentHTML('afterbegin','<h2>Prioridades e folgas</h2>');
  $('preview').innerHTML='<section class="planner-placeholder"><h2>Prévia da escala</h2><p>A proposta aparece aqui depois que você gerar a prévia.</p></section>';
}

function arrangeRules(app) {
  const panels = [...app.querySelectorAll(':scope > section')];
  const method = panels[2].querySelector('p:last-of-type')?.previousElementSibling;
  if(method?.tagName==='P') method.textContent=method.textContent.replace('Turnos atravessando a meia-noite exigem planejamento separado.','Turnos noturnos são vinculados ao dia em que começam.');
  const layout = document.createElement('div');
  layout.className='rules-layout';
  panels[0].before(layout);
  panels[0].classList.add('rules-current');
  panels[1].classList.add('rules-timeline');
  panels[2].classList.add('rules-review');
  panels[3].classList.add('rules-guide');
  const reference = document.createElement('div');
  const checks = document.createElement('div');
  reference.append(panels[0],panels[1]);
  checks.append(panels[2],panels[3]);
  layout.append(reference,checks);
}

function arrangeBackups(app) {
  app.querySelector('h1').textContent='Dados e backup';
  const sections = [...$('tools').children];
  sections[0].classList.add('backup-weeks');
  sections[1].classList.add('backup-plan');
  sections[2].classList.add('backup-vault');
  const intro = app.querySelector('section.box');
  intro?.classList.add('backup-summary');
  intro?.querySelector('h2')?.remove();
  intro?.querySelectorAll('p')[2]?.remove();
  sections[2].querySelector('h2').textContent='Arquivo de backup';
}

const distinctViews = new Map([
  ['Escala','schedule'],['Equipe','team'],['Turnos','shifts'],['Demanda','demand'],
  ['Cobertura','coverage'],['Calendário','calendar'],['Planejador','planner'],
  ['Jornada e normas','rules'],['Semanas e backup','backup']
]);

function markToday(app) {
  const today = parts(new Date());
  const index = days.findIndex((_,day)=>monday(week,day)===today);
  if(index<0) return;
  const dayButton = app.querySelector(`[data-mobile-day="${index}"]`);
  const dayHeading = app.querySelector(`.board thead th:nth-child(${index+2})`);
  const label = dayButton || dayHeading;
  if(!label) return;
  label.classList.add('is-today');
  label.setAttribute('aria-current','date');
}

render=function(){
  const app = $('app');
  const changedView = app.dataset.view !== distinctViews.get(tab);
  renderWorkspace();
  app.dataset.view = distinctViews.get(tab);
  const w = W();
  if(tab==='Escala') markToday(app);
  const catalogViews = {Equipe: teamView, Turnos: shiftsView, Demanda: demandView};
  if(catalogViews[tab]) {
    const roles = [...new Set([...w.people,...w.needs].map(x=>x.role))];
    app.innerHTML=catalogViews[tab](w)+`<datalist id="roles">${roles.map(role=>opt(role,role)).join('')}</datalist>`+
      '<p class="view-note">Os cadastros valem para esta semana e para novas semanas. O histórico das outras semanas é preservado.</p>';
  }
  if(tab==='Cobertura') app.innerHTML=coverageView(w);
  if(tab==='Calendário') arrangeCalendar(app);
  if(tab==='Planejador') arrangePlanner(app);
  if(tab==='Jornada e normas') arrangeRules(app);
  if(tab==='Semanas e backup') arrangeBackups(app);
  if(changedView && tab!=='Escala') {
    animateFeedback(app,[{opacity:.65,transform:'translateY(7px)'},{opacity:1,transform:'none'}],200);
    app.querySelectorAll('.coverage-track i, .shift-bar').forEach(bar=>{
      animateFeedback(bar,[{transform:'scaleX(.05)'},{transform:'scaleX(1)'}],340);
    });
  }
};

$('app').addEventListener('click',event=>{
  const button = event.target.closest('[data-cover-day]');
  if(!button) return;
  const day = button.dataset.coverDay;
  coverageDay = day==='all'||Number(day)===coverageDay ? null : Number(day);
  render();
  const heading=$('gap-title');
  const restoreFocus=day==='all'?heading:$('app').querySelector(`[data-cover-day="${day}"]`);
  restoreFocus.tabIndex=day==='all'?-1:0;
  restoreFocus.focus({preventScroll:true});
  animateFeedback(heading.closest('section'),[{opacity:.55,transform:'translateY(5px)'},{opacity:1,transform:'none'}]);
});

$('app').addEventListener('toggle',event=>{
  if(event.target.matches('.demand-add')) demandFocus=event.target.open?'add':null;
  if(event.target.tagName==='DETAILS' && event.target.open) {
    const content=event.target.querySelector('form, .examples, ul');
    animateFeedback(content,[{opacity:.45,transform:'translateY(-4px)'},{opacity:1,transform:'none'}],160);
  }
},true);
