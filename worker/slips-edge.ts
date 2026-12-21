/**
 * worker/slips-edge.ts — Zero-File Edge SSR Permalinks & API for Block-Sharded `/slips`
 * -------------------------------------------------------------------------------------
 * Serves `/slips/<slug>/`, `/citations/cert-20xxx-.../`, `/claims/clm-20xxx-.../`,
 * and `GET /api/v1/slips` directly from block-sharded `public/slips/packs/pack-XXXXX.json`
 * static assets in O(1) arithmetic without adding per-word HTML files to `./dist`.
 */

import type { Env } from './index.ts';

interface SlipCatalogRow {
  n: number;
  slug: string;
  hw: string;
  pos: string;
  form: string;
  gloss: string;
  date: string;
  date_disp: string;
  year: number | null;
  pub: string;
  page: string;
  quote: string;
  src_url: string;
  oed_base: string | null;
  oed_adv: string | null;
  oed_yrs: number | null;
  mw_base: string | null;
  mw_adv: string | null;
  mw_yrs: number | null;
  best_yrs: number;
  best_auth: string;
  rungs: number | null;
  cohort: string;
  ver: string;
  rev: string;
  cert: string;
  clm: string;
  scan: string | null;
  pack: string;
}

interface SlipCatalog {
  schema_version: string;
  generated_at: string;
  counts: Record<string, number>;
  slips: SlipCatalogRow[];
}

function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let _cachedCatalog: { etag: string; data: SlipCatalog; bySlug: Map<string, SlipCatalogRow> } | null = null;
const _packCache = new Map<string, { etag: string; data: Record<string, any> }>();

async function loadEdgeCatalog(originUrl: URL, env: Env): Promise<{ data: SlipCatalog; bySlug: Map<string, SlipCatalogRow> } | null> {
  const assetUrl = new URL('/slips/catalog.min.json', originUrl.origin);
  const resp = await env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET' }));
  if (!resp.ok) return null;
  const etag = resp.headers.get('ETag') || '';
  if (_cachedCatalog && etag && _cachedCatalog.etag === etag) {
    return _cachedCatalog;
  }
  const data = (await resp.json()) as SlipCatalog;
  const bySlug = new Map<string, SlipCatalogRow>();
  for (const row of data.slips ?? []) {
    bySlug.set(row.slug, row);
  }
  _cachedCatalog = { etag, data, bySlug };
  return _cachedCatalog;
}

async function loadEdgePack(packId: string, originUrl: URL, env: Env): Promise<Record<string, any> | null> {
  if (!/^pack-\d{5,}$/.test(packId)) return null;
  const assetUrl = new URL(`/slips/packs/${packId}.json`, originUrl.origin);
  const resp = await env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET' }));
  if (!resp.ok) return null;
  const etag = resp.headers.get('ETag') || '';
  const hit = _packCache.get(packId);
  if (hit && etag && hit.etag === etag) return hit.data;
  const data = (await resp.json()) as Record<string, any>;
  if (_packCache.size > 32) _packCache.clear();
  _packCache.set(packId, { etag, data });
  return data;
}

interface SlipPage {
  title: string;
  description: string;
  canonicalUrl: string;
  ogImage?: string | null;
  pubDateIso: string;
  keywords: string[];
  bodyHtml: string;
}

