import {
  exactId,
  pageWindow,
  readFilters,
  searchIndex,
  type IndexKind,
  type SearchRow,
  type Result,
} from '../lib/researchSearch';
import { pager, preview, range, results } from '../lib/researchViews';
import { previewPackKey } from '../lib/referencePreview';

const root = document.querySelector<HTMLElement>('#explorer')!;
const kind = root.dataset.kind as IndexKind;
const el = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
const query = el<HTMLInputElement>('#q');
const sort = el<HTMLSelectElement>('#sort');
const fields = [...root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('#advanced [name]')];
const reader = el<HTMLDialogElement>('#reader');
const list = el('#results');
const random = el<HTMLButtonElement>('#random');
const preference = 'dragnet.index.view';
const state = readFilters(new URLSearchParams(location.search));
state.page ||= root.dataset.page!;
try {
  state.view ||= localStorage.getItem(preference) || 'browse';
} catch {
  /* Storage is optional. */
}
state.view = state.view === 'table' ? 'table' : 'browse';

async function json<T>(key: string): Promise<T> {
  const response = await fetch('/research/' + key + '.json');
  if (!response.ok) throw new Error('Index unavailable');
  return response.json();
}

// Keep only recent packs while stepping through a long result set.
const cache = new Map<string, Promise<Record<string, Result>>>();
async function record(row: SearchRow) {
  const key = previewPackKey(row.id.toLowerCase());
  if (!cache.has(key)) {
    if (cache.size >= 48) cache.delete(cache.keys().next().value!);
    cache.set(
      key,
      json<Record<string, Result>>(key).catch((error) => {
        cache.delete(key);
        throw error;
      }),
    );
  }
  const value = (await cache.get(key)!)[row.id];
  if (!value) throw new Error('Record unavailable');
  return value;
}

let rows: SearchRow[];
let filter: ReturnType<typeof searchIndex>;
let matches: SearchRow[] = [];
let prose: Promise<void> | undefined;
let revision = 0;
let current = -1;
let previewRevision = 0;
let timer: number;

function controls() {
  query.value = state.q || '';
  sort.value = state.sort || '';
  for (const field of fields) {
    if (field instanceof HTMLInputElement && field.type === 'checkbox') field.checked = state[field.name] === '1';
    else field.value = state[field.name] || '';
  }
}

function advanced(show: boolean) {
  el('#advanced').hidden = !show;
  el('#refine').setAttribute('aria-expanded', String(show));
}

