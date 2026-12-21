import { formatReference, readingOrder, referenceSlug, type PreviewCitation } from '../lib/referencePreview';
import { createReferenceStore } from './referenceStore';

const preview = document.querySelector<HTMLDialogElement>('#inline-ref-popover');
const main = document.querySelector('main');
if (preview && main) initPreview(preview, main);

interface Entry { slug: string }

function initPreview(dialog: HTMLDialogElement, root: HTMLElement) {
  const { records, templates, load } = createReferenceStore();
  const status = dialog.querySelector<HTMLElement>('#irp-status')!;
  let revision = 0;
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
  let order: Entry[] = [];
  let index = 0;
  // Follow evidence in one dialog. Retain each claim's actual DOM so Back
  // restores disclosures, scroll position and the originating link's focus.
  const trail: {
    order: Entry[]; index: number; scroll: number; height: string; link: HTMLAnchorElement; content: Node[];
  }[] = [];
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
    trail.length = 0;
    order = [];
    revision++;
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

  function render(entry: Entry, returning = false) {
    const current = ++revision;
    const { slug } = entry;
    const kind = slug.startsWith('cert-') ? 'citation' : 'claim';
    index = order.indexOf(entry);
    previous.disabled = index === 0;
    next.disabled = index === order.length - 1;
    count.textContent = `${index + 1} of ${order.length}`;
    dialog.dataset.kind = kind;
    dialog.setAttribute('aria-label', `${kind === 'claim' ? 'Claim' : 'Citation'} preview, ${slug.toUpperCase()}`);
    back.hidden = !trail.length;
    dialog.toggleAttribute('data-evidence', Boolean(trail.length));
    clearTimeout(copyTimer);
    copyLabel.textContent = `Copy ${kind}`;
    manual.hidden = true;
    body.scrollTop = 0;
    const item = records.get(slug);
    status.hidden = Boolean(item);
    copy.disabled = !item;
    claimPanel.hidden = item?.kind !== 'claim';
    citationPanel.hidden = item?.kind !== 'citation';
    if (!item) {
      const message = status.querySelector('span')!;
      message.textContent = `Loading ${slug.toUpperCase()}…`;
      status.querySelector('a')!.href = `/${kind}s/${slug}/`;
      // An earlier hover may complete after the reader has moved elsewhere.
      load(slug).then(() => {
        if (revision !== current || !dialog.open) return;
        render(entry);
        positionPreview();
      }, () => {
        if (revision === current) message.textContent = 'Preview unavailable.';
      });
      return;
    }
    if (item.kind === 'citation') {
      renderCitation(item);
    } else if (!returning) {
      const template = templates.get(slug)!;
      claimPanel.replaceChildren(template.content.cloneNode(true));
    }
  }

  function returnToClaim() {
    const saved = trail.pop();
    if (!saved) return;
    claimPanel.replaceChildren(...saved.content);
    order = saved.order;
    dialog.style.height = saved.height;
    render(order[saved.index], true);
    body.scrollTop = saved.scroll;
    saved.link.focus({ preventScroll: true });
    positionPreview();
  }

  claimPanel.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[data-witness], a[data-premise]');
    if (!link) return;
    const slug = link.dataset.witness ?? link.dataset.premise!;
    event.preventDefault();
    trail.push({
      order, index, scroll: body.scrollTop, height: dialog.style.height,
      link, content: Array.from(claimPanel.childNodes),
    });
    const selector = link.dataset.witness ? 'a[data-witness]' : 'a[data-premise]';
    order = readingOrder([], Array.from(claimPanel.querySelectorAll<HTMLAnchorElement>(selector),
      a => ({ slug: a.dataset.witness ?? a.dataset.premise! })));
    dialog.style.removeProperty('height');
    render(order.find(item => item.slug === slug)!);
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

  function show(link: HTMLAnchorElement, event: MouseEvent, modal: boolean) {
    keepOpen();
    if (dialog.open && modal !== dialog.matches(':modal')) {
      dialog.close();
      reset();
    }
    trigger?.setAttribute('aria-expanded', 'false');
    trigger = link;
    trail.length = 0;
    const slug = link.dataset.inlineRef!;
    order = sequence(link, slug);
    trigger.setAttribute('aria-expanded', 'true');
    render(order.find(item => item.slug === slug)!);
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

  // Resolve neighbors from the current results, including newly inserted
  // drawers. Ignore hidden pages, inactive story cards and other reading modes.
  const scope = (link: HTMLAnchorElement) => link.closest<HTMLElement>('[data-reference-scope]')?.dataset.referenceScope;
  function sequence(link: HTMLAnchorElement, slug: string) {
    const prefix = slug.split('-')[0];
    const group = scope(link);
    const prose: Entry[] = [];
    const all: Entry[] = [];
    for (const anchor of root.querySelectorAll<HTMLAnchorElement>(`a[data-inline-ref^="${prefix}-"]:not([hidden] *)`)) {
      if (scope(anchor) !== group || !anchor.getClientRects().length) continue;
      const entry = { slug: anchor.dataset.inlineRef! };
      all.push(entry);
      if (anchor.closest('[data-reference-prose]')) prose.push(entry);
    }
    return readingOrder(prose, [...all, { slug }]);
  }

  function enhance(node: Element) {
    if (node.closest('[hidden], dialog')) return;
    const selector = 'a[href]:not([hidden] *, dialog *, [aria-controls], [data-no-preview], [data-scan-viewer], [download])';
    const links = node instanceof HTMLAnchorElement && node.matches(selector)
      ? [node] : node.querySelectorAll<HTMLAnchorElement>(selector);
    for (const link of links) {
      const slug = link.dataset.inlineRef || referenceSlug(link, location.origin);
      if (!slug) continue;
      link.dataset.inlineRef = slug;
      link.setAttribute('aria-haspopup', 'dialog');
      link.setAttribute('aria-controls', dialog.id);
      link.setAttribute('aria-expanded', 'false');
    }
  }
  enhance(root);
  new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === 'attributes' && change.target instanceof HTMLElement && !change.target.hidden) {
        enhance(change.target);
      }
      for (const node of change.addedNodes) if (node instanceof Element) enhance(node);
    }
    if (trigger && (!trigger.isConnected || trigger.closest('[hidden]'))) dismiss();
  }).observe(root, { subtree: true, childList: true, attributeFilter: ['hidden'] });

  function triggerLink(event: MouseEvent) {
    return event.target instanceof Element
      ? event.target.closest<HTMLAnchorElement>('a[aria-controls="inline-ref-popover"]') : null;
  }
  root.addEventListener('pointerover', ev => {
    if (pinned() || openViewer() || ev.pointerType === 'touch' || useModal.matches) return;
    const link = triggerLink(ev);
    if (link && !link.contains(ev.relatedTarget as Node | null)) show(link, ev, false);
  });
  root.addEventListener('pointerout', ev => {
    if (trigger && triggerLink(ev) === trigger && !trigger.contains(ev.relatedTarget as Node | null)) scheduleClose();
  });
  root.addEventListener('click', ev => {
    if (ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const link = triggerLink(ev);
    if (!link) return;
    const modal = useModal.matches || ('pointerType' in ev && ev.pointerType === 'touch');
    if (!modal && ev.detail && trigger === link && dialog.open) return;
    ev.preventDefault();
    show(link, ev, modal);
  });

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
    const entry = order[index];
    const item = records.get(entry.slug);
    if (!item) return;
    const text = formatReference(item);
    clearTimeout(copyTimer);
    try {
      await navigator.clipboard.writeText(text);
      if (order[index] !== entry || !dialog.open) return;
      manual.hidden = true;
      copyLabel.textContent = 'Copied ✓';
      copyTimer = window.setTimeout(() => { copyLabel.textContent = `Copy ${item.kind}`; }, 1800);
    } catch {
      if (order[index] !== entry || !dialog.open) return;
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
    if (trail.length) returnToClaim();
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
    } else if (!ev.composedPath().includes(dialog)) {
      // Following a premise can replace the clicked node before this event
      // reaches document. Its original event path still includes the dialog.
      dismiss();
    }
  });
}
