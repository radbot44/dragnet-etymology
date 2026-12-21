import { publishedRecords } from './publishedRecords';
import { resolveReferences } from './resolveReferences';
import { previewPackKey } from './referencePreview';

export function buildPreviewPacks() {
  const { citationById, claimBySlug } = publishedRecords();
  const groups = new Map<string, string[]>();
  for (const { slug } of [...citationById.values(), ...claimBySlug.values()]) {
    const key = previewPackKey(slug);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(slug);
  }
  // Reuse the case resolver so every claim travels with its own witnesses.
  return Array.from(groups, ([pack, slugs]) => ({
    pack,
    references: resolveReferences({ citationById, claimBySlug }, [], slugs),
  }));
}
