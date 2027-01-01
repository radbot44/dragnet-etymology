// The baseline's named source is authoritative. Pack keys can be historical
// placeholders, and notes after a semicolon can discuss a different dictionary.
export function authorityGroup(authority) {
  const name = String(authority).split(';')[0].trim();
  const oed = /^oed(?:\d+)?\b|^oxford english dictionary\b/i.test(name);
  const mw = /^merriam[- ]webster\b|^m-w\b/i.test(name);
  if (oed && /[&/]\s*(?:merriam[- ]webster|m-w)\b/i.test(name)) return 'both';
  return oed ? 'oed' : mw ? 'mw' : 'other';
}

export function checkDictionary(b, label, errors, comparison = false) {
  const group = authorityGroup(b.authority);
  const url = URL.canParse(b.url) ? new URL(b.url) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password) {
    errors.push(label + ': invalid dictionary URL');
    return;
  }
  const host = { oed: 'oed.com', mw: 'merriam-webster.com' }[group];
  if (group === 'both' || (host && url.hostname.replace(/^www\./, '') !== host)) {
    errors.push(label + ': provide one URL matching each named dictionary');
  }
  if (host && url.pathname.startsWith('/dictionary/')) {
    const key = text => text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
    let target;
    try { target = decodeURIComponent(url.pathname.slice(12)).split('_')[0]; } catch { target = ''; }
    if (!target || key(target) !== key(String(b.entry).split(',')[0])) {
      errors.push(label + ': dictionary URL does not identify the supplied entry');
    }
  } else if (host && comparison) {
    errors.push(label + ': a dictionary comparison requires the entry URL, not a search page');
  }
}

// Offline invariants for source readings. Network retrieval and reading the
// actual type belong to the independent reviewer, never the build machine.
const clean = value => typeof value === 'string' ? value.normalize('NFC').replace(/\s+/gu, ' ').trim() : '';
const year = value => Number.isInteger(value) && value >= 1000 && value <= 2999;
const page = /\b(?:pp?\.|pages?\b)\s*(\d+[a-z]?|[ivxlcdm]+)\b/i;
const folio = /\b(?:fols?\.|folios?\b|f\.)\s*(\d+[rv]?)\b/i;
const column = /\b(?:cols?\.|columns?\b)\s*(\d+)\b/i;
const volume = /\b(?:vol\.?|volume)\s+([ivxlcdm]+|\d+)\b/i;
const kinds = {page, folio, entry: null, section: null, unpaginated: null};
const allowed = new Set(['url','locator_kind','locator','scan_index','printed_year','excerpt',
  'volume','date_basis','witness_year','dictionary','edition','corrected_from']);
const iaHost = url => /^(?:www\.)?archive\.org$/i.test(url.hostname);
const captures = (re, s) => [...clean(s).matchAll(new RegExp(re,'gi'))].map(m => m[1].toLowerCase());
const captured = (re, s) => clean(s).match(re)?.[1]?.toLowerCase();
const iaLeaf = url => url.pathname.match(/\/page\/n(\d+)(?:\/|$)/)?.[1];