async function renderShellHtml(opts: SlipPage, url: URL, env: Env): Promise<Response> {
  const ogImgTag = opts.ogImage
    ? `<meta property="og:image" content="${esc(opts.ogImage)}" /><meta name="twitter:card" content="summary_large_image" />`
    : `<meta name="twitter:card" content="summary" />`;

  const head = `
  <title>${esc(opts.title)}</title>
  <meta name="description" content="${esc(opts.description)}" />
  <link rel="canonical" href="${esc(opts.canonicalUrl)}" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="${esc(opts.title)}" />
  <meta property="og:description" content="${esc(opts.description)}" />
  <meta property="og:url" content="${esc(opts.canonicalUrl)}" />
  ${ogImgTag}
  <meta name="citation_title" content="${esc(opts.title)}" />
  <meta name="citation_author" content="Callahan, Joshua" />
  <meta name="citation_publication_date" content="${esc(opts.pubDateIso.replace(/-/g, '/'))}" />
  <meta name="citation_journal_title" content="DRAgNEt — Deep Research Agent Network for Etymology" />
  <meta name="citation_public_url" content="${esc(opts.canonicalUrl)}" />
  <meta name="keywords" content="${esc(opts.keywords.join(', '))}" />
`;
  // Keep the hashed Astro assets and dialog in the same deployment as the
  // static pages. Never substitute data as a replacement pattern ($&, $1...).
  const layout = await env.ASSETS.fetch(new Request(new URL('/previews/slip/', url)));
  if (!layout.ok) throw new Error('Missing slip layout');
  const html = (await layout.text()).replace(
    /<template id="slip-(head|content)"><\/template>/g,
    (_, slot) => slot === 'head' ? head : opts.bodyHtml
  );

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=3600',
    },
  });
}

