import type { Season, Metric } from '../utils/season-comparison';
import {teamColor} from '../utils/season-colors';
import {comparisonChart} from './comparison-chart';

const root = document.querySelector<HTMLElement>('[data-comparison]')!;
const one = <T extends HTMLElement = HTMLElement>(q:string) => root.querySelector<T>(q)!;
const all = <T extends HTMLElement = HTMLElement>(q:string) => [...root.querySelectorAll<T>(q)];
const seasons: Season[] = JSON.parse(root.dataset.comparison!);
const lang = document.documentElement.lang;
const t = (en:string,el:string) => lang==='el' ? el : en;
const num = (x:number) => x.toLocaleString(lang,{maximumFractionDigits:2});
const pct = (x:number) => x.toLocaleString(lang,{style:'percent',maximumFractionDigits:1});
const total = (a:number[]) => a[a.length-1];
const years = [...one('.controls').querySelectorAll('select')];
const people = [...one('[data-people]').querySelectorAll('select')];
const chart = comparisonChart(root,lang);
const params = new URLSearchParams(location.search);
const first = seasons.find(s=>String(s.year)===params.get('a')) ?? seasons[0];
const second = seasons.find(s=>s!==first && String(s.year)===params.get('b')) ?? seasons.find(s=>s!==first)!;
const pair = [first,second];
const value = (key:string,fallback:string) => all('[data-'+key+']').find(b=>b.dataset[key]===params.get(key))?.dataset[key] ?? fallback;
const state = {view:value('view','overview'),axis:value('axis','progress'),stat:value('stat','podiums') as Metric,rate:value('rate','total')};
const picks = new Map<string,string>();
const key = (s:Season) => state.view+s.year;
if(state.view!=='overview') pair.forEach((s,i)=>picks.set(key(s),params.get('p'+i) ?? ''));
const selection = (s:Season) => {
  const options = state.view==='constructors' ? s.constructors : s.standings;
  const name = picks.get(key(s));
  return name && options.includes(name) ? name : options[0];
};
function syncUrl() {
  const url = new URL(location.href);
  const p = url.searchParams;
  p.set('a',String(pair[0].year));
  p.set('b',String(pair[1].year));
  for (const [k,v] of Object.entries(state)) {
    if (['overview','progress','podiums','total'].includes(v)) p.delete(k);
    else p.set(k,v);
  }
  pair.forEach((s,i)=>{
    if (state.view==='overview') p.delete('p'+i);
    else p.set('p'+i,selection(s));
  });
  history.replaceState(history.state,'',url);
  const language = document.querySelector<HTMLAnchorElement>('#site-nav a[hreflang]')!;
  language.search = url.search;
  language.hash = url.hash;
  one('[data-url]').hidden = true;
}
type Cell = string|number;
type Row = [string, (season:Season)=>Cell];
function heading(row:HTMLTableRowElement, text:string, scope:string) {
  const th = document.createElement('th');
  th.scope=scope;
  th.textContent=text;
  row.appendChild(th);
  return th;
}
function table(selector:string,label:string,rows:Row[]) {
  const table = one<HTMLTableElement>(selector);
  table.replaceChildren();
  const head=table.createTHead().insertRow();
  heading(head,label,'col');
  pair.forEach(s=>heading(head,String(s.year),'col'));
  const body=table.createTBody();
  for (const [name,get] of rows) {
    const row=body.insertRow();
    heading(row,name,'row');
    pair.forEach(s=>{
      const v=get(s);
      row.insertCell().textContent=typeof v==='number'?num(v):v;
    });
  }
}
function bar(cell:HTMLElement,color:string,share:number) {
  cell.classList.add('result-bar');
  cell.style.setProperty('--team',color);
  cell.style.setProperty('--share',100*share+'%');
}
function overview() {
  pair.forEach((s,i)=>{
    one('[data-overview]').querySelectorAll('[data-year]')[i].textContent=String(s.year);
    const champion=all('[data-champion]')[i];
    champion.textContent=s.champion;
    champion.style.setProperty('--team',teamColor(s,s.champion));
    all<HTMLTableRowElement>('[data-metric]').forEach((row,j)=>{
      row.cells[i+1].textContent=j===4?pct(s.values[j]):num(s.values[j]);
    });
  });
  table('[data-fight]',t('Title fight','Μάχη τίτλου'),[
    [t('Runner-up','Δεύτερος'),s=>s.standings[1]],
    [t('Champion’s wins','Νίκες πρωταθλητή'),s=>s.metrics.wins[s.champion]+' ('+pct(s.metrics.wins[s.champion]/s.count)+')'],
    [t('Rounds within 10 points','Γύροι με διαφορά έως 10 βαθμούς'),s=>s.close+' / '+s.count+' ('+pct(s.close/s.count)+')'],
    [t('Largest deficit overcome','Μέγιστη διαφορά που κάλυψε'),s=>s.comeback],
    [t('In contention before finale','Διεκδικητές πριν από το φινάλε'),s=>s.contenders.join(', ')],
    [t('Title secured','Κατάκτηση τίτλου'),s=>s.clinch],
    [t('GPs remaining','GP που απέμεναν'),s=>s.remaining],
  ]);
}
const metricButtons=all('[data-stat]');
function driverTable() {
  const metric=state.stat;
  const points=metric==='points';
  const rate=state.rate==='race';
  const body=one<HTMLTableSectionElement>('[data-podiums]');
  const names=[...new Set(pair.flatMap(s=>s.standings))];
  const get=(s:Season,n:string)=>s.metrics[metric][n] ?? 0;
  const amount=(s:Season,n:string)=>get(s,n)/(rate?s.count:1);
  const combined=(n:string)=>pair.reduce((v,s)=>v+amount(s,n),0);
  const peak=Math.max(1,...pair.flatMap(s=>names.map(n=>amount(s,n))));
  const header=one<HTMLTableSectionElement>('[data-field-head]');
  header.replaceChildren();
  const row=header.insertRow();
  heading(row,t('Driver','Οδηγός'),'col');
  pair.forEach(s=>heading(row,String(s.year),'col'));
  one('[data-field-help]').textContent=points
    ? t('Points include Sprints. Bars use the highest displayed value as the scale.','Οι βαθμοί περιλαμβάνουν τα Sprint. Η μεγαλύτερη τιμή ορίζει την κλίμακα.')
    : t('Bars show the share of all Grands Prix on the calendar, including rounds the driver missed.','Οι μπάρες δείχνουν το ποσοστό επί όλων των GP της σεζόν, μαζί με τους αγώνες όπου απουσίαζε ο οδηγός.');
  if(points && rate) one('[data-field-help]').textContent+=t(' We divide by all GPs on the calendar.', ' Διαιρούμε με όλα τα GP της σεζόν.');
  body.replaceChildren();
  for(const name of names.filter(n=>combined(n)>0 || metric==='dnfs' || points).sort((a,b)=>combined(b)-combined(a)||a.localeCompare(b))) {
    const row=body.insertRow();
    heading(row,name,'row');
    for(const s of pair) {
      const cell=row.insertCell();
      if(!s.drivers[name]) {
        cell.className='absent';
        cell.textContent=t('Did not enter','Χωρίς συμμετοχή');
        continue;
      }
      const share=get(s,name)/s.count;
      cell.textContent=points?num(amount(s,name)):rate?pct(share):get(s,name)+' / '+s.count;
      const small=document.createElement('small');
      small.textContent=s.drivers[name];
      cell.appendChild(small);
      bar(cell,teamColor(s,name),points?amount(s,name)/peak:share);
    }
  }
}
function drivers() {
  const rows:Row[]=[[t('Team','Ομάδα'),s=>s.drivers[selection(s)]],[t('Grands Prix','Αγώνες'),s=>s.count]];
  for(const button of metricButtons) {
    const metric=button.dataset.stat as Metric;
    rows.push([button.textContent!,s=>s.metrics[metric][selection(s)] ?? 0]);
  }
  rows.push([t('Share of GPs won','Ποσοστό νικών'),s=>pct((s.metrics.wins[selection(s)]??0)/s.count)],
    [t('Points per GP','Βαθμοί ανά GP'),s=>num(s.metrics.points[selection(s)]/s.count)]);
  table('[data-pair]',t('Driver','Οδηγός'),rows);
  all<HTMLTableRowElement>('[data-pair] tbody tr').slice(2,8).forEach((row,i)=>{
    const metric=metricButtons[i].dataset.stat as Metric;
    const max= Math.max(1,...pair.map(s=>s.metrics[metric][selection(s)] ?? 0));
    pair.forEach((s,j)=>bar(row.cells[j+1],teamColor(s,selection(s)),(s.metrics[metric][selection(s)] ?? 0)/max));
  });
}
function constructors() {
  const pts=(s:Season,n:string)=>total(s.teamSeries[n]);
  table('[data-pair]',t('Season','Σεζόν'),[
    [t('Champion','Πρωταθλήτρια'),s=>s.constructors[0]],
    [t('Runner-up','Δεύτερη'),s=>s.constructors[1]],
    [t('Title margin','Διαφορά τίτλου'),s=>pts(s,s.constructors[0])-pts(s,s.constructors[1])],
    [t('Selected team','Επιλεγμένη ομάδα'),selection],
    [t('Position','Θέση'),s=>s.constructors.indexOf(selection(s))+1],
    [t('Points','Βαθμοί'),s=>pts(s,selection(s))],
    [t('GP wins','Νίκες GP'),s=>s.teamWins[selection(s)] ?? 0],
    [t('Podiums','Βάθρα'),s=>s.teamPodiums[selection(s)] ?? 0],
  ]);
  const splits=one('[data-splits]');
  splits.replaceChildren();
  for(const s of pair) {
    const name=selection(s);
    const box=document.createElement('div');
    const title=document.createElement('strong');
    title.textContent=name+' · '+s.year;
    box.appendChild(title);
    const drivers=Object.entries(s.teamPoints[name]).sort((a,b)=>b[1]-a[1]);
    const sum=drivers.reduce((n,[,v])=>n+v,0);
    for(const [driver,n] of drivers) {
      const line=document.createElement('div');
      line.textContent=driver+' · '+num(n)+(sum?' ('+pct(n/sum)+')':'');
      bar(line,s.colors[name],sum?n/sum:0);
      box.appendChild(line);
    }
    const adjustment=pts(s,name)-sum;
    if(adjustment) box.appendChild(document.createTextNode(t('Adjustment ','Προσαρμογή ')+num(adjustment)));
    splits.appendChild(box);
  }
  const names=[...new Set(pair.flatMap(s=>s.constructors))];
  table('[data-ranks]',t('Team','Ομάδα'),names.map(n=>[n,s=>{
    const rank=s.constructors.indexOf(n);
    if(rank<0) return '—';
    const old=pair[0].constructors.indexOf(n);
    const delta=old-rank;
    return 'P'+(rank+1)+(old>=0&&delta?' '+(delta>0?'↑':'↓')+Math.abs(delta):'')+' · '+num(pts(s,n));
  }]));
}
function render() {
  const overviewMode=state.view==='overview';
  const teams=state.view==='constructors';
  for(const [key,val] of Object.entries(state)) {
    all('[data-'+key+']').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset[key]===val)));
  }
  one('[data-overview]').hidden=!overviewMode;
  one('[data-close-fight]').hidden=!overviewMode;
  one('[data-pair]').hidden=one('[data-people]').hidden=overviewMode;
  one('[data-field]').hidden=teams;
  one('[data-teams]').hidden=!teams;
  one('[data-heading]').textContent=overviewMode?t('Drivers’ championship','Πρωτάθλημα οδηγών'):teams?t('Constructors’ championship','Πρωτάθλημα κατασκευαστών'):t('Head to head','Σύγκριση οδηγών');
  pair.forEach((s,i)=>{
    years[i].value=String(s.year);
    const link=all<HTMLAnchorElement>('[data-review]')[i];
    link.pathname=link.pathname.replace(/\d{4}-season/,s.year+'-season');
    link.querySelector('span')!.textContent=String(s.year);
    if(!overviewMode) {
      all('[data-person-label]')[i].textContent=(teams?t('Team','Ομάδα'):t('Driver','Οδηγός'))+' · '+s.year;
      people[i].replaceChildren(...(teams?s.constructors:s.standings).map(n=>new Option(n,n)));
      people[i].value=selection(s);
      people[i].style.setProperty('--team',teamColor(s,selection(s)));
    }
  });
  if(overviewMode) overview();
  else if(teams) constructors();
  else drivers();
  if(!teams) driverTable();
  const title=overviewMode?t('Gap between first and second','Διαφορά πρώτου και δεύτερου'):t('Cumulative points','Εξέλιξη βαθμολογίας');
  one('[data-chart-title]').textContent=title;
  one('[data-chart-help]').textContent=(overviewMode
    ? t('The gap follows the top two after each weekend. Select a round to see who led.','Η διαφορά αφορά τους δύο πρώτους μετά από κάθε Σαββατοκύριακο. Διάλεξε γύρο για να δεις ποιος προηγούνταν.')
    : t('Points after each weekend, including Sprints.','Βαθμοί μετά από κάθε αγωνιστικό Σαββατοκύριακο, μαζί με τα Sprint.')) + (state.axis==='progress' ? t(' At each percentage, the chart shows the last completed round of each season.', ' Για κάθε ποσοστό εμφανίζεται ο τελευταίος γύρος που είχε ολοκληρωθεί σε κάθε σεζόν.') : '');
  chart(pair.map(s=>{
    const name=overviewMode?s.champion:selection(s);
    return {name,year:s.year,races:s.races,color:teamColor(s,name),
      points:overviewMode?s.gaps:teams?s.teamSeries[name]:s.points[name],
      leaders:overviewMode?s.leaders:undefined};
  }),state.axis==='progress',title);
  syncUrl();
}
function swap() {
  pair.reverse();
  render();
}
one('[data-swap]').onclick=swap;
years.forEach((year,i)=>year.onchange=()=>{
  if(year.value===String(pair[1-i].year)) return swap();
  pair[i]=seasons[year.selectedIndex];
  render();
});
people.forEach((person,i)=>person.onchange=()=>{
  picks.set(key(pair[i]),person.value);
  render();
});
for(const key of Object.keys(state) as (keyof typeof state)[]) {
  for(const button of all('[data-'+key+']')) button.onclick=()=>{
    Object.assign(state,{[key]:button.dataset[key]});
    if (key==='stat' || key==='rate') {
      all('[data-'+key+']').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
      driverTable();
      syncUrl();
    } else render();
  };
}
const copy=one('[data-copy] span');
const original=copy.textContent;
let timer=0;
one('[data-copy]').onclick=async()=>{
  try {
    await navigator.clipboard.writeText(location.href);
    copy.textContent=t('Link copied','Αντιγράφηκε');
    clearTimeout(timer);
    timer=window.setTimeout(()=>copy.textContent=original,1800);
  } catch {
    const field=one<HTMLInputElement>('[data-url]');
    field.hidden=false;
    field.value=location.href;
    field.select();
  }
};
render();
