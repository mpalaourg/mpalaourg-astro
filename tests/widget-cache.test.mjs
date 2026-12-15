import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test, beforeEach, afterEach } from 'node:test';
import vm from 'node:vm';
import { build } from 'esbuild';

async function load(path) {
  const bundle = await build({entryPoints:[path],bundle:true,platform:'node',format:'esm',write:false});
  return import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
}
const { Cache, maybeCleanupExpired } = await load('src/utils/cache.ts');
const routes = {};
for (const name of ['music','joke','nasa','citations','facts/general','facts/onthisday','facts/sports','f1/standings','f1/session','f1/schedule']) {
  routes[name] = (await load('src/pages/api/'+name+'.ts')).GET;
}

let sql, db;
const fetchOriginal = globalThis.fetch;
beforeEach(t => {
  t.mock.method(console,'error',()=>{});
  sql = new DatabaseSync(':memory:');
  for(const name of ['0001_f1_cache','0002_cache_table','0003_translation_limits']) {
    sql.exec(readFileSync('migrations/'+name+'.sql','utf8'));
  }
  db = {
    prepare(query) {
      const stmt = sql.prepare(query);
      return {bind:(...args)=>({
        first:async()=>stmt.get(...args)??null,
        all:async()=>({results:stmt.all(...args)}),
        run:async()=>({meta:stmt.run(...args)}),
      })};
    },
    batch:async statements=>Promise.all(statements.map(s=>s.run())),
  };
  globalThis.fetch = async()=>new Response('Offline',{status:503});
});
afterEach(()=>{globalThis.fetch=fetchOriginal;sql.close();});
function request(route, params='') {
  const url = new URL('https://example.test/api/'+route+'?'+params);
  return routes[route]({url,request:new Request(url),locals:{runtime:{env:{DB:db,SPOTIFY_CLIENT_ID:'test',SPOTIFY_CLIENT_SECRET:'secret',SPOTIFY_REFRESH_TOKEN:'private'}}}});
}
function seed(key,data,expiresIn) {
  sql.prepare('INSERT INTO cache(key,data,expires_at) VALUES(?,?,?)').run(key,JSON.stringify(data),Date.now()+expiresIn);
}
const nasaKey='nasa:apod:latest:v2';
const card={title:'Planet',date:'2026-01-01',pageUrl:'https://example.org/'};
const day=86400000;

