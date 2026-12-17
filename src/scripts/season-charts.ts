import { teamColor, type TeamPalette } from '../utils/season-colors';

const viewer = document.querySelector<HTMLDialogElement>('#chart-view')!;
const pan = viewer.querySelector<HTMLElement>('.pan')!;
const image = viewer.querySelector('img')!;
const el = document.documentElement.lang === 'el';
const t = (en: string, gr: string) => el ? gr : en;
const data: TeamPalette & { races: string[]; tables: Record<string, Record<string, number | number[]>> } = JSON.parse(viewer.dataset.season!);
let zoom = 1;
const zoomOut = viewer.querySelector<HTMLButtonElement>('[data-out]')!;
const zoomIn = viewer.querySelector<HTMLButtonElement>('[data-in]')!;
const expandTemplate = document.querySelector<HTMLTemplateElement>('#expand-chart')!;
function scale(next: number) {
  if (!viewer.open || !image.naturalWidth || !pan.clientHeight) return;
  const x = (pan.scrollLeft + pan.clientWidth / 2) / pan.scrollWidth;
  const y = (pan.scrollTop + pan.clientHeight / 2) / pan.scrollHeight;
  const ratio = image.naturalWidth / image.naturalHeight;
  const fitted = Math.min(pan.clientWidth, pan.clientHeight * ratio);
  zoom = Math.min(8, Math.max(1, next));
  image.style.width = fitted * zoom + 'px';
  zoomOut.disabled = zoom === 1;
  zoomIn.disabled = zoom === 8;
  pan.classList.toggle('zoomed', zoom > 1);
  pan.scrollTo(x * pan.scrollWidth - pan.clientWidth / 2, y * pan.scrollHeight - pan.clientHeight / 2);
}
image.addEventListener('load', () => scale(1));
new ResizeObserver(() => scale(zoom)).observe(pan);
zoomIn.onclick = () => scale(zoom*1.35);
zoomOut.onclick = () => scale(zoom/1.35);
viewer.querySelector('[data-reset]')!.addEventListener('click', () => scale(1));
viewer.querySelector('[data-close]')!.addEventListener('click', () => viewer.close());
pan.addEventListener('pointerdown', event => {
  if (zoom === 1 || event.pointerType !== 'mouse' || event.button !== 0) return;
  pan.setPointerCapture(event.pointerId);
  pan.onpointermove = move => pan.scrollBy(-move.movementX, -move.movementY);
});
pan.onlostpointercapture = () => { pan.onpointermove = null; };

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

type Line = { name: string; points: number[]; color: string; dash: string };

function plot(series: Line[]) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 280 185');
  svg.setAttribute('aria-hidden','true');
  function add(tag:string, props:Record<string,string|number>, label='') {
    const item = document.createElementNS(ns,tag);
    for(const [key,value] of Object.entries(props)) item.setAttribute(key,String(value));
    item.textContent = label;
    svg.appendChild(item);
  }
  const max = Math.ceil(Math.max(...series.flatMap(({points})=>points))/40)*40;
  const x = (i:number) => 38 + i * 230 / (data.races.length-1);
  for(let i=0;i<=4;i++) {
    const y = 150-i*35;
    add('line',{x1:38,x2:268,y1:y,y2:y,stroke:'#94a3b866'});
    add('text',{x:0,y:y+4,fill:'currentColor','font-size':14}, String(i*max/4));
  }
  for(const i of [0,Math.floor(data.races.length/2),data.races.length-1]) {
    add('text',{x:x(i),y:175,'text-anchor':'middle',fill:'currentColor','font-size':14},String(i+1));
  }
  series.forEach(({points, color, dash}) => {
    add('polyline',{points:points.map((v,j)=>x(j)+','+(150-140*v/max)).join(' '),
      fill:'none',stroke:color,'stroke-width':2.5,'stroke-dasharray':dash});
  });
  return svg;
}

