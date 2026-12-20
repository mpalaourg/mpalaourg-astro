import {build} from 'esbuild';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {cpus} from 'node:os';
import assert from 'node:assert/strict';

const reviewIndex=process.argv.indexOf('--review');
const read=file=>readFileSync(file,'utf8');
const hash=value=>createHash('sha256').update(value).digest('hex');
const questions=read('scripts/data/chat-questions.tsv');
const pairs=questions.trim().split('\n').slice(1).map(line=>line.split('\t'));
assert.equal(pairs.length,50);
assert.equal(pairs.filter(([path])=>path==='-').length,10);
const db=new DatabaseSync(':memory:');
for(const file of ['migrations/0004_chat.sql','migrations/0005_chat_pinecone.sql']) db.exec(read(file));
// Replay a published run using only public knowledge rows from a local D1 archive.
const archiveIndex = process.argv.indexOf('--archive');
if (archiveIndex >= 0) {
  const archive = new DatabaseSync(process.argv[archiveIndex + 1], {readOnly:true});
  const insert = db.prepare('INSERT INTO chat_knowledge(rowid,title,url,body) VALUES(?,?,?,?)');
  for(const row of archive.prepare('SELECT rowid,title,url,body FROM chat_knowledge ORDER BY rowid').iterate())
    insert.run(row.rowid,row.title,row.url,row.body);
  archive.close();
} else db.exec(read('.chat/index.sql'));
// Keep the walkthrough and its evaluation examples out of both local experiments.
db.exec("DELETE FROM chat_knowledge WHERE url LIKE '%/projects/site-assistant/%'");
const corpus=db.prepare("SELECT url,title,body FROM chat_knowledge WHERE url LIKE '%/' ORDER BY rowid").all();
const chunks=db.prepare('SELECT url,title,body FROM chat_knowledge ORDER BY rowid').all();
const compiled=await build({entryPoints:['src/lib/chat/retrieval.ts'],bundle:true,platform:'node',format:'esm',write:false});
const {retrieveChatSources}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
const DB={prepare:sql=>({bind:(...args)=>({all:async()=>({results:db.prepare(sql).all(...args)})})})};
let networkAttempts=0;
globalThis.fetch=async()=>{networkAttempts++;throw Error('Network disabled for benchmark')};

async function fallback(c){
  const start=performance.now();
  // No plan, attachments, history, provider bindings, secrets or background.
  const sources=await retrieveChatSources(DB,c.question,[],[],c.lang);
  const total=performance.now()-start;
  return {route:'d1-fts5',hits:sources.slice(0,5).map(({url,title,body})=>({
    url,title:title.split(' | ')[0],chunk:hash(body)
  })),passage:sources[0]?.body,timing:{total}};
}

const normalize=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('ς','σ');
const words=s=>normalize(s).match(/[\p{L}\d]+/gu)??[];
const terms=s=>[...new Set(words(s).filter(w=>w.length>1))];
const contains=(s,key)=>(' '+words(s).join(' ')+' ').includes(' '+words(key).join(' ')+' ');
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const unit=a=>{const norm=Math.sqrt(dot(a,a))||1;return a.map(x=>x/norm)};
const rank=rows=>rows.sort((a,b)=>b.score-a.score);
const round=x=>Number(x.toFixed(5));

// Power iteration on the document Gram matrix. Project queries and pages
// onto the same right singular vectors of the normalized TF-IDF matrix.
function latent(matrix){
  const axes=[];
  for(let k=0;k<20;k++){
    let v=unit(matrix.map((_,i)=>Math.sin((i+1)*(k+1))));
    for(let i=0;i<60;i++){
      v=matrix.map(row=>dot(row,v));
      for(const {axis} of axes){
        const scale=dot(axis,v);
        v=v.map((x,j)=>x-axis[j]*scale);
      }
      v=unit(v);
    }
    const sigma=Math.sqrt(dot(v,matrix.map(row=>dot(row,v))));
    if(!(sigma>1e-6))break;
    axes.push({axis:v,sigma});
  }
  return similarities=>unit(axes.map(({axis,sigma})=>dot(axis,similarities)/sigma));
}

