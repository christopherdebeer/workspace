import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { DiscoverCopy, ReaderView } from '../../shared/types';
import { Panel, QuietButton } from '../../shared/components/Layout';
import { RatedBookCard } from '../../shared/components/RatedBookCard';
import { explainFailure } from '../../shared/access';
import { read } from '../lib/substrate';
import { ReaderShelves } from './ReaderShelves';

const Back = styled.div`padding: 18px 0;`;
const Card = styled(Panel)`padding: 18px;`;
const Top = styled.div`display: flex; align-items: start; justify-content: space-between; gap: 12px;`;
const Who = styled.div`display: flex; gap: 12px; min-width: 0;`;
const Face = styled.div`flex: none; display: grid; place-items: center; width: 43px; height: 43px; border-radius: 50%; background: ${theme.clay}; color: white; font: 600 21px/1 ${theme.serif};`;
const Name = styled.h1`margin: 0; font: 600 25px/1.1 ${theme.serif}; overflow-wrap: anywhere;`;
const Small = styled.p`margin: 4px 0 0; color: ${theme.quiet}; font-size: 13px;`;
const Bio = styled.p`margin: 14px 0 0; font-size: 15px; line-height: 1.5; overflow-wrap: anywhere;`;
const Genres = styled.p`margin: 8px 0 0; color: ${theme.moss}; font-size: 13px;`;
const Text = styled.p`margin: 14px 0; color: ${theme.quiet}; font-size: 15px; line-height: 1.5;`;

const Rated = styled.section`margin-top: 34px; padding-top: 24px; border-top: 1px solid ${theme.line}; & h2 { margin: 0 0 18px; font: 600 clamp(25px, 4vw, 36px)/1.05 ${theme.serif}; overflow-wrap: anywhere; }`;
const Rail = styled.div`display: flex; align-items: flex-start; gap: 22px; overflow-x: auto; padding: 2px 4px 24px;`;

/** Someone in one of the reader's groups, and what they have on offer. */
export function ReaderPage({ id, me, authed, available, onBack, onSignIn, onEditProfile, onOpenBook }: {
  id: string; me?: string; authed: boolean;
  /** What is on offer in their groups. When it changes, so may these shelves. */
  available: DiscoverCopy[];
  onBack: () => void; onSignIn: () => void; onEditProfile: () => void; onOpenBook: (workId: string) => void;
}): React.JSX.Element {
  const [view, setView] = React.useState<ReaderView | null>();
  const [error, setError] = React.useState('');
  const [again, setAgain] = React.useState(0);
  React.useEffect(() => {
    if (!authed) return;
    let here = true;
    read<{ reader: ReaderView | null }>('@c15r/shelved.get_reader', { profileId: id })
      .then(({ reader }) => { if (here) { setView(reader); setError(''); } })
      .catch((err: Error) => { if (here) setError(explainFailure(err)); });
    return () => { here = false; };
  }, [id, authed, available, again]);
  const profile = view?.profile;
  const isMe = me === id;
  return (
    <>
      <Back><QuietButton onClick={onBack}>← Groups</QuietButton></Back>
      {!authed ? <><Text>Sign in to see this. Only people in a group together can see each other’s shelves.</Text><QuietButton onClick={onSignIn}>Sign in</QuietButton></>
        : profile ? <>
          <Card><Top><Who><Face aria-hidden="true">{profile.displayName.slice(0, 1).toUpperCase()}</Face><div><Name>{profile.displayName}</Name><Small>@{profile.handle}{profile.location ? ` · ${profile.location}` : ''}</Small></div></Who>{isMe ? <QuietButton onClick={onEditProfile}>Edit profile</QuietButton> : null}</Top>
            {profile.bio ? <Bio>{profile.bio}</Bio> : null}{profile.favouriteGenres?.length ? <Genres>{profile.favouriteGenres.join(' · ')}</Genres> : null}</Card>
          <ReaderShelves view={view!} isMe={isMe} onOpenBook={onOpenBook} />
          {view!.rated?.length ? <Rated><h2>{isMe ? 'Books you’ve rated' : `Books ${profile.displayName} has read`}</h2><Rail>{view!.rated.map((book) => <RatedBookCard unsigned key={book.workId} book={book} onOpen={onOpenBook} />)}</Rail></Rated> : null}
        </> : error ? <><Text role="alert">{error}</Text><QuietButton onClick={() => setAgain(again + 1)}>Try again</QuietButton></>
          : view === null ? <Text>You can’t see this reader. You may not share a group with them any more.</Text>
            : <Text role="status">Fetching their shelves…</Text>}
    </>
  );
}
