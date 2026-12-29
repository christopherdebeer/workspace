import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { DiscoverCopy, ReaderView } from '../../shared/types';
import { LookShelves } from './LookShelves';

const Section = styled.section`margin-top: 30px;`;
const Heading = styled.h2`margin: 0; font: 600 26px/1.15 ${theme.serif};`;
const Text = styled.p`margin: 8px 0 0; color: ${theme.quiet}; font-size: 14px; line-height: 1.5;`;

const offer = (books: DiscoverCopy[]): string => {
  const give = books.filter((book) => book.availability === 'pass').length; const lend = books.length - give;
  return [lend ? `${lend} to borrow` : '', give ? `${give} to pass on` : ''].filter(Boolean).join(', ');
};

/** Another reader's shelves, to look along but not to rearrange. */
export function ReaderShelves({ view, isMe, onOpenBook }: { view: ReaderView; isMe: boolean; onOpenBook: (workId: string) => void }): React.JSX.Element {
  const { profile, shelves } = view;
  const open = (id: string): void => { const workId = view.books.find((book) => book.id === id)?.workId; if (workId) onOpenBook(workId); };
  return (
    <Section aria-label={`${profile.displayName}’s shelves`}>
      <Heading>{isMe ? 'Your shelves, as others see them' : `${profile.displayName}’s shelves`}</Heading>
      <Text>{!view.books.length ? 'Nothing on offer just now.' : `${offer(view.books)}. ${isMe ? 'Only books you’re offering are here. Your shelf names stay with you.' : 'Pull a book sideways to see its cover, or tap to ask for it.'}`}</Text>
      <LookShelves books={view.books} shelves={shelves} pose={view.pose} onOpen={open} />
    </Section>
  );
}
