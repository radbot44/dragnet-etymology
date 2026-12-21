import { selectSlips, type SlipView } from '../lib/slipExplorer';
import type { SlipComparison } from '../lib/slips';
import { showEvidence } from './slipEvidence';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const table = byId('slip-table');
const body = byId('slip-tbody');
const explorer = byId('slip-explorer');
const search = byId<HTMLInputElement>('slip-search');
const filters = byId('slip-filters');
const toggleFilters = byId('slip-filter-toggle');
const views = byId('slip-views');
const count = byId('slip-count');
const previous = byId<HTMLButtonElement>('slip-prev');
const next = byId<HTMLButtonElement>('slip-next');
const controls = {
  auth: byId<HTMLSelectElement>('slip-auth'),
  pos: byId<HTMLSelectElement>('slip-pos'),
  minYrs: byId<HTMLSelectElement>('slip-min-yrs'),
  sort: byId<HTMLSelectElement>('slip-sort'),
};

// Keep a single set of server-rendered rows. Moving them between pages preserves
// their native links, labels, and reference-preview behavior in all layouts.
const items = Array.from(body.querySelectorAll<HTMLTableRowElement>('.slip-summary-row'), row => {
  const d = row.dataset;
  const comparisons: SlipComparison[] = JSON.parse(d.comparisons!);
  return {
    row, slug: d.slug!, word: d.word!, date: d.date!, number: Number(d.number),
    pos: d.pos!, years: Number(d.years), groups: comparisons.map(c => c.group), comparisons,
    text: [...Array.from(row.querySelectorAll('.slip-head, .slip-gloss, .slip-witness, .slip-comparisons, .slip-ids'), el => el.textContent), d.quote, d.date, ...comparisons.map(c => c.citation_id)].join(' ').toLowerCase(),
    cert: d.cert!, pack: d.pack!,
    button: row.querySelector<HTMLButtonElement>('[data-toggle-slip]')!,
  };
});
type Item = typeof items[number];
const pageSize = 50;
let page = 1;
let opened: Item | undefined;
let drawer: HTMLTableRowElement | undefined;
let view: SlipView = 'cards';
const viewKey = 'dragnet:slip-view';
const isView = (v: string | null): v is SlipView => v === 'cards' || v === 'list' || v === 'table';

function query() {
  return {
    q: search.value.trim(), pos: controls.pos.value, auth: controls.auth.value,
    minYrs: Number(controls.minYrs.value), sort: controls.sort.value,
  };
}

function writeUrl() {
  const url = new URL(location.href);
  const values = {
    q: search.value.trim(), page: page > 1 ? String(page) : '', slip: opened?.slug,
    view: view === 'cards' ? '' : view,
  };
  for (const [name, el] of Object.entries(controls)) {
    if (el.selectedIndex > 0) url.searchParams.set(name, el.value);
    else url.searchParams.delete(name);
  }
  for (const [name, value] of Object.entries(values)) {
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  }
  if (url.href !== location.href) history.replaceState(history.state, '', url);
}

function setFilters(open: boolean) {
  filters.hidden = !open;
  toggleFilters.setAttribute('aria-expanded', String(open));
}

function setView(mode: SlipView) {
  view = mode;
  table.dataset.view = mode;
  for (const button of views.querySelectorAll<HTMLButtonElement>('[data-slip-view]')) {
    button.setAttribute('aria-pressed', String(button.dataset.slipView === mode));
  }
}

function closeDrawer() {
  if (!opened) return;
  opened.row.classList.remove('is-expanded');
  opened.button.setAttribute('aria-expanded', 'false');
  opened.button.removeAttribute('aria-controls');
  opened.button.textContent = 'View evidence';
  opened = undefined;
  drawer?.remove();
  drawer = undefined;
}

function openDrawer(item: Item, jump: boolean) {
  opened = item;
  item.row.classList.add('is-expanded');
  drawer = document.createElement('tr');
  drawer.className = 'slip-drawer-row';
  drawer.id = 'slip-evidence';
  const cell = drawer.insertCell();
  cell.colSpan = 4;
  item.row.after(drawer);
  item.button.setAttribute('aria-expanded', 'true');
  item.button.setAttribute('aria-controls', drawer.id);
  item.button.textContent = 'Close evidence';
  void showEvidence(item, cell);
  if (jump) {
    item.button.focus({ preventScroll: true });
    item.row.scrollIntoView({ block: 'start' });
  } else {
    // Keep the close button in reach when expanding near the viewport edge.
    const y = item.button.getBoundingClientRect().top;
    if (y < 0 || y > window.innerHeight * .65) item.button.scrollIntoView({ block: 'center' });
  }
}

