// Controls keep their accessible name and description even before the hint opens.
const hint = document.createElement('div');
hint.className = 'site-hint';
hint.setAttribute('aria-hidden', 'true');
hint.popover = 'manual';
hint.hidden = true;
document.body.appendChild(hint);

let active: HTMLElement | null = null;
let timer: number | undefined;
let held: HTMLElement | null = null;

function control(target: EventTarget | null) {
  return target instanceof Element ? target.closest<HTMLElement>('[data-hint]:not(:disabled)') : null;
}

function hide() {
  clearTimeout(timer);
  if (!hint.hidden) hint.hidePopover?.();
  hint.hidden = true;
  active = null;
}

function show(el: HTMLElement) {
  hide();
  const text = el.dataset.hint || el.getAttribute('aria-description') || el.getAttribute('aria-label');
  if (!text || !el.getClientRects().length || el.matches(':disabled')) return;
  active = el;
  hint.textContent = text;
  hint.hidden = false;
  hint.showPopover?.();
  const rect = el.getBoundingClientRect();
  const x = rect.left + (rect.width - hint.offsetWidth) / 2;
  const above = rect.top - hint.offsetHeight - 8;
  hint.style.left = Math.max(8, Math.min(x, document.documentElement.clientWidth - hint.offsetWidth - 8)) + 'px';
  hint.style.top = (above >= 8 ? above : rect.bottom + 8) + 'px';
}

document.addEventListener('pointerover', e => {
  if (e.pointerType === 'touch') return;
  const el = control(e.target);
  if (e.target === hint || (el && el === active)) return clearTimeout(timer);
  if (!el || el.contains(e.relatedTarget as Node | null)) return;
  hide();
  timer = window.setTimeout(() => {
    if (el.matches(':hover')) show(el);
  }, 320);
});
document.addEventListener('pointerout', e => {
  if (e.pointerType === 'touch') return;
  const el = control(e.target);
  if (e.target !== hint && (!el || el.contains(e.relatedTarget as Node | null))) return;
  clearTimeout(timer);
  // Allow the pointer to cross the gap and hover the hint.
  timer = window.setTimeout(hide, 180);
});
document.addEventListener('focusin', e => {
  const el = control(e.target);
  if (!el?.matches(':focus-visible')) return;
  // Wait for the browser to scroll the focused control into view.
  requestAnimationFrame(() => {
    if (el.matches(':focus-visible')) show(el);
  });
});
document.addEventListener('focusout', e => {
  if (e.target === active) hide();
});

// Reserve long press on buttons for hints. Links keep their native context menu.
document.addEventListener('pointerdown', e => {
  hide();
  held = null;
  const el = control(e.target);
  if (e.pointerType !== 'touch' || !el?.matches('button')) return;
  timer = window.setTimeout(() => {
    show(el);
    held = active;
  }, 550);
});
document.addEventListener('pointerup', e => {
  if (e.pointerType === 'touch') clearTimeout(timer);
});
document.addEventListener('pointercancel', hide);
document.addEventListener('click', e => {
  if (held && held === control(e.target) && e.detail > 0) {
    e.preventDefault();
    e.stopPropagation();
    held = null;
    return;
  }
  hide();
}, true);
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && active) {
    e.preventDefault();
    e.stopPropagation();
    hide();
  }
}, true);
window.addEventListener('resize', hide);
window.addEventListener('scroll', () => {
  if (active) hide();
}, true);
window.addEventListener('blur', hide);
document.addEventListener('close', hide, true);
