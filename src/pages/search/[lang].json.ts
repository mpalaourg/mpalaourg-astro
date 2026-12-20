import { getCollection } from 'astro:content';
import type { APIRoute } from 'astro';
import { formulaGuides } from '../../data/formulaGuides';
import { driverChampions, constructorChampions } from '../../data/f1Champions';
import type { SearchEntry } from '../../utils/site-search';

export const prerender = true;
export const getStaticPaths = () => ['en','el'].map(lang => ({ params: { lang } }));

export const GET: APIRoute = async ({ params }) => {
  const el = params.lang === 'el';
  const base = el ? '/el/' : '/';
  const t = (en: string, gr: string) => el ? gr : en;
  const [projects, papers, seasons] = await Promise.all([
    getCollection(el ? 'projects-el' : 'projects'),
    getCollection(el ? 'publications-el' : 'publications'),
    getCollection(el ? 'formula-el' : 'formula'),
  ]);
  const items: SearchEntry[] = [];
  function page(path: string, title: string, detail: string, keywords: string) {
    items.push({type:'pages', href:base + path, title, detail, keywords});
  }
  page('#experience', t('Experience and education','Εμπειρία και σπουδές'), t('Work history and studies','Εργασία και σπουδές'), 'career senior machine learning engineer σπουδές εμπειρία');
  page('#kaizen', 'Kaizen Gaming', 'Senior Machine Learning Engineer', 'LLM evaluation agents');
  page('#ey', 'EY', 'Senior Data Scientist', 'FastAPI Azure Databricks PySpark');
  page('#certh', 'CERTH-ITI', t('Video summarization research','Έρευνα στην περίληψη βίντεο'), 'ΕΚΕΤΑ PyTorch');
  page('#auth', t('Aristotle University of Thessaloniki','Αριστοτέλειο Πανεπιστήμιο Θεσσαλονίκης'), 'M.Eng. · AUTH · ΑΠΘ', 'education university');
  page('#contact', t('Contact','Επικοινωνία'), 'contact@mpalaourg.dev · LinkedIn · GitHub', 'email contact επικοινωνία');
  page('about/', t('About me','Σχετικά με εμένα'), t('Background, interests and music','Σπουδές, ενδιαφέροντα και μουσική'), 'about spotify NASA coffee καφές');
  page('about/#skillset', t('Skills and technologies','Δεξιότητες και τεχνολογίες'), 'Python · PyTorch · FastAPI · Azure Databricks', 'skills langchain langgraph langsmith mlops sql pyspark');
  page('chat/', t('AI assistant','Βοηθός AI'), t('Ask about my work and research','Ρώτησε για τη δουλειά και την έρευνά μου'), 'chat chatbot συνομιλία');
  page('projects/', t('Projects','Έργα'), t('Browse all projects','Όλα τα έργα'), 'projects portfolio');
  page('publications/', t('Publications','Δημοσιεύσεις'), t('Video summarization research','Έρευνα στην περίληψη βίντεο'), 'publications papers');
  page('', t('Georgios Balaouras','Γιώργος Μπαλαούρας'), 'Senior Machine Learning Engineer', 'home αρχική mpalaourg');

  for (const {data,slug} of await getCollection(el ? 'articles-el' : 'articles')) {
    items.push({type:'projects',href:base+'projects/'+data.project+'/'+slug+'/',title:data.title,
      detail:data.summary,meta:t('Article','Άρθρο'),keywords:[data.project,slug,...data.tags].join(' ')});
  }

  for (const lang of el ? ['el','en'] : ['en','el']) {
    items.push({type:'files', title:lang === 'el' ? 'Βιογραφικό' : 'CV / Resume',
      detail:lang === 'el' ? 'Γιώργος Μπαλαούρας · Ελληνικά' : 'Georgios Balaouras · English',
      href:lang === 'el' ? '/el/media/files/resume_gr.pdf' : '/media/files/resume_en.pdf',
      meta:'PDF', keywords:'cv resume βιογραφικό ' + lang});
  }
  for (const entry of [...projects,...papers].sort((a,b)=>+b.data.date - +a.data.date)) {
    const { data, slug } = entry;
    const type = 'authors' in data ? 'publications' : 'projects';
    const meta = 'authors' in data ? data.publication_short : String(data.date.getFullYear());
    const keywords = [slug, ...data.tags ?? [], data.date.getFullYear(),
      ...('authors' in data ? [...data.authors, data.publication, data.doi] : [])].join(' ');
    items.push({type, title:data.title, detail:data.summary, meta, href:base + type + '/' + slug + '/', keywords});
    for (const href of [data.url_pdf, data.url_slides, data.url_code]) {
      if (!href?.startsWith('/') || !/\.(pdf|pptx|zip)$/i.test(href)) continue;
      const format = href.split('.').pop()!.toUpperCase();
      const label = format === 'PPTX' ? t('Slides','Διαφάνειες') : format === 'ZIP' ? t('Workshop files','Αρχεία workshop') : t('Document','Κείμενο');
      items.push({type:'files', title:data.title, detail:label + ' · ' + meta, href, meta:format,
        keywords:keywords + ' ' + href.split('/').pop() + (format === 'PPTX' ? ' slides' : '')});
    }
  }

  const formula = (path: string, title: string, detail: string, keywords: string, meta?: string) =>
    items.push({type:'formula', href:base+'formula/'+path, title, detail, keywords:'F1 Formula 1 '+keywords, meta});
  formula('', 'Formula 1', t('Race calendar and championship standings','Ημερολόγιο αγώνων και βαθμολογία'), 'races schedule');
  formula('compare/', t('Compare Formula 1 seasons','Σύγκριση σεζόν Formula 1'), t('Championship margins, wins and podiums','Διαφορές βαθμών, νίκες και βάθρα'), 'compare σύγκριση');
  formula('articles/', t('Formula 1 articles','Άρθρα Formula 1'), t('Season reviews and guides','Ανασκοπήσεις και οδηγοί'), 'articles archive');
  for (const {slug,data} of seasons.sort((a,b)=>+b.data.date - +a.data.date)) {
    formula(slug+'/', data.title, data.summary, [slug,...data.tags ?? []].join(' '), slug.split('-')[0]);
  }
  for (const guide of formulaGuides(el ? 'el' : 'en')) {
    if (guide.slug === 'champions') continue; // Indexed by decade below.
    formula(guide.slug+'/', guide.title, guide.summary, [guide.slug,...guide.tags].join(' '));
  }
  const decades = [...new Set(driverChampions.map(c => Math.floor(c.year / 10) * 10))];
  for (const decade of decades) {
    const seasons = driverChampions.filter(c => c.year >= decade && c.year < decade + 10);
    const archive = base + 'formula/champions/';
    items.push({
      type:'formula', title:t('Formula 1 world champions','Παγκόσμιοι πρωταθλητές Formula 1'),
      detail:t('Hall of Champions · Drivers and constructors','Αρχείο πρωταθλητών · Οδηγοί και κατασκευαστές'),
      meta:decade+'–'+seasons[0].year, keywords:'F1 formula1 world champions hall of champions drivers constructors πρωταθλητές κατασκευαστές '+decade+'s',
      href:archive+(decade === decades[0] ? '' : 'drivers/'+decade+'/'),
      constructorsUrl:archive+'constructors/'+decade+'/',
      champions:seasons.map(({year,name,team})=>({
        year, driver:name+' '+team, constructorTeam:constructorChampions.find(c=>c.year===year)?.team,
      })),
    });
  }
  return Response.json(items);
};