function renderSlipEntryPage(entry: Record<string, any>, packId: string, canonicalOrigin: string): SlipPage {
  const cits: Record<string, any>[] = Array.isArray(entry.citations) ? entry.citations : [];
  const clms: Record<string, any>[] = (entry.claims || []).filter((c: any) => c.lifecycle_status === 'active');
  const primaryCit = cits.find((c) => c.record_type === 'attestation') || cits[0] || {};
  const st = entry.staircase_telemetry || null;
  const canonicalUrl = `${canonicalOrigin}/slips/${entry.slug}/`;
  const ogImage = primaryCit.scan?.hosted_path ? `${canonicalOrigin}${primaryCit.scan.hosted_path}` : null;

  const baselineBadges = clms
    .filter((c) => c.antedating_baseline)
    .map(
      (c) =>
        `<span class="pill">−${esc(c.antedating_baseline.computed_advance_display)} vs. ${esc(c.antedating_baseline.authority)} (${esc(c.antedating_baseline.baseline_date)})</span>`
    )
    .join(' ');

  const oedSlipLines = [
    `Box 1 (Word or phrase): ${entry.headword}, ${entry.pos} (attested form: "${primaryCit.attested_form}")`,
    `Box 2 (Date of quotation): ${primaryCit.date_display} (${primaryCit.sort_date})`,
    `Box 3 (Full text of quotation): "${primaryCit.verbatim_quote}"`,
    `Box 4 (Bibliographical details): ${primaryCit.source_publication}, ${primaryCit.date_display}, ${primaryCit.page_and_column}. Scan: ${primaryCit.source_url}`,
    `Box 5 (Notes & baseline comparison): ${clms
      .filter((c) => c.antedating_baseline)
      .map((c) => `${c.antedating_baseline.authority} (${c.antedating_baseline.entry_and_sense}, ${c.antedating_baseline.baseline_date}) antedated by ${c.antedating_baseline.computed_advance_display} [${c.id}]`)
      .join('; ')}. Permalink: ${canonicalUrl}`,
  ].join('\n');

  const claimsHtml = clms
    .map((clm) => {
      const ab = clm.antedating_baseline;
      const rev = (clm.reviews || [])[clm.reviews.length - 1] || null;
      return `<div class="card">
        <div style="display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin-bottom: 0.45rem;">
          <a href="/claims/${esc(clm.slug)}/" style="font-family: var(--font-mono); font-weight: 700;">${esc(clm.id)}</a>
          <span class="pill">${esc(clm.assessment)}</span>
          <span class="tag">${esc(String(clm.review_status || '').replace(/_/g, ' '))}</span>
          ${ab ? `<span class="tag">Baseline: ${esc(ab.authority)} (${esc(ab.baseline_date)})</span>` : ''}
        </div>
        <h3 style="font-family: var(--font-serif); margin: 0.2rem 0 0.45rem; font-size: 1.18rem;">${esc(clm.short_label)}</h3>
        <p style="margin: 0 0 0.5rem; font-size: 0.94rem;">${esc(clm.statement)}</p>
        <div class="boundary">
          <div><strong>Establishes:</strong> ${esc(clm.evidence_boundary?.establishes)}</div>
          <div><strong>Does not establish:</strong> ${esc(clm.evidence_boundary?.does_not_establish)}</div>
          <div><strong>Remaining uncertainty:</strong> ${esc(clm.evidence_boundary?.remaining_uncertainty)}</div>
        </div>
        <div style="margin-top: 0.6rem; font-family: var(--font-mono); font-size: 0.76rem; color: var(--ink-muted); display: flex; flex-wrap: wrap; gap: 0.5rem 1.2rem;">
          <span>SHA-256: <code>${esc(clm.content_fingerprint)}</code></span>
          ${rev ? `<span>Review: <code>${esc(rev.review_id)}</code> (${esc(rev.recommendation)} by ${esc(rev.reviewer_id)}, ${esc(rev.review_date)})</span>` : ''}
          ${ab?.source_url_or_ref ? `<a href="${esc(ab.source_url_or_ref)}" target="_blank" rel="noopener noreferrer">${esc(ab.authority)} entry ↗</a>` : ''}
        </div>
      </div>`;
    })
    .join('');

  const extraCitationsHtml =
    cits.length > 1
      ? `<section style="margin-top: 1.5rem;">
          <h2 style="font-family: var(--font-serif); font-size: 1.35rem;">All Evaluated Slip Citations (${cits.length})</h2>
          ${cits
            .map(
              (c) => `<div class="card">
                <div style="font-family: var(--font-mono); font-size: 0.8rem; margin-bottom: 0.35rem;">
                  <a href="/citations/${esc(c.slug)}/"><strong>${esc(c.id)}</strong></a> · ${esc(c.date_display)} · <span class="tag">${esc(c.record_type)}</span> · <span class="tag">${esc(c.verification_level)}</span>
                </div>
                <div><strong>${esc(c.source_publication)}</strong> (${esc(c.page_and_column)}) — “${esc(c.verbatim_quote)}”</div>
                <div style="margin-top: 0.35rem; font-size: 0.84rem;"><a href="${esc(c.source_url)}" target="_blank" rel="noopener noreferrer">Open archival source ↗</a>${c.scan?.hosted_path ? ` · <a href="${esc(c.scan.hosted_path)}" aria-haspopup="dialog" target="_blank" rel="noopener noreferrer">Zoom scan</a>` : ''}</div>
              </div>`
            )
            .join('')}
        </section>`
      : '';

  const bodyHtml = `
    <nav style="font-size: 0.86rem; color: var(--ink-muted); margin-bottom: 1rem;">
      <a href="/slips/">← All Antedating Slips</a>
      <span> · </span>
      <span>${esc(entry.slip_id)}</span>
      <span> · </span>
      <a href="/slips/packs/${esc(packId)}.json" target="_blank" rel="noopener noreferrer">Raw Pack JSON (${esc(packId)}.json)</a>
    </nav>

    <div class="kicker">${esc(entry.slip_id)} · ${esc(entry.target_id)} · Primary-Ink Verified Antedating Slip</div>
    <h1>${esc(entry.headword)} <span style="font-weight: 400; font-style: italic; font-size: 0.72em; color: var(--ink-muted);">(${esc(entry.pos)})</span></h1>
    <p style="font-size: 1.05rem; color: var(--ink-muted); max-width: 72ch; margin: 0 0 0.75rem;">${esc(entry.sense_gloss)}</p>
    <div style="display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem;">${baselineBadges}</div>

    <div class="spread">
      <div class="card">
        <div class="kicker" style="margin-bottom: 0.5rem;">3-Panel Pre-1931 Archival Proof Plate (<a href="/citations/${esc(primaryCit.slug)}/">${esc(primaryCit.id)}</a>)</div>
        ${
          primaryCit.scan?.hosted_path
            ? `<a class="plate-link" href="${esc(primaryCit.scan.hosted_path)}" aria-haspopup="dialog" target="_blank" rel="noopener noreferrer">
                 <img src="${esc(primaryCit.scan.hosted_path)}" alt="3-panel archival proof plate for ${esc(entry.headword)} (${esc(primaryCit.date_display)})" />
               </a>
               <div style="font-size: 0.8rem; color: var(--ink-muted); margin-top: 0.45rem; display: flex; justify-content: space-between; flex-wrap: wrap;">
                 <span>2400×1650 RGB WebP · Printed masthead + column context + zoomed letterpress</span>
                 <a href="${esc(primaryCit.scan.hosted_path)}" aria-haspopup="dialog" target="_blank" rel="noopener noreferrer">Zoom scan</a>
               </div>`
            : `<p><a href="${esc(primaryCit.source_url)}" target="_blank" rel="noopener noreferrer">Open original archival page scan ↗</a></p>`
        }
      </div>

      <div class="card">
        <div class="kicker" style="margin-bottom: 0.5rem;">Diplomatic Transcription &amp; Provenance</div>
        <blockquote>“${esc(primaryCit.verbatim_quote)}”</blockquote>
        <dl>
          <dt>Attested Form</dt>
          <dd><strong>${esc(primaryCit.attested_form)}</strong></dd>
          <dt>Date</dt>
          <dd><strong>${esc(primaryCit.date_display)}</strong> (<code>${esc(primaryCit.sort_date)}</code>)</dd>
          <dt>Publication</dt>
          <dd>${esc(primaryCit.source_publication)} (${esc(primaryCit.page_and_column)})</dd>
          <dt>Masthead Gate</dt>
          <dd>${primaryCit.masthead_date_verified ? 'Printed masthead / running-head date verified on physical scan' : 'Pending'}</dd>
          <dt>Archival Scan</dt>
          <dd><a href="${esc(primaryCit.source_url)}" target="_blank" rel="noopener noreferrer">${esc(primaryCit.source_archive)} ↗</a></dd>
          ${
            st
              ? `<dt>Reverse Trawl</dt>
                 <dd>${st.pre1931_rungs ? `${esc(st.pre1931_rungs)} pre-1931 rungs` : 'Verified'}${st.second_witness_date ? ` · 2nd rung: ${esc(st.second_witness_date)}` : ''}${st.breakout_year ? ` · breakout: ${esc(st.breakout_year)}` : ''}</dd>`
              : ''
          }
        </dl>
        ${primaryCit.linguistic_note ? `<p style="font-size: 0.88rem; color: var(--ink-muted); margin: 0.8rem 0 0;"><strong>Philological note:</strong> ${esc(primaryCit.linguistic_note)}</p>` : ''}
      </div>
    </div>

    <section style="margin-top: 1.25rem;">
      <h2 style="font-family: var(--font-serif); font-size: 1.4rem; margin: 0 0 0.75rem;">Structured Claims &amp; Review Fingerprints (${clms.length})</h2>
      ${claimsHtml}
    </section>

    <section style="margin-top: 1.25rem;">
      <h2 style="font-family: var(--font-serif); font-size: 1.35rem; margin: 0 0 0.55rem;">Ready-to-Submit OED / ADS-L Box 1–5 Quotation Slip</h2>
      <pre class="oed-box">${esc(oedSlipLines)}</pre>
    </section>
    ${extraCitationsHtml}
  `;

  return {
    title: `${entry.headword} (${primaryCit.date_display}) — ${entry.slip_id} Antedating Slip | DRAgNEt`,
    description: `${primaryCit.short_gloss || entry.sense_gloss} (${primaryCit.source_publication}, ${primaryCit.date_display}). Verified in DRAgNEt.`,
    canonicalUrl,
    ogImage,
    pubDateIso: String(entry.updated_at || '2026-12-11'),
    keywords: [entry.headword, primaryCit.attested_form, entry.slip_id, primaryCit.id, 'antedating', 'historical lexicography'],
    bodyHtml,
  };
}

