import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { DiscoverCopy, PublicProfile, SocialGraph } from '../../shared/types';
import { BookCover } from '../../shared/components/BookCover';
import { ReaderShelves } from './ReaderShelves';
import { QuietButton } from '../../shared/components/Layout';

const Hero = styled.section`padding: clamp(38px,7vw,70px) 0 34px;`;
const Eyebrow = styled.p`margin: 0 0 8px; color: ${theme.clay}; font-size: 12px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase;`;
const Heading = styled.h1`margin: 0; font: 500 clamp(42px,8vw,74px)/.95 ${theme.serif}; letter-spacing: -.04em;`;
const Intro = styled.p`max-width: 620px; margin: 16px 0 0; color: ${theme.quiet}; font-size: 16px; line-height: 1.55;`;
const Grid = styled.div`display: grid; grid-template-columns: repeat(auto-fit,minmax(270px,1fr)); gap: 12px;`;
const Card = styled.article`padding: 18px; border: 1px solid ${theme.line}; border-radius: 16px; background: ${theme.paperRaised};`;
const NameRow = styled.div`display: flex; align-items: start; justify-content: space-between; gap: 12px;`;
const Avatar = styled.div`display: grid; place-items: center; width: 43px; height: 43px; border-radius: 50%; background: ${theme.clay}; color: white; font: 600 21px/1 ${theme.serif};`;
const Name = styled.h2`margin: 0; font: 600 24px/1 ${theme.serif};`;
const NameLink = styled.button`border: 0; padding: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer;`;
const Back = styled.div`padding: 18px 0;`;
const Handle = styled.p`margin: 4px 0 0; color: ${theme.quiet}; font-size: 12px;`;
const Bio = styled.p`min-height: 40px; margin: 14px 0; color: ${theme.ink}; font-size: 13px; line-height: 1.5;`;
const Genres = styled.p`margin: 8px 0; color: ${theme.moss}; font-size: 12px;`;
const Shelf = styled.div`display: flex; flex-wrap: wrap; align-items: end; gap: 7px; min-height: 78px; margin-top: 13px;`;
const CoverButton = styled.button`border: 0; padding: 0; background: none; cursor: pointer;`;
const Empty = styled.p`margin: 15px 0 0; color: ${theme.quiet}; font-size: 12px;`;

export function ReadersPage({ profiles, readerId, books, social, authed, onViewProfile, onSignIn, onEditProfile, onFollow, onOpenBook }: {
  profiles: PublicProfile[]; books: DiscoverCopy[]; social: SocialGraph | null; authed: boolean;
  /** Show just this reader, with everything they have on offer. */
  readerId?: string;
  onViewProfile: (profileId?: string) => void;
  onSignIn: () => void;
  onEditProfile: () => void;
  onFollow: (profileId: string, follow: boolean) => Promise<void>;
  onOpenBook: (workId: string) => void;
}): React.JSX.Element {
  const current = social?.profile;
  const following = React.useMemo(() => new Set(social?.following.map((profile) => profile.id) ?? []), [social?.following]);
  const booksByProfile = React.useMemo(() => {
    const grouped = new Map<string, DiscoverCopy[]>();
    for (const book of books) grouped.set(book.shelfId, [...(grouped.get(book.shelfId) ?? []), book]);
    return grouped;
  }, [books]);
  const one = readerId ? profiles.find((profile) => profile.id === readerId) : undefined;
  const shown = readerId ? (one ? [one] : []) : profiles;
  return <>{readerId ? <Back><QuietButton onClick={() => onViewProfile()}>← All readers</QuietButton>{one ? null : <Empty>That reader couldn’t be found.</Empty>}</Back> : <Hero><Eyebrow>The people behind the shelves</Eyebrow><Heading>Readers worth following.</Heading><Intro>Follow a shelf because its owner’s taste intrigues you. Their available books will come up first when you browse.</Intro></Hero>}<Grid>{shown.map((profile) => { const shelf = booksByProfile.get(profile.id) ?? []; const isMe = current?.id === profile.id; const isFollowing = following.has(profile.id); return <Card key={profile.id}><NameRow><div style={{ display: 'flex', gap: 10 }}><Avatar>{profile.displayName.slice(0,1).toUpperCase()}</Avatar><div><Name>{readerId ? profile.displayName : <NameLink onClick={() => onViewProfile(profile.id)}>{profile.displayName}</NameLink>}</Name><Handle>@{profile.handle}{profile.location ? ` · ${profile.location}` : ''}</Handle></div></div>{isMe ? readerId ? <QuietButton onClick={onEditProfile}>Edit profile</QuietButton> : <QuietButton disabled>You</QuietButton> : authed ? <QuietButton onClick={() => void onFollow(profile.id, !isFollowing)}>{isFollowing ? 'Following' : 'Follow'}</QuietButton> : <QuietButton onClick={onSignIn}>Sign in to follow</QuietButton>}</NameRow><Bio>{profile.bio || 'A shelf is sometimes the best introduction.'}</Bio>{profile.favouriteGenres?.length ? <Genres>{profile.favouriteGenres.join(' · ')}</Genres> : null}{readerId ? null : shelf.length ? <><Shelf>{shelf.slice(0, 5).map((book) => <CoverButton key={book.id} onClick={() => book.workId && onOpenBook(book.workId)} aria-label={`Open ${book.title}`}><BookCover title={book.title} url={book.coverUrl} width={46} height={69} /></CoverButton>)}</Shelf><Empty>{shelf.length} available book{shelf.length === 1 ? '' : 's'}</Empty></> : <Empty>No books currently available.</Empty>}</Card>; })}</Grid>{one ? <ReaderShelves key={one.id} profile={one} isMe={current?.id === one.id} available={books} onOpenBook={onOpenBook} /> : null}</>;
}
