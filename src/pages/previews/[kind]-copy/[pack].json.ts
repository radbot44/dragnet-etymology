import { slipCopyPacks } from '../../../lib/slipCopyPacks';

export function getStaticPaths() {
  return slipCopyPacks(process.cwd());
}

export function GET({ props }: { props: { copy: object } }) {
  return Response.json(props.copy);
}
