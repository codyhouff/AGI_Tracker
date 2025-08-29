// ===============================
// AGI Tracker — App (stable base)
// ===============================

// ---------- Parsing helpers ----------
function trimCells(arr){ return arr.map(c=>c.trim()).filter((c,i,a)=>!(i===0&&c==='')&&!(i===a.length-1&&c==='')); }
function parsePipeTable(lines){
  const start = lines.findIndex(l=>l.includes('|'));
  if(start===-1) return null;
  const headers = trimCells(lines[start].split('|'));
  const rows = [];
  for(let i=start+1;i<lines.length;i++){
    const l = lines[i];
    if(!l.includes('|')) break;
    rows.push(trimCells(l.split('|')));
  }
  return {headers, rows};
}
function parseScore(s){
  const m = String(s||'').match(/(\d+)\s*\/\s*(\d+)/);
  return m ? {num:parseInt(m[1],10), den:parseInt(m[2],10)} : null;
}
function parsePercent(s){
  const m = String(s||'').match(/([\d.]+)\s*%/);
  return m ? parseFloat(m[1]) : null;
}

// Normalize weird dashes to '-' and spaces
function normalizeDashes(str){
  return (str||'').replace(/[\u2010-\u2015\u2212]/g, '-'); // hyphen, en/em dashes, minus, etc.
}

// Normalize phase label to full name everywhere
function prettyPhase(nameRaw){
  const s = normalizeDashes(String(nameRaw)).toLowerCase();
  if(/phase\s*[-]?\s*0/.test(s)) return 'Phase 0 - The Path To AGI';
  if(/phase\s*[-]?\s*1/.test(s)) return 'Phase 1 - The Arms Race';
  if(/phase\s*[-]?\s*2/.test(s)) return 'Phase 2 - The Messy Middle';
  if(/phase\s*[-]?\s*3/.test(s)) return 'Phase 3 - The New Order';
  if(/phase\s*[-]?\s*4/.test(s)) return 'Phase 4 - ASI Permanent Lock-In';
  return nameRaw || 'Unknown Phase';
}

function parseStateHeader(lines){
  const out = { scenarioMix:[], phaseMix:[], scoreboard:{}, updated:null };

  const updated = lines.find(l=>/Updated\s+(\d{4}-\d{2}-\d{2})/i.test(l));
  if(updated){ out.updated = updated.match(/(\d{4}-\d{2}-\d{2})/)[1]; }

  // Scenario Mix
  let i = lines.findIndex(l=>/^Scenario\s*Mix/i.test(l.trim()));
  if(i!==-1){
    for(let k=i+1;k<i+20 && k<lines.length;k++){
      const line = lines[k].trim(); if(!line.startsWith('•')) break;
      const name = line.replace(/^•\s*/, '').split(':')[0].trim();
      const pct = parsePercent(line);
      const confM = line.match(/Confidence\s*~?(\d+)%/i);
      if(name && pct!=null) out.scenarioMix.push({name: name.replace('Baseline','Mainline'), value:pct, confidence: confM?parseInt(confM[1],10):null});
    }
  }

  // Phase Mix
  i = lines.findIndex(l=>/^Phase\s*Mix/i.test(l.trim()));
  if(i!==-1){
    for(let k=i+1;k<i+30 && k<lines.length;k++){
      const line = normalizeDashes(lines[k].trim()); if(!line.startsWith('•')) break;
      let name = line.replace(/^•\s*/, '').split(':')[0].trim();
      const pct = parsePercent(line);
      const confM = line.match(/Confidence\s*~?(\d+)%/i);
      name = prettyPhase(name);
      if(name && pct!=null) out.phaseMix.push({name, value:pct, confidence: confM?parseInt(confM[1],10):null});
    }
  }

  // Scoreboard
  i = lines.findIndex(l=>/^Scoreboard/i.test(l.trim()));
  if(i!==-1){
    for(let k=i+1;k<i+8 && k<lines.length;k++){
      const line = normalizeDashes(lines[k].trim()); if(!line.startsWith('•')) break;
      const label = line.replace(/^•\s*/, '').split(':')[0].trim();
      const score = parseScore(line);
      if(label && score){
        if(/phase\s*[-]?\s*1/i.test(label)) out.scoreboard.phase1 = score;
        if(/phase\s*[-]?\s*2/i.test(label)) out.scoreboard.phase2 = score;
        if(/phase\s*[-]?\s*3/i.test(label)) out.scoreboard.phase3 = score;
      }
    }
  }
  return out;
}

