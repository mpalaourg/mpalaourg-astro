import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import vm from 'node:vm';
import {transform} from 'esbuild';

const source = await readFile('src/components/F1RaceWidget.astro','utf8');
const client = source.match(/<script>([\s\S]*?)<\/script>/)[1].replace('import.meta.env.BASE_URL', '"/"');
const {code} = await transform(client,{loader:'ts',format:'cjs'});
const calendars = Object.fromEntries(await Promise.all([2026,2027].map(async year => [year,JSON.parse(await readFile(`public/data/f1/${year}-schedule.json`,'utf8')).races])));
const settle = () => new Promise(resolve => setImmediate(resolve));

class Element {
  children=[]; listeners={}; dataset={}; value=''; disabled=false; textContent='';
  classes=new Set();
  classList={
    add:name=>this.classes.add(name),
    remove:name=>this.classes.delete(name),
    toggle:(name,on)=>on?this.classes.add(name):this.classes.delete(name),
  };
  set innerHTML(value){this.html=value;this.children=[];}
  get innerHTML(){return this.html||'';}
  appendChild(child){this.children.push(child);}
  replaceChildren(){this.children=[];}
  attrs={};
  setAttribute(k,v){this.attrs[k]=v;}
  getAttribute(k){return this.attrs[k];}
  focus(){}
  addEventListener(type,fn){this.listeners[type]=fn;}
  querySelector(){return null;}
  async change(value){this.value=String(value);this.listeners.change();await settle();}
  async click(){this.listeners.click();await settle();}
}
function startWidget(standings={}) {
  const elements=new Map();
  const get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
  get('f1-widget').dataset={season:'2027',standingsSeason:'2026',labels:JSON.stringify({nextRace:'Next Race',pastRace:'Past Race',upcoming:'Upcoming',round:'Round'})};
  get('f1-schedules').textContent=JSON.stringify(Object.values(calendars));
  get('f1-team-logos').textContent='{}';
  const requests=[];
  vm.runInNewContext(code,{
    document:{addEventListener(){},getElementById:get,createElement:()=>new Element(),documentElement:{lang:'en'},body:{style:{}}},
    window:{setTimeout:()=>1,clearTimeout(){}},
    setInterval:()=>1,clearInterval(){},AbortController,URLSearchParams,console,
    Date:class extends Date { constructor(...args){super(...(args.length?args:['2026-12-12T12:00:00Z']));} static now(){return Date.parse('2026-12-12T12:00:00Z');} },
    fetch:async path=>{
      requests.push(path);
      const url=new URL(path,'https://example.test');
      if(url.pathname.includes('standings'))return Response.json({standings:standings[url.searchParams.get('type')]??[]});
      if(url.pathname.includes('/session'))return Response.json({status:'pending',results:[]});
      const year=Number(url.searchParams.get('season')||url.pathname.match(/(202[67])-schedule/)[1]);
      // A partial service response must not truncate the published calendar.
      return Response.json({races:url.pathname.startsWith('/api/')?calendars[year].slice(0,1):calendars[year]});
    },
  });
  return {get,requests};
}

test('all 2027 rounds are selectable and previous/next keep the calendar in sync',async()=>{
  const {get}=startWidget();await settle();
  assert.equal(get('f1-rounds').children.length,24);
  assert.equal(get('f1-race-name').textContent,'Bahrain Grand Prix');
  await get('f1-calendar-toggle').click();
  assert.equal(get('f1-calendar-toggle').getAttribute('aria-expanded'),'true');
  await get('f1-rounds').children[23].click();
  assert.equal(get('f1-calendar-toggle').getAttribute('aria-expanded'),'false');
  assert.equal(get('f1-race-name').textContent,'Abu Dhabi Grand Prix');
  assert.equal(get('f1-next').disabled,true);
  await get('f1-prev').click();
  assert.equal(get('f1-rounds').children[22].getAttribute('aria-current'),'true');
  assert.equal(get('f1-race-name').textContent,'Qatar Grand Prix');
});

