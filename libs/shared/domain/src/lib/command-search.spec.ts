import { MediaItem } from './media-item';
import { NAV_COMMANDS, searchCommands } from './command-search';

const m = (id: string, title: string, extra: Partial<MediaItem> = {}): MediaItem =>
  ({ id, title, shortSynopsis: '', genres: [], tags: [], keywords: [], ...extra }) as MediaItem;

const ids = (r: ReturnType<typeof searchCommands>): string[] =>
  r.map((x) => (x.kind === 'media' ? x.item.id : x.id));

describe('searchCommands', () => {
  const items = [
    m('syn', 'Other', { shortSynopsis: 'A tale of a vampire' }),
    m('kw', 'Beta', { keywords: ['vampire'] }),
    m('sub', 'Revampire'),
    m('word', 'Count Vampire Story'),
    m('pre', 'Vampire Hunters'),
    m('exact', 'Vampire'),
    m('tag', 'Gamma', { tags: ['Vampire Lore'] }),
    m('gen', 'Delta', { genres: ['Vampire'] }),
  ];

  it('returns only navigation commands for a blank query', () => {
    expect(searchCommands(items, '   ')).toEqual([...NAV_COMMANDS]);
  });

  it('ranks exact, prefix, word-prefix, substring, list fields, then synopsis', () => {
    const order = ids(searchCommands(items, 'vampire', 20));
    expect(order.slice(0, 4)).toEqual(['exact', 'pre', 'word', 'sub']);
    expect(order.slice(4)).toEqual(['kw', 'tag', 'gen', 'syn']);
  });

  it('is case-insensitive and trims the query', () => {
    expect(ids(searchCommands(items, '  VAMPIRE  ', 1))).toEqual(['exact']);
  });

  it('caps media results and still appends matching commands', () => {
    const many = Array.from({ length: 20 }, (_, i) => m(`x${i}`, `Go title ${i}`));
    const r = searchCommands(many, 'go');
    expect(r.filter((x) => x.kind === 'media')).toHaveLength(8);
    expect(r.filter((x) => x.kind === 'command')).toHaveLength(NAV_COMMANDS.length);
  });

  it('matches commands by label', () => {
    expect(ids(searchCommands([], 'studio'))).toEqual(['nav-ai-studio']);
  });

  it('returns an empty list when nothing matches', () => {
    expect(searchCommands(items, 'zzzz')).toEqual([]);
  });

  it('treats regex characters literally', () => {
    expect(searchCommands(items, '.*')).toEqual([]);
    expect(ids(searchCommands([m('p', 'C++ Basics')], 'c++'))).toEqual(['p']);
  });

  it('keeps catalogue order for equal ranks and handles a zero limit', () => {
    const list = [m('a', 'Alpha One'), m('b', 'Alpha Two')];
    expect(ids(searchCommands(list, 'alpha'))).toEqual(['a', 'b']);
    expect(searchCommands(list, 'alpha', 0)).toEqual([]);
  });
});
