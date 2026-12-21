import type { CitationRecord } from './ledgers';

export function esc(value: unknown) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function external(url: string, label: string) {
  return /^https?:\/\//i.test(url)
    ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>` : esc(label);
}

// Prefer the literal form. Some records normalize a plural, omit an editorial
// [sic], or join a compound printed with a space. Return the original span.
export function quotation(c: CitationRecord) {
  const text = c.verbatim_quote;
  const letters = c.attested_form.replace(/\[sic\]/gi, '').match(/[\p{L}\p{N}]/gu);
  const literal = c.attested_form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = letters?.join(String.raw`(?:[\s\p{Pd}."'“”‘’|]|\[sic\])*`);
  const find = (expr: string) => new RegExp(`(?<![\\p{L}\\p{N}])${expr}(?![\\p{L}\\p{N}])`, 'iu').exec(text);
  const match = find(literal) ?? (pattern && find(pattern + '(?:es|s)?'));
  if (!match) return { html: esc(text), form: c.attested_form };
  const html = esc(text.slice(0, match.index)) + '<mark>' + esc(match[0]) + '</mark>'
    + esc(text.slice(match.index + match[0].length));
  return { html, form: match[0] };
}

export function scan(c: CitationRecord, options: { crop?: number[]; slipPlate?: boolean; caption?: string } = { slipPlate: true }) {
  const path = c.scan?.hosted_path;
  if (!path) return '';
  const { crop, slipPlate, caption } = options;
  // Story excerpt coordinates are expressed on a 1200px-wide copy of the plate.
  const style = crop ? ` style="--clip-width:${120000 / crop[2]}%;--clip-x:${-100 * crop[0] / crop[2]}%;--clip-y:${-100 * crop[1] / crop[3]}%;--clip-ratio:${crop[2] / crop[3]}"` : '';
  return `<figure class="w-scan"${style} data-layout="${crop ? 'excerpt' : slipPlate ? 'slip' : 'full'}">
    <div class="scan-bar">
      <div class="w-tabs" role="group" aria-label="Scan view" hidden>
        <button type="button" data-crop="clipping" aria-pressed="true">Clipping</button>
        <button type="button" data-crop="full" aria-pressed="false">Full scan</button>
      </div>
      <a class="zoom-link" href="${esc(path)}" aria-haspopup="dialog">Zoom scan</a>
    </div>
    <a class="plate-link" href="${esc(path)}" aria-haspopup="dialog" aria-label="Zoom scan from ${esc(c.date_display)}">
      <img src="${esc(path)}" width="2400" height="1650" alt="Archival scan of ${esc(c.attested_form)} in ${esc(c.source_publication)}" />
    </a>
    <figcaption>${caption ?? `${c.masthead_date_verified ? 'Printed date verified' : 'Masthead check pending'} · ${c.verification_level === 'agent_verified' ? 'AI-verified citation' : esc(c.verification_level.replace(/_/g,' '))}`}</figcaption>
  </figure>`;
}