function index(lang){
  const pages=new Map();
  for(const {url,title,body} of corpus){
    if(url.startsWith('/el/')!==(lang==='el'))continue;
    if(!pages.has(url))pages.set(url,{url,title:title.split(' | ')[0],lines:[]});
    pages.get(url).lines.push(...body.replace(/^(?:Projects portfolio έργα |Formula 1 articles guides drivers constructors championship άρθρα οδηγοί πρωτάθλημα κατασκευαστές |Publications research papers δημοσιεύσεις έρευνα |About biography experience career education σχετικά εμπειρία σπουδές )/u,'').replace(/^(?:Back to projects|Επιστροφή στα έργα) /u,'').replace(/\((?:https?:|\/)[^)]*\)/g,'').replace(/\s+/g,' ').split(/(?<=[.!?])\s+/u).map(s=>s.trim()).filter(s=>s.length>=25&&s.length<=550));
  }
  const docs=[...pages.values()];
  const df=new Map();
  for(const d of docs){
    d.tf=new Map();
    const tokens=words(d.title+' '+d.lines.join(' '));
    d.length=tokens.length;
    for(const t of tokens)d.tf.set(t,(d.tf.get(t)||0)+1);
    for(const t of d.tf.keys())df.set(t,(df.get(t)||0)+1);
    d.lines=d.lines.map(text=>({text,tokens:new Set(words(text))}));
  }
  const avg=docs.reduce((sum,d)=>sum+d.length,0)/docs.length;
  const idf=t=>Math.log((docs.length+1)/((df.get(t)||0)+0.5));
  function vector(tf){
    const pairs=[...tf].map(([t,n])=>[t,(1+Math.log(n))*idf(t)]);
    const norm=Math.hypot(...pairs.map(([,x])=>x))||1;
    return new Map(pairs.map(([t,x])=>[t,x/norm]));
  }
  for(const d of docs)d.vector=vector(d.tf);
  const similarities=v=>docs.map(d=>{
    let sum=0;
    for(const [t,x] of v)sum+=x*(d.vector.get(t)||0);
    return sum;
  });
  const project=latent(docs.map(d=>similarities(d.vector)));
  for(const d of docs)d.embedding=project(similarities(d.vector));
  function search(question,method){
    const start=performance.now();
    const q=terms(question).filter(t=>df.has(t));
    const overlap=tokens=>q.reduce((s,t)=>s+(tokens.has(t)?idf(t):0),0);
    const keyword=()=>rank(docs.map(d=>({d,score:q.reduce((sum,t)=>{
      const f=d.tf.get(t)||0;
      return sum+idf(t)*f*2.2/(f+1.2*(0.25+0.75*d.length/avg));
    },0)}))).filter(r=>r.score>0);
    function dense(){
      const query=project(similarities(vector(new Map(q.map(t=>[t,1])))));
      return rank(docs.map(d=>({d,score:dot(query,d.embedding)}))).filter(r=>r.score>0);
    }
    let rows,keywords,vectors,fusion,keywordEnd,denseEnd;
    if(method==='BM25')rows=keyword();
    else if(method==='LSA')rows=dense();
    else{
      const fused=new Map();
      keywords=keyword();
      keywordEnd=performance.now();
      vectors=dense();
      denseEnd=performance.now();
      for(const branch of [keywords,vectors])branch.slice(0,20).forEach(({d},i)=>fused.set(d,(fused.get(d)||0)+1/(61+i)));
      rows=fusion=rank([...fused].map(([d,score])=>({d,score})));
    }
    const ranked=performance.now();
    const evidence=d=>rank(d.lines.map(({text,tokens})=>({text,score:overlap(tokens)})))[0];
    if(method==='RRF+'){
      rows=rank(rows.slice(0,10).map(({d,score},i)=>({d,rrf:score,prior:i+1,
        score:evidence(d).score+overlap(new Set(words(d.title)))})));
    }
    const reranked=performance.now();
    const best=rows[0]?.d;
    const line=best&&evidence(best);
    const cite=line?.score>=4;
    const answer=cite?line.text:lang==='el'?'Δεν βρήκα αρκετά στοιχεία.':'I found insufficient evidence.';
    const citation=cite?best.url:null;
    const end=performance.now();
    const timing={search:ranked-start,extract:end-reranked,total:end-start};
    if(method==='RRF+')timing.rerank=reranked-ranked;
    const top=list=>list.slice(0,5).map(({d,score})=>({url:d.url,title:d.title,score:round(score)}));
    const trace=method==='RRF+'?{
      timing:{bm25:keywordEnd-start,lsa:denseEnd-keywordEnd,fusion:ranked-denseEnd,rerank:reranked-ranked,extract:end-reranked},
      rankings:{bm25:top(keywords),lsa:top(vectors),fusion:top(fusion)}
    }:undefined;
    return {trace,rawScore:line?.score??0,evidenceScore:round(line?.score??0),passage:line?.text,answer,citation,route:cite?'extract':'abstain',timing,
      hits:rows.slice(0,5).map(({d,score,prior,rrf})=>({url:d.url,title:d.title,score:round(score),prior,rrf:rrf&&round(rrf)}))};
  }
  return {docs,search};
}

