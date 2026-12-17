export const categories = ['all', 'projects', 'publications', 'formula', 'files', 'pages'] as const;
export type Category = typeof categories[number];

export interface SearchEntry {
  type: Exclude<Category, 'all'>;
  title: string;
  detail: string;
  href: string;
  keywords?: string;
  meta?: string;
  constructorsUrl?: string;
  archiveLinks?: {kind:'drivers'|'constructors'; href:string; years:number[]}[];
  champions?: {year:number; driver:string; constructorTeam?:string}[];
}

export function normalizeSearch(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function archiveLinks(entry: SearchEntry, terms: string[]) {
  const links: NonNullable<SearchEntry['archiveLinks']> = [];
  if (!entry.champions || !entry.constructorsUrl) return links;
  const year = terms.find(term=>/^\d{4}$/.test(term));
  const drivers = terms.some(term=>/^(driver|οδηγ)/.test(term));
  const constructors = terms.some(term=>/^(constructor|κατασκευασ)/.test(term));
  const common = normalizeSearch([entry.title, entry.keywords, entry.detail].join(' '));
  const filters = terms.filter(term=>term===year || !common.includes(term));
  for (const kind of ['drivers','constructors'] as const) {
    if (drivers !== constructors && (kind==='drivers') !== drivers) continue;
    const years = entry.champions.filter(c=>{
      const winner = kind==='drivers' ? c.driver : c.constructorTeam;
      if (!winner) return false;
      const text = normalizeSearch(c.year+' '+winner);
      return filters.every(term=>text.includes(term));
    }).map(c=>c.year).sort((a,b)=>a-b);
    const url = kind==='drivers' ? entry.href : entry.constructorsUrl;
    if (years.length) links.push({kind,href:url+(year?'#season-'+year:''),years});
  }
  return links;
}

export function searchEntries(entries: SearchEntry[], query: string): SearchEntry[] {
  const phrase = normalizeSearch(query);
  const terms = phrase ? phrase.split(' ') : [];
  return entries.map(entry => {
    if (entry.champions) {
      const links = archiveLinks(entry,terms);
      return {entry:{...entry,archiveLinks:links},score:links.length ? Math.max(1,terms.length*3) : 0};
    }
    if (!phrase) return {entry,score:1};
    const title = normalizeSearch(entry.title);
    const tags = normalizeSearch([entry.keywords, entry.meta].join(' '));
    const detail = normalizeSearch(entry.detail);
    let score = title === phrase ? 100 : title.startsWith(phrase) ? 50 : title.includes(phrase) ? 25 : 0;
    for (const term of terms) {
      if (title.includes(term)) score += 12;
      else if (tags.includes(term)) score += 6;
      else if (detail.includes(term)) score += 3;
      else return { entry, score: 0 };
    }
    return { entry, score };
  }).filter(hit => hit.score > 0).sort((a,b) => b.score - a.score).map(hit => hit.entry);
}