function sync() {
  const filters = fields.filter((field) => state[field.name]).length;
  el('#refine span').textContent = filters ? `Filters (${filters})` : 'Filters';
  el('#reset').hidden = !(filters || state.q || state.quick || state.sort);
  for (const button of root.querySelectorAll<HTMLElement>('[data-view],[data-quick]')) {
    button.setAttribute(
      'aria-pressed',
      String(
        button.dataset.view !== undefined
          ? button.dataset.view === state.view
          : button.dataset.quick === (state.quick || ''),
      ),
    );
  }
  const sibling = el<HTMLAnchorElement>('#tabs a:not([aria-current])');
  const shared = new URLSearchParams();
  for (const key of ['view', 'q', 'scope', 'headword']) if (state[key]) shared.set(key, state[key]);
  sibling.search = shared.toString();
  el('#trail').hidden = !state.ref;
  if (state.ref)
    el('#trail span').textContent = `${kind === 'claims' ? 'Claims referencing' : 'Sources for'} ${state.ref}`;
  const url = new URL(location.href);
  url.pathname = '/' + kind + '/';
  for (const alias of ['assess', 'evidence', 'class']) url.searchParams.delete(alias);
  for (const key of ['q', 'quick', 'view', 'sort', 'page', ...fields.map((f) => f.name)]) {
    const value = state[key];
    if (!value || (key === 'page' && value === '1')) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  if (url.href !== location.href) history.replaceState(history.state, '', url);
  return url.searchParams;
}

async function render(scroll = false, initial = false) {
  clearTimeout(timer);
  const version = ++revision;
  sync();
  list.setAttribute('aria-busy', 'true');
  random.disabled = true;
  el('#failure').hidden = true;
  try {
    if (state.q?.trim() && !exactId.test(state.q.trim())) {
      prose ??= json<Record<string, string>>(kind + '-text')
        .then((text) => {
          for (const r of rows) r.text = text[r.id];
        })
        .catch((error) => {
          prose = undefined;
          throw error;
        });
      await prose;
    }
    if (version !== revision) return;
    const filtered = filter(state);
    const p = pageWindow(filtered.length, +state.page, state.view);
    if (
      !initial ||
      state.view === 'table' ||
      state.q ||
      state.sort ||
      state.quick ||
      fields.some((f) => state[f.name]) ||
      p.page !== Number(root.dataset.page)
    ) {
      const cards = await Promise.all(filtered.slice(p.start, p.end).map(record));
      if (version !== revision) return;
      list.innerHTML = results(cards, state.view, state.quick);
    }
    matches = filtered;
    state.page = String(p.page);
    const url = sync();
    el('#count').innerHTML = range(kind, matches.length, p);
    el('#pager').innerHTML = pager(kind, p, url);
    random.disabled = !matches.length;
    if (scroll) {
      el('#tools').focus({ preventScroll: true });
      el('#tools').scrollIntoView({ block: 'start' });
    } else if (initial && history.state?.researchY) {
      window.scrollTo(0, history.state.researchY);
    }
  } catch {
    if (version === revision) el('#failure').hidden = false;
  } finally {
    if (version === revision) list.removeAttribute('aria-busy');
  }
}

function change(key: string, value: string, delay = false) {
  state[key] = value;
  state.page = '1';
  if (!delay) return void render();
  clearTimeout(timer);
  revision++;
  random.disabled = true;
  timer = window.setTimeout(() => render(), 140);
}

async function show(i: number) {
  if (!matches[i]) return;
  const ticket = ++previewRevision;
  current = i;
  const inside = el('.inside');
  el<HTMLButtonElement>('#prev').disabled = !i;
  el<HTMLButtonElement>('#next').disabled = i === matches.length - 1;
  el('.bar span').textContent = `${i + 1} of ${matches.length.toLocaleString('en-US')}`;
  inside.textContent = 'Loading record…';
  if (!reader.open) reader.showModal();
  reader.scrollTop = 0;
  reader.setAttribute('aria-label', 'Preview ' + matches[i].id);
  try {
    const result = await record(matches[i]);
    if (ticket === previewRevision) inside.innerHTML = preview(result);
  } catch {
    if (ticket === previewRevision) {
      const a = document.createElement('a');
      a.href = '/' + kind + '/' + matches[i].id.toLowerCase() + '/';
      a.textContent = 'Preview unavailable. Open full record →';
      inside.replaceChildren(a);
    }
  }
}

function clear() {
  for (const key of Object.keys(state)) if (key !== 'view') delete state[key];
  controls();
  query.focus();
  change('page', '1');
}

root.addEventListener('click', (e) => {
  if (!(e.target instanceof Element) || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
  const target = e.target.closest<HTMLElement>('a,button');
  if (!target) return;
  const d = target.dataset;
  if (target instanceof HTMLAnchorElement && !target.pathname.startsWith('/scans/')) {
    history.replaceState({ ...history.state, researchY: window.scrollY, expanded: !el('#advanced').hidden }, '');
    if (d.follow !== undefined) {
      // Preserve the chosen layout on an evidence trail
      const url = new URL(target.href);
      url.searchParams.set('view', state.view);
      target.href = url.href;
      reader.close();
    }
  }
  if (!rows) return;
  if (d.page) {
    e.preventDefault();
    state.page = d.page;
    render(true);
  } else if (d.clear !== undefined) clear();
  else if (d.quick !== undefined) change('quick', d.quick);
  else if (d.view) {
    try {
      localStorage.setItem(preference, d.view);
    } catch {
      /* Storage is optional. */
    }
    change('view', d.view);
  } else if (d.word) {
    e.preventDefault();
    state.case = '';
    state.headword = d.word;
    controls();
    state.page = '1';
    render(true);
  } else if (d.read && matches.length) {
    const i = matches.findIndex((r) => r.id === d.read);
    if (i >= 0) {
      e.preventDefault();
      show(i);
    }
  }
});

el('#trail button').onclick = () => {
  const from = document.referrer && new URL(document.referrer);
  if (
    from &&
    from.origin === location.origin &&
    /^\/(citations|claims)\/(page\/\d+\/)?$/.test(from.pathname) &&
    history.length > 1
  )
    history.back();
  else clear();
};
el('#refine').onclick = () => advanced(el('#advanced').hidden);
el('#apply').onclick = () => {
  advanced(false);
  render(true);
};
query.oninput = () => change('q', query.value, true);
query.onkeydown = (e) => {
  if (e.key === 'Enter') render(true);
};
sort.onchange = () => change('sort', sort.value);
for (const f of fields) {
  f.oninput = () =>
    change(
      f.name,
      f instanceof HTMLInputElement && f.type === 'checkbox' ? (f.checked ? '1' : '') : f.value,
      f instanceof HTMLInputElement && f.type !== 'checkbox',
    );
}
random.onclick = () => show(Math.floor(Math.random() * matches.length));
el('#prev').onclick = () => show(current - 1);
el('#next').onclick = () => show(current + 1);
el('#close').onclick = () => reader.close();
reader.onclick = (e) => {
  if (e.target !== reader) return;
  const rect = reader.getBoundingClientRect();
  if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
    reader.close();
};
reader.onclose = () => {
  previewRevision++;
};
root.addEventListener(
  'error',
  (e) => {
    if (e.target instanceof HTMLImageElement && e.target.closest('.thumb')) e.target.hidden = true;
  },
  true,
);
for (const img of root.querySelectorAll<HTMLImageElement>('.thumb img')) {
  if (img.complete && !img.naturalWidth) img.hidden = true;
}

async function init() {
  try {
    rows = await json<SearchRow[]>(kind);
    filter = searchIndex(rows);
    const words = new Set(rows.map((r) => r.word));
    const select = el<HTMLSelectElement>('[name=headword]');
    for (const w of [...words].sort((a, b) => a.localeCompare(b, 'en'))) select.add(new Option(w, w));
    if (state.headword)
      state.headword =
        [...words].find((w) => w.toLowerCase() === state.headword.toLowerCase()) ||
        rows.find((r) => r.parent === state.headword)?.word ||
        state.headword;
    if (kind === 'claims') {
      const cases = new Map(rows.filter((r) => !r.slip).map((r) => [r.parent, r.word]));
      const choices = el<HTMLSelectElement>('[name=case]');
      for (const [slug, word] of [...cases].sort((a, b) => a[1].localeCompare(b[1], 'en')))
        choices.add(new Option(word, slug));
    }
    controls();
    advanced(!!history.state?.expanded);
    el('#controls').inert = false;
    el('.layouts').inert = false;
    delete root.dataset.failed;
    root.dataset.ready = '';
    await render(false, true);
  } catch {
    el('#failure').hidden = false;
    root.dataset.failed = '';
  }
}
el('#failure button').onclick = () => (rows ? render() : init());
init();