function parseSections(text){
  const lines = text.split(/\r?\n/);

  // Optional "STATE HEADER" block above 1) …
  const stateIdx = lines.findIndex(l=>/STATE HEADER/i.test(l));
  let stateBlock = null;
  if(stateIdx !== -1){
    const nextSec = lines.findIndex((l,idx)=>idx>stateIdx && /^\s*\d+\)\s+/.test(l));
    const block = lines.slice(stateIdx, nextSec===-1?lines.length:nextSec);
    stateBlock = parseStateHeader(block);
  }

  // Sections 1) … 13)
  const sections = [];
  let i=0;
  while(i<lines.length){
    const m = lines[i].match(/^\s*(\d+)\)\s+(.*)$/);
    if(!m){ i++; continue; }
    const id = m[1];
    const title = (m[2]||'').trim();
    const start = i+1; let end = start;
    while(end<lines.length && !/^\s*\d+\)\s+/.test(lines[end])) end++;
    const block = lines.slice(start, end);
    const table = parsePipeTable(block);
    const textOnly = table ? null : block.join('\n').trim();
    sections.push({ id, title, table, text: textOnly });
    i = end;
  }
  return { stateBlock, sections };
}

// ---------- DOM helpers ----------
function el(tag, cls, content){
  const e = document.createElement(tag);
  if(cls) e.className = cls;
  if(content!==undefined && content!==null){
    if(typeof content === 'string') e.innerHTML = content;
    else e.appendChild(content);
  }
  return e;
}
function hbar(pct){
  const wrap = el('div','hbar');
  const span = document.createElement('span');
  span.style.width = Math.max(0,Math.min(100,pct||0))+'%';
  wrap.appendChild(span);
  return wrap;
}

// ---------- Overall Phase Progress ----------
const PHASE_POS = {
  'Phase 0 - The Path To AGI': 0,
  'Phase 1 - The Arms Race': 25,
  'Phase 2 - The Messy Middle': 50,
  'Phase 3 - The New Order': 75,
  'Phase 4 - ASI Permanent Lock-In': 100
};

function computePhaseProgress(phaseMix){
  if(!phaseMix || phaseMix.length===0) return 0;

  let total = 0;
  let weighted = 0;

  phaseMix.forEach(p=>{
    const name = prettyPhase(p.name);
    const w = Number(p.value)||0;
    if(Object.prototype.hasOwnProperty.call(PHASE_POS, name)){
      total += w;
      weighted += w * PHASE_POS[name];
    }
  });

  if(total <= 0) return 0;
  const pos = weighted / total; // 0..100
  return Math.max(0, Math.min(100, Math.round(pos)));
}

function renderProgressBar(container, phaseMix){
  const pct = computePhaseProgress(phaseMix);
  const wrap = el('div','progress-wrap');

  const bar = hbar(pct);
  bar.querySelector('span').style.width = pct + '%';
  wrap.appendChild(bar);

  const ticks = el('div','progress-ticks');
  ['0%','25%','50%','75%','100%'].forEach((left)=>{
    const t = el('div','tick'); t.style.left = left; ticks.appendChild(t);
  });

  const dot = el('div','progress-dot'); dot.style.left = pct + '%';
  ticks.appendChild(dot);

  wrap.appendChild(ticks);
  container.appendChild(wrap);

  const labels = el('div','progress-labels',
    `<span>Phase 0 - The Path To AGI</span>
     <span>Phase 1 - The Arms Race</span>
     <span>Phase 2 - The Messy Middle</span>
     <span>Phase 3 - The New Order</span>
     <span>Phase 4 - ASI Permanent Lock-In</span>`
  );
  container.appendChild(labels);

  container.appendChild(el('div','small', `${pct}% complete (derived from Phase Mix)`));
}

