import * as React from 'react';
import styled from '../styled';
import { theme } from '../theme';
import type { RatedBook } from '../types';
import { BookCover } from './BookCover';
import { FriendsLine, Stars } from './Stars';

const Card = styled.button`min-width: 128px; width: 128px; border: 0; padding: 0; background: none; color: inherit; text-align: left; cursor: pointer; scroll-snap-align: start; &:focus-visible { outline: 3px solid ${theme.gold}; outline-offset: 5px; border-radius: 8px; }`;
const Title = styled.h3`margin: 11px 0 3px; font: 600 16px/1.15 ${theme.serif};`;
const Author = styled.p`margin: 0; color: ${theme.quiet}; font-size: 12px; line-height: 1.35;`;
const Mark = styled.span`display: block; margin-top: 7px;`;

/** A book by what was thought of it, whether or not anyone is offering a copy. */
export function RatedBookCard({ book, unsigned, onOpen }: { book: RatedBook; /** Leave the name off, on a page that is all one reader's. */ unsigned?: boolean; onOpen: (workId: string) => void }): React.JSX.Element {
  return <Card onClick={() => onOpen(book.workId)}><BookCover title={book.title} url={book.coverUrl} width={128} height={188} /><Title>{book.title}</Title><Author>{book.authors.join(', ') || 'Unknown author'}</Author>{unsigned ? <Mark><Stars value={book.ratings[0].rating} /></Mark> : <FriendsLine ratings={book.ratings} />}</Card>;
}
