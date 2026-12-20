import { formatReference, readingOrder, type PreviewCitation, type PreviewReference } from '../lib/referencePreview';

const preview = document.querySelector<HTMLDialogElement>('#inline-ref-popover');
const data = document.getElementById('inline-ref-data');
if (preview && data) initPreview(preview, JSON.parse(data.textContent || '{}'));

function initPreview(dialog: HTMLDialogElement, records: Record<string, PreviewReference>) {
  const openViewer = () => document.querySelector<HTMLDialogElement>('#scan-viewer[open]');
  const pin = dialog.querySelector<HTMLButtonElement>('#irp-pin')!;
  const copy = dialog.querySelector<HTMLButtonElement>('#irp-copy')!;
  const copyLabel = copy.querySelector('span')!;
  const manual = dialog.querySelector<HTMLLabelElement>('#irp-manual')!;
  const close = dialog.querySelector<HTMLButtonElement>('#irp-close')!;
  const body = dialog.querySelector<HTMLElement>('.inline-ref-body')!;
  const back = dialog.querySelector<HTMLButtonElement>('#irp-back')!;
  const claimPanel = dialog.querySelector<HTMLElement>('#irp-claim')!;
  const citationPanel = dialog.querySelector<HTMLElement>('#irp-citation')!;
  const meta = dialog.querySelector('#irp-meta')!;
  const source = dialog.querySelector('#irp-source')!;
  const quote = dialog.querySelector('#irp-quote')!;
  const scan = dialog.querySelector<HTMLButtonElement>('#irp-img-wrap')!;
  const image = dialog.querySelector<HTMLImageElement>('#irp-img')!;
  const record = dialog.querySelector<HTMLAnchorElement>('#irp-record')!;
  const archive = dialog.querySelector<HTMLAnchorElement>('#irp-archive')!;
  const previous = dialog.querySelector<HTMLButtonElement>('#irp-prev')!;
  const next = dialog.querySelector<HTMLButtonElement>('#irp-next')!;
  const count = dialog.querySelector('#irp-count')!;
  const useModal = window.matchMedia('(hover: none), (pointer: coarse), (max-width: 640px)');

  // Browsing inside the modal must not change the original focus/scroll target.
  let trigger: HTMLAnchorElement | null = null;
  let order: PreviewReference[] = [];
  let index = 0;
  // The original trigger always owns focus. The claim's DOM stays mounted
  // while inspecting a witness so open disclosures and scroll can be restored.
  let parent: { order: PreviewReference[]; index: number; scroll: number; height: string; link: HTMLAnchorElement } | null = null;
  let linkLine = 0;
  let frame = 0;
  let closeTimer = 0;
  let copyTimer = 0;
  const pinned = () => dialog.classList.contains('is-pinned');
  const anchored = () => dialog.open && !dialog.matches(':modal') && !pinned() && !openViewer();

  function keepOpen() {
    clearTimeout(closeTimer);
    closeTimer = 0;
  }

  function setPinned(value: boolean) {
    keepOpen();
    dialog.classList.toggle('is-pinned', value);
    pin.setAttribute('aria-pressed', String(value));
    pin.querySelector('span')!.textContent = value ? 'Unpin' : 'Pin';
    pin.title = value ? 'Return preview to the reference' : 'Keep this reference visible while reading';
    dialog.removeAttribute('style');
  }

  function reset() {
    setPinned(false);
    dialog.classList.remove('is-visible');
    trigger?.setAttribute('aria-expanded', 'false');
    trigger = null;
    parent = null;
    order = [];
  }

  async function dismiss() {
    keepOpen();
    if (!dialog.open || !dialog.classList.contains('is-visible') || openViewer()) return;
    // Closing a native dialog immediately would cut off its exit transition.
    dialog.classList.remove('is-visible');
    await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished));
    if (dialog.classList.contains('is-visible') || !dialog.open) return;
    const restoreFocus = dialog.contains(document.activeElement);
    dialog.close();
    if (restoreFocus) trigger?.focus({ preventScroll: true });
    reset();
  }

  function scheduleClose() {
    keepOpen();
    if (!anchored() || dialog.matches(':focus-within')) return;
    // Allow the pointer to cross the gap between the link and preview.
    closeTimer = window.setTimeout(dismiss, 160);
  }

  function positionPreview() {
    frame = 0;
    if (!trigger || !anchored()) return;
    const rect = trigger.getBoundingClientRect();
    const height = window.innerHeight;
    const width = document.documentElement.clientWidth;
    if (rect.bottom <= 0 || rect.top >= height || rect.right <= 0 || rect.left >= width) {
      dismiss();
      return;
    }
    const fragment = trigger.getClientRects()[linkLine] || rect;
    const edge = 12;
    const gap = 8;
    const left = Math.max(edge, Math.min(fragment.left, width - dialog.offsetWidth - edge));
    const below = height - rect.bottom - gap - edge;
    const above = rect.top - gap - edge;
    const fullHeight = dialog.offsetHeight + body.scrollHeight - body.clientHeight;
    const onTop = (dialog.style.top === 'auto' && above >= fullHeight) ||
      (above > below && below < fullHeight);
    dialog.style.left = `${left}px`;
    dialog.style.top = onTop ? 'auto' : `${rect.bottom + gap}px`;
    dialog.style.bottom = onTop ? `${height - rect.top + gap}px` : 'auto';
    dialog.style.maxHeight = `${onTop ? above : below}px`;
  }

  function followLink() {
    if (!anchored()) return;
    if (closeTimer) scheduleClose();
    if (!frame) frame = requestAnimationFrame(positionPreview);
  }

  function renderCitation(item: PreviewCitation) {
    meta.textContent = `${item.date} · “${item.form}” · ${item.ver}`;
    const title = item.source.split('[', 1)[0].split('(', 1)[0].trim() || item.source;
    source.textContent = item.locus ? `${title} (${item.locus})` : title;
    quote.textContent = item.quote;
    record.href = `/citations/${item.slug}/`;
    archive.href = item.archiveUrl;
    scan.hidden = !item.scan;
    if (item.scan) {
      image.alt = `Archival scan for ${item.id} (${item.date})`;
      image.src = item.scan;
    } else {
      image.removeAttribute('src');
    }
    quote.scrollTop = 0;
  }

  function render(item: PreviewReference, returning = false) {
    index = order.indexOf(item);
    previous.disabled = index === 0;
    next.disabled = index === order.length - 1;
    count.textContent = `${index + 1} of ${order.length}`;
    dialog.dataset.kind = item.kind;
    dialog.setAttribute('aria-label', `${item.kind === 'claim' ? 'Claim' : 'Citation'} preview, ${item.id}`);
    back.hidden = !parent;
    dialog.toggleAttribute('data-evidence', Boolean(parent));
    clearTimeout(copyTimer);
    copyLabel.textContent = `Copy ${item.kind}`;
    manual.hidden = true;
    claimPanel.hidden = item.kind !== 'claim';
    citationPanel.hidden = item.kind !== 'citation';
    if (item.kind === 'citation') {
      renderCitation(item);
    } else if (!returning) {
      const template = document.querySelector<HTMLTemplateElement>(`#preview-${item.slug}`)!;
      claimPanel.replaceChildren(template.content.cloneNode(true));
    }
    body.scrollTop = 0;
  }

  function returnToClaim() {
    if (!parent) return;
    const saved = parent;
    parent = null;
    order = saved.order;
    dialog.style.height = saved.height;
    render(order[saved.index], true);
    body.scrollTop = saved.scroll;
    saved.link.focus({ preventScroll: true });
    positionPreview();
  }

  claimPanel.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[data-witness]');
    if (!link) return;
    const item = records[link.dataset.witness!];
    if (!item) return;
    event.preventDefault();
    parent = { order, index, scroll: body.scrollTop, height: dialog.style.height, link };
    order = readingOrder([], Array.from(claimPanel.querySelectorAll<HTMLAnchorElement>('a[data-witness]'),
      a => records[a.dataset.witness!]));
    dialog.style.removeProperty('height');
    render(item);
    back.focus({ preventScroll: true });
    positionPreview();
  });
  back.addEventListener('click', returnToClaim);

  function browse(step: number) {
    const item = order[index + step];
    if (!item) return;
    // Keep the navigation under the reader's thumb as content length changes.
    dialog.style.height = `${dialog.offsetHeight}px`;
    render(item);
  }

  function show(link: HTMLAnchorElement, item: PreviewReference, sequence: PreviewReference[], event: MouseEvent, modal: boolean) {
    keepOpen();
    if (dialog.open && modal !== dialog.matches(':modal')) {
      dialog.close();
      reset();
    }
    trigger?.setAttribute('aria-expanded', 'false');
    trigger = link;
    parent = null;
    order = sequence;
    trigger.setAttribute('aria-expanded', 'true');
    render(item);
    dialog.removeAttribute('style');
    if (modal) {
      dialog.showModal();
    } else {
      // Opening on hover must not steal keyboard focus.
      dialog.open = true;
      linkLine = Array.from(link.getClientRects()).findIndex(
        (r) => event.clientY >= r.top && event.clientY <= r.bottom
      );
      positionPreview();
      if (event.type === 'click' && !pinned()) close.focus({ preventScroll: true });
    }
    // Establish the initial opacity before starting the transition.
    void dialog.offsetHeight;
    dialog.classList.add('is-visible');
  }

  function bind(link: HTMLAnchorElement, item: PreviewReference, sequence: PreviewReference[]) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.setAttribute('aria-controls', dialog.id);
    link.setAttribute('aria-expanded', 'false');
    link.addEventListener('pointerenter', (ev) => {
      if (!pinned() && !openViewer() && ev.pointerType !== 'touch' && !useModal.matches) {
        show(link, item, sequence, ev, false);
      }
    });
    link.addEventListener('pointerleave', () => {
      if (trigger === link) scheduleClose();
    });
    link.addEventListener('click', (ev) => {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      const modal = useModal.matches || ('pointerType' in ev && ev.pointerType === 'touch');
      if (!modal && ev.detail && trigger === link && dialog.open) return;
      ev.preventDefault();
      show(link, item, sequence, ev, modal);
    });
  }

  // A reading mode can span several sections. Keep its first mentions and
  // supplemental records together without including links from a hidden mode.
  const scopes = new Map<string, Map<HTMLAnchorElement, PreviewReference>>();
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-inline-ref]')) {
    const scope = link.closest<HTMLElement>('[data-reference-scope]')?.dataset.referenceScope;
    const item = records[link.dataset.inlineRef!];
    if (!scope || !item) continue;
    const key = `${scope}-${item.kind}`;
    if (!scopes.has(key)) scopes.set(key, new Map());
    scopes.get(key)!.set(link, item);
  }
  for (const links of scopes.values()) {
    const prose = [...links].filter(([link]) => link.closest('[data-reference-prose]'));
    const sequence = readingOrder(prose.map(([, item]) => item), [...links.values()]);
    for (const [link, item] of links) bind(link, item, sequence);
  }

  pin.addEventListener('click', (ev) => {
    setPinned(!pinned());
    positionPreview();
    if (!pinned() && ev.detail) {
      pin.blur();
      if (!dialog.matches(':hover') && !trigger?.matches(':hover')) scheduleClose();
    }
  });
  previous.addEventListener('click', () => browse(-1));
  next.addEventListener('click', () => browse(1));
  copy.addEventListener('click', async () => {
    const item = order[index];
    const text = formatReference(item);
    clearTimeout(copyTimer);
    try {
      await navigator.clipboard.writeText(text);
      if (order[index] !== item || !dialog.open) return;
      manual.hidden = true;
      copyLabel.textContent = 'Copied ✓';
      copyTimer = window.setTimeout(() => { copyLabel.textContent = `Copy ${item.kind}`; }, 1800);
    } catch {
      if (order[index] !== item || !dialog.open) return;
      manual.hidden = false;
      const field = manual.querySelector('textarea')!;
      field.value = text;
      field.focus();
      field.select();
    }
  });

  // Monograph tables can also scroll independently of the page.
  window.addEventListener('scroll', followLink, { passive: true, capture: true });
  window.addEventListener('resize', followLink);
  useModal.addEventListener('change', () => {
    if (dialog.open && !pinned()) openViewer()?.close();
    dismiss();
  });
  dialog.addEventListener('pointerenter', keepOpen);
  dialog.addEventListener('pointerleave', scheduleClose);
  dialog.addEventListener('focusin', keepOpen);
  dialog.addEventListener('focusout', (ev) => {
    if (!dialog.contains(ev.relatedTarget as Node | null) && !dialog.matches(':hover')) scheduleClose();
  });
  close.addEventListener('click', dismiss);
  dialog.addEventListener('close', () => {
    if (!dialog.open) reset();
  });
  function escapePreview() {
    if (parent) returnToClaim();
    else dismiss();
  }
  dialog.addEventListener('cancel', (ev) => {
    ev.preventDefault();
    escapePreview();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && dialog.open && !dialog.matches(':modal') && !openViewer()) escapePreview();
  });
  document.addEventListener('click', (ev) => {
    if (!dialog.open || pinned() || openViewer() || !(ev.target instanceof Node) || trigger?.contains(ev.target)) return;
    if (ev.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (ev.clientX < rect.left || ev.clientX > rect.right ||
          ev.clientY < rect.top || ev.clientY > rect.bottom) dismiss();
    } else if (!dialog.contains(ev.target)) {
      dismiss();
    }
  });
}
