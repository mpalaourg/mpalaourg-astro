import { searchEntries, type SearchEntry, type Category } from '../utils/site-search';

const dialog = document.querySelector<HTMLDialogElement>('#site-search')!;
const input = dialog.querySelector('input')!;
const clear = dialog.querySelector<HTMLButtonElement>('.clear')!;
const filters = [...dialog.querySelectorAll<HTMLButtonElement>('[data-kind]')];
const results = dialog.querySelector<HTMLElement>('#site-results')!;
const status = dialog.querySelector<HTMLElement>('.status')!;
const el = dialog.dataset.lang === 'el';
const base = el ? '/el/' : '/';
const shortcuts = [base+'projects/site-assistant/', base+'#experience',
  el ? '/el/media/files/resume_gr.pdf' : '/media/files/resume_en.pdf',
  base+'formula/compare/', base+'publications/', base+'#contact'];
let category: Category = 'all';
let entries: SearchEntry[] | undefined;
let loading = false;

function action(label: string, handler: () => void) {
  const button = document.createElement('button');
  button.textContent = label;
  button.onclick = handler;
  results.appendChild(button);
}

function select(link: HTMLAnchorElement) {
  results.querySelector('[data-current]')?.removeAttribute('data-current');
  link.dataset.current = '';
}

function resultAnchor(href:string) {
  const link = document.createElement('a');
  link.href = href;
  link.onfocus = () => select(link);
  link.onpointermove = event => {
    if (event.pointerType === 'mouse' && !link.hasAttribute('data-current')) select(link);
  };
  link.onclick = event => {
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !link.target) dialog.close();
  };
  return link;
}

function yearRanges(years:number[]) {
  const ranges:string[] = [];
  for (let i=0; i<years.length; i++) {
    const start=years[i];
    while (years[i+1]===years[i]+1) i++;
    ranges.push(start===years[i] ? String(start) : start+'–'+years[i]);
  }
  return ranges.join(', ');
}

function resultLink(item: SearchEntry) {
  const filter = filters.find(button => button.dataset.kind === item.type)!;
  const icon = filter.querySelector('svg')!.cloneNode(true);
  const title = document.createElement('strong');
  title.textContent = item.title;
  const meta = document.createElement('span');
  meta.className = 'meta';
  meta.textContent = item.meta ?? '';
  if (item.archiveLinks) {
    const group = document.createElement('div');
    group.className = 'archive-result';
    group.setAttribute('role','group');
    group.setAttribute('aria-label',item.title+' '+item.meta);
    group.replaceChildren(icon,title,meta);
    for(const {kind,href,years} of item.archiveLinks) {
      const link = resultAnchor(href);
      const label = kind==='drivers' ? (el?'Οδηγοί':'Drivers') : (el?'Κατασκευαστές':'Constructors');
      const dates = document.createElement('span');
      dates.textContent = yearRanges(years);
      const arrow = document.createElement('span');
      arrow.textContent = '→';
      arrow.setAttribute('aria-hidden','true');
      link.replaceChildren(label,dates,arrow);
      group.appendChild(link);
    }
    return group;
  }
  const link = resultAnchor(item.href);
  if (item.type === 'files') {
    link.target = '_blank';
    link.rel = 'noopener';
  }
  const copy = document.createElement('span');
  const detail = document.createElement('small');
  detail.textContent = item.detail;
  const kind = document.createElement('span');
  kind.className = 'sr-only';
  kind.textContent = filter.textContent + ', ';
  copy.replaceChildren(kind,title,detail);
  link.replaceChildren(icon,copy,meta);
  return link;
}