// The archival plates are full-size originals. Fetch only the ones near the
// viewport, even when opening a deep link or filtering a large result set.
const thumbnails = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const link = entry.target as HTMLAnchorElement;
    thumbnails.unobserve(link);
    const image = new Image();
    image.alt = ''; // The link already names the scan.
    image.decoding = 'async';
    image.src = link.href;
    link.prepend(image);
  }
}, { rootMargin: '180px 0px' });

function render(target = '') {
  closeDrawer();
  const state = query();
  const results = selectSlips(items, state);
  const pages = Math.max(1, Math.ceil(results.length / pageSize));
  const index = target ? results.findIndex(item => item.slug === target) : -1;
  page = index >= 0 ? Math.floor(index / pageSize) + 1 : Math.min(Math.max(page, 1), pages);
  const start = (page - 1) * pageSize;
  const slice = results.slice(start, start + pageSize);
  thumbnails.disconnect();
  body.replaceChildren(...slice.map(item => item.row));
  for (const link of body.querySelectorAll('.slip-thumbnail')) {
    if (!link.querySelector('img')) thumbnails.observe(link);
  }
  const range = slice.length === 1 ? String(start + 1) : `${start + 1}–${start + slice.length}`;
  count.textContent = results.length
    ? `Showing ${range} of ${results.length.toLocaleString('en-US')} ${results.length === 1 ? 'slip' : 'slips'}`
    : 'No matching slips';
  const active = [state.pos, state.auth, state.minYrs].filter(Boolean).length;
  toggleFilters.querySelector('span')!.textContent = active ? ` (${active})` : '';
  byId('slip-clear').hidden = !active && !state.q && state.sort === 'advance';
  byId('slip-empty').hidden = results.length > 0;
  table.hidden = !results.length;
  byId('slip-pages').hidden = pages === 1;
  previous.disabled = page === 1;
  next.disabled = page === pages;
  byId('slip-page-label').textContent = `Page ${page} of ${pages}`;
  if (index >= 0) openDrawer(results[index], true);
  writeUrl();
}

function reset(target = '') {
  search.value = '';
  for (const control of Object.values(controls)) control.selectedIndex = 0;
  page = 1;
  render(target);
}

function restore() {
  const params = new URLSearchParams(location.search);
  search.value = params.get('q') ?? '';
  for (const [name, control] of Object.entries(controls)) {
    control.value = params.get(name) ?? '';
    if (control.selectedIndex === -1) control.selectedIndex = 0;
  }
  page = Number.parseInt(params.get('page') ?? '', 10) || 1;
  let mode = params.get('view');
  try { mode ??= localStorage.getItem(viewKey); } catch {}
  setView(isView(mode) ? mode : 'cards');
  setFilters(Boolean(controls.auth.value || controls.pos.value || Number(controls.minYrs.value)));
  render(params.get('slip') ?? '');
}

function paginate(delta: number) {
  page += delta;
  render();
  explorer.focus({ preventScroll: true });
  explorer.scrollIntoView();
}

for (const control of [search, ...Object.values(controls)]) {
  control.addEventListener('input', () => { page = 1; render(); });
}
toggleFilters.addEventListener('click', () => setFilters(filters.hidden));
byId('slip-clear').addEventListener('click', () => { reset(); search.focus(); });
previous.addEventListener('click', () => paginate(-1));
next.addEventListener('click', () => paginate(1));
views.addEventListener('click', event => {
  const mode = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-slip-view]')?.dataset.slipView;
  if (!mode || !isView(mode)) return;
  setView(mode);
  try { localStorage.setItem(viewKey, mode); } catch {}
  writeUrl();
});

body.addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const action = (event.target as HTMLElement).closest<HTMLElement>('[data-open-slip], [data-toggle-slip]');
  if (!action) return;
  const item = items.find(s => s.slug === (action.dataset.openSlip || action.dataset.toggleSlip));
  if (!item) return;
  event.preventDefault();
  const closing = opened === item;
  closeDrawer();
  if (!closing) openDrawer(item, false);
  writeUrl();
});

const surprise = byId<HTMLAnchorElement>('slip-surprise');
function shuffle() {
  const choices = items.filter(s => s !== opened && s.slug !== surprise.dataset.inspect);
  const item = choices[Math.floor(Math.random() * choices.length)] ?? items[0];
  surprise.href = `/slips/${item.slug}/`;
  surprise.dataset.inspect = item.slug;
}
document.querySelector<HTMLElement>('.slip-intro')!.addEventListener('click', event => {
  const link = (event.target as Element).closest<HTMLAnchorElement>('[data-inspect]');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  setFilters(false);
  reset(link.dataset.inspect);
  shuffle();
});
window.addEventListener('popstate', restore);
views.hidden = false;
byId('slip-tools').hidden = false;
explorer.classList.add('interactive');
restore();
shuffle();
