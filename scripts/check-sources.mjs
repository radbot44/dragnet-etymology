import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { publicationIssues, sourceIssues } from '../src/lib/sourceChecks.mjs';

function readInput(args) {
  if (!args.length) return JSON.parse(readFileSync(0, 'utf8'));
  if (args[0] !== '--ledger' || !args[1] || ![2,4].includes(args.length) ||
      (args.length === 4 && args[2] !== '--artifacts'))
    throw new Error('Usage: node scripts/check-sources.mjs --ledger FILE [--artifacts DIR]');
  const raw = JSON.parse(readFileSync(args[1], 'utf8'));
  const citations = Array.isArray(raw) ? raw : raw.citations;
  if (!Array.isArray(citations) || !citations.length) throw new Error('Expected a nonempty citation ledger');
  const input = {citations, required:true};
  if (args[3]) {
    const dir = args[3];
    if (!statSync(dir).isDirectory()) throw new Error('Expected an artifacts directory');
    input.claims = readFileSync(join(dir,'claims.json'), 'utf8');
    input.documents = {};
    for (const name of ['case.md','article.md','monograph.md','oed_slips.md','audit_report.md']) {
      if (existsSync(join(dir,name))) input.documents[name] = readFileSync(join(dir,name),'utf8');
    }
  }
  return input;
}

const input = readInput(process.argv.slice(2));
let issues;
if (input.entries) {
  issues = input.entries.flatMap(slip => publicationIssues({citations:slip.citations, claims:slip.claims, slip, required:true}));
} else if (input.documents) {
  const { caseSourceIssues } = await import('../src/lib/publicationChecks.mjs');
  issues = caseSourceIssues(input.citations, input.claims, input.documents);
} else {
  issues = input.citations.flatMap(c => sourceIssues(c, input.required));
}
if (issues.length) {
  console.error(issues.join('\n'));
  process.exitCode = 1;
} else if (process.argv.length > 2) {
  console.log('SOURCE_CHECKS_PASSED', input.citations.length, 'citations', Object.keys(input.documents ?? {}));
}
