import { consentCookie, validMetric } from '../lib/site-metrics';

const enabled = () => document.cookie.split('; ').includes(consentCookie + '=yes');
const lang = document.documentElement.lang === 'el' ? 'el' : 'en';
const preference = document.querySelector<HTMLInputElement>('#metrics-choice')!;
function syncPreference() { preference.checked = enabled(); }
syncPreference();
window.addEventListener('pageshow', syncPreference);
window.addEventListener('focus', syncPreference);
export function setMetricsPreference(allow: boolean) {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = consentCookie + '=yes; Path=/; SameSite=Strict; Max-Age=' +
    (allow ? 15552000 : 0) + secure;
  syncPreference();
  return preference.checked === allow;
}
preference.onchange = () => { setMetricsPreference(preference.checked); };

function count(event:string, detail:string) {
  if (!enabled() || !validMetric(event, detail)) return;
  void fetch('/api/metrics', {
    method:'POST', keepalive:true, referrerPolicy:'no-referrer',
    headers:{'X-Event':event, 'X-Detail':detail, 'X-Lang':lang},
  }).catch(() => {});
}

const path = (value:string) => value.replace(/^\/el\//, '/');
document.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  const control = event.target.closest('.comparison button');
  if (control) {
    for (const key of ['swap','view','axis','copy']) {
      if (control.hasAttribute('data-'+key)) count('comparison_interaction',key);
    }
  }
  const link = event.target.closest('a');
  if (!link || link.closest('site-chat')) return;
  if (link.dataset.codeProject) return count('project_code_open',link.dataset.codeProject);
  if (link.origin !== location.origin) return;
  const dest = path(link.pathname);
  if (dest === '/projects/site-assistant/evaluation/') {
    const source = path(location.pathname);
    count('evaluation_open', link.closest('#site-search') ? 'search' :
      source === '/' ? 'home' : source === '/projects/' ? 'projects' :
      source === '/projects/site-assistant/' ? 'assistant' : source === '/about/' ? 'about' : 'other');
  } else if (link.closest('#projects-grid')) {
    count('featured_project_open', dest.split('/')[2]);
  } else if (/^\/media\/files\/resume_(en|gr)\.pdf$/.test(dest)) {
    count('cv_download',dest.endsWith('_gr.pdf') ? 'el' : 'en');
  } else if (/^\/formula\/[^/]+\/$/.test(dest) && dest !== path(location.pathname)) {
    count('formula_guide_open', dest.split('/')[2]);
  }
}, true);
document.addEventListener('change', event => {
  if (!(event.target instanceof Element) || !event.target.closest('.comparison')) return;
  for (const key of ['season','person','cursor']) {
    if (event.target.hasAttribute('data-'+key)) count('comparison_interaction',key);
  }
});
document.addEventListener('site-search-empty', event => count('search_no_results',(event as CustomEvent).detail));
document.addEventListener('site-chat-start', () => count('chat_first_message', document.body.hasAttribute('data-chat-page') ? 'page' : 'bubble'));
