// The source plate stays intact. Each rectangle is [left, top, width, height]
// on a 1200 × 825 reference view of the original 2400 × 1650 scan.
export type Clipping = [number, number, number, number];

interface Story {
  slug: string;
  citation: string;
  title: string;
  teaser: string;
  credit: string;
  detail: string;
  page: Clipping;
  excerpt: Clipping;
}

export const featuredStories: Story[] = [
  {
    slug: 'gimmick',
    citation: 'CERT-1100-207',
    title: 'In 1914, a gimmick was worth $40.',
    teaser: 'A prize wheel cost $75 complete, or $35 “without gimmick.” The extra $40 bought a hidden brake that let the operator cheat.',
    credit: 'The New York Clipper, 1914',
    detail: 'A paddle wheel advertisement listing both prices',
    page: [115, 219, 217, 527],
    excerpt: [521, 193, 515, 404],
  },
  {
    slug: 'hootenanny',
    citation: 'CERT-7400-217',
    title: 'Before you could sing at a hootenanny, you could lean on one.',
    teaser: 'Carole Lombard’s gown was too tight to sit in. Between takes, she leaned against a plush-lined board called a “hootnanny.”',
    credit: 'The Washington Times, 1929',
    detail: 'Dorothy Herzog’s Hollywood column describing Carole Lombard’s “hootnanny”',
    page: [26, 250, 159, 321],
    excerpt: [637, 577, 186, 146],
  },
  {
    slug: 'bogus',
    citation: 'CERT-3300-107',
    title: 'Before bogus meant fake, you could confiscate one.',
    teaser: 'In 1833, a newspaper listed the spoils of a counterfeiting raid. Alongside the dies and engraving tools was “one bogus.”',
    credit: 'Fayetteville Observer, 1833',
    detail: 'A newspaper report identifying “one bogus” as a machine for stamping coins',
    page: [99, 146, 393, 539],
    excerpt: [577, 458, 518, 304],
  },
  {
    slug: 'joystick',
    citation: 'CERT-4100-116',
    title: 'The joystick flew planes decades before it played video games.',
    teaser: 'In 1916, a wounded pilot wrote “joystick” in a letter. He added a translation in parentheses for readers back home.',
    credit: 'Flight, 1916',
    detail: 'The cover of Flight and a pilot’s letter explaining the joystick',
    page: [338, 77, 219, 317],
    excerpt: [350, 480, 493, 279],
  },
  {
    slug: 'phoney',
    citation: 'CERT-2200-305',
    title: 'A brass ring, an Irish word, and the making of a phoney.',
    teaser: 'The trick began when a stranger dropped a ring in the street. How did a swindler’s word for a ring come to mean a fake?',
    credit: 'A View of Society, 1781',
    detail: 'George Parker’s account of the ring-dropping scam he called “The Fawney Rig”',
    page: [79, 216, 308, 534],
    excerpt: [503, 450, 623, 335],
  },
];
