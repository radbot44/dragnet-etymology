// Produce real links in the static HTML, including Markdown tables and inline
// code. Both reading modes use the same marker, independent of the link label.
const recordPath = /^\/(?:citations\/(cert-\d{3,}-\d{3}[a-z]?)|claims\/(clm-\d{3,}-\d{3}))\/?(?:[?#].*)?$/i;
const separator = /^\s*(?:\.\.|[–—,/-])\s*$/;

function labelText(node) {
  return node.type === 'text' ? node.value : node.children?.map(labelText).join('') ?? '';
}

function linkedRecord(node, monograph) {
  const href = node.properties.href;
  const record = recordPath.exec(href);
  if (record) return (record[1] ?? record[2]).toLowerCase();
  // A formatted archive link can include an entire source description.
  // Only associate it with a preview when the label identifies one record.
  if (!monograph || !/^https?:\/\//i.test(href)) return;
  const ids = new Set(labelText(node).toLowerCase().match(/\bcert-\d{3,}-\d{3}[a-z]?\b/g));
  if (ids.size === 1) return [...ids][0];
}

function linkText(value, context, slugs) {
  const nodes = [];
  let start = 0;
  for (const match of value.matchAll(/\b((?:CERT|CLM)-\d{3,}-)?(\d{3}[a-z]?)\b/gi)) {
    const [, prefix, number] = match;
    const before = value.slice(start, match.index);
    // A shortened endpoint or list item requires an immediately preceding
    // citation, e.g. `CERT-7400-408`..`418`. Never infer intervening records.
    if (!prefix && !(context.prefix && separator.test(context.gap + before))) continue;
    if (prefix) context.prefix = prefix;
    context.gap = '';
    const id = (context.prefix + number).toUpperCase();
    const slug = id.toLowerCase();
    const claim = id.startsWith('CLM-');
    if (claim && number.length !== 3) {
      context.prefix = null;
      continue;
    }
    slugs.add(slug);
    if (before) nodes.push({ type: 'text', value: before });
    nodes.push({
      type: 'element',
      tagName: 'a',
      properties: {
        href: `/${claim ? 'claims' : 'citations'}/${slug}/`,
        'data-inline-ref': slug,
        className: ['record-id'],
        ...(!prefix && { 'aria-label': id }),
      },
      children: [{ type: 'text', value: match[0] }],
    });
    start = match.index + match[0].length;
  }
  const tail = value.slice(start);
  if (tail) nodes.push({ type: 'text', value: tail });
  if (context.prefix) context.gap += tail;
  return nodes;
}

function transform(parent, monograph, slugs, context = {}) {
  parent.children = parent.children.flatMap((node) => {
    if (monograph && node.type === 'text') return linkText(node.value, context, slugs);
    // Backticks may surround each individual ID in a continuous list.
    if (node.tagName === 'code') {
      transform(node, monograph, slugs, context);
      return node;
    }
    context.prefix = null;
    if (node.tagName === 'a') {
      // Some monographs already link a CERT label directly to an archive.
      // Preserve that destination and never create a nested anchor.
      const slug = linkedRecord(node, monograph);
      if (slug) {
        node.properties['data-inline-ref'] = slug;
        slugs.add(slug);
      }
    } else if (node.children && !['pre', 'script', 'style', 'textarea'].includes(node.tagName)) {
      transform(node, monograph, slugs);
    }
    return node;
  });
}

export default function rehypeReferences() {
  return (tree, file) => {
    const { ledgerSlug, caseSlug } = file.data.astro.frontmatter;
    if (!ledgerSlug && !caseSlug) return;
    const slugs = new Set();
    transform(tree, Boolean(ledgerSlug), slugs);
    file.data.astro.frontmatter.inlineReferenceSlugs = [...slugs];
  };
}