// Editorial annotations for the recorded public cases. Never used in ranking.
const notes={
  D1:{
    en16:'The first chunk names the board and comes from the target page. The excerpt below shows part of that chunk. Retrieval ends here.',
    el16:'Το πρώτο τμήμα κειμένου προέρχεται από τη σωστή σελίδα και κατονομάζει την πλακέτα. Εδώ φαίνεται ένα απόσπασμά του. Η δοκιμή σταματά στην ανάκτηση.'
  },
  'RRF+':{
    en34:'The 2025 review moves from third to first. The extract names Norris and matches the expected URL.',
    el34:'Η ανασκόπηση του 2025 ανεβαίνει από την τρίτη στην πρώτη θέση. Το απόσπασμα αναφέρει τον Norris και η παραπομπή οδηγεί στη σωστή σελίδα.',
    en42:'The forecast request falls below the threshold. No page in the corpus provides tomorrow’s weather.',
    el42:'Το απόσπασμα μένει κάτω από το όριο. Καμία πηγή δεν δίνει πρόγνωση για αύριο.',
    en44:'False answer. The extractor repeats the board description from the hardware question. It gives no price.',
    el44:'Λανθασμένη απάντηση. Το πρόγραμμα επαναλαμβάνει την περιγραφή της πλακέτας από την πρώτη ερώτηση. Η τιμή λείπει.'
  }
};
const thresholds=[],runs=[],summary=[],scores=[],examples=[];
const warmups=2,repeats=10;
function percentiles(samples){
  return Object.fromEntries(Object.keys(samples[0]).map(key=>{
    const sorted=samples.map(s=>s[key]).sort((a,b)=>a-b);
    return [key,[.5,.95].map(p=>round(sorted[Math.ceil(p*sorted.length)-1]))];
  }));
}

