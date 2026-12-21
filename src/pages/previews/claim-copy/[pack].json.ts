import fs from 'node:fs';
import { publishedCopy } from '../../../lib/claimEditorial.mjs';
import type { SlipPack } from '../../../lib/slips';

// Serve only current, approved display fields. The Worker still resolves
// research records from the original, independently validated slip packs.
export function getStaticPaths() {
  const editorial = publishedCopy(process.cwd());
  return fs.readdirSync('public/slips/packs').filter(f => /^pack-\d+\.json$/.test(f)).map(file => {
    const pack: SlipPack = JSON.parse(fs.readFileSync('public/slips/packs/' + file, 'utf8'));
    const claims = pack.entries.filter(e => e.status === 'published_slip').flatMap(e => e.claims);
    const copy = Object.fromEntries(claims.filter(c => editorial.has(c.id)).map(c => [c.id, editorial.get(c.id)]));
    return { params: { pack: pack.pack_id }, props: { copy } };
  });
}

export function GET({ props }: {props: {copy: object}}) {
  return Response.json(props.copy);
}
