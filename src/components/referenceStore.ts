import { previewPackKey, type PreviewReference } from '../lib/referencePreview';

// Cases already carry their reading material. Other pages fetch only the
// relevant group, sharing both pending requests and completed records.
export function createReferenceStore() {
  const records = new Map<string, PreviewReference>();
  const templates = new Map<string, HTMLTemplateElement>();
  const pending = new Map<string, Promise<void>>();

  function ingest(doc: Document) {
    const data = doc.getElementById('inline-ref-data');
    if (!data) return;
    const items: Record<string, PreviewReference> = JSON.parse(data.textContent!);
    for (const item of Object.values(items)) {
      if (item.kind === 'claim') {
        const template = doc.getElementById('preview-' + item.slug);
        if (!(template instanceof HTMLTemplateElement)) continue;
        templates.set(item.slug, template);
      }
      records.set(item.slug, item);
    }
  }
  ingest(document);

  async function load(slug: string) {
    const key = previewPackKey(slug);
    if (!pending.has(key)) {
      const request = fetch(`/previews/${key}/`, { redirect: 'error' })
        .then(async response => {
          if (!response.ok) throw new Error('Preview unavailable');
          ingest(new DOMParser().parseFromString(await response.text(), 'text/html'));
        })
        .finally(() => pending.delete(key));
      pending.set(key, request);
    }
    await pending.get(key);
    if (!records.has(slug)) throw new Error('Missing reference');
  }

  return { records, templates, load };
}