for(const lang of ['en','el']){
  const {docs,search}=index(lang);
  const cases=pairs.map(([path,en,el,a,b],i)=>{
    const question=lang==='en'?en:el, reference=lang==='en'?a:b;
    const expected=path==='-'?null:lang==='en'?'/'+path+'/':'/el/'+path.toLowerCase()+'/';
    if(expected)assert(docs.find(d=>d.url===expected)?.lines.some(l=>contains(l.text,reference)),expected+' '+reference);
    return {id:lang+(i+1),lang,question,reference,expected};
  });
  assert.equal(new Set(cases.map(c=>c.question)).size,50);
  for(const method of ['D1','BM25','LSA','RRF','RRF+']){
    const shipped=method==='D1';
    const run=c=>shipped?fallback(c):search(c.question,method);
    const samples=[],results=[];
    const byCase=new Map(cases.map(c=>[c.id,[]]));
    for(let pass=-warmups;pass<repeats;pass++){
      for(const c of cases){
        const {timing,...r}=await run(c);
        if(pass>=0){samples.push(timing);byCase.get(c.id).push(timing)}
        if(pass!==0)continue;
        const {id,expected,reference}=c;
        const {route,hits,citation,answer}=r;
        const score={id,method,route,top5:hits.map(h=>h.url)};
        if(shipped)score.chunks=hits.map(h=>h.chunk);
        else{
          if(method==='RRF+') thresholds.push({id,question:c.question,score:r.rawScore,
            match:expected===null?null:hits[0]?.url===expected&&contains(r.passage,reference)});
          score.citation=citation;
          score.verbatimMatch=citation===null?null:docs.find(d=>d.url===citation).lines.some(l=>l.text===answer);
          score.referenceMatch=expected===null?null:citation===expected&&contains(answer,reference);
          score.answerHash=hash(answer);
          if(reviewIndex>=0)runs.push({...c,answer,citation,method});
        }
        scores.push(score);
        results.push({...score,expected});
        const note=notes[method]?.[id];
        if(note){
          const passage=shipped?r.passage.match(/(?:A distributed Raspberry|Κατανεμημένη ανταλλαγή)[^.]+\./u)?.[0]:r.passage;
          assert(passage&&!/https?:|@|[<>]/.test(passage));
          assert(hits.every(h=>/^\/(el\/)?[\w/.-]*$/.test(h.url)&&!/@|[<>]/.test(h.title)));
          examples.push({...c,trace:r.trace??{timing:{fts:timing.total}},method,route,hits,passage,note,answer,citation,evidenceScore:r.evidenceScore});
        }
      }
    }
    for(const example of examples.filter(e=>e.lang===lang&&e.method===method)){
      example.timing=percentiles(byCase.get(example.id));
    }
    const count=f=>results.filter(f).length;
    const row={lang,method,recall:count(r=>r.top5.includes(r.expected)),timing:percentiles(samples)};
    if(shipped)row.unsupportedWithHits=count(r=>!r.expected&&r.top5.length);
    else Object.assign(row,{
      referenceMatches:count(r=>r.referenceMatch),verbatimMismatches:count(r=>r.verbatimMatch===false),
      abstained:count(r=>!r.expected&&!r.citation),falseAnswers:count(r=>!r.expected&&r.citation),
      falseAbstentions:count(r=>r.expected&&!r.citation)
    });
    summary.push(row);
  }
}
db.close();
assert.equal(networkAttempts,0);
const meta={version:3,node:process.version,cpu:cpus()[0].model,warmups,repeats,
  corpus:hash(JSON.stringify(corpus)),d1Corpus:hash(JSON.stringify(chunks)),
  sources:new Set(chunks.map(c=>c.url)).size,chunks:chunks.length,
  questions:hash(questions),script:hash(read('scripts/benchmark-chat.mjs')),providerTokens:0,providerUSD:0};
console.table(summary.map(({timing,...s})=>s));
const serialize=value=>JSON.stringify(value,null,2)+'\n';

const snapshot={meta,summary,examples,scores,thresholds};
const path='src/data/chat-benchmark.json';
if(process.argv.includes('--verify')){
  assert(!process.argv.includes('--snapshot'));
  const deterministic=value=>JSON.parse(JSON.stringify(value,(key,v)=>['timing','node','cpu'].includes(key)?undefined:v));
  assert.deepEqual(deterministic(snapshot),deterministic(JSON.parse(read(path))));
  console.log('Verified both corpora, all 500 rankings, routes, diagnostics, traces and summary counts.');
}else if(process.argv.includes('--snapshot'))writeFileSync(path,serialize(snapshot));

// Manual grading is opt-in. Verification never creates local reports.
if(reviewIndex>=0){
  const items=runs.map(({id,method,question,reference,expected,answer,citation})=>({
    id,method,question,reference,expected,answer,citation,
    grades:{[expected?'correct':'abstained']:null,...(citation?{supported:null}:{})},
    note:''
  }));
  const digest=hash(JSON.stringify(items));
  const file=process.argv[reviewIndex+1];
  if(!file){
    writeFileSync('.chat/ratings.json',JSON.stringify({digest,items},null,2)+'\n',{flag:'wx'});
    console.log('Prepared .chat/ratings.json. Follow docs/chatbot.md.');
  }else{
    const review=JSON.parse(read(file));
    assert.equal(review.digest,digest);
    assert.equal(review.items.length,items.length);
    const groups={};
    for(const [i,{grades,note,...row}] of review.items.entries()){
      const {grades:fields,note:_,...original}=items[i];
      assert.deepEqual(row,original);
      assert.deepEqual(Object.keys(grades).sort(),Object.keys(fields).sort());
      const key=row.id.slice(0,2)+' '+row.method;
      const group=groups[key]??={};
      for(const [field,value] of Object.entries(grades)){
        assert.equal(typeof value,'boolean',key+' '+row.id+' '+field);
        if(!value)assert(note.trim(),row.id+' needs a note');
        const tally=group[field]??={pass:0,total:0};
        tally.total++;
        tally.pass+=Number(value);
      }
    }
    for(const group of Object.values(groups)){
      for(const [key,{pass,total}] of Object.entries(group))group[key]=pass+'/'+total;
    }
    console.table(groups);
  }
}
