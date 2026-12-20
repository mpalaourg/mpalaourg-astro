import { readChatConsent } from '../lib/chat/consent';
import { setMetricsPreference } from './site-metrics';
const notice = document.getElementById('cookie-popup');
const reopen = document.getElementById('cookie-notice-reopen');
if (notice && reopen) {
  const el = notice.dataset.lang === 'el';
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('site-cookie-choice') : null;
  channel?.addEventListener('message', () => {
    window.dispatchEvent(new CustomEvent('site-cookie-choice', { detail: readChatConsent() }));
    notice.hidden = true;
  });
  let previous: HTMLElement | null = null;
  const show = () => { previous = document.activeElement as HTMLElement; notice.hidden = false; notice.querySelector<HTMLButtonElement>('[data-cookie-choice="declined"]')?.focus(); };
  const closeNotice = () => {
    notice.hidden = true;
    if (previous?.offsetWidth) previous.focus({preventScroll:true});
  };
  notice.querySelector('[data-cookie-dismiss]')?.addEventListener('click', closeNotice);
  notice.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeNotice();
  });
  reopen.addEventListener('click', show);
  window.addEventListener('site-cookie-settings', show);
  notice.querySelectorAll<HTMLButtonElement>('[data-cookie-choice]').forEach(button => button.addEventListener('click', async () => {
    const selection = button.dataset.cookieChoice;
    const chatChoice = selection === 'declined' ? 'declined' : 'accepted';
    const controls = notice.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input');
    controls.forEach(control => { control.disabled = true; });
    const status = notice.querySelector<HTMLElement>('.cookie-choice-status')!; status.textContent = '';
    try {
      const response = await fetch('/api/chat/consent', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Chat-Language': el ? 'el' : 'en' },
        body: JSON.stringify({ choice: chatChoice }), signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error('consent');
      const choice = readChatConsent();
      if (choice !== chatChoice) throw new Error('cookie-blocked');
      const metricsSaved = setMetricsPreference(selection === 'all');
      window.dispatchEvent(new CustomEvent('site-cookie-choice', { detail: choice }));
      channel?.postMessage(choice);
      if (metricsSaved) closeNotice();
      else status.textContent = el ? 'Η επιλογή συνομιλίας αποθηκεύτηκε, αλλά η ρύθμιση καταμέτρησης δεν άλλαξε.' : 'Your chat choice was saved, but the counting setting could not be changed.';
    } catch {
      status.textContent = el ? 'Η επιλογή σας δεν αποθηκεύτηκε. Ελέγξτε ότι επιτρέπονται τα cookies και δοκιμάστε ξανά.' : 'Your choice could not be saved. Check that cookies are allowed and try again.';
    } finally { controls.forEach(control => { control.disabled = false; }); }
  }));
}