export function sourceIssues(citation, required = false) {
  if (!citation || typeof citation !== 'object' || Array.isArray(citation)) return ['Invalid citation record'];
  const c = citation;
  const errors = [];
  const fail = message => errors.push((c.id || 'citation') + ': ' + message);
  if ('masthead_date_verified' in c && typeof c.masthead_date_verified !== 'boolean')
    fail('masthead_date_verified must be a JSON boolean');
  if (c.scan?.rights_cleared !== undefined && typeof c.scan.rights_cleared !== 'boolean')
    fail('scan.rights_cleared must be a JSON boolean');
  const verified = c.verification_level && c.verification_level !== 'discovered';
  const primary = c.record_type === 'attestation' || !!c.scan?.hosted_path;
  if (required && verified && authority(c.source_publication) && !c.source_check?.dictionary)
    fail('identify the inspected dictionary and edition in source_check');
  if (required && verified && c.record_type === 'attestation' && c.masthead_date_verified !== true)
    fail('verified attestation requires masthead_date_verified=true');
  const s = c.source_check;
  if (s === undefined && !(required && verified && primary)) return errors;
  if (!s || typeof s !== 'object' || Array.isArray(s)) {
    fail('supply source_check from the inspected original before freezing evidence');
    return errors;
  }
  for (const key of Object.keys(s)) if (!allowed.has(key)) fail('unknown source_check field ' + key);
  let url;
  try { url = new URL(s.url); } catch {}
  if (!url || url.protocol !== 'https:' || url.username || url.password || s.url !== c.source_url)
    fail('source_check.url must be the exact HTTPS source_url opened by the reviewer');
  if (url && iaHost(url)) {
    const leaf = iaLeaf(url);
    if (!url.pathname.startsWith('/details/') || leaf === undefined || !Number.isSafeInteger(s.scan_index) || Number(leaf) !== s.scan_index)
      fail('Internet Archive requires the inspected /page/n<index> link and matching numeric scan_index');
  }
  if (s.scan_index !== undefined && (!Number.isSafeInteger(s.scan_index) || s.scan_index < 0))
    fail('invalid scan_index');
  const loc = clean(s.locator);
  if (!loc || loc !== clean(c.page_and_column) || /^(?:n\/a|unknown|none|tbd)$/i.test(loc))
    fail('source_check.locator must match the inspected page_and_column');
  const leaf = captured(/\bn(\d+)\b/i, loc);
  if (leaf && Number(leaf) !== s.scan_index) fail('locator n-number conflicts with scan_index');
  if (typeof s.locator_kind !== 'string' || !Object.hasOwn(kinds, s.locator_kind) || (kinds[s.locator_kind] && !kinds[s.locator_kind].test(loc)) ||
      (page.test(loc) && s.locator_kind !== 'page') || (folio.test(loc) && s.locator_kind !== 'folio'))
    fail('distinguish printed page, folio, entry, section or unpaginated source in locator_kind');
  const vols = [c.source_publication, loc].map(t => captured(volume, t)).filter(Boolean);
  if (vols.some(v => v !== clean(s.volume).toLowerCase()) || (s.volume !== undefined && !clean(s.volume)))
    fail('supply the inspected volume as printed and reconcile the volume references');
  if (!year(s.printed_year) || s.printed_year !== c.publication_year ||
      (c.masthead_year != null && String(c.masthead_year) !== String(s.printed_year)))
    fail('inspected printed_year, publication_year and printed masthead_year must agree (keep catalog_year separate)');
  const earlier = s.date_basis !== undefined || s.witness_year !== undefined;
  if (earlier && (!['composition','entry','reprint','event'].includes(s.date_basis) ||
      !year(s.witness_year) || s.witness_year > s.printed_year))
    fail('a distinct witness_year needs a valid date_basis and cannot postdate the edition');
  const sortYear = Number(String(c.sort_date ?? '').match(/^(\d{4})(?:-|$)/)?.[1]);
  if (sortYear !== (s.witness_year ?? s.printed_year))
    fail('sort_date must use the printed year or explicitly distinguish the dated witness');
  const displayYears = clean(c.date_display).match(/\b\d{4}\b/g) ?? [];
  if (displayYears.length && !displayYears.some(y => [s.printed_year,s.witness_year].includes(Number(y))))
    fail('date_display does not identify the inspected year');
  if (s.date_basis === 'composition' && !/\b(?:glossary|compil\w*|manuscript|ms|composition|written)\b/i.test(c.date_display))
    fail('date_display must identify the manuscript or compilation date separately');
  if (s.date_basis === 'composition' && !displayYears.includes(String(s.printed_year)))
    fail('date_display must also give the printed edition year');
  const excerpt = clean(s.excerpt);
  const quote = clean(c.verbatim_quote);
  if (!excerpt || excerpt.length < Math.min(12,quote.length) || !quote.includes(excerpt))
    fail('source_check.excerpt must be a verbatim passage from the inspected quotation');
  if ((s.dictionary !== undefined || s.edition !== undefined) && (!clean(s.dictionary) || !clean(s.edition)))
    fail('a directly inspected dictionary requires dictionary and edition');
  if (authority(s.dictionary) && (s.locator_kind !== 'entry' || (url && iaHost(url))) && authority(c.source_publication) !== authority(s.dictionary))
    fail('scanned dictionary attribution must identify the dictionary in source_publication');
  if (s.dictionary && s.locator_kind === 'entry' && !(url && iaHost(url)))
    checkDictionary({authority:s.dictionary, entry:c.attested_form, url:s.url}, c.id, errors, true);
  if (s.corrected_from !== undefined && (!Array.isArray(s.corrected_from) ||
      s.corrected_from.some(v => clean(v).length < 4)))
    fail('corrected_from must list distinctive superseded readings');
  return errors;
}

