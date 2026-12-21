import { esc, external, quotation } from './archivalEvidence.ts';
import {
  CLAIM_TYPE_METADATA,
  CLAIM_ASSESSMENT_LABELS,
  CLAIM_REVIEW_STATUS_LABELS,
  EVIDENCE_RELATIONSHIP_LABELS,
} from './claimLabels.ts';
import { RECORD_TYPE_LABELS, VERIFICATION_LABELS } from './citationLabels.ts';
import { pageWindow, type Result, type IndexKind } from './researchSearch.ts';

const short = (s: string, n: number) => (s?.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s);
const full = (r: Result) => '/' + r.kind + '/' + esc(r.id.toLowerCase()) + '/';
const idLink = (r: Result) => `<a class="id" href="${full(r)}">${esc(r.id)} →</a>`;
const word = (r: Result) =>
  `<a class="word" data-word="${esc(r.word)}" href="/${r.kind}/?headword=${encodeURIComponent(r.word)}">${esc(r.word)}</a>`;
const tag = (r: Result) => (r.slip ? '<span class="tag">Slip</span>' : '');
const label = (r: Result) =>
  r.kind === 'claims' ? CLAIM_TYPE_METADATA[r.type].shortLabel : RECORD_TYPE_LABELS[r.type];
function status(r: Result) {
  if (r.kind === 'citations') return VERIFICATION_LABELS[r.status];
  const disputed = r.status === 'contradicted' && r.disputed ? ' · ' + esc(r.disputed) : '';
  return `<span class="flag ${esc(r.status)}">${CLAIM_ASSESSMENT_LABELS[r.status]}${disputed}</span>`;
}
const review = (r: Result) =>
  r.kind === 'claims'
    ? [
        CLAIM_REVIEW_STATUS_LABELS[r.review],
        r.stale && 'Includes a stale review',
        r.external && 'External recognition',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
function date(value: string) {
  const d = new Date(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(+d) && d.toISOString().startsWith(value)
    ? d.toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
    : value;
}

function linked(r: Result) {
  const count = r.links.length;
  if (!count) return '';
  const claim = r.kind === 'claims';
  return `<a class="linked" data-follow href="/${claim ? 'citations' : 'claims'}/?ref=${encodeURIComponent(r.id)}">${count} ${claim ? 'source' : 'claim'}${count === 1 ? '' : 's'} →</a>`;
}

function thumb(r: Result) {
  if (!r.scan)
    return r.kind === 'citations'
      ? `<div class="thumb missing">${external(r.archive, 'Archive')}</div>`
      : '<div class="thumb missing">Text evidence</div>';
  const src = esc(r.scan);
  const source = esc(r.scan.match(/CERT-\d+-\d+[a-z]?/i)?.[0] || r.id);
  return `<a class="thumb" href="${src}" aria-label="Zoom scan for ${source}" aria-haspopup="dialog">
    <span class="fallback">Open scan</span><img src="${src}?thumb=1" loading="lazy" decoding="async" alt="Archival scan for ${source}">
    <span class="loupe" aria-hidden="true">⊕</span></a>`;
}

function quote(r: Extract<Result, { kind: 'citations' }>, limit?: number) {
  return quotation({ verbatim_quote: r.quote, attested_form: r.form }, limit).html;
}

function card(r: Result, open: boolean) {
  const citation = r.kind === 'citations';
  const meta = citation ? esc(date(r.date)) : label(r);
  const heading = citation ? (r.quote ? '“' + quote(r, 144) + '”' : esc(r.form)) : esc(r.title);
  const text = citation
    ? `<i>${esc(short(r.credit || r.publication, 85))}</i> <span>·</span> ${label(r)} <span>·</span> ${status(r)}`
    : esc(short((open && r.open) || r.intro || r.statement, 185));
  return `<article class="item${citation ? '' : ' proposition'}">${thumb(r)}
    <div class="copy"><div class="kicker">${word(r)}<span>·</span> ${meta} ${tag(r)} ${citation ? '' : status(r)}</div>
    <h2><a data-read="${esc(r.id)}" data-no-preview href="${full(r)}">${heading}</a></h2><div class="sub">${text}</div></div>
    <div class="end">${idLink(r)}<button class="peek" data-read="${esc(r.id)}" aria-label="Preview ${esc(r.id)}" aria-haspopup="dialog">Preview</button>${linked(r)}</div></article>`;
}

function table(items: Result[]) {
  const claim = items[0].kind === 'claims';
  const headers = claim
    ? ['Claim & word', 'Proposition', 'Assessment', 'Review', 'Evidence']
    : ['Date & word', 'Form & publication', 'Type', 'Verification', 'Evidence'];
  const rows = items.map((r) => {
    const title = r.kind === 'claims' ? r.title : r.form;
    const cells = [
      word(r) + (r.kind === 'citations' ? esc(date(r.date)) : r.principal ? 'Principal claim' : '') + tag(r),
      `<button class="cell" data-read="${esc(r.id)}" aria-haspopup="dialog">${esc(title)}</button>` +
        (r.kind === 'citations' ? esc(short(r.publication, 100)) : label(r)),
      claim ? status(r) : label(r),
      claim ? review(r) : status(r),
      idLink(r) +
        linked(r) +
        (r.scan ? `<a class="scan" href="${esc(r.scan)}" aria-haspopup="dialog">Zoom scan</a>` : ''),
    ];
    return (
      '<tr role="row">' +
      cells.map((cell, i) => `<td role="cell" data-name="${esc(headers[i])}">${cell}</td>`).join('') +
      '</tr>'
    );
  });
  return `<table role="table" aria-label="${items[0].kind}"><thead role="rowgroup"><tr role="row">
    ${headers.map((h) => `<th role="columnheader" scope="col">${esc(h)}</th>`).join('')}</tr></thead>
    <tbody role="rowgroup">${rows.join('')}</tbody></table>`;
}

export function results(items: Result[], view?: string, quick?: string) {
  if (!items.length)
    return '<p class="none">No matching records. Try a shorter search or <button data-clear>clear the filters</button>.</p>';
  return view === 'table' ? table(items) : items.map((r) => card(r, quick === 'open')).join('');
}

export function preview(r: Result) {
  const body =
    r.kind === 'claims'
      ? `<h2>${esc(r.title)}</h2><div class="info">${status(r)} · ${review(r)}</div>
    <p>${esc(r.intro)}</p>${r.advance ? `<p class="delta">${esc(r.advance)}</p>` : ''}
    ${r.scan ? thumb(r) : ''}${r.reasoning ? `<p>${esc(r.reasoning)}</p>` : ''}
    <h3>What remains unproven</h3><p>${esc(r.limit)}</p>
    ${r.open && r.open !== r.limit ? `<p>${esc(r.open)}</p>` : ''}
    <details><summary>Full statement</summary><p>${esc(r.statement)}</p></details>`
      : `<h2>${esc(r.form)} · ${esc(date(r.date))}</h2><p class="info">${status(r)}</p>
    ${r.scan ? thumb(r) : ''}${r.quote ? `<blockquote>${quote(r)}</blockquote>` : '<p>No transcription recorded.</p>'}
    <p class="imprint"><i>${esc(r.publication)}</i> ${esc(r.page)} · ${external(r.archive, 'Open archive')}</p>
    <p>${esc(r.gloss)}</p>${r.note ? `<p>${esc(r.note)}</p>` : ''}`;
  const target = r.kind === 'claims' ? 'citations' : 'claims';
  return `<div class="kicker">${esc(r.word)} · ${esc(r.id)} ${tag(r)}</div>
    <div class="links"><a href="${full(r)}">Full ${r.kind === 'claims' ? 'claim' : 'citation'} record →</a>${linked(r)}</div>
    <div class="info">${label(r)}</div>${body}
    ${r.links.length ? `<h3>${target === 'claims' ? 'Claims using this source' : 'Sources for this claim'}</h3>` : ''}
    ${r.links
      .map(
        (
          l,
        ) => `<div class="reference"><small>${esc(l.id)} · ${EVIDENCE_RELATIONSHIP_LABELS[l.role]} ${target === 'claims' ? 'this claim' : 'the claim'}</small>
      <a href="/${target}/${esc(l.id.toLowerCase())}/">${esc(l.label)}</a></div>`,
      )
      .join('')}`;
}

type Page = ReturnType<typeof pageWindow>;
export function range(kind: IndexKind, total: number, p: Page) {
  return total
    ? `<b>${p.start + 1}–${p.end}</b> of <b>${total.toLocaleString('en-US')}</b> ${total === 1 ? kind.slice(0, -1) : kind}`
    : 'No matches';
}

export function pager(kind: IndexKind, p: Page, params?: URLSearchParams) {
  if (p.pages === 1) return '';
  function link(n: number, text: string) {
    if (n < 1 || n > p.pages) return `<span>${text}</span>`;
    const query = new URLSearchParams(params);
    if (n > 1) query.set('page', String(n));
    else query.delete('page');
    const suffix = params ? (query.size ? '?' + query : '') : n === 1 ? '' : 'page/' + n + '/';
    return `<a href="/${kind}/${esc(suffix)}" data-page="${n}">${text}</a>`;
  }
  return `${link(p.page - 1, '← Previous')}<span>Page ${p.page} of ${p.pages}</span>${link(p.page + 1, 'Next →')}`;
}