test('daily cleanup preserves recent public fallback data and removes expired translations',async()=>{
  seed(nasaKey,card,-1000);
  seed('citations:test',{citationCount:22},-1000);
  seed('translation:en:el:old',{text:'old'},-1000);
  await maybeCleanupExpired(db);
  assert.deepEqual(sql.prepare("SELECT key FROM cache WHERE key != 'maintenance:cleanup' ORDER BY key").all().map(row=>row.key),['citations:test',nasaKey]);
});
test('outages cannot revive arbitrarily old citation counts',async()=>{
  seed('citations:test',{citationCount:22},-30*day);
  assert.equal((await (await request('citations','doi=test')).json()).citationCount,null);
});
test('NASA failures cannot be cached as successful images',async()=>{
  const response=await request('nasa');
  assert.equal(response.status,502);
  assert.match(response.headers.get('cache-control')||'',/no-store/);
});
test('a stale astronomy image is temporary and cannot mask provider recovery',async()=>{
  seed(nasaKey,card,-1000);
  const response=await request('nasa');
  assert.equal((await response.json()).title,card.title);
  assert.match(response.headers.get('cache-control')||'',/no-store/);
});
test('joke preview and punchline are plain text from the same card',async()=>{
  globalThis.fetch=async()=>new Response(`<svg onload="bad()"><script>bad()</script><foreignObject>
    <p class="question"><b>Q.</b> Why use <code>break</code>?</p>
    <p class="answer"><b>A.</b> To leave the loop.</p></foreignObject></svg>`);
  const result=await request('joke');
  assert.deepEqual(await result.json(),{question:'Why use break?',answer:'To leave the loop.'});
});
test('a fresh music cache hit does not start a second browser TTL',async()=>{
  seed('spotify:music:v2',{tracks:[{track:'Sample'}]},5000);
  const response=await request('music');
  assert.match(response.headers.get('cache-control')||'',/no-store|max-age=0\b/);
});
const song = {type:'track',id:'abc',name:'Sample',artists:[{name:'Artist'}],duration_ms:120000,album:{images:[]}};
function mockSpotify(playback, history, top = {items:[]}) {
  globalThis.fetch = async url => {
    if (url.endsWith('/api/token')) return Response.json({access_token:'bearer-private',expires_in:3600});
    if (url.includes('/top/artists')) return top instanceof Response ? top : Response.json(top);
    if (url.includes('/recently-played')) return Response.json(history);
    if (url.endsWith('/currently-playing')) return playback ? Response.json(playback) : new Response(null,{status:204});
    throw new Error('Unexpected request');
  };
}
test('Spotify errors in a successful HTTP response cannot poison the music cache',async()=>{
  mockSpotify(null,{error:{status:500}});
  assert.equal((await request('music')).status,503);
  assert.equal(await new Cache(db).get('spotify:music:v2'),null);
});
test('Spotify exposes only public music fields and reuses a fresh snapshot',async()=>{
  mockSpotify({item:song,is_playing:true,progress_ms:17000,device:{name:'private'}},
    {items:[{track:song,played_at:'2026-01-01T10:00:00Z'},{track:{...song,is_local:true},played_at:'yesterday'}]},
    {items:[{name:'Artist',id:'artist-id'}]});
  const data=await (await request('music')).json();
  assert.deepEqual(data.tracks.map(t=>t.isPlaying),[true]);
  assert.equal(data.progressMs,17000);
  assert.equal(data.tracks[0].url,'https://open.spotify.com/track/abc');
  assert.equal(data.topArtist.name,'Artist');
  assert.doesNotMatch(JSON.stringify(data),/private|secret/);
  globalThis.fetch=async()=>{throw new Error('Offline')};
  assert.deepEqual(await (await request('music')).json(),data);
});
test('Spotify keeps three distinct recent songs in playback order, excluding the featured song',async()=>{
  const items = ['Sample','First','First','Second','Sample','Third','Fourth'].map((name,index)=>({
    track:{...song,id:String(index),name},played_at:new Date(100000-index*1000).toISOString(),
  }));
  mockSpotify({item:song,is_playing:true,progress_ms:3000},{items});
  const data=await (await request('music')).json();
  assert.deepEqual(data.tracks.map(t=>t.track),['Sample','First','Second','Third']);
  assert.equal(data.tracks[1].playedAt,items[1].played_at);
});
test('idle playback and an unavailable top artist still show the last track',async()=>{
  mockSpotify(null,{items:[{track:song,played_at:'2026-01-01T10:00:00Z'}]},new Response(null,{status:429}));
  const data=await (await request('music')).json();
  assert.equal(data.tracks[0].isPlaying,false);
  assert.equal(data.progressMs,null);
  assert.equal(data.topArtist,null);
});
test('Spotify rankings allow only fixed read-only queries and cache each period separately',async()=>{
  const paths=[];
  globalThis.fetch=async (url,options)=>{
    if(url.endsWith('/api/token'))return Response.json({access_token:'test',expires_in:3600});
    assert.equal(options.method??'GET','GET');
    paths.push(url);
    return Response.json({items:[{...song,private:'hidden'}]});
  };
  for(const params of ['top=player/play','top=tracks&period=other','top=artists%26limit=50']){
    assert.equal((await request('music',params)).status,400);
  }
  for(const period of ['short_term','medium_term','long_term']){
    const params='top=tracks&period='+period;
    const data=await (await request('music',params)).json();
    assert.equal(data.items[0].name,'Sample');
    assert.equal(data.items[0].private,undefined);
    assert.deepEqual(await (await request('music',params+'&extra=1')).json(),data);
  }
  assert.deepEqual(paths,['short_term','medium_term','long_term'].map(p=>
    'https://api.spotify.com/v1/me/top/tracks?time_range='+p+'&limit=5'));
});
test('Spotify rate limits pause uncached requests across all tabs',async()=>{
  let calls=0;
  globalThis.fetch=async url=>{
    if(url.endsWith('/api/token'))return Response.json({access_token:'test',expires_in:3600});
    calls++;
    return new Response(null,{status:429,headers:{'Retry-After':'120'}});
  };
  for(const params of ['top=artists','top=tracks','']){
    assert.equal((await request('music',params)).status,503);
  }
  assert.equal(calls,1);
});
test('concurrent visitors share the same Spotify ranking refresh',async()=>{
  let calls=0;
  globalThis.fetch=async url=>{
    if(url.endsWith('/api/token'))return Response.json({access_token:'test',expires_in:3600});
    calls++;
    return Response.json({items:[{id:'one',name:'Artist'}]});
  };
  const responses=await Promise.all([request('music','top=artists'),request('music','top=artists')]);
  assert.deepEqual(responses.map(r=>r.status),[200,200]);
  assert.equal(calls,1);
});
test('fact cache hits and provider failures cannot be replayed by a browser',async()=>{
  seed('facts:general',{fact:'Cached'},5000);
  for(const route of ['facts/general','facts/sports','facts/onthisday']){
    assert.match((await request(route)).headers.get('cache-control')||'',/no-store/,route);
  }
});
test('a malformed fact does not replace the last usable answer',async()=>{
  seed('facts:general',{fact:'Good'},5000);
  globalThis.fetch=async()=>Response.json({text:''});
  await request('facts/general','nocache=true');
  assert.equal((await new Cache(db).get('facts:general')).fact,'Good');
});
test('a corrupted D1 standings row recovers from upstream',async()=>{
  sql.exec("INSERT INTO standings(season,type,after_round,standings_json) VALUES(2026,'constructors',23,'broken')");
  globalThis.fetch=async()=>Response.json({MRData:{StandingsTable:{StandingsLists:[{round:'23',ConstructorStandings:[{Constructor:{constructorId:'example'},points:'20'}]}]}}});
  const response=await request('f1/standings','season=2026&type=constructors');
  assert.equal((await response.json()).source,'upstream');
});
test('session requests work on a cold cache before a schedule request',async()=>{
  globalThis.fetch=async()=>Response.json({MRData:{RaceTable:{Races:[{Results:[{position:'1',Driver:{driverId:'test'}}]}]}}});
  const response=await request('f1/session','season=2026&round=1&type=race');
  assert.equal((await response.json()).status,'complete');
});
test('a partial calendar refresh cannot overwrite the complete cached season',async()=>{
  const races=JSON.parse(readFileSync('public/data/f1/2027-schedule.json','utf8')).races;
  const {upsertSchedule}=await load('src/utils/f1/db.ts');
  await upsertSchedule(db,races);
  sql.exec("UPDATE races SET fetched_at='2025-01-01 00:00:00',race_name='Updated opener' WHERE round=1");
  globalThis.fetch=async()=>Response.json({MRData:{RaceTable:{Races:races.slice(0,1)}}});
  const result=await (await request('f1/schedule','season=2027')).json();
  assert.equal(result.races[0].raceName,'Updated opener');
  assert.equal(sql.prepare('SELECT race_name FROM races WHERE round=1').get().race_name,'Updated opener');
});