test('switching years loads 2026 results, retains 2026 standings, and remembers each calendar position',async()=>{
  const {get,requests}=startWidget();await settle();
  await get('f1-rounds').children[8].click();
  await get('f1-year-2026').click();
  assert.equal(get('f1-rounds').children.length,23);
  assert.equal(get('f1-badge').textContent,'Past Race');
  assert.ok(requests.some(path=>path.includes('/session?season=2026&round=23')));
  await get('f1-rounds').children[3].click();
  await get('f1-year-2027').click();
  assert.equal(get('f1-rounds').children[8].getAttribute('aria-current'),'true');
  assert.equal(get('f1-race-name').textContent,'Portuguese Grand Prix');
  await get('f1-year-2026').click();
  assert.equal(get('f1-rounds').children[3].getAttribute('aria-current'),'true');
  const standings=requests.filter(path=>path.includes('/standings?'));
  assert.equal(standings.length,2);
  assert.ok(standings.every(path=>path.includes('season=2026')));
});

test('both calendars are usable before the API responds and include every race', async()=>{
  const {get}=startWidget();
  assert.equal(get('f1-rounds').children.length,24);
  for(const year of [2027,2026]){
    await get('f1-year-'+year).click();
    assert.equal(get('f1-year-'+year).getAttribute('aria-pressed'),'true');
    for(const [i,race] of calendars[year].entries()){
      await get('f1-calendar-toggle').click();
      await get('f1-rounds').children[i].click();
      assert.equal(get('f1-race-name').textContent,race.raceName);
      assert.equal(get('f1-session-tabs').children.length,5);
      assert.equal(get('f1-circuit-img').src,`/formula/track-outlines/${race.Circuit.circuitId}.svg`);
    }
  }
});

test('2027 shows both 2026 podiums while 2026 retains the full tables',async()=>{
  const constructors=['Mercedes','Ferrari','Red Bull','McLaren'].map((name,i)=>({
    Constructor:{name,constructorId:name.toLowerCase().replace(' ','_')},
    position:String(i+1),points:String(400-i),
  }));
  const drivers=['Antonelli','Verstappen','Russell','Norris'].map((familyName,i)=>({
    Driver:{givenName:'Test',familyName},Constructors:[constructors[[0,2,0,3][i]].Constructor],
    position:String(i+1),points:String(200-i),
  }));
  const {get,requests}=startWidget({drivers,constructors});
  await settle();
  const hidden=id=>get(id).classes.has('hidden');
  for(const type of ['drivers','constructors']){
    const podium=get('f1-podium-'+type).innerHTML;
    assert.equal(podium.match(/<li /g).length,3);
    assert.match(podium,/championship-winner/);
    assert.doesNotMatch(podium,/Norris|McLaren/);
  }
  assert.ok(!hidden('f1-podiums') && hidden('f1-full-standings'));
  await get('f1-year-2026').click();
  assert.ok(hidden('f1-podiums') && !hidden('f1-full-standings'));
  assert.match(get('standings-drivers').innerHTML,/Norris/);
  await get('tab-constructors').click();
  assert.match(get('standings-constructors').innerHTML,/McLaren/);
  await get('f1-year-2027').click();
  assert.ok(!hidden('f1-podiums') && hidden('f1-full-standings'));
  assert.equal(requests.filter(path=>path.includes('/standings?')).length,2);
});

test('each calendar circuit has a local outline, start stripe and direction arrow',async()=>{
  const keys=new Set(Object.values(calendars).flat().map(r=>r.Circuit.circuitId));
  for(const key of keys){
    const svg=await readFile(`public/formula/track-outlines/${key}.svg`,'utf8');
    assert.match(svg,/<path d="M[^"]+Z"/);
    assert.match(svg,/<rect /);
    assert.match(svg,/<path transform="translate\([^)]+\) rotate\([^)]+\)"/);
    assert.doesNotMatch(svg,/NaN|Infinity|<text/);
  }
});