let emptyTimer: number | undefined;
dialog.addEventListener('close', () => clearTimeout(emptyTimer));
function render() {
  clearTimeout(emptyTimer);
  clear.hidden = !input.value;
  for (const button of filters) button.setAttribute('aria-pressed', String(category === button.dataset.kind));
  if (!entries) return;
  const quick = !input.value.trim() && category === 'all';
  const matches = searchEntries(entries, input.value);
  const visible = quick
    ? shortcuts.flatMap(href => matches.filter(item => item.href === href))
    : matches.filter(item => category === 'all' || item.type === category);
  results.replaceChildren(...visible.map(resultLink));
  results.scrollTop = 0;
  if (!visible.length) {
    if (input.value.trim()) emptyTimer = window.setTimeout(() => {
      if (dialog.open) document.dispatchEvent(new CustomEvent('site-search-empty', {detail:category}));
    }, 1200);
    status.textContent = el ? 'Δεν βρέθηκαν αποτελέσματα.' : 'No results found.';
    if (matches.length) action(el ? 'Προβολή όλων ('+matches.length+')' : 'Show all ('+matches.length+')', () => {
      category = 'all';
      render();
      input.focus();
    });
    return;
  }
  status.textContent = quick ? (el ? 'Γρήγορη πρόσβαση' : 'Quick links')
    : new Intl.NumberFormat(el ? 'el' : 'en').format(visible.length) + ' ' +
      (el ? (visible.length === 1 ? 'αποτέλεσμα' : 'αποτελέσματα') : (visible.length === 1 ? 'result' : 'results'));
  select(results.querySelector('a')!);
}

async function load() {
  if (loading || entries) return;
  loading = true;
  results.replaceChildren();
  status.textContent = el ? 'Φόρτωση…' : 'Loading…';
  try {
    const response = await fetch('/search/' + dialog.dataset.lang + '.json');
    if (!response.ok) throw new Error(String(response.status));
    entries = await response.json();
    render();
  } catch {
    entries = undefined;
    status.textContent = el ? 'Η αναζήτηση δεν είναι διαθέσιμη.' : 'Search is unavailable.';
    action(el ? 'Δοκίμασε ξανά' : 'Try again', load);
  } finally {
    loading = false;
  }
}

function resize() {
  const height = window.visualViewport?.height ?? window.innerHeight;
  dialog.style.setProperty('--available', height+'px');
  dialog.classList.toggle('compact', height < 460);
}
function openSearch(scope: Category = 'all') {
  if (!dialog.open) {
    category = scope;
    input.value = '';
    resize();
    dialog.showModal();
    render();
    void load();
  }
  input.focus();
}
document.getElementById('open-search')!.addEventListener('click', () => openSearch());
for (const trigger of document.querySelectorAll<HTMLButtonElement>('[data-search-category]')) {
  trigger.onclick = () => openSearch(trigger.dataset.searchCategory as Category);
}
window.visualViewport?.addEventListener('resize', () => { if (dialog.open) resize(); });
document.addEventListener('keydown', event => {
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' || event.isComposing ||
      document.querySelector('dialog[open]:not(#site-search)')) return;
  event.preventDefault();
  openSearch();
});
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
dialog.querySelector('.close')!.addEventListener('click', () => dialog.close());
input.addEventListener('input', render);
clear.onclick = () => {
  input.value = '';
  render();
  input.focus();
};
for (const button of filters) button.onclick = () => {
  category = button.dataset.kind as Category;
  render();
};
dialog.addEventListener('keydown', event => {
  if (event.isComposing) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    dialog.close();
    return;
  }
  const focused = event.target;
  if (focused !== input && !(focused instanceof HTMLAnchorElement) && !filters.some(button => button === focused)) return;
  if (event.key === 'Enter' && focused === input) {
    event.preventDefault();
    results.querySelector<HTMLAnchorElement>('a[data-current]')?.click();
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  const links = [...results.querySelectorAll('a')];
  const index = links.findIndex(link => link === focused);
  const next = index < 0 ? (event.key === 'ArrowDown' ? 0 : links.length - 1)
    : index + (event.key === 'ArrowDown' ? 1 : -1);
  (links[next] ?? input).focus();
});
