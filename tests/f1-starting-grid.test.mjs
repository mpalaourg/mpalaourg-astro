import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

const bundle = await build({entryPoints:['src/utils/f1/starting-grid.ts'],bundle:true,platform:'node',format:'esm',write:false});
const {startingGridFor} = await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const cars = [55,18,87];
const weekend = {season:2027,round:1,type:'qualifying',country:'Spain',sessionDate:'2027-09-11',raceOver:false,qualifyingCars:cars};
const sessions = [
  {session_key:10,date_start:'2027-06-05'},
  {session_key:11,date_start:'2027-09-11',is_cancelled:true},
  {session_key:12,date_start:'2027-09-11'},
];

test('verified race and sprint grids bypass providers, unrelated sessions skip grid lookup', async t => {
  const fetch = t.mock.method(globalThis,'fetch',async()=>{throw Error('offline')});
  const spain = await startingGridFor({...weekend,season:2026,round:14});
  assert.deepEqual(spain.pit,[87]);
  assert.equal(spain.grid[20],18);
  const sprint = await startingGridFor({...weekend,season:2026,round:4,type:'sprint_qualifying'});
  assert.deepEqual(sprint.pit,[41]);
  assert.equal(await startingGridFor({...weekend,type:'race'}),undefined);
  assert.equal(fetch.mock.callCount(),0);
});

test('OpenF1 uses the correct qualifying session, sorts by position and caches the result briefly',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async input=>{
    const url=new URL(input);
    if(url.pathname.endsWith('/sessions'))return Response.json(sessions);
    return Response.json(cars.map((driver_number,i)=>({driver_number,session_key:12,position:i+1})).reverse());
  });
  const result=await startingGridFor(weekend);
  assert.deepEqual(result.grid,cars);
  assert.equal(result.source,'OpenF1');
  assert.match(result.url,/starting_grid\?session_key=12$/);
  assert.equal(await startingGridFor(weekend),result);
  assert.equal(fetch.mock.callCount(),2);
});

for (const sprint of [true,false]) {
  test('invalid OpenF1 rows fall back to the matching Jolpica '+(sprint?'sprint':'race')+' only after the event',async t=>{
    const event={...weekend,round:4,type:sprint?'sprint_qualifying':'qualifying'};
    const calls=[];
    t.mock.method(globalThis,'fetch',async input=>{
      const url=new URL(input);
      calls.push(url);
      if(url.pathname.endsWith('/sessions'))return Response.json(sessions);
      if(url.pathname.endsWith('/starting_grid'))return Response.json(cars.map(driver_number=>({driver_number,position:1,session_key:12})));
      const rows=cars.map((number,i)=>({number:String(number),grid:String(i+1)})).reverse();
      return Response.json({MRData:{RaceTable:{Races:[{season:'2027',round:'4',[sprint?'SprintResults':'Results']:rows}]}}});
    });
    assert.equal(await startingGridFor(event),undefined);
    assert.equal(calls.length,2);
    assert.equal(calls[0].searchParams.get('session_name'),sprint?'Sprint Qualifying':'Qualifying');
    const result=await startingGridFor({...event,raceOver:true});
    assert.equal(result.source,'Jolpica');
    assert.deepEqual(result.grid,cars);
    assert.deepEqual(result.pit,[]);
    assert.equal(calls.at(-1).pathname,'/ergast/f1/2027/4/'+(sprint?'sprint':'results')+'.json');
  });
}

test('outages and mismatched grids leave qualifying usable without manufactured positions',async t=>{
  t.mock.method(globalThis,'fetch',async input=>{
    if(String(input).includes('starting_grid'))return Response.json(cars.map((driver_number,i)=>({driver_number,session_key:10,position:i+1})));
    if(String(input).includes('/sessions'))return Response.json(sessions);
    throw Error('offline');
  });
  assert.equal(await startingGridFor({...weekend,round:7,raceOver:true}),undefined);
});

test('a consecutive but truncated OpenF1 grid falls back to the full race roster', async t => {
  const full = [...cars, 23];
  t.mock.method(globalThis, 'fetch', async input => {
    const path = new URL(input).pathname;
    if (path.endsWith('/sessions')) return Response.json(sessions);
    if (path.endsWith('/starting_grid')) return Response.json(cars.map((driver_number,i) =>
      ({driver_number, session_key:12, position:i+1})));
    const Results = full.map((number,i) => ({number:String(number),grid:String(i+1)}));
    return Response.json({MRData:{RaceTable:{Races:[{season:'2027',round:'8',Results}]}}});
  });
  const result = await startingGridFor({...weekend, round:8, qualifyingCars:full, raceOver:true});
  assert.equal(result.source, 'Jolpica');
  assert.deepEqual(result.grid, full);
});

test('a grid published after qualifying is picked up when the short cache expires', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  let available = false;
  t.mock.method(globalThis, 'fetch', async input => {
    if (new URL(input).pathname.endsWith('/sessions')) return Response.json(sessions);
    return Response.json(available ? cars.map((driver_number,i) =>
      ({driver_number, session_key:12, position:i+1})) : []);
  });
  const event = {...weekend, round:9};
  assert.equal(await startingGridFor(event), undefined);
  available = true;
  now += 61_000;
  assert.deepEqual((await startingGridFor(event)).grid, cars);
});
