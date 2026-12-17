import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {htmlPage} from '../scripts/lib/chat-index.mjs';
import snapshot from '../src/data/chat-benchmark.json' with {type:'json'};

test('benchmark snapshot matches the bilingual cases and scorer',()=>{
  const questions=readFileSync('scripts/data/chat-questions.tsv','utf8');
  const hash=s=>createHash('sha256').update(s).digest('hex');
  assert.equal(hash(questions),snapshot.meta.questions);
  assert.equal(hash(readFileSync('scripts/benchmark-chat.mjs')),snapshot.meta.script);
  const rows=questions.trim().split('\n').slice(1).map(s=>s.split('\t'));
  assert.equal(rows.length,50);
  assert.equal(snapshot.meta.version,3);
  assert.equal(snapshot.scores.length,500);
  assert.equal(snapshot.summary.length,10);
  for(const s of snapshot.summary){
    const results=snapshot.scores.filter(r=>r.id.startsWith(s.lang)&&r.method===s.method);
    assert.deepEqual(results.map(r=>r.id),rows.map((_,i)=>s.lang+(i+1)));
    const expected=r=>rows[Number(r.id.slice(2))-1][0];
    const count=f=>results.filter(f).length;
    assert.equal(count(r=>r.top5.includes(s.lang==='en'?'/'+expected(r)+'/':'/el/'+expected(r).toLowerCase()+'/')),s.recall);
    assert(results.every(r=>r.top5.length<=5&&!('first' in r||'correct' in r||'supported' in r)));
    assert(!('first' in s.timing));
    for(const [median,p95] of Object.values(s.timing))assert(p95>=median&&median>=0);
    if(s.method==='D1'){
      assert(results.every(r=>r.route==='d1-fts5'&&r.chunks.length===r.top5.length&&!('citation' in r)));
      assert.equal(count(r=>expected(r)==='-'&&r.top5.length),s.unsupportedWithHits);
      continue;
    }
    assert.equal(count(r=>r.referenceMatch),s.referenceMatches);
    assert.equal(count(r=>r.verbatimMatch===false),s.verbatimMismatches);
    assert.equal(count(r=>!r.citation&&expected(r)==='-'),s.abstained);
    assert.equal(count(r=>r.citation&&expected(r)==='-'),s.falseAnswers);
    assert.equal(count(r=>!r.citation&&expected(r)!=='-'),s.falseAbstentions);
    for(const r of results){
      assert.equal(r.route,r.citation?'extract':'abstain');
      assert.equal(r.verbatimMatch,r.citation?true:null);
      assert.equal(r.referenceMatch===null,expected(r)==='-');
    }
  }
  for(const lang of ['en','el']){
    const traces=snapshot.examples.filter(r=>r.lang===lang);
    assert.deepEqual(traces.map(r=>r.route),['d1-fts5','extract','abstain','extract']);
    assert.equal(traces[1].hits[0].prior,3);
    for(const r of traces){
      assert(!/https?:|@|[<>]/.test(r.passage));
      assert.deepEqual(Object.keys(r.trace.timing),r.method==='D1'?['fts']:['bm25','lsa','fusion','rerank','extract']);
      assert(Object.values(r.trace.timing).every(t=>t>=0));
      for(const [phase,hits] of Object.entries(r.trace.rankings??{})){
        const method={bm25:'BM25',lsa:'LSA',fusion:'RRF'}[phase];
        assert.deepEqual(hits.map(h=>h.url),snapshot.scores.find(s=>s.id===r.id&&s.method===method).top5);
      }
      assert.equal(r.question,rows[Number(r.id.slice(2))-1][lang==='en'?1:2]);
      assert.deepEqual(r.hits.map(h=>h.url),snapshot.scores.find(s=>s.id===r.id&&s.method===r.method).top5);
    }
  }
});

test('paired key matches expose gains and regressions on the same questions',()=>{
  const keys=method=>new Set(snapshot.scores.filter(s=>s.method===method&&s.referenceMatch).map(s=>s.id));
  const baseline=keys('BM25'), reranked=keys('RRF+');
  assert.deepEqual([...reranked].filter(id=>!baseline.has(id)),['en12','en19','en22','en30','el21','el30','el34']);
  assert.deepEqual([...baseline].filter(id=>!reranked.has(id)),['en21','en28','el6']);
});

test('article claims stay aligned with the snapshot',()=>{
  for(const lang of ['en','el']){
    const summary=method=>snapshot.summary.find(s=>s.lang===lang&&s.method===method);
    const d1=summary('D1'), base=summary('BM25'), reranked=summary('RRF+');
    assert.equal(d1.recall,39);
    assert.equal(d1.unsupportedWithHits,10);
    assert.equal(base.recall,reranked.recall);
    assert.equal(base.abstained,reranked.abstained);
    assert.equal(reranked.referenceMatches-base.referenceMatches,2);
    const article=readFileSync('src/content/articles'+(lang==='el'?'-el':'')+'/evaluation.mdx','utf8');
    assert(article.includes(lang==='en'?'39 of 40':'39 από τις 40'));
  }
  const scores=(method,id)=>snapshot.scores.find(s=>s.method===method&&s.id===id);
  assert.deepEqual(scores('D1','en23').top5.slice(0,2),Array(2).fill('/media/files/icmr2022_preprint.pdf'));
  assert.deepEqual(scores('D1','el40').top5.slice(0,2),Array(2).fill('/el/formula/2021-season/'));
  assert.equal(scores('RRF+','en47').citation,'/projects/from-workflows-to-agents/');
  for(const lang of ['en','el'])assert.equal(scores('RRF+',lang+'16').answerHash,scores('RRF+',lang+'44').answerHash);
});

test('the assistant indexes evaluation findings without trace inputs or raw chart controls',()=>{
  const page=htmlPage(`<title>Report</title><main><article>Keep this
    <section data-chat-benchmark><figure data-chat-summary="RRF+ English 27/40">Chart controls</figure></section>
    <div data-chat-exclude>Test question</div></article></main>`);
  assert(page.body.includes('RRF+ English 27/40'));
  assert(!page.body.includes('Chart controls'));
  assert(!page.body.includes('Test question'));
  assert(page.body.includes('Keep this'));
});