function makeData(key:string, values:Record<string,number|number[]>, caption:string) {
  const details = node('details');
  details.className = 'chart-data not-prose';
  const entries = Object.entries(values);
  const captionNode = node('span');
  captionNode.className = 'sr-only';
  captionNode.textContent = ' · ' + caption;
  const cumulative = key.startsWith('points_progression') || key === 'ver_ham_head2head';
  const bars = typeof entries[0][1] === 'number';
  const summary = node('summary', cumulative ? t('Compare points by round','Σύγκριση βαθμών ανά γύρο') : t('Chart data','Δεδομένα γραφήματος'));
  summary.appendChild(captionNode);
  details.appendChild(summary);
  if (bars || cumulative) {
    details.dataset.mobile = '';
    const mobile = matchMedia('(max-width:640px)');
    details.open = mobile.matches;
    mobile.addEventListener('change', () => { details.open = mobile.matches; });
  }
  const scroll = node('div');
  scroll.className = 'scroll';
  scroll.tabIndex = 0;
  const table = node('table');
  table.classList.toggle('has-bars', bars);
  table.setAttribute('aria-label',caption);
  scroll.appendChild(table);
  function render(headings:string[], rows:(string|number)[][]) {
    table.replaceChildren();
    const header = table.createTHead().insertRow();
    headings.forEach(h=>header.appendChild(node('th',h)));
    const body = table.createTBody();
    const max = bars ? Math.max(...rows.map(r=>Number(r[1]))) : 0;
    for(const row of rows) {
      const tr = body.insertRow();
      const th = node('th',String(row[0]));
      th.scope = 'row';
      tr.appendChild(th);
      if (bars) {
        const bar = node('div');
        bar.className = 'bar';
        bar.style.setProperty('--team',teamColor(data,String(row[0])));
        bar.style.setProperty('--value', (100*Number(row[1])/max)+'%');
        th.appendChild(bar);
      }
      row.slice(1).forEach(n=>tr.insertCell().textContent=String(n));
    }
  }
  if (cumulative) {
    // Assign once in championship order, even when a teammate is deselected.
    const counts = new Map<string,number>();
    const series = (entries as [string,number[]][]).map(([name,points]) => {
      const team = data.drivers[name] ?? name;
      const index = counts.get(team) ?? 0;
      counts.set(team,index+1);
      const dash = ['none','7 4','2 3','9 3 2 3'][index % 4];
      return { name, points, color: teamColor(data,name), dash };
    });
    const fields = node('fieldset');
    fields.appendChild(node('legend', t('Select up to three. Points after each round, including Sprints.','Επίλεξε έως τρεις. Βαθμοί μετά από κάθε γύρο, μαζί με τα Sprint.')));
    const graph = node('div');
    const inputs = series.map(({name,color,dash},i)=>{
      const label = node('label');
      const input = node('input');
      input.type='checkbox';
      input.checked=i<2;
      input.style.accentColor = color;
      label.style.setProperty('--team',color);
      label.dataset.line = dash === 'none' ? 'solid' : 'dashed';
      label.appendChild(input);
      label.appendChild(document.createTextNode(name));
      fields.appendChild(label);
      return input;
    });
    function update() {
      const selected = series.filter((_,i)=>inputs[i].checked);
      inputs.forEach(input=>{
        input.disabled = input.checked ? selected.length===1 : selected.length===3;
      });
      graph.replaceChildren(plot(selected));
      render([t('Round','Γύρος'), ...selected.map(({name})=>name)],data.races.map((race,i)=>[i+1+'. '+race,...selected.map(({points})=>points[i])]));
    }
    fields.addEventListener('change',update);
    update();
    details.appendChild(fields);
    details.appendChild(graph);
  } else {
    const driver = t('Driver','Οδηγός');
    const headings = bars ? [driver,t('Total','Σύνολο')] : key==='race_outcomes'
      ? [driver,'Top 10',t('Other finish','Άλλος τερματισμός'),'DNF','DNS','DSQ']
      : [t('Team','Ομάδα'),t('Points','Βαθμοί'),'Top 10','DNF','DNS'];
    if(bars) entries.sort((a,b)=>Number(b[1])-Number(a[1]));
    render(headings, entries.map(([name,v])=>[name,...(Array.isArray(v)?v:[v])]));
  }
  details.appendChild(scroll);
  return details;
}

for(const chart of document.querySelectorAll<HTMLImageElement>('article figure img[src$=".svg"]')) {
  const key = chart.src.split('/').pop()!.replace(/(_en|_el)?\.svg$/,'');
  const figure = chart.closest('figure')!;
  const expand = t('Expand chart','Μεγέθυνση');
  const open = node('button');
  open.className='chart-open';
  open.setAttribute('aria-label', expand + ' · ' + chart.alt);
  chart.replaceWith(open);
  open.appendChild(chart);
  const actions = node('div');
  actions.className='chart-actions not-prose';
  const button = expandTemplate.content.querySelector('button')!.cloneNode(true) as HTMLButtonElement;
  const download = viewer.querySelector('a[download]')!.cloneNode(true) as HTMLAnchorElement;
  download.href = chart.src;
  actions.appendChild(button);
  actions.appendChild(download);
  function show() {
    image.src=chart.src;
    image.alt=chart.alt;
    image.style.width='100%';
    viewer.querySelector('a')!.href=chart.src;
    viewer.showModal();
    zoom=1;
    if (image.complete) scale(1);
  }
  button.onclick = open.onclick = show;
  figure.classList.add('season-figure');
  if (data.tables[key]) figure.appendChild(makeData(key,data.tables[key],chart.alt));
  figure.appendChild(actions);
}
export {};
