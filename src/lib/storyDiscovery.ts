// Keep the suggestions short enough to read together, and separate from
// the homepage's illustrated features.
export const wordGroups = [
  ['bamboozle', 'skedaddle', 'malarkey', 'hoodlum', 'jalopy'],
  ['shenanigans', 'flummox', 'doozy', 'grifter', 'moolah'],
  ['hornswoggle', 'humbug', 'jinx', 'scalawag', 'gadget'],
  ['cockamamie', 'bloke', 'poppycock', 'yokel', 'hobo'],
  ['absquatulate', 'yegg', 'copacetic', 'sleazy', 'jamboree'],
];

const historyKey = 'dragnet:recent-stories';

function recentStories(): string[] {
  try {
    const paths = JSON.parse(sessionStorage.getItem(historyKey) ?? '[]');
    if (Array.isArray(paths)) return paths.filter(path => typeof path === 'string');
  } catch { /* Storage is optional. */ }
  return [];
}

export function rememberStory(path: string) {
  const recent = recentStories().filter(item => item !== path);
  try {
    sessionStorage.setItem(historyKey, JSON.stringify([path, ...recent].slice(0, 10)));
  } catch { /* Private browsing can disable storage. */ }
}

export function pickStory(paths: string[], displayed: string[]) {
  const recent = recentStories();
  const unread = paths.filter(path => !recent.includes(path));
  const unseen = unread.filter(path => !displayed.includes(path));
  const pool = unseen.length ? unseen : unread.length ? unread : paths;
  return pool[Math.floor(Math.random() * pool.length)];
}