function renderSlipChildCitationPage(
  cit: Record<string, any>,
  entry: Record<string, any>,
  packId: string,
  canonicalOrigin: string
): SlipPage {
  const canonicalUrl = `${canonicalOrigin}/citations/${cit.slug}/`;
  const claims = (entry.claims || []).filter((claim: any) =>
    claim.evidence.some((edge: any) => edge.ref === cit.id));
  const ogImage = cit.scan?.hosted_path ? `${canonicalOrigin}${cit.scan.hosted_path}` : null;
  const bodyHtml = `
    <nav style="font-size: 0.86rem; color: var(--ink-muted); margin-bottom: 1rem;">
      <a href="/slips/${esc(entry.slug)}/">← Back to ${esc(entry.slip_id)} (${esc(entry.headword)})</a>
      <span> · </span>
      <a href="/slips/">Antedating Slips</a>
      <span> · </span>
      <a href="/slips/packs/${esc(packId)}.json" target="_blank" rel="noopener noreferrer">Raw Pack JSON</a>
    </nav>
    <div class="kicker">${esc(cit.id)} · ${esc(cit.record_type)} · ${esc(cit.verification_level)}</div>
    <h1>“${esc(cit.attested_form)}” — ${esc(cit.date_display)}</h1>
    <p style="font-size: 1.04rem; color: var(--ink-muted);">${esc(cit.short_gloss)}</p>
    <div class="spread">
      <div class="card">
        <div class="kicker" style="margin-bottom: 0.5rem;">Archival Proof Plate</div>
        ${
          cit.scan?.hosted_path
            ? `<a class="plate-link" href="${esc(cit.scan.hosted_path)}" aria-haspopup="dialog" target="_blank" rel="noopener noreferrer"><img src="${esc(cit.scan.hosted_path)}" alt="Proof plate for ${esc(cit.id)}" /></a>`
            : `<p><a href="${esc(cit.source_url)}" target="_blank" rel="noopener noreferrer">Open original archival scan ↗</a></p>`
        }
      </div>
      <div class="card">
        <div class="kicker" style="margin-bottom: 0.5rem;">Diplomatic Transcription</div>
        <blockquote>“${esc(cit.verbatim_quote)}”</blockquote>
        <dl>
          <dt>Headword Slip</dt>
          <dd><a href="/slips/${esc(entry.slug)}/"><strong>${esc(entry.headword)}</strong> (${esc(entry.slip_id)})</a></dd>
          ${claims.length ? `<dt>Referenced by</dt><dd>${claims.map((claim: any) =>
            `<a href="/claims/${esc(claim.slug)}/">${esc(claim.id)}</a>`).join(' · ')}</dd>` : ''}
          <dt>Publication</dt>
          <dd>${esc(cit.source_publication)} (${esc(cit.page_and_column)})</dd>
          <dt>Original Source</dt>
          <dd><a href="${esc(cit.source_url)}" target="_blank" rel="noopener noreferrer">${esc(cit.source_archive)} ↗</a></dd>
        </dl>
      </div>
    </div>
  `;
  return {
    title: `${cit.id}: "${cit.attested_form}" (${cit.date_display}) | DRAgNEt Slip Citation`,
    description: `${cit.short_gloss} — ${cit.source_publication} (${cit.date_display}).`,
    canonicalUrl,
    ogImage,
    pubDateIso: String(entry.updated_at || '2026-12-11'),
    keywords: [entry.headword, cit.id, cit.attested_form],
    bodyHtml,
  };
}

