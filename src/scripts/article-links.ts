import { setupArticlePreview } from './article-preview';
import { externalChatDestination } from '../lib/chat/links';
import '../styles/article-links.css';

// Icons have stable local paths, independent of the larger preview catalogue.
const icons = new Map<string, HTMLImageElement>();
function setIcon(link: HTMLAnchorElement, host: string) {
  let image = icons.get(host);
  if (!image) {
    image = new Image();
    image.src = '/link-previews/icons/' + host + '.png';
    icons.set(host, image);
  }
  const src = image.src;
  const apply = () => link.style.setProperty('--article-icon', `url("${src}")`);
  if (image.naturalWidth) apply();
  else image.addEventListener('load', apply, { once: true });
}

export function enhanceArticleLinks(confirm: (event: MouseEvent) => void) {
  const greek = document.documentElement.lang === 'el';
  const links = document.querySelectorAll<HTMLAnchorElement>(
    'main a[data-preview][href], main > article a[href], main .champions-page .sources a[href]',
  );
  if (!links.length) return;
  const preview = setupArticlePreview(greek);
  for (const link of links) {
    if (link.hasAttribute('download') || !['http:', 'https:'].includes(link.protocol)) continue;
    const external = link.origin !== location.origin && externalChatDestination(link.href);
    if (external) {
      link.setAttribute('aria-haspopup', 'dialog');
      link.addEventListener('click', confirm);
      link.addEventListener('auxclick', event => {
        if (event.button === 1) confirm(event);
      });
    }

    // Decorate a timing card's label without adding an item to its grid.
    const cardLabel = link.querySelector<HTMLElement>(':scope > [data-link-label]');
    const explicit = link.hasAttribute('data-preview');
    if ((!explicit && link.closest('nav')) || (!cardLabel && link.querySelector('img, svg, div'))) continue;
    if (!external && link.hash && link.pathname === location.pathname) continue;
    const button = link.dataset.preview === 'button' || link.matches('[role="group"] a, header a[target="_blank"]');
    if (link.dataset.preview === 'plain') {
      preview(link);
      continue;
    }
    if (!explicit && !button && !external && !/\.pdf$/i.test(link.pathname) && !link.matches('p a, li a, aside a, footer a, .prose a')) {
      // Keep the existing back-link styling while previewing its destination.
      if (link.pathname.endsWith('/') && link.closest('header')) preview(link);
      continue;
    }
    link.dataset.articleLink = cardLabel ? 'card' : button ? 'button' : 'text';
    preview(link);
    if (external) setIcon(link, external);
    else link.setAttribute('data-site-icon', '');
  }
}