const refs = /\bCERT-\d+-\d+[a-z]?\b/gi;
const namedDictionary = /\b(OED(?:\d| Online)?|Oxford English Dictionary|Merriam[- ]Webster)\b/i;
function authority(value) {
  const name = clean(value).match(namedDictionary)?.[0];
  return name && (/webster/i.test(name) ? 'Webster' : 'OED');
}
function assertsDictionary(text) {
  return namedDictionary.test(text) &&
    /\b(?:baseline|anchor\w*|relies on|rests on|derives? from|cites?|quotes?|first (?:records?|quot\w*)|dates?|opens? at|gives?|lists?)\b/i.test(text) &&
    !/\b(?:unverified|uninspected|unavailable|inaccessible|uncertain|cannot|would (?:determine|establish|require|show)|pending|not (?:yet |directly )*(?:verified|inspected|establish\w*|known))\b/i.test(text);
}

// Compare only locally attributable references. A year in a comparison or a
// second source in the same paragraph need not describe this citation.
function compareLocator(text, c, fail) {
  const s = c.source_check;
  if (!s) return;
  const locator = clean(s.locator);
  for (const [label, re] of [['page',page],['folio',folio],['column',column],['volume',volume],['scan',/\bn(\d+)\b/i]]) {
    const expected = label === 'volume' ? [clean(s.volume).toLowerCase()].filter(Boolean)
      : label === 'scan' ? [String(s.scan_index ?? '')].filter(Boolean) : captures(re,locator);
    const mentions = new Set(captures(re,text));
    // An introduction, title leaf or adjacent-page check may cite several locations.
    if (mentions.size !== 1) continue;
    const [actual] = mentions;
    if ((expected.length && !expected.includes(actual)) || (label === 'page' && s.locator_kind === 'folio') ||
        (label === 'folio' && s.locator_kind === 'page')) fail(c.id + ' conflicts with inspected ' + label + ' (' + actual + ')');
  }
}

