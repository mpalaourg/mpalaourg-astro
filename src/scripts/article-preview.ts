interface Entry {
  title?: string;
  summary?: string;
  image?: string;
  page?: number;
  count?: number;
}

function previewKey(link: HTMLAnchorElement) {
  const url = new URL(link.href);
  const page = /\.pdf$/i.test(url.pathname) && url.hash.match(/^#page=(\d+)$/)?.[1];
  url.hash = '';
  const key = link.hasAttribute('aria-haspopup') ? url.href : url.pathname;
  return key + (page && Number(page) > 1 ? '#page=' + Number(page) : '');
}

function previewText(link: HTMLAnchorElement, entry: Entry, greek: boolean) {
  const label = link.getAttribute('aria-label') || link.querySelector('[data-link-label]')?.textContent ||
    link.innerText.replace(/[↗→]/g, '').replace(/\s+/g, ' ').trim();
  const resource = link.closest('[role="group"]') &&
    (link.closest('article')?.querySelector('h1,h2,h3') ?? document.querySelector('main h1'))?.textContent?.trim();
  const title = entry.title || resource || label;
  const summary = entry.summary || (title !== label ? label : '');
  return [title, summary || (link.hasAttribute('aria-haspopup')
    ? (greek ? 'Εξωτερικός σύνδεσμος · Ανοίγει μετά από επιβεβαίωση' : 'External link · Opens after confirmation') : '')];
}

export function setupArticlePreview(greek: boolean) {
  let catalogue: Record<string, Entry> = {};
  let loading: Promise<void> | undefined;
  function loadCatalogue() {
    loading ??= fetch('/link-previews/index.json', { credentials: 'omit' })
      .then(response => response.json())
      .then(data => { catalogue = data as Record<string, Entry>; })
      .catch(() => { /* Keep link labels available offline. */ });
    return loading;
  }
  const card = document.createElement('div');
  card.id = 'article-preview';
  card.hidden = true;
  card.setAttribute('role', 'tooltip');
  card.innerHTML = '<div><span></span><b aria-hidden="true"></b></div><img alt="" hidden><strong></strong><p></p>';
  const image = card.querySelector('img')!;
  image.onerror = () => { image.hidden = true; };
  document.body.appendChild(card);
  const hover = matchMedia('(any-hover: hover) and (any-pointer: fine)');
  let current: HTMLAnchorElement | undefined;
  let pointer: { x: number; y: number } | undefined;
  // A wrapped inline link has a separate rectangle on each line. Its union
  // can span the whole paragraph, far from the fragment under the pointer.
  function anchor(link: HTMLAnchorElement) {
    const fragments = Array.from(link.getClientRects());
    const point = pointer;
    return (point && fragments.find(r => point.y >= r.top && point.y <= r.bottom &&
      point.x >= r.left && point.x <= r.right)) || fragments[0] || link.getBoundingClientRect();
  }
  function position(link: HTMLAnchorElement) {
    const rect = anchor(link);
    const left = rect.left + (rect.width - card.offsetWidth) / 2;
    const room = Math.max(rect.top, innerHeight - rect.bottom);
    if (card.offsetHeight + 20 > room) image.hidden = true;
    const above = rect.top - card.offsetHeight - 8;
    const below = rect.bottom + 8;
    if (above < 12 && below + card.offsetHeight > innerHeight - 12) return hide();
    card.style.left = Math.max(12, Math.min(left, innerWidth - card.offsetWidth - 12)) + 'px';
    card.style.top = (above >= 12 ? above : below) + 'px';
  }
  let timer: number;
  let restoring: HTMLAnchorElement | undefined;
  function hide() {
    clearTimeout(timer);
    if (current?.getAttribute('aria-describedby') === card.id) current.removeAttribute('aria-describedby');
    current = undefined;
    card.hidden = true;
  }
  function leave() {
    clearTimeout(timer);
    timer = window.setTimeout(hide, 160);
  }
  function show(link: HTMLAnchorElement, delay: number) {
    hide();
    current = link;
    const ready = loadCatalogue();
    timer = window.setTimeout(async () => {
      await ready;
      if (current !== link) return;
      const entry = catalogue[previewKey(link)] || {};
      const [title, detail] = previewText(link, entry, greek);
      card.classList.toggle('document-preview', !!entry.page);
      image.hidden = !entry.image;
      if (entry.image) image.src = entry.image.startsWith('/') ? entry.image : '/link-previews/' + entry.image;
      else image.removeAttribute('src');
      const outside = link.getAttribute('aria-haspopup') === 'dialog';
      const page = entry.page || link.hash.match(/^#page=(\d+)$/)?.[1];
      card.querySelector('span')!.textContent = outside ? link.hostname.replace(/^www\./, '') : 'mpalaourg.dev';
      card.querySelector('b')!.textContent = entry.page || /\.pdf$/i.test(link.pathname)
        ? 'PDF' + (page ? (greek ? ' · σελ. ' : ' · p. ') + page + (entry.count ? '/' + entry.count : '') : '') : outside ? '↗' : '→';
      card.querySelector('strong')!.textContent = title;
      card.querySelector('p')!.textContent = detail;
      card.toggleAttribute('data-site-icon', !outside);
      card.style.setProperty('--article-icon', outside ? link.style.getPropertyValue('--article-icon') : '');
      card.hidden = false;
      link.setAttribute('aria-describedby', card.id);
      position(link);
    }, delay);
  }
  card.onpointerenter = () => clearTimeout(timer);
  card.onpointerleave = leave;
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') hide();
    if (event.key === 'Tab') restoring = undefined;
  });
  window.addEventListener('resize', hide);
  window.addEventListener('scroll', () => {
    // A scroll event can arrive just after the pointer lands on a link.
    if (card.hidden && current && (current === document.activeElement || current.matches(':hover'))) return;
    hide();
  }, true);
  document.addEventListener('pointerdown', hide, true);
  return (link: HTMLAnchorElement) => {
    link.addEventListener('pointerenter', event => {
      pointer = { x: event.clientX, y: event.clientY };
      if (link === restoring) return;
      if (hover.matches && event.pointerType !== 'touch') show(link, 350);
    });
    link.addEventListener('pointerleave', () => { if (link === current) leave(); });
    link.addEventListener('pointermove', event => {
      if (event.pointerType === 'touch') return;
      pointer = { x: event.clientX, y: event.clientY };
      if (current === link && !card.hidden && link.getClientRects().length > 1) position(link);
      if (link === restoring && hover.matches) {
        restoring = undefined;
        show(link, 350);
      }
    }, { passive: true });
    link.addEventListener('focus', () => {
      if (link !== restoring && link.matches(':focus-visible')) {
        pointer = undefined;
        show(link, 100);
      }
    });
    link.addEventListener('blur', () => { if (link === current) hide(); });
    // Closing a dialog restores focus to the link. Wait for fresh user input.
    link.addEventListener('click', () => { restoring = link; hide(); });
  };
}