// ---------- Renderers ----------
function renderScenarioPhase(container, state){
  const card = el('div','card section');
  card.id='state';
  card.setAttribute('data-sec','true');

  const head = el('div','sec-head');
  head.appendChild(el('div','sec-pill','STATE'));
  head.appendChild(el('h2','', 'AGI/ASI Tracker'));
  card.appendChild(head);

  const meta = el('div','small', `Updated ${state.updated || '—'}`);
  card.appendChild(meta);

  // Scenario Mix
  card.appendChild(el('h3','', 'What Scenario Are We In?'));
  const gridS = el('div','grid cols1');
  (state.scenarioMix||[]).forEach(row=>{
    const box = el('div','card2');
    const scenName = (row.name||'').replace('Baseline','Mainline');
    box.appendChild(el('div','small', `<b>${scenName}</b>`));
    box.appendChild(hbar(row.value||0));
    box.appendChild(el('div','small', `${(row.value??0).toFixed(1)}% • Confidence ${row.confidence ?? '—'}%`));
    gridS.appendChild(box);
  });
  card.appendChild(gridS);

  // Phase Mix
  card.appendChild(el('h3','', 'What Phase Are We In?'));
  renderProgressBar(card, state.phaseMix);

  const gridP = el('div','grid cols1');
  (state.phaseMix||[]).forEach(row=>{
    const box = el('div','card2');
    const namePretty = prettyPhase(row.name);
    box.appendChild(el('div','small', `<b>${namePretty}</b>`));
    box.appendChild(hbar(row.value||0));
    box.appendChild(el('div','small', `${(row.value??0).toFixed(1)}% • Confidence ${row.confidence ?? '—'}%`));
    gridP.appendChild(box);
  });
  card.appendChild(gridP);

  // Scoreboard tiles
  const nameMap = {
    phase1: 'Phase 1 - The Arms Race',
    phase2: 'Phase 2 - The Messy Middle',
    phase3: 'Phase 3 - The New Order'
  };
  const sb = state.scoreboard || {};
  card.appendChild(el('h3','', 'Scoreboard'));
  const sbGrid = el('div','grid cols3');
  ['phase1','phase2','phase3'].forEach(key=>{
    const sc = sb[key];
    const box = el('div','metric');
    box.appendChild(el('div','label', nameMap[key]));
    box.appendChild(el('div','value', sc ? `${sc.num} / ${sc.den}` : '—'));
    sbGrid.appendChild(box);
  });
  card.appendChild(sbGrid);

  container.appendChild(card);
}

