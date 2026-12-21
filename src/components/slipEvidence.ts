import type { SlipPack } from '../lib/slips';
import type { SlipSource } from '../lib/slipEvidence';
import { renderWitnesses, esc } from '../lib/slipPresentation';
import { enhanceWitnesses } from './witnessControls';

const origin = new URL(document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? location.href).origin;
const packCache = new Map<string, Promise<SlipPack>>();

function fetchPack(packId: string) {
  const cached = packCache.get(packId);
  if (cached) return cached;
  const request = fetch(`/slips/packs/${encodeURIComponent(packId)}.json`)
    .then(response => {
      if (!response.ok) throw new Error('Missing slip pack');
      return response.json() as Promise<SlipPack>;
    })
    .catch(error => {
      packCache.delete(packId);
      throw error;
    });
  packCache.set(packId, request);
  return request;
}

export async function showEvidence(source: SlipSource, cell: HTMLTableCellElement) {
  cell.textContent = 'Loading evidence…';
  cell.setAttribute('aria-busy', 'true');
  try {
    const pack = await fetchPack(source.pack);
    if (!cell.isConnected) return;
    const entry = pack.entries.find(e => e.slug === source.slug && e.status === 'published_slip');
    if (!entry) throw new Error('Missing slip');
    cell.innerHTML = `<div class="slip-drawer">
      <a class="w-permalink" href="/slips/${esc(entry.slug)}/">Full slip · ${esc(entry.headword)} →</a>
      ${renderWitnesses(entry, source, origin)}
    </div>`;
    enhanceWitnesses(cell);
  } catch {
    const link = document.createElement('a');
    link.href = `/slips/${source.slug}/`;
    link.textContent = 'Open the full slip →';
    cell.replaceChildren('Unable to load the evidence. ', link);
  } finally {
    cell.removeAttribute('aria-busy');
  }
}
