import { load, JSON_SCHEMA } from 'js-yaml';
import { publicationIssues } from './sourceChecks.mjs';

// Same parser for the packer, importer, site and Worker, including deferred PRs.
export function caseSourceIssues(citations, raw, documents, required = true) {
  const parsed = {};
  try {
    const ledger = typeof raw === 'string' && raw ? JSON.parse(raw) : raw;
    for (const [name, text] of Object.entries(documents)) {
      if (!text) continue;
      const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
      parsed[name] = match ? {
        data: load(match[1], {schema: JSON_SCHEMA}) || {}, body: text.slice(match[0].length)
      } : {body:text};
    }
    return publicationIssues({citations, claims:ledger?.claims ?? [], documents:parsed, required});
  } catch (e) {
    return ['Invalid source reconciliation input: ' + e.message];
  }
}