function renderSection(container, sec){
  const card = el('div','card section');
  card.id = `sec-${sec.id}`;
  card.setAttribute('data-sec','true');

  const head = el('div','sec-head');
  head.appendChild(el('div','sec-pill', sec.id));
  head.appendChild(el('h2','', sec.title || 'Section'));
  card.appendChild(head);

  if(sec.table){
    const wrap = el('div','table-wrap');
    const table = el('table');
    const thead = el('thead'), trh = el('tr');
    sec.table.headers.forEach(h => trh.appendChild(el('th','', h)));
    thead.appendChild(trh);
    table.appendChild(thead);

    const tbody = el('tbody');
    sec.table.rows.forEach(row=>{
      const tr = el('tr');
      row.forEach(c=> tr.appendChild(el('td','', (c||'').replace(/\*\*/g,''))));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    card.appendChild(wrap);

    if(sec.id === '1'){
      const h = sec.table.headers.map(h=>h.toLowerCase());
      const row = sec.table.rows[0] || [];
      const idx = k => h.findIndex(x=>x.includes(k));
      const tiles = [
        {label:'10Y', val: row[idx('10y')]},
        {label:'DXY', val: row[idx('dxy')]},
        {label:'WTI', val: row[idx('wti')]},
        {label:'HBM trend', val: row[idx('hbm')]},
        {label:'CoWoS (wks)', val: row[idx('cowos')]}
      ];
      const grid = el('div','grid cols3');
      tiles.forEach(t=>{
        const m=el('div','metric');
        m.appendChild(el('div','label', t.label));
        m.appendChild(el('div','value', t.val||'—'));
        grid.appendChild(m);
      });
      card.appendChild(grid);
    }

    if(sec.id === '11'){
      const h = sec.table.headers.map(h=>h.toLowerCase());
      const iName = h.findIndex(x=>x.includes('name'));
      const iPct = h.findIndex(x=>x.includes('% of paycheck'));
      if(iName!==-1 && iPct!==-1){
        const bars = el('div','card2');
        sec.table.rows.forEach(r=>{
          const name = (r[iName]||'').trim();
          const pct = parseFloat(String(r[iPct]||'0').replace('%','').trim())||0;
          const row = el('div','payrow');
          const top = el('div','top');
          top.appendChild(el('strong','', name));
          top.appendChild(el('span','', `${pct}%`));
          row.appendChild(top);
          row.appendChild(hbar(pct));
          bars.appendChild(row);
        });
        card.appendChild(bars);
      }
    }
  } else if (sec.text){
    card.appendChild(el('pre','', sec.text));
  } else {
    card.appendChild(el('p','small','No content.'));
  }

  container.appendChild(card);
}

// ---------- Events Tracker (cards) ----------
const DEFAULT_OBJECTIVES = [
  {
    id:'ev-001',
    title:'Hyperscaler AI CapEx Surge',
    phase:'Phase 1 - The Arms Race',
    scenario:'Mainline AGI/ASI Near',
    status:'Active',
    since:'2025-03-12',
    description:'Sustained +25–30% YoY weighted capex across MSFT/GOOGL/AMZN.',
    track:'Read IR/filings; compute weighted YoY using LTM capex weights.',
    current:'Last 2Q strong; guidance constructive.',
    action:'Maintain Phase-1 overweight in Infra & Compute; buy dips per rules.'
  },
  {
    id:'ev-002',
    title:'HBM & CoWoS Scarcity',
    phase:'Phase 1 - The Arms Race',
    scenario:'Mainline AGI/ASI Near',
    status:'Accelerating',
    since:'2025-05-01',
    description:'HBM backlog ≥12m and CoWoS ≥16w indicate sustained scarcity.',
    track:'Use Micron/TSMC disclosures; watch OSAT notes.',
    current:'Backlog signals tight; lead-times extended.',
    action:'Keep bottleneck names core; avoid trimming unless metrics ease 2 prints.'
  },
  {
    id:'ev-003',
    title:'National Champions / Security Tilt',
    phase:'Phase 2 - The Messy Middle',
    scenario:'Slow Grind',
    status:'In Progress',
    since:'2025-06-15',
    description:'Gov-lab integration rises; policy framing critical infra.',
    track:'Appointments/awards, RFPs, committee charters.',
    current:'Appointments up; no critical-infra designation yet.',
    action:'Increase monitoring cadence; no allocation change yet.'
  },
  { id:'ev-004', title:'VR Escapism Uptick', phase:'Phase 2 - The Messy Middle', scenario:'Slow Grind', status:'Not Started', since:'', description:'Watch non-cyclical spikes in user hours with layoff waves.', track:'Meta/Roblox earnings, cohort analysis.', current:'Elevated but cyclical.', action:'No change.' },
  { id:'ev-005', title:'Platform AI Unit Economics Clean', phase:'Phase 2 - The Messy Middle', scenario:'Mainline AGI/ASI Near', status:'In Progress', since:'', description:'≥2 platforms show clean positive AI service margins rising 2Q.', track:'Earnings footnotes; CFO commentary; cost buckets include power/networking.', current:'Mixed reporting.', action:'Hold; reassess when 2 prints align.' },
  { id:'ev-006', title:'Charter City Groundwork', phase:'Phase 3 - The New Order', scenario:'Slow Grind', status:'Paused', since:'', description:'Zoning/SEZs/private infrastructure for elite enclaves.', track:'County filings; SEZ bills; private airstrips.', current:'Narrative only.', action:'No allocation change.' },
  { id:'ev-007', title:'Bellwether AI Layoffs (non-tech)', phase:'Phase 2 - The Messy Middle', scenario:'Mainline AGI/ASI Near', status:'In Progress', since:'', description:'S&P 500 announces automation w/ explicit AI attribution.', track:'Earnings calls; 8-Ks.', current:'No definitive precedent.', action:'Prep playbook; don’t preempt.' },
  { id:'ev-008', title:'Compute Deflation Signals', phase:'Phase 2 - The Messy Middle', scenario:'Compute Deflation', status:'Not Started', since:'', description:'GPU-day ↓ ≥50% YoY with strong capex/backlogs.', track:'Cloud prices; HBM/packaging throughput.', current:'Costs elevated.', action:'Watch AVGO/ANET/CDNS tailwinds if cost falls.' },
  { id:'ev-009', title:'Emergency Powers Use', phase:'Phase 3 - The New Order', scenario:'Mainline AGI/ASI Near', status:'Not Started', since:'', description:'Executive powers invoked re: domestic unrest / AI security.', track:'Federal register; EO trackers.', current:'None to date.', action:'Raise Event Buffer if triggered.' },
  { id:'ev-010', title:'Open-Source Gap ≤10pts to SOTA', phase:'Phase 1 - The Arms Race', scenario:'Mainline AGI/ASI Near', status:'In Progress', since:'', description:'Uncensored OS model ≥90% SOTA on LMSYS.', track:'LMSYS vs HF OLLM board.', current:'~80–85%.', action:'Tighten controls; monitor risk vectors.' },
  { id:'ev-011', title:'UBI Pilot at Scale', phase:'Phase 3 - The New Order', scenario:'AGI Utopia', status:'Not Started', since:'', description:'Funded unconditional transfers paying out widely.', track:'Appropriations, disbursement logs.', current:'Low probability near-term.', action:'If present + margins clean → rotate to Platforms/Software.' },
  { id:'ev-012', title:'Grid/Power Strain Threshold', phase:'Phase 1 - The Arms Race', scenario:'Mainline AGI/ASI Near', status:'Active', since:'2025-04-22', description:'Utility warnings, REIT commencement lags ≥9–12m.', track:'Utility dockets; REIT signings/commencement gap.', current:'Multiple hubs strained.', action:'Maintain Infra overweight.' }
];

function statusToClass(s){
  const t = (s||'').toLowerCase().trim();
  if(t.includes('accelerat')) return 'accelerating';
  if(t === 'active') return 'active';
  if(t.includes('in progress')) return 'inprogress';
  if(t.includes('not started') || t.includes('inactive')) return 'notstarted';
  if(t.includes('paused') || t.includes('halt')) return 'paused';
  if(t.includes('done') || t.includes('complete')) return 'done';
  return 'inprogress';
}

function renderObjectivesSection(container){
  const section = el('div','card section');
  section.id = 'objectives';

  const head = el('div','sec-head');
  head.appendChild(el('div','sec-pill','EVENTS'));
  head.appendChild(el('h2','', 'Events Tracker'));
  section.appendChild(head);

  // Controls: search + filters (Phase → Scenario → Status)
  const controls = el('div','obj-controls');
  const search = el('input','obj-search');
  search.type='search'; search.placeholder='Search events…';

  const selPhase = el('select','obj-select');
  ['All Phases','Phase 1 - The Arms Race','Phase 2 - The Messy Middle','Phase 3 - The New Order'].forEach(v=>{
    const o = document.createElement('option'); o.value=v; o.textContent=v; selPhase.appendChild(o);
  });

  const selScenario = el('select','obj-select');
  ['All Scenarios','Mainline AGI/ASI Near','Slow Grind','AGI Winter','AGI Utopia','Compute Deflation','Policy/Export Shock','Taiwan Disruption'].forEach(v=>{
    const o = document.createElement('option'); o.value=v; o.textContent=v; selScenario.appendChild(o);
  });

  const selStatus = el('select','obj-select');
  ['All Statuses','Active','Accelerating','In Progress','Not Started','Paused','Done'].forEach(v=>{
    const o = document.createElement('option'); o.value=v; o.textContent=v; selStatus.appendChild(o);
  });

  controls.appendChild(search);
  controls.appendChild(selPhase);
  controls.appendChild(selScenario);
  controls.appendChild(selStatus);
  section.appendChild(controls);

  // Grid
  const grid = el('div','obj-grid');
  section.appendChild(grid);

  // Load more
  const loadWrap = el('div','obj-loadwrap');
  const loadBtn = el('button','btn obj-load','Load more');
  loadWrap.appendChild(loadBtn);
  section.appendChild(loadWrap);

  // State
  let all = [...DEFAULT_OBJECTIVES];
  let visibleRows = 3; // 3 rows * 3 cols = 9 cards initially
  const perRow = 3;

  function applyFilters(){
    const q = (search.value||'').toLowerCase();
    const fp = selPhase.value;
    const fs = selStatus.value;
    const fsc = selScenario.value;

    return all.filter(o=>{
      const matchesQ = !q || (o.title||'').toLowerCase().includes(q) || (o.description||'').toLowerCase().includes(q);
      const matchesP = fp==='All Phases' || prettyPhase(o.phase)===fp;
      const matchesS = fs==='All Statuses' || (o.status||'')===fs;
      const matchesSc = fsc==='All Scenarios' || (o.scenario||'')===fsc;
      return matchesQ && matchesP && matchesS && matchesSc;
    });
  }

  function render(){
    grid.innerHTML = '';
    const data = applyFilters();
    const max = visibleRows * perRow;
    data.slice(0, max).forEach(o=>{
      const card = el('div','obj-card');

      const top = el('div','obj-top');

      const metaCol = el('div','obj-meta-col');
      const phaseChip = el('span','phase-tag', prettyPhase(o.phase || 'Phase'));
      const scenChip = el('span','scenario-chip', (o.scenario || 'Scenario').replace('Baseline','Mainline'));
      metaCol.appendChild(phaseChip);
      metaCol.appendChild(scenChip);

      const statusWrap = el('div','status-wrap');
      const st = document.createElement('span');
      st.className = 'status ' + statusToClass(o.status);
      st.textContent = o.status || 'In Progress';
      statusWrap.appendChild(st);
      if(o.since){
        statusWrap.appendChild(el('div','since under', `Since ${o.since}`));
      }

      top.appendChild(metaCol);
      top.appendChild(statusWrap);
      card.appendChild(top);

      card.appendChild(el('h3','obj-title', o.title||'Event'));
      if(o.description) card.appendChild(el('p','obj-desc', o.description));

      const list = el('div','obj-list');
      if(o.track) list.appendChild(el('div','obj-row', `<span class="obj-key">How to track</span><span class="obj-val">${o.track}</span>`));
      if(o.current) list.appendChild(el('div','obj-row', `<span class="obj-key">Current status</span><span class="obj-val">${o.current}</span>`));
      card.appendChild(list);

      if(o.action){
        const cta = el('div','obj-cta');
        cta.appendChild(el('div','obj-cta-title','What this means / how to react'));
        cta.appendChild(el('div','', o.action));
        card.appendChild(cta);
      }

      grid.appendChild(card);
    });

    if(applyFilters().length > max){
      loadWrap.style.display = 'flex';
    } else {
      loadWrap.style.display = 'none';
    }
  }

  [search, selPhase, selScenario, selStatus].forEach(c=> c.addEventListener('input', ()=>{ visibleRows = 3; render(); }));
  loadBtn.addEventListener('click', ()=>{
    if(visibleRows === 3) visibleRows = 9;
    else visibleRows = 999;
    render();
  });

  render();
  container.appendChild(section);
}

// ---------- Sidebar menu ----------
function initMenu(){
  const btn = document.getElementById('menu-btn');
  const key = 'tocOpen';

  function setOpen(open){
    if(open){
      document.body.classList.remove('toc-closed');
      localStorage.setItem(key, '1');
    }else{
      document.body.classList.add('toc-closed');
      localStorage.setItem(key, '0');
    }
  }

  const stored = localStorage.getItem(key);
  if(stored === '1') setOpen(true);

  btn.addEventListener('click', ()=>{
    const open = !document.body.classList.contains('toc-closed');
    setOpen(!open);
  });
}

function renderTOC(tocEl, state, sections){
  tocEl.innerHTML = '';
  const wrap = el('div','card');
  const sticky = el('div','sticky');

  const head = el('div','head');
  const title = el('div','', `<strong>AGI/ASI Tracker</strong><div class="small">Updated ${state?.updated||'—'}</div>`);
  head.appendChild(title);

  const tools = el('div','filetools');
  const lbl = el('label','btn small');
  lbl.textContent='Upload';
  const input=document.createElement('input');
  input.type='file'; input.accept='.txt,.md'; input.style.display='none';
  lbl.appendChild(input);
  tools.appendChild(lbl);
  head.appendChild(tools);

  sticky.appendChild(head);

  input.addEventListener('change', ()=>{
    const file=input.files&&input.files[0];
    if(!file) return;
    const reader=new FileReader();
    reader.onload=()=>{ try{ mount(String(reader.result)); }catch(err){ alert('Failed to parse: '+ (err?.message||err)); } };
    reader.readAsText(file);
  });

  const list = el('div','list');
  const aState = el('a','item active', '<span class="num">STATE</span><span>AGI/ASI Tracker</span>');
  aState.href='#state'; list.appendChild(aState);

  sections.forEach(s=>{
    const a = el('a','item', `<span class="num">${s.id}</span><span>${s.title||'Section'}</span>`);
    a.href = `#sec-${s.id}`;
    list.appendChild(a);
  });

  sticky.appendChild(list);
  wrap.appendChild(sticky);
  tocEl.appendChild(wrap);

  const items = Array.from(list.querySelectorAll('.item'));
  const targets = [document.getElementById('state'), ...sections.map(s=>document.getElementById(`sec-${s.id}`))];
  const observer = new IntersectionObserver((entries)=>{
    entries.sort((a,b)=>b.intersectionRatio - a.intersectionRatio);
    const top = entries[0]; if(!top) return;
    const id = top.target.id;
    items.forEach(it=>it.classList.remove('active'));
    const sel = id==='state' ? aState : list.querySelector(`a[href="#${id}"]`);
    if(sel) sel.classList.add('active');
  }, {rootMargin:'-45% 0px -50% 0px', threshold:[0,0.25,0.5,0.75,1]});
  targets.forEach(t=> t && observer.observe(t));
}

// ---------- Mount ----------
function mount(text){
  window.__LAST_TEXT__ = text; // remember last loaded log for tab routing
  const {stateBlock, sections} = parseSections(text);
  const toc = document.getElementById('toc');
  const main = document.getElementById('main');
  toc.innerHTML=''; main.innerHTML='';

  if(stateBlock){
    renderTOC(toc, stateBlock, sections);
    renderScenarioPhase(main, stateBlock);
  } else {
    renderTOC(toc, {}, sections);
  }

  // Events Tracker section (below State header, before the 1–13 sections)
  renderObjectivesSection(main);

  sections.forEach(sec=> renderSection(main, sec));
  main.appendChild(el('div','footer','Built from your run log. Upload a new .txt to refresh.'));
}

// == NEW: Keep Dashboard clean (State + Events only), no 0–13 here ==
function renderDashboardOnly(text){
  const { stateBlock } = parseSections(text);
  const toc = document.getElementById('toc');
  const main = document.getElementById('main');
  toc.innerHTML=''; main.innerHTML='';

  // TOC with only STATE (no numbered sections on Dashboard)
  renderTOC(toc, stateBlock || {}, []);   // pass empty sections list

  if(stateBlock) renderScenarioPhase(main, stateBlock);
  // Event cards stay on Dashboard
  renderObjectivesSection(main);

  main.appendChild(el('div','footer','— Dashboard —'));
}

// == Investing tab = ONLY sections 0..13 (no STATE at top) ==
function renderInvesting(text){
  const { /* stateBlock, */ sections } = parseSections(text); // ignore stateBlock on purpose
  const toc = document.getElementById('toc');
  const main = document.getElementById('main');
  toc.innerHTML=''; 
  main.innerHTML='';

  // Filter numbered sections to 0..13 (inclusive)
  const investSecs = (sections || []).filter(s=>{
    const n = Number(s.id);
    return Number.isFinite(n) && n >= 0 && n <= 13;
  });

  // TOC shows ONLY 0..13 for Investing
  // If your renderTOC takes (toc, sections), keep just investSecs:
  renderTOC(toc, {}, investSecs);

  // Render ONLY sections 0..13
  investSecs.forEach(sec=> renderSection(main, sec));

  main.appendChild(el('div','footer','— Investing: sections 0–13 —'));
}



/* ---------- Tabs (tiny, opt-in) ---------- */
function initTabs(){
  const main = document.getElementById('main');
  const tabsEl = document.getElementById('tabs');

  function setActive(tab){
    if (!tabsEl) return; // safe no-op if header didn't render yet

    // Highlight the active tab
    tabsEl.querySelectorAll('.tab').forEach(btn=>{
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });

    // Route
    if (tab === 'dashboard') {
      if (window.__LAST_TEXT__) {
        // Dashboard = State + Events only (no 0–13)
        renderDashboardOnly(window.__LAST_TEXT__);
      }
    } else if (tab === 'investing') {
      if (window.__LAST_TEXT__) {
        // Investing = State + sections 0..13
        renderInvesting(window.__LAST_TEXT__);
      }
    } else {
      // Lightweight placeholders for other tabs (unchanged)
      main.innerHTML = '';
      const card = el('div','card');
      const titleMap = {
        tracking: 'Tracking AI Progress',
        mainline: 'Detailed Mainline Scenario'
      };
      card.appendChild(el('h2','', titleMap[tab] || tab));
      card.appendChild(el('p','small','(Placeholder — dashboard remains unchanged)'));
      main.appendChild(card);
    }


    // Persist + URL
    localStorage.setItem('tab', tab);
    if ((location.hash || '#').slice(1) !== tab) location.hash = tab;
  }

  // Click handling
  tabsEl?.addEventListener('click', (e)=>{
    const btn = e.target.closest('.tab');
    if (!btn) return;
    e.preventDefault();
    setActive(btn.dataset.tab);
  });

  // Back/forward support
  window.addEventListener('hashchange', ()=>{
    const tab = (location.hash || '#dashboard').slice(1);
    setActive(tab);
  });

  // Initial tab (hash > saved > default)
  const start = (location.hash || '#' + (localStorage.getItem('tab') || 'dashboard')).slice(1);
  setActive(start);
}


// ---------- Boot ----------
(async function(){
  initMenu();

  const elErr = document.getElementById('error');
  let loaded = false;

  try{
    const r = await fetch('data/log.txt', {cache:'no-store'});
    if(r.ok){
      const txt = await r.text();
      if(txt && txt.trim().length > 0){
        window.__LAST_TEXT__ = txt;
        loaded = true;
      }
    }
  }catch(e){ /* ignore */ }

  if(!loaded){
    const embedded = document.getElementById('embedded-log');
    if(embedded){
      const txt = embedded.textContent || '';
      if(txt.trim().length > 0){
        window.__LAST_TEXT__ = txt;
        loaded = true;
      }
    }
  }

  if(!loaded){
    elErr.textContent = 'No log loaded. Use Upload to select a .txt run log.';
  }

  // Initialize tabs after initial mount / error render
  initTabs();  
})();