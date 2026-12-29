import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { Pose } from '../../shared/types';
import { ClayButton, QuietButton } from '../../shared/components/Layout';
import type { ShelvedBook } from '../lib/spines';
import { Dialog } from './Dialog';
import { LookShelves } from './LookShelves';
import { TurnBook } from './Volume';

/** Old enough to belong to everyone. Each opens on its own first words. */
const BOOKS: Array<{ title: string; author: string; pages: number; pose?: Pose; opens: string }> = [
  { title: 'Middlemarch', author: 'George Eliot', pages: 720, opens: 'Miss Brooke had that kind of beauty which seems to be thrown into relief by poor dress.' },
  { title: 'Wuthering Heights', author: 'Emily Brontë', pages: 416, opens: 'I have just returned from a visit to my landlord—the solitary neighbour that I shall be troubled with.' },
  { title: 'Peter Pan', author: 'J. M. Barrie', pages: 200, opens: 'All children, except one, grow up.' },
  { title: 'The Wind in the Willows', author: 'Kenneth Grahame', pages: 240, opens: 'The Mole had been working very hard all the morning, spring-cleaning his little home.' },
  { title: 'Pride and Prejudice', author: 'Jane Austen', pages: 360, pose: 'face', opens: 'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.' },
  { title: 'Jane Eyre', author: 'Charlotte Brontë', pages: 480, opens: 'There was no possibility of taking a walk that day.' },
  { title: 'Moby Dick', author: 'Herman Melville', pages: 620, opens: 'Call me Ishmael.' },
  { title: 'Little Women', author: 'Louisa May Alcott', pages: 500, pose: 'flat', opens: '“Christmas won’t be Christmas without any presents,” grumbled Jo, lying on the rug.' },
  { title: 'The Time Machine', author: 'H. G. Wells', pages: 130, pose: 'flat', opens: 'The Time Traveller (for so it will be convenient to speak of him) was expounding a recondite matter to us.' },
];
const books: ShelvedBook[] = BOOKS.map(({ title, author, pages }) => ({ id: title, isbn: '', title, authors: [author], pages }));
const pose = Object.fromEntries(BOOKS.flatMap((book) => book.pose ? [[book.title, book.pose]] : []));
const shelves = [{ books: books.map((book) => book.id) }];

const Hint = styled.p`margin: 6px 0 0; color: ${theme.quiet}; font-size: 14px; line-height: 1.5; text-align: center;`;
const Open = styled.div`display: grid; justify-items: center; text-align: center; & h2 { margin: 18px 0 4px; font: 600 27px/1.1 ${theme.serif}; } & p { margin: 0; color: ${theme.quiet}; font-size: 14px; } & blockquote { max-width: 400px; margin: 18px 0 20px; font: italic 500 21px/1.4 ${theme.serif}; } & > div:last-child { display: flex; flex-wrap: wrap; justify-content: center; gap: 9px; margin-top: 14px; }`;

/** The front page's shelf: nobody's, so anyone can take a book down. */
export function ShowShelf({ onSignIn }: { onSignIn: () => void }): React.JSX.Element {
  const [open, setOpen] = React.useState<string>();
  const book = BOOKS.find(({ title }) => title === open);
  return (
    <div>
      <LookShelves books={books} shelves={shelves} pose={pose} onOpen={setOpen} />
      <Hint>Go on, take one down. Pull it sideways, or tap.</Hint>
      {book ? <Dialog label={book.title} onClose={() => setOpen(undefined)}><Open>
        <TurnBook book={books.find(({ id }) => id === open)!} unit={1.1} />
        <h2>{book.title}</h2><p>{book.author}</p>
        <blockquote>{book.opens}</blockquote>
        <p>Your own books can stand like this, where your friends can find them.</p>
        <div><ClayButton onClick={() => { setOpen(undefined); onSignIn(); }}>Open my shelf</ClayButton><QuietButton onClick={() => setOpen(undefined)}>Put it back</QuietButton></div>
      </Open></Dialog> : null}
    </div>
  );
}
