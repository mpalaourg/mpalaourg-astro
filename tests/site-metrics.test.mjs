import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';
const compiled = await build({entryPoints:['src/pages/api/metrics.ts'],bundle:true,format:'esm',write:false});
const {POST} = await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'));

test('counts require opt-in and known labels, and the report covers 28 UTC days', async () => {
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync('migrations/0007_site_metrics.sql','utf8'));
  const DB={prepare:sql=>({bind:(...args)=>({run:()=>db.prepare(sql).run(...args)})})};
  const url=new URL('https://portfolio.test/api/metrics');
  async function send({consent='yes',origin=url.origin,event='evaluation_open',detail='home',lang='el',body}={}){
    const request=new Request(url,{method:'POST',headers:{origin,'x-event':event,'x-detail':detail,'x-lang':lang},body});
    return (await POST({request,url,locals:{runtime:{env:{DB}}},cookies:{get:key=>key==='site_metrics_v1'?{value:consent}:undefined}})).status;
  }
  assert.equal(await send({consent:'no'}),403);
  assert.equal(await send({origin:'https://example.com'}),403);
  for(const payload of [{event:'constructor'},{detail:'query'},{lang:'unknown'},{body:'private text'}])
    assert.equal(await send(payload),400);
  assert.equal(await send(),204);
  assert.equal(await send(),204);
  db.exec("INSERT INTO site_metrics_daily VALUES(date('now','-28 days'),'evaluation_open','home','el',9),(date('now','-27 days'),'evaluation_open','home','el',1)");
  assert.deepEqual(db.prepare('SELECT * FROM site_metrics_28d').all().map(row=>({...row})),[{event:'evaluation_open',detail:'home',lang:'el',actions:3}]);
  db.close();
});
