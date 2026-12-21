import fs from 'node:fs';
import path from 'node:path';

// Use the raw JSON in the repository and portable kits alike. Adding route
// metadata or computed review state here would change the source digests.
function* records(root, folder) {
  const dir = path.join(root, 'public', folder);
  if (!fs.existsSync(dir)) return;
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
    yield JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  }
}

export function* publishedSlipPacks(root) {
  for (const pack of records(root, 'slips/packs')) {
    yield { packId: pack.pack_id, entries: pack.entries.filter(e => e.status === 'published_slip') };
  }
}

export function editorialSources(root, includeClaims = false) {
  const citations = new Map();
  const claims = [];
  function collect(source) {
    for (const c of source.citations ?? []) {
      if (citations.has(c.id)) throw new Error('Duplicate citation ' + c.id);
      citations.set(c.id, c);
    }
    if (includeClaims) claims.push(...(source.claims ?? []));
  }
  for (const ledger of records(root, 'ledgers')) collect(ledger);
  if (includeClaims) for (const ledger of records(root, 'claims')) collect(ledger);
  for (const { entries } of publishedSlipPacks(root)) {
    for (const entry of entries) collect(entry);
  }
  return { citations, claims };
}
