// Reading order is editorial. The first story supplies the cover, and neighbors
// in each collection are recommended to one another at the end of the story.
export interface CollectionSpec {
  slug: string;
  title: string;
  intro: string;
  stories: string[];
}

export const collections: CollectionSpec[] = [
  {
    slug: 'crooked-deals',
    title: 'Con artists and crooked deals',
    intro: 'A rigged prize wheel, a counterfeiter’s press and a brass ring dropped in the street. Meet the people who made a living by letting somebody else think they’d found a bargain.',
    stories: ['gimmick', 'bogus', 'phoney', 'grifter', 'shill-shillaber'],
  },
  {
    slug: 'insults',
    title: 'The art of the insult',
    intro: 'What did a hopeless mouser have in common with a baseball team that gave up seventeen runs? Both inspired some inventive name-calling.',
    stories: ['twerp', 'lummox', 'punk', 'palooka', 'galoot', 'goon', 'scalawag', 'ragamuffin', 'riffraff', 'curmudgeon'],
  },
  {
    slug: 'at-sea',
    title: 'Life at sea',
    intro: 'On a foggy Saturday, a whaling ship’s log records “all hands employd Scrimshonting.” Other expressions have a much shakier claim to a life at sea. Which stories hold water?',
    stories: ['scrimshaw', 'scuttlebutt', 'galoot', 'son-of-a-gun', 'kick-the-bucket', 'devil-to-pay', 'penguin'],
  },
  {
    slug: 'making-a-racket',
    title: 'Making a racket',
    intro: 'A drenched squire, a crowd on its way to water and a remarkably orderly evening in Boston. Listen for the words writers chose when they tried to put a noise on paper.',
    stories: ['hullabaloo', 'hubbub', 'kerfuffle', 'rumpus', 'wingding', 'rowdy', 'havoc', 'tantrum', 'dander'],
  },
  {
    slug: 'changing-careers',
    title: 'Words that changed careers',
    intro: 'Long before video games, a wounded pilot explained his joystick in a letter. And before the folk singers arrived, a movie star could lean on a hootenanny.',
    stories: ['joystick', 'hootenanny', 'jive', 'juke', 'jazz', 'snob', 'shoddy', 'sprocket'],
  },
  {
    slug: 'after-dark',
    title: 'After dark',
    intro: 'A dealer advertises Ida Cox’s “Mojo Hand Blues,” a cabby gets hep and a city wants its Honky Tonk back. Follow the music from the record ads to the dance floor.',
    stories: ['mojo', 'jive', 'juke', 'honky-tonk', 'jazz', 'hep', 'jamboree'],
  },
  {
    slug: 'the-bar-tab',
    title: 'Who’s buying the next round?',
    intro: 'Roll the dice, shout the right words and keep an eye on your purse. A Scottish drinking game had a rule for anyone who forgot.',
    stories: ['hijinks', 'muzz', 'spiflicate', 'rum', 'devil-to-pay', 'jamboree'],
  },
  {
    slug: 'easy-money',
    title: 'What money can buy',
    intro: 'A bored soldier wanted ding bats. A shop paid in spondulicks. Once you know what to look for, cash turns up in some unlikely disguises.',
    stories: ['dingbat', 'spondulicks', 'moolah', 'posh', 'stash', 'boodle', 'bogus'],
  },
  {
    slug: 'on-the-run',
    title: 'On the run',
    intro: 'A man looking for a way out, a hasty departure from the goldfields and a leisurely search for caribou. How fast do you have to move to make a good exit?',
    stories: ['skedaddle', 'absquatulate', 'on-the-lam', 'mosey', 'lollygag'],
  },
  {
    slug: 'underworld',
    title: 'Among thieves',
    intro: 'What did a pickpocket see when he looked at a yokel? Listen in on the people who knew whom to rob, where to hide the loot and when to run.',
    stories: ['yokel', 'grifter', 'duffer', 'yegg', 'hoodlum', 'hooligan', 'spiv', 'moniker', 'bloke', 'wingding', 'stash', 'on-the-lam', 'slum'],
  },
  {
    slug: 'show-business',
    title: 'Putting on a show',
    intro: 'Carnival barkers, vaudeville comics and Hollywood writers all had something to sell. Sometimes the word they used to sell it outlasted the act.',
    stories: ['hokum', 'ballyhoo', 'shill-shillaber', 'razzmatazz', 'cut-to-the-chase', 'moolah', 'hootenanny'],
  },
  {
    slug: 'well-dressed',
    title: 'Dressed to impress',
    intro: 'Inspect a pair of earrings set with paste diamonds, a penny transfer and a length of linen. A surprising amount of English slang was once something you could wear.',
    stories: ['cockamamie', 'spiffy', 'snazzy', 'nifty', 'razzmatazz', 'posh', 'sleazy', 'shoddy'],
  },
  {
    slug: 'sporting-life',
    title: 'In the sporting pages',
    intro: 'Dodge a tackler, break a baseball jinx or try to read the president’s poker face. Every game has a language of its own.',
    stories: ['juke', 'punk', 'jinx', 'duffer', 'cagey', 'jalopy', 'palooka', 'malarkey', 'jazz'],
  },
  {
    slug: 'nonsense',
    title: 'A load of nonsense',
    intro: 'A bottled drink, two Elizabethan blockheads and a very odd newspaper headline. How many ways can you tell someone they’re talking rubbish?',
    stories: ['balderdash', 'gibberish', 'rigmarole', 'poppycock', 'codswallop', 'malarkey', 'humbug'],
  },
  {
    slug: 'trickery',
    title: 'Taken for a ride',
    intro: 'A threat to thump a would-be canoodler makes more sense once you know what he was up to. Who’s fooling whom in these stories of deception?',
    stories: ['canoodle', 'hornswoggle', 'bamboozle', 'humbug', 'shenanigans', 'skulduggery', 'cahoots'],
  },
  {
    slug: 'on-the-map',
    title: 'On the map',
    intro: 'Why would a Virginia town be named for the news? And what can a tenpenny purchase for Henry VIII’s fleet tell us about a bend in the Thames?',
    stories: ['isle-of-dogs', 'newport-news', 'boondocks', 'slum'],
  },
  {
    slug: 'trying-to-impress',
    title: 'Putting on airs',
    intro: 'A shoemaker, a towel all to oneself and a grand way to ask someone to cool a horse. Follow the fine line between good taste and showing off.',
    stories: ['snob', 'highfalutin', 'lollipop', 'persnickety', 'namby-pamby', 'banter', 'snollygoster'],
  },
  {
    slug: 'out-west',
    title: 'Out on the frontier',
    intro: 'Start in a Reno saloon with a self-proclaimed bruiser. Head for the diggings, follow the tracks and see what the miners left in the sluice.',
    stories: ['buckaroo', 'slumgullion', 'skedaddle', 'hobo', 'gandy-dancer'],
  },
  {
    slug: 'printing-errors',
    title: 'In the hands of printers',
    intro: 'Move one letter, misread a date or take a printer’s joke literally. How much mischief can a single line of type cause?',
    stories: ['bamboozle', 'fudge', 'out-of-sorts', 'curmudgeon', 'tantrum', 'hullabaloo'],
  },
  {
    slug: 'the-whole-thing',
    title: 'The whole thing',
    intro: 'What exactly was a shebang? How many yards make a whole nine yards? Familiar phrases get much stranger when you try to take inventory.',
    stories: ['whole-shebang', 'the-whole-nine-yards', 'boodle'],
  },
  {
    slug: 'mechanical-mysteries',
    title: 'What does this thing do?',
    intro: 'A glassmaker could tell you exactly what his gadget did. A sailor might call for one because he couldn’t remember the name of the thing he wanted.',
    stories: ['contraption', 'gadget', 'sprocket', 'joystick', 'gimmick'],
  },
  {
    slug: 'superlatives',
    title: 'Quite a specimen',
    intro: 'A bull that defied a warrant, a magnificent horse and an office clerk with a spelling problem. Sometimes “very good” just won’t do.',
    stories: ['humdinger', 'doozy', 'lollapalooza', 'sockdolager', 'scrumptious', 'nifty'],
  },
  {
    slug: 'good-sense',
    title: 'Getting the message',
    intro: 'One woman called a man “real copasetic.” A cabby got hep when the water froze. Can you tell a compliment from an insult without a dictionary?',
    stories: ['copacetic', 'hunky-dory', 'gumption', 'hep', 'goon'],
  },
  {
    slug: 'medicine',
    title: 'Doctor’s orders',
    intro: 'London clerks counted deaths, a Philadelphia critic took aim at the cost of exam coaching and hooligans found their way into a medical journal. Take a look at the doctors’ paperwork.',
    stories: ['quiz', 'rickets', 'hooligan', 'out-of-sorts'],
  },
  {
    slug: 'last-word',
    title: 'Having the last word',
    intro: 'A donkey gets the better of a braggart, a London writer has heard quite enough of the latest slang and poor Toby discovers that a witty remark can cost him dearly.',
    stories: ['flummox', 'flabbergast', 'banter', 'kibosh', 'get-down-to-brass-tacks'],
  },
];