function renderSlipChildClaimPage(
  clm: Record<string, any>,
  entry: Record<string, any>,
  packId: string,
  canonicalOrigin: string
): SlipPage {
  const canonicalUrl = `${canonicalOrigin}/claims/${clm.slug}/`;
  const ab = clm.antedating_baseline;
  const rev = (clm.reviews || [])[clm.reviews.length - 1] || null;
  const bodyHtml = `
    <nav style="font-size: 0.86rem; color: var(--ink-muted); margin-bottom: 1rem;">
      <a href="/slips/${esc(entry.slug)}/">← Back to ${esc(entry.slip_id)} (${esc(entry.headword)})</a>
      <span> · </span>
      <a href="/slips/">Antedating Slips</a>
      <span> · </span>
      <a href="/slips/packs/${esc(packId)}.json" target="_blank" rel="noopener noreferrer">Raw Pack JSON</a>
    </nav>
    <div class="kicker">${esc(clm.id)} · ${esc(clm.type)} · ${esc(clm.assessment)}</div>
    <h1>${esc(clm.short_label)}</h1>
    <div class="card">
      <p style="margin-top: 0;">${esc(clm.statement)}</p>
      <p style="font-size: 0.9rem; color: var(--ink-muted);"><strong>Rationale:</strong> ${esc(clm.rationale)}</p>
      ${
        ab
          ? `<p style="font-family: var(--font-mono); font-size: 0.85rem;"><span class="pill">−${esc(ab.computed_advance_display)}</span> vs. <a href="${esc(ab.source_url_or_ref)}" target="_blank" rel="noopener noreferrer">${esc(ab.authority)} (${esc(ab.entry_and_sense)}, baseline ${esc(ab.baseline_date)}) ↗</a></p>`
          : ''
      }
      <div id="supporting-evidence">
        ${clm.evidence.map((edge: any) => {
          const label = edge.ref === ab?.advancing_citation_ref ? 'Advancing witness' : 'Evidence';
          const section = edge.ref.startsWith('CLM-') ? 'claims' : 'citations';
          return `<strong>${label}</strong> <a href="/${section}/${esc(edge.ref.toLowerCase())}/">${esc(edge.ref)}</a>`;
        }).join(' · ')}
      </div>
      <div class="boundary">
        <div><strong>Establishes:</strong> ${esc(clm.evidence_boundary?.establishes)}</div>
        <div><strong>Does not establish:</strong> ${esc(clm.evidence_boundary?.does_not_establish)}</div>
        <div><strong>Remaining uncertainty:</strong> ${esc(clm.evidence_boundary?.remaining_uncertainty)}</div>
      </div>
      <div style="margin-top: 0.75rem; font-family: var(--font-mono); font-size: 0.78rem; color: var(--ink-muted);">
        <div>Content Fingerprint (SHA-256): <code>${esc(clm.content_fingerprint)}</code></div>
        ${rev ? `<div>Pass-2 Review: <code>${esc(rev.review_id)}</code> (${esc(rev.recommendation)} by ${esc(rev.reviewer_id)}, model ${esc(rev.model_version)}, ${esc(rev.review_date)}) — ${esc(rev.findings)}</div>` : ''}
      </div>
    </div>
  `;
  return {
    title: `${clm.id}: ${clm.short_label} | DRAgNEt Slip Claim`,
    description: clm.statement,
    canonicalUrl,
    ogImage: null,
    pubDateIso: String(entry.updated_at || '2026-12-11'),
    keywords: [entry.headword, clm.id, 'antedating claim'],
    bodyHtml,
  };
}