function inlineWidget(name,fn,fetch,lang='en') {
  const script=readFileSync('src/components/'+name+'.astro','utf8').match(/<script is:inline>([\s\S]*?)<\/script>/)[1];
  const context={document:{querySelectorAll:()=>[]},URLSearchParams,URL,console,fetch,AbortSignal,AbortController};
  vm.runInNewContext(script,context);
  const content={};
  const widget={dataset:{lang},querySelector:selector=>['.quote-text','.fact-content','.music-status-current'].includes(selector)?content:null};
  return {run:(...args)=>context[fn](widget,...args),content};
}
test('a late quote response cannot undo a second refresh',async()=>{
  const pending=[];
  const {run,content}=inlineWidget('F1QuoteWidget','fetchQuote',()=>new Promise(resolve=>pending.push(resolve)));
  const old=run(),current=run();
  pending[1](Response.json({quote:'Newest'}));await current;
  pending[0](Response.json({quote:'Older'}));await old;
  assert.equal(content.textContent,'"Newest"');
});
test('a slow Greek translation cannot overwrite a new category',async()=>{
  let finish;
  const {run,content}=inlineWidget('FactWidget','fetchFact',async url=>{
    if(url.includes('translate'))return new Promise(resolve=>{finish=resolve;});
    return Response.json(url.includes('general')?{fact:'First',needsTranslation:true}:{fact:'Νέο'});
  },'el');
  const old=run('general');
  await new Promise(resolve=>setImmediate(resolve));
  await run('otd');
  finish(Response.json({success:true,text:'Παλιό'}));await old;
  assert.equal(content.textContent,'Νέο');
});

