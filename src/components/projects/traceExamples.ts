import snapshot from '../../data/chat-benchmark.json';

type Hit = { title: string; url: string; score: number; prior?: number };
type Kind = 'root' | 'chain' | 'model' | 'search' | 'tool';
export interface Span {
  id: string;
  parent?: string;
  kind: Kind;
  name: string;
  duration: number;
  start?: number;
  model?: string;
  input?: string;
  output?: string;
  note?: string;
  hits?: Hit[];
  url?: string;
  cost?: string;
}

export function traceExamples(lang:'en'|'el') {
  const t=(en:string,el:string)=>lang==='en'?en:el;
  const local=['44','34'].map(caseId=>{
    const r=snapshot.examples.find(item=>item.id===lang+caseId&&item.method==='RRF+')!;
    const time=r.trace.timing;
    const rankings=r.trace.rankings!;
    const bm=time.bm25!, dense=time.lsa!, fusion=time.fusion!, rerank=time.rerank!, extract=time.extract!;
    const search=bm+dense+fusion, total=search+rerank+extract;
    const price=r.id.endsWith('44');
    const spans:Span[]=[
      {id:'root',kind:'root',name:t('Search experiment','Πείραμα αναζήτησης'),duration:total,start:0,input:r.question,output:r.answer,url:r.citation!,note:r.note},
      {id:'search',parent:'root',kind:'chain',name:t('Retrieve pages','Αναζήτηση σελίδων'),duration:search,start:0,input:r.question,hits:rankings.fusion,note:t('Two rankings are combined. Each list contributes up to 20 pages.','Συνδυασμός δύο κατατάξεων με έως 20 σελίδες η καθεμία.')},
      {id:'bm25',parent:'search',kind:'search',name:t('BM25 · Keywords','BM25 · Λέξεις'),duration:bm,start:0,input:r.question,hits:rankings.bm25,note:t('Matches words in the title and body.','Αναζητά λέξεις στον τίτλο και στο κείμενο.')},
      {id:'lsa',parent:'search',kind:'search',name:t('LSA · Similarity','LSA · Ομοιότητα'),duration:dense,start:bm,input:r.question,hits:rankings.lsa,note:t('Cosine similarity in 20 dimensions.','Ομοιότητα συνημιτόνου σε 20 διαστάσεις.')},
      {id:'fusion',parent:'search',kind:'tool',name:t('RRF · Rank fusion','RRF · Συνδυασμός'),duration:fusion,start:bm+dense,input:'BM25 + LSA',hits:rankings.fusion,note:t('Each list contributes 1 / (60 + rank).','Κάθε λίστα προσθέτει 1 / (60 + θέση).')},
      {id:'rerank',parent:'root',kind:'tool',name:t('Rerank','Νέα σειρά'),duration:rerank,start:search,input:t('First 10 pages from RRF','Πρώτες 10 σελίδες του RRF'),hits:r.hits as Hit[],note:t('Original → final rank. The score counts matching terms in the title and strongest passage.','Αρχική → τελική θέση. Η βαθμολογία προκύπτει από τις κοινές λέξεις στον τίτλο και στο καλύτερο απόσπασμα.')},
      {id:'extract',parent:'root',kind:'tool',name:t('Extract','Εξαγωγή'),duration:extract,start:search+rerank,input:r.question,output:r.passage,url:r.hits[0].url,note:r.evidenceScore!.toLocaleString(lang,{maximumFractionDigits:2})+' ≥ 4. '+r.note+(price?'':t(' The reply also copied the navigation, publication date and Code label.',' Η απάντηση περιέχει και στοιχεία πλοήγησης, την ημερομηνία και την ένδειξη Κώδικας.'))}
    ];
    return {id:r.id,label:price?t('Price','Τιμή'):'F1',selected:price?'extract':'rerank',spans,source:t('Local experiment · RRF+ · 44 pages','Τοπικό πείραμα · RRF+ · 44 σελίδες'),status:price?t('False reply','Λάθος απάντηση'):t('Key match','Αντιστοιχία'),price};
  });

  // Only values visible in the supplied LangSmith capture. No inferred offsets or prompts.
  const input='what is george building';
  const output='…the most recent project on the site is the bilingual AI assistant that powers this chat, which combines decision models, hybrid retrieval and cited answers to explore his work, research and Formula 1 articles (1,3).';
  const spans:Span[]=[
    {id:'root',kind:'root',name:t('Chat answer','Απάντηση'),duration:21.88,input,output,note:t('Excerpt from the recorded English reply. Citation numbers refer to the original conversation.','Απόσπασμα της αρχικής αγγλικής απάντησης. Οι αριθμοί παραπέμπουν στις πηγές της συνομιλίας.')},
    {id:'pipeline',parent:'root',kind:'chain',name:t('Answer pipeline','Ροή απάντησης'),duration:21.88},
    {id:'cache',parent:'pipeline',kind:'tool',name:'Cache · lookup',duration:0},
    ...['baseten/mammoth-1:free','baseten/elephant-1:free','inception/mercury-deci…','typesafe/jev-1.14'].map((model,i):Span=>({
      id:'decision'+i,parent:'pipeline',kind:'model',name:t('Decision','Απόφαση')+' '+(i+1),duration:[.17,.01,.02,.36][i],model,cost:i===3?'$0.0003':undefined
    })),
    {id:'plan',parent:'pipeline',kind:'model',name:t('Evidence planning','Σχέδιο αναζήτησης'),duration:3.07,model:'nvidia/nemotron-3-ultra…'},
    {id:'retrieve',parent:'pipeline',kind:'search',name:t('Retrieve evidence','Ανάκτηση πηγών'),duration:2.33},
    {id:'pinecone',parent:'retrieve',kind:'chain',name:'Pinecone · hybrid',duration:2.29},
    {id:'bm25',parent:'pinecone',kind:'search',name:'BM25 · keywords',duration:.99},
    {id:'dense',parent:'pinecone',kind:'search',name:'Semantic · dense',duration:1.18},
    {id:'fusion',parent:'pinecone',kind:'tool',name:'RRF · rank fusion',duration:0},
    {id:'rerank',parent:'pinecone',kind:'search',name:t('Rerank','Νέα σειρά'),duration:.73},
    {id:'citations',parent:'retrieve',kind:'tool',name:t('Citation counts','Πλήθος αναφορών'),duration:0},
    {id:'images',parent:'retrieve',kind:'tool',name:t('Image metadata','Στοιχεία εικόνων'),duration:.04},
    {id:'answer',parent:'pipeline',kind:'model',name:t('Answer model','Μοντέλο απάντησης'),duration:15.71,model:'nvidia/nemotron-3-ultra…',output},
    {id:'save',parent:'pipeline',kind:'tool',name:t('D1 · Save reply','D1 · Αποθήκευση'),duration:.08},
    {id:'title',parent:'root',kind:'model',name:t('Background · Title','Παρασκήνιο · Τίτλος'),duration:3.88,model:'nvidia/nemotron-3-ultra…'}
  ];
  return [...local,{id:'chat',label:'Chat',selected:'root',spans,source:t('LangSmith · captured run · excerpt','LangSmith · καταγραφή · απόσπασμα'),status:t('Recorded','Καταγραφή'),price:false}];
}