export function publicationIssues({citations = [], claims = [], documents = {}, slip, required = true}) {
  const errors = citations.flatMap(c => sourceIssues(c, required));
  if (errors.length || (!required && !citations.some(c => c.source_check))) return errors;
  const byId = new Map(citations.map(c => [c.id, c]));
  const approved = new Set();
  const corrections = citations.flatMap(c => (c.source_check?.corrected_from ?? []).map(old => [c.id, clean(old)]));
  const checked = c => authority(c?.source_check?.dictionary);
  for (const c of citations) if (checked(c)) approved.add(checked(c));
  const fail = (where, issue) => errors.push(where + ': ' + issue);
  function inspect(where, text, candidate, authorities = approved) {
    if (!clean(text)) return;
    const caveat = where.endsWith('.does_not_establish');
    if (!caveat && namedDictionary.test(text)) {
      for (const sentence of text.split(/(?<=[.!?])\s+(?=[A-Z])/)) {
        if (assertsDictionary(sentence) && [...sentence.matchAll(new RegExp(namedDictionary,'gi'))]
            .some(m => !authorities.has(authority(m[0]))))
          fail(where,'dictionary attribution requires a directly inspected entry and edition');
      }
    }
    if (!caveat && /\b(?:the first ever|first (?:ever )?(?:printed |published )?(?:use|occurrence|attestation) (?:in English|anywhere)|earliest (?:use|attestation) ever)\b/i.test(text)
        && !/\b(?:found|located|searched|examined|within|cannot|not|unknown)\b/i.test(text))
      fail(where,'bound priority to the sources searched');
    const ids = new Set((text.match(refs) ?? []).map(x => x.toUpperCase()));
    const c = ids.size > 1 ? null : ids.size ? byId.get([...ids][0]) : candidate;
    if (c?.source_check) {
      // Compare printed locators in the prose, not the path of a related
      // external link (for instance, a separately linked introduction).
      compareLocator(text.replace(/https?:\/\/[^\s)]+/gi,''),c,msg => fail(where,msg));
      const imprint = text.match(/\b(?:printed in|published in|edition of|imprint of)\s+(\d{4})\b/i);
      if (imprint && Number(imprint[1]) !== c.source_check.printed_year)
        fail(where,c.id + ' conflicts with printed edition year');
      if (!caveat && c.source_check.date_basis === 'composition' &&
          /\b(?:entry|headword|word)\s+(?:itself\s+)?(?:dates? (?:to|from)|was (?:written|added|entered) in|is dated)\b/i.test(text))
        fail(where,c.id + ' compilation date cannot date an individual entry');
    }
    for (const [id,old] of corrections)
      if (clean(text).toLowerCase().includes(old.toLowerCase()))
        fail(where,id + ' still uses superseded reading “' + old + '”');
  }
  for (const claim of claims) {
    if (!claim || claim.lifecycle_status === 'superseded' || claim.lifecycle_status === 'withdrawn') continue;
    const edges = Array.isArray(claim.evidence) ? claim.evidence : [];
    const linked = edges.map(e => byId.get(e.ref)).filter(Boolean);
    const sources = new Set(linked.map(checked).filter(Boolean));
    const baseline = claim.antedating_baseline;
    if (baseline?.inspection_mode === 'directly_inspected' && clean(baseline.authority) && clean(baseline.entry_and_sense) &&
        clean(baseline.edition_or_revision) && clean(baseline.source_url_or_ref)) {
      const name = authority(baseline.authority);
      const ref = byId.get(baseline.source_url_or_ref);
      if (ref) {
        const s = ref.source_check;
        if (!linked.includes(ref) || !s?.dictionary || s.edition !== baseline.edition_or_revision ||
            (name ? name !== checked(ref) : s.dictionary !== baseline.authority))
          fail(claim.id,'dictionary reference must match a linked inspected edition');
      } else if (!slip) {
        checkDictionary({authority:baseline.authority, entry:baseline.entry_and_sense,
          url:baseline.source_url_or_ref}, claim.id, errors, true);
      }
      if (name) { sources.add(name); approved.add(name); }
    } else if (claim.assessment === 'supported' && (claim.type === 'antedating' ||
        (baseline?.advancing_citation_ref && baseline.comparison_kind !== 'earliest_in_search_scope'))) {
      fail(claim.id,'an advance requires the directly inspected dictionary, entry, edition and source');
    }
    const primary = linked.length === 1 ? linked[0] : null;
    for (const [key,value] of Object.entries({statement:claim.statement, rationale:claim.rationale,
      short_label:claim.short_label, ...claim.evidence_boundary,
      limitations:claim.limitations?.join(' '), resolution:claim.resolution_criteria?.join(' ')}))
      inspect(claim.id + '.' + key,value,primary,sources);
    for (const edge of edges) for (const field of ['reason','witness_note'])
      inspect(claim.id + '/' + edge.ref + '.' + field,edge[field],byId.get(edge.ref),sources);
  }
  for (const c of citations) {
    for (const field of ['short_gloss','linguistic_note','analysis_notes'])
      inspect(c.id + '.' + field,c[field],c);
  }
  if (slip) inspect('slip.sense_gloss',slip.sense_gloss,citations.length === 1 ? citations[0] : null);
  for (const [name,doc] of Object.entries(documents)) {
    if (!doc) continue;
    const {body, data = {}} = typeof doc === 'string' ? {body:doc} : doc;
    const seen = new WeakSet();
    function walk(value, key, inherited) {
      if (!value || typeof value !== 'object') return inspect(key,value,inherited);
      if (seen.has(value)) return;
      seen.add(value);
      if (Array.isArray(value)) return value.forEach((item,i) => walk(item,key+'['+i+']',inherited));
      const c = byId.get(String(value.certId ?? '').toUpperCase()) ?? inherited;
      if (c?.source_check) {
        const check = c.source_check;
        for (const field of ['url','archiveUrl']) if (value[field] && value[field] !== check.url)
          fail(key,c.id + ' stale ' + field);
        if (/^[\p{L}-]+$/u.test(clean(value.form)) && clean(c.attested_form) &&
            ![c.attested_form,c.verbatim_quote].some(t => clean(t).toLowerCase().includes(clean(value.form).toLowerCase())))
          fail(key,c.id + ' stale form');
        const years = [check.printed_year,check.witness_year];
        for (const field of ['year','date','dateDisplay']) {
          const date = String(value[field] ?? '').match(/^(?:c\.?\s*)?(\d{4})(?:$|[- /,(])/);
          if (date && !String(value[field]).match(/[–—-]\s*\d{4}/) && !years.includes(Number(date[1]))) fail(key,c.id + ' stale ' + field);
        }
        const baselineName = authority(value.source ?? value.label);
        if (value.isBaseline && baselineName && checked(c) !== baselineName)
          fail(key,c.id+' missing inspected dictionary baseline');
      }
      for (const [k,v] of Object.entries(value)) walk(v,key+'.'+k,c);
    }
    walk(data,name,null);
    for (const [i,line] of String(body ?? '').split(/\r?\n/).entries()) {
      const where = name + ' line ' + (i+1);
      if (name === 'audit_report.md' && /^\s*Superseded:/i.test(line)) continue;
      inspect(where,line);
      for (const [,label,id] of line.matchAll(/\[([^\]]+)\]\(\/citations\/(cert-\d+-\d+[a-z]?)\/?\)/gi))
        inspect(where,label,byId.get(id.toUpperCase()));
    }
  }
  return [...new Set(errors)];
}