test('music clears live status on failure and recovers on the next poll',async()=>{
  const replies=[
    Response.json({tracks:[{track:'Sample',artist:'Test',isPlaying:true}]}),
    new Response('Offline',{status:503}),
    Response.json({tracks:[{track:'Sample',artist:'Test',isPlaying:false}]}),
    Response.json({tracks:[]}),
  ];
  const {run,content}=inlineWidget('MusicWidget','fetchMusic',async()=>replies.shift());
  for(const label of ['Now Playing','Update failed','Last Played','No tracks']){
    await run();
    assert.equal(content.textContent,label);
  }
});

test('NASA recovers on the first successful fetch and reuses the new D1 record',async()=>{
  seed(nasaKey,card,-1000);
  assert.equal((await (await request('nasa')).json()).stale,true);
  let calls=0;
  globalThis.fetch=async()=>{
    calls++;
    return Response.json([{title:'New picture',date:'2026-01-02',permalink:'https://example.org/new'}]);
  };
  for(let i=0;i<2;i++)assert.equal((await (await request('nasa')).json()).title,'New picture');
  assert.equal(calls,1);
});

test('one shared event list serves English and Greek without mixing translation flags',async()=>{
  let calls=0;
  globalThis.fetch=async()=>{
    calls++;
    return Response.json({events:[{text:'Event',pages:[{title:'Metadata'}]}]});
  };
  for(const lang of ['el','en']){
    const response=await request('facts/onthisday','lang='+lang);
    const data=await response.json();
    assert.equal(data.fact,'Event');
    assert.equal(data.needsTranslation,lang==='el');
  }
  assert.equal(calls,1);
  assert.doesNotMatch(sql.prepare("SELECT data FROM cache WHERE key LIKE 'facts:otd:%'").get().data,/Metadata/);
});

test('D1 outages do not block published race sessions',async()=>{
  db.prepare=()=>{throw new Error('D1 unavailable');};
  globalThis.fetch=async()=>Response.json({MRData:{RaceTable:{Races:[{Results:[{position:'1',FastestLap:{rank:'1'}}]}]}}});
  const response=await request('f1/session','season=2026&round=1&type=race');
  assert.equal((await response.json()).status,'complete');
});

test('About page finds the next season after the final race starts',async()=>{
  const source=readFileSync('src/components/F1RacePreview.astro','utf8');
  const {transform}=await import('esbuild');
  const {code}=await transform(source.match(/<script>([\s\S]*?)<\/script>/)[1],{loader:'ts'});
  const name={}, detail={};
  const preview={dataset:{lang:'en'},querySelector:s=>s==='.race-name'?name:s==='.race-detail'?detail:{}};
  const now='2026-12-06T19:00:00Z';
  vm.runInNewContext(code,{
    document:{querySelectorAll:()=>[preview]},window:{},AbortSignal,
    Date:class extends Date { constructor(...args){super(...(args.length?args:[now]));} static now(){return Date.parse(now);} },
    fetch:async url=>Response.json({races:[url.endsWith('2026')
      ?{raceName:'Finale',date:'2026-12-06',time:'13:00:00Z'}
      :{raceName:'Opener',date:'2027-03-14',time:'15:00:00Z'}]}),
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(name.textContent,'Opener');
  assert.match(detail.textContent,/2027/);
});

test('race-day classifications are checked after penalties and retained through outages',async()=>{
  sql.exec(`INSERT INTO session_results(season,round,session_type,source,status,results_json,completed_at)
    VALUES(2026,1,'race','jolpica','complete','[{"position":"1","name":"First"}]','2026-03-08 10:00:00')`);
  const winner=async()=> (await (await request('f1/session','season=2026&round=1&type=race')).json()).results[0].name;
  assert.equal(await winner(),'First');
  let calls=0;
  globalThis.fetch=async()=>{
    calls++;
    const Results=[{position:'1',name:'Revised',FastestLap:{rank:'1'}}];
    return Response.json({MRData:{RaceTable:{Races:[{Results}]}}});
  };
  assert.equal(await winner(),'Revised');
  assert.equal(await winner(),'Revised');
  assert.equal(calls,1);
});