export const collectionPath = (slug: string) => `/articles/collections/${slug}/`;

export function indexCollections<T>(bySlug: Map<string, T>, specs = collections) {
  const seen = new Set<string>();
  const memberships = new Map<string, number[]>();
  const shelves = specs.map(({ stories, ...info }, index) => {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(info.slug) || seen.has(info.slug)) {
      throw new Error(`Invalid or duplicate collection slug: ${info.slug}`);
    }
    seen.add(info.slug);
    if (stories.length < 3 || new Set(stories).size !== stories.length) {
      throw new Error(`Collection ${info.slug} needs at least three distinct stories`);
    }
    const cards = stories.map(slug => {
      const card = bySlug.get(slug);
      if (!card) throw new Error(`Missing story ${slug} in collection ${info.slug}`);
      const indices = memberships.get(slug) ?? [];
      indices.push(index);
      memberships.set(slug, indices);
      return card;
    });
    return { ...info, href: collectionPath(info.slug), cards };
  });

  function related(slug: string) {
    const indices = memberships.get(slug) ?? [];
    const picks = new Set<T>();
    // Prefer a next read from each theme, then the preceding story. Wrap at
    // both ends so the final story has two intentional recommendations too.
    for (const step of [1, -1]) {
      for (const i of indices) {
        const { cards } = shelves[i];
        const pos = specs[i].stories.indexOf(slug);
        picks.add(cards[(pos + step + cards.length) % cards.length]);
      }
    }
    return { cards: [...picks].slice(0, 2), collections: indices.map(i => shelves[i]) };
  }
  return { shelves, related };
}
