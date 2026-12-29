import { findBooks, sameBook } from '../cells/shelved/shared/find';

const copy = (id: string, title: string, author: string, more = {}): any => ({ id, workId: `w-${title}`, title, authors: [author], isbn: '', shelfLabel: 'Emily’s shelf', ...more });
const from = {
  mine: [copy('1', 'Emma', 'Jane Austen', { isbn: '9780141439518' }), copy('2', 'Emma', 'Jane Austen')],
  offered: [copy('3', 'Emma', 'Jane Austen'), copy('4', 'Persuasion', 'Jane Austen'), copy('5', 'Persuasion', 'Jane Austen', { shelfLabel: 'Sam’s shelf' }), copy('6', 'Les Misérables', 'Victor Hugo')],
  rated: [{ workId: 'w-Persuasion', title: 'Persuasion', authors: ['Jane Austen'], ratings: [{ profileId: 'p', name: 'Priya', rating: 5, at: '' }] }, { workId: 'w-Sanditon', title: 'Sanditon', authors: ['Jane Austen'], ratings: [{ profileId: 'p', name: 'Priya', rating: 2, at: '' }] }],
  reading: [{ workId: 'w-Persuasion', state: 'want', work: { id: 'w-Persuasion', title: 'Persuasion', authors: ['Jane Austen'], editionIsbns: [] }, createdAt: '', updatedAt: '' }] as any,
};
const titles = (query: string) => findBooks(query, from).map((hit) => hit.title);

it('finds a book by any part of its title or author, once, with everything known of it', () => {
  expect(findBooks('austen pers', from)).toEqual([expect.objectContaining({ title: 'Persuasion', offered: true, notes: ['On Emily’s shelf and Sam’s shelf', 'Rated by Priya', 'You want to read it'] })]);
  expect(findBooks('emma', from)).toEqual([expect.objectContaining({ copyId: '1', offered: true, notes: ['On your shelf', 'On Emily’s shelf'] })]);
});
it('puts what can be borrowed first, and what is only talked about last', () => expect(titles('austen')).toEqual(['Emma', 'Persuasion', 'Sanditon']));
it('does not mind accents, capitals or half a word', () => expect(titles('MISERAB hug')).toEqual(['Les Misérables']));
it('finds by ISBN, in either length', () => { expect(titles('978-0-14-143951-8')).toEqual(['Emma']); expect(titles('0141439513')).toEqual(['Emma']); });
it('says nothing to a letter, a symbol or a stranger', () => { for (const query of ['', 'e', '!!', 'dickens']) expect(titles(query)).toEqual([]); });
it('knows a book by any catalogue’s spelling', () => {
  expect(sameBook({ title: 'The Hobbit: or There and Back Again', authors: ['J.R.R. Tolkien'] })).toBe(sameBook({ title: 'Hobbit', authors: ['John Ronald Reuel Tolkien'] }));
  expect(sameBook({ title: 'Emma', authors: ['Jane Austen'] })).not.toBe(sameBook({ title: 'Emma', authors: ['Alexander McCall Smith'] }));
});
