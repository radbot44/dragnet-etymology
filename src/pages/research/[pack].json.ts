import { researchCatalog } from '../../lib/researchCatalog';

// Fetch search prose only for a text query. Filters, pagination and previews
// use the small metadata file and the visible records' detail packs.
export function getStaticPaths() {
  const { rows, packs } = researchCatalog();
  function route(pack: string, data: unknown) {
    return { params: { pack }, props: { data } };
  }
  return [
    ...Object.entries(rows).flatMap(([kind, records]) => [
      route(kind, records.map(({text, ...fields}) => fields)),
      route(kind + '-text', Object.fromEntries(records.map(r => [r.id, r.text]))),
    ]),
    ...Array.from(packs, ([pack, data]) => route(pack, data)),
  ];
}

export function GET({props}: {props: {data: unknown}}) {
  return Response.json(props.data);
}
