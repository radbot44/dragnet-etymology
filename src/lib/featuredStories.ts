// Rectangles are [left, top, width, height] on the entire scan displayed
// at 1200px wide, preserving its original aspect ratio.
export type Clipping = [number, number, number, number];

export interface Story {
  slug: string;
  citation: string;
  title: string;
  teaser: string;
  credit: string;
  detail: string;
  scanSize?: [number, number];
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

// The directory can illustrate more stories than the homepage rotation.
export const articleStories: Story[] = [
  {
    slug: 'gadget',
    citation: 'CERT-3400-204',
    title: 'Gadget was twenty, with dark hair and hazel eyes.',
    teaser: 'In 1878, three Royal Navy sailors placed a personal ad under the names Rum, Gadget, and Tobacco. Ten years earlier, glassmakers had a gadget of their own.',
    credit: 'The London Reader, 1878',
    detail: 'An illustrated magazine cover and a personal ad from three sailors named Rum, Gadget, and Tobacco',
    page: [747, 83, 188, 257],
    excerpt: [664, 427, 421, 88],
  },
  {
    slug: 'skulduggery',
    citation: 'CERT-2400-121',
    title: 'The letter to Lincoln saved the skulduggery for last.',
    teaser: 'In an 1859 postscript, Joseph Medill asked Lincoln to pass along a warning about “skulduggery with the public moneys.” How did a Scottish word for a church scandal get there?',
    credit: 'Joseph Medill to Abraham Lincoln, 1859',
    detail: 'An envelope addressed to Abraham Lincoln and Joseph Medill’s handwritten warning about skulduggery',
    scanSize: [1200, 1521],
    page: [409, 378, 381, 216],
    excerpt: [211, 1228, 777, 254],
  },
  {
    slug: 'grifter',
    citation: 'CERT-2100-112',
    title: 'What’s the difference between a grifter and a grafter?',
    teaser: '“Booster” O’Reilly had an answer. One took your money in a rigged game. The other simply grabbed it. In St. Louis in 1904, both made the front page.',
    credit: 'St. Louis Post-Dispatch, 1904',
    detail: 'The front page announcing that “Grifters” and “Grafters” are near exposure',
    page: [123, 201, 215, 448],
    excerpt: [582, 395, 300, 350],
  },
  {
    slug: 'jinx',
    citation: 'CERT-2800-206',
    title: 'On Friday the 13th, Boston got a double jinx.',
    teaser: 'A Boston paper blamed the day’s mishaps on an evil spirit. Its headline promised a “Double Jinx.” A few lines down, the writer was already punning on “high jinks.”',
    credit: 'Boston American, 1909',
    detail: 'A Friday the 13th headline announcing the Day of the Double Jinx',
    page: [116, 209, 210, 401],
    excerpt: [597, 270, 541, 338],
  },
  {
    slug: 'the-whole-nine-yards',
    citation: 'CERT-3600-117',
    title: 'Sometimes the whole nine yards was only six.',
    teaser: 'A Kentucky correspondent promised readers “the whole six yards” in 1912. Nine years later, a sports editor found the perfect headline for a six-team baseball league.',
    credit: 'The Spartanburg Herald, 1921',
    detail: 'The sports page and the baseball roundup headlined “The Whole Six Yards of It”',
    page: [410, 83, 354, 465],
    excerpt: [802, 98, 360, 308],
  },
  ...featuredStories,
];