export async function maybeHandleSlipEdgeRoute(
  request: Request,
  url: URL,
  env: Env,
  canonicalOrigin: string
): Promise<Response | null> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const pathname = url.pathname;

  // 1. Static /slips/, /slips/catalog.min.json, and /slips/packs/* pass straight to ASSETS
  if (
    pathname === '/slips' ||
    pathname === '/slips/' ||
    pathname === '/slips/index.html' ||
    pathname === '/slips/catalog.min.json' ||
    pathname.startsWith('/slips/packs/')
  ) {
    return null;
  }

  // 2. /slips/<slug>/ permalink
  const slipMatch = /^\/slips\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(pathname);
  if (slipMatch) {
    const slug = slipMatch[1];
    const cat = await loadEdgeCatalog(url, env);
    const row = cat?.bySlug.get(slug);
    if (row) {
      const pack = await loadEdgePack(row.pack, url, env);
      const entry = (pack?.entries || []).find((e: any) => e.slug === slug || e.slip_number === row.n);
      if (entry) {
        if (entry.status === 'withdrawn' && entry.promoted_to_case_slug) {
          return Response.redirect(`${canonicalOrigin}/cases/${entry.promoted_to_case_slug}/`, 301);
        }
        return renderShellHtml(renderSlipEntryPage(entry, row.pack, canonicalOrigin), url, env);
      }
    }
    // Check pack-20000 fallback if withdrawn & promoted (absent from published catalog)
    const fallbackPack = await loadEdgePack('pack-20000', url, env);
    const withdrawn = (fallbackPack?.entries || []).find((e: any) => e.slug === slug && e.status === 'withdrawn' && e.promoted_to_case_slug);
    if (withdrawn) {
      return Response.redirect(`${canonicalOrigin}/cases/${withdrawn.promoted_to_case_slug}/`, 301);
    }
    const notFoundResp = await env.ASSETS.fetch(new Request(new URL('/404.html', url.origin).toString()));
    return new Response(notFoundResp.body, { status: 404, headers: notFoundResp.headers });
  }

  // 3. /citations/cert-<N>-<seq>/ where N >= 20000 -> O(1) pack arithmetic!
  const certMatch = /^\/citations\/(cert-(\d{5,})-\d{3}[a-z]?)\/?$/i.exec(pathname);
  if (certMatch) {
    const certSlug = certMatch[1].toLowerCase();
    const slipNum = Number(certMatch[2]);
    if (slipNum >= 20000) {
      const packId = `pack-${Math.floor(slipNum / 100) * 100}`;
      const pack = await loadEdgePack(packId, url, env);
      const entry = (pack?.entries || []).find((e: any) => e.slip_number === slipNum && e.status === 'published_slip');
      const cit = (entry?.citations || []).find((c: any) => String(c.slug || '').toLowerCase() === certSlug);
      if (entry && cit) {
        return renderShellHtml(renderSlipChildCitationPage(cit, entry, packId, canonicalOrigin), url, env);
      }
      const nf = await env.ASSETS.fetch(new Request(new URL('/404.html', url.origin).toString()));
      return new Response(nf.body, { status: 404, headers: nf.headers });
    }
    return null;
  }

  // 4. /claims/clm-<N>-<seq>/ where N >= 20000 -> O(1) pack arithmetic!
  const clmMatch = /^\/claims\/(clm-(\d{5,})-\d{3})\/?$/i.exec(pathname);
  if (clmMatch) {
    const clmSlug = clmMatch[1].toLowerCase();
    const slipNum = Number(clmMatch[2]);
    if (slipNum >= 20000) {
      const packId = `pack-${Math.floor(slipNum / 100) * 100}`;
      const pack = await loadEdgePack(packId, url, env);
      const entry = (pack?.entries || []).find((e: any) => e.slip_number === slipNum && e.status === 'published_slip');
      const clm = (entry?.claims || []).find((c: any) => String(c.slug || '').toLowerCase() === clmSlug);
      if (entry && clm) {
        return renderShellHtml(renderSlipChildClaimPage(clm, entry, packId, canonicalOrigin), url, env);
      }
      const nf = await env.ASSETS.fetch(new Request(new URL('/404.html', url.origin).toString()));
      return new Response(nf.body, { status: 404, headers: nf.headers });
    }
    return null;
  }

  return null;
}

export async function handleSlipsRestQuery(url: URL, env: Env): Promise<Record<string, unknown>> {
  const cat = await loadEdgeCatalog(url, env);
  if (!cat) {
    return { counts: { published_slips: 0 }, slips: [] };
  }
  const q = (url.searchParams.get('query') || url.searchParams.get('q') || '').trim().toLowerCase();
  const auth = (url.searchParams.get('authority') || '').trim().toLowerCase();
  const minYrs = Number(url.searchParams.get('min_years') || 0);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 50), 1), 250);

  const filtered = cat.data.slips.filter((s) => {
    if (minYrs > 0 && s.best_yrs < minYrs) return false;
    if (auth === 'oed' && !(typeof s.oed_yrs === 'number' && s.oed_yrs > 0)) return false;
    if (auth === 'mw' && !(typeof s.mw_yrs === 'number' && s.mw_yrs > 0)) return false;
    if (q) {
      const hay = `${s.hw} ${s.form} ${s.gloss} ${s.pub} ${s.cert} ${s.clm}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return {
    schema_version: cat.data.schema_version,
    generated_at: cat.data.generated_at,
    counts: cat.data.counts,
    matched: filtered.length,
    slips: filtered.slice(0, limit),
  };
}
