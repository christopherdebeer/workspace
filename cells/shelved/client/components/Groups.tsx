import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { DiscoverCopy, GroupView, InviteView, PublicProfile } from '../../shared/types';
import { Field, Panel, PrimaryButton, QuietButton } from '../../shared/components/Layout';
import { cellPath } from '../lib/paths';

const Head = styled.header`padding: 26px 0 20px;`;
const Title = styled.h1`margin: 0; font: 500 clamp(32px, 6vw, 56px)/1.02 ${theme.serif}; letter-spacing: -.04em;`;
const Text = styled.p`max-width: 560px; margin: 12px 0 0; color: ${theme.quiet}; font-size: 16px; line-height: 1.55;`;
const Card = styled(Panel)`padding: 18px; margin-bottom: 14px;`;
const Bar = styled.div`display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;`;
const Name = styled.h2`margin: 0; font: 600 25px/1.15 ${theme.serif}; overflow-wrap: anywhere;`;
const Small = styled.p`margin: 3px 0 0; color: ${theme.quiet}; font-size: 14px; line-height: 1.45;`;
const People = styled.ul`list-style: none; margin: 12px 0 0; padding: 0; border-top: 1px solid ${theme.line};`;
const Row = styled.li`display: flex; align-items: center; gap: 8px; border-bottom: 1px solid ${theme.line};`;
const Person = styled.button`display: grid; grid-template-columns: 38px minmax(0, 1fr); align-items: center; gap: 12px; flex: 1; min-width: 0; min-height: 58px; padding: 8px 0; border: 0; background: none; color: ${theme.ink}; text-align: left; cursor: pointer;`;
const Face = styled.span`display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; background: ${theme.moss}; color: white; font: 600 18px/1 ${theme.serif};`;
const Who = styled.span`min-width: 0; font-size: 16px; font-weight: 700; overflow-wrap: anywhere; & small { display: block; margin-top: 2px; color: ${theme.quiet}; font-size: 13px; font-weight: 400; }`;
const Foot = styled.div`display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px;`;
const Form = styled.form`display: grid; gap: 10px; max-width: 460px; margin-top: 16px;`;
const Label = styled.label`display: grid; gap: 5px; color: ${theme.quiet}; font-size: 14px;`;
const Told = styled.p`margin: 12px 0 0; color: ${theme.moss}; font-size: 14px; line-height: 1.5; overflow-wrap: anywhere;`;
const Wrong = styled(Told)`color: ${theme.clay};`;

export interface GroupActions {
  onCreate: (name: string) => Promise<void>;
  onRename: (id: string, name: string) => Promise<void>;
  onRenew: (id: string) => Promise<void>;
  onRemove: (id: string, profileId: string) => Promise<void>;
  onLeave: (id: string) => Promise<void>;
}
const linkTo = (group: GroupView): string => `${location.origin}${cellPath(`/join/${group.code}`)}`;
const people = (n: number): string => `${n} ${n === 1 ? 'person' : 'people'}`;

/** Runs one thing at a time and says how it went. */
function useDoing(): { busy: boolean; error: string; run: (work: () => Promise<void>) => Promise<boolean> } {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const run = async (work: () => Promise<void>): Promise<boolean> => {
    setBusy(true); setError('');
    try { await work(); return true; } catch (err) { setError((err as Error).message); return false; } finally { setBusy(false); }
  };
  return { busy, error, run };
}

function NewGroup({ first, onCreate }: { first: boolean; onCreate: GroupActions['onCreate'] }): React.JSX.Element {
  const [open, setOpen] = React.useState(first);
  const [name, setName] = React.useState('');
  const { busy, error, run } = useDoing();
  if (!open) return <QuietButton onClick={() => setOpen(true)}>Make another group</QuietButton>;
  const save = async (event: React.FormEvent): Promise<void> => { event.preventDefault(); if (await run(() => onCreate(name))) { setName(''); setOpen(false); } };
  return (
    <Card>
      <Name>{first ? 'Make your first group' : 'Make a group'}</Name>
      <Form style={{ marginTop: 10 }} onSubmit={(event: React.FormEvent) => void save(event)}>
        <Label>What do you call each other?<Field maxLength={60} value={name} placeholder="School gate" onChange={(event) => setName(event.target.value)} /></Label>
        <PrimaryButton type="submit" disabled={busy || !name.trim()}>{busy ? 'Making it…' : 'Make the group'}</PrimaryButton>
      </Form>
      {error ? <Wrong role="alert">{error}</Wrong> : null}
    </Card>
  );
}

function Group({ group, me, books, actions, onViewReader }: { group: GroupView; me?: string; books: DiscoverCopy[]; actions: GroupActions; onViewReader: (id: string) => void }): React.JSX.Element {
  const [told, setTold] = React.useState('');
  /** What is being asked before it is done: leaving, a new link, a new name, or removing someone. */
  const [asking, setAsking] = React.useState<'leave' | 'renew' | 'rename' | PublicProfile>();
  const [name, setName] = React.useState(group.name);
  const { busy, error, run } = useDoing();
  const invite = async (): Promise<void> => {
    const url = linkTo(group);
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: `Join ${group.name} on Shelved`, text: `Join ${group.name} on Shelved, so we can borrow each other’s books.`, url }); return; }
      catch (err) { if ((err as Error).name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); setTold('Link copied. Anyone you send it to can join.'); }
    catch { setTold(`Send this link: ${url}`); }
  };
  const sure = async (work: () => Promise<void>, then = ''): Promise<void> => { if (await run(work)) { setAsking(undefined); setTold(then); } };
  const sharing = (id: string): string => { const n = books.filter((book) => book.shelfId === id).length; return n ? `${n} book${n === 1 ? '' : 's'} on offer` : 'Nothing on offer yet'; };
  const question = asking === 'leave' ? (group.members.length > 1 ? `Leave ${group.name}? You won’t see each other’s books any more, unless you share another group.` : `Close ${group.name}? You’re the only one in it.`)
    : asking === 'renew' ? 'Make a new link? The old one will stop working.'
      : asking && asking !== 'rename' ? `Remove ${asking.displayName}? The invite link will change too, so they can’t use it to come back.` : '';
  const confirm = (): void => {
    if (asking === 'leave') void sure(() => actions.onLeave(group.id));
    else if (asking === 'renew') void sure(() => actions.onRenew(group.id), 'New link ready. Tap Invite to send it.');
    else if (asking && asking !== 'rename') void sure(() => actions.onRemove(group.id, asking.id), `${asking.displayName} has been removed.`);
  };
  return (
    <Card aria-label={group.name}>
      <Bar><div><Name>{group.name}</Name><Small>{people(group.members.length)}{group.mine ? ' · you run it' : ''}</Small></div><PrimaryButton onClick={() => void invite()}>Invite</PrimaryButton></Bar>
      {told ? <Told role="status">{told}</Told> : null}
      <People>{group.members.map((person) => <Row key={person.id}>
        <Person type="button" onClick={() => onViewReader(person.id)}><Face aria-hidden="true">{person.displayName.slice(0, 1).toUpperCase()}</Face><Who>{person.id === me ? 'You' : person.displayName}<small>{person.id === me ? 'See your shelves as they do' : [person.displayName !== person.handle && `@${person.handle}`, person.location, sharing(person.id)].filter(Boolean).join(' · ')}</small></Who></Person>
        {group.mine && person.id !== me ? <QuietButton aria-label={`Remove ${person.displayName}`} onClick={() => { setTold(''); setAsking(person); }}>Remove</QuietButton> : null}
      </Row>)}</People>
      {asking === 'rename' ? <Form onSubmit={(event: React.FormEvent) => { event.preventDefault(); void sure(() => actions.onRename(group.id, name)); }}>
        <Label>Group name<Field autoFocus maxLength={60} value={name} onChange={(event) => setName(event.target.value)} /></Label>
        <Foot style={{ marginTop: 0 }}><PrimaryButton type="submit" disabled={busy || !name.trim()}>Save</PrimaryButton><QuietButton type="button" onClick={() => setAsking(undefined)}>Cancel</QuietButton></Foot>
      </Form> : asking ? <div role="alertdialog" aria-label={question}><Text style={{ fontSize: 15 }}>{question}</Text><Foot><PrimaryButton autoFocus disabled={busy} onClick={confirm}>{asking === 'leave' ? (group.members.length > 1 ? 'Leave' : 'Close it') : asking === 'renew' ? 'Make a new link' : 'Remove'}</PrimaryButton><QuietButton onClick={() => setAsking(undefined)}>Cancel</QuietButton></Foot></div>
        : <Foot>{group.mine ? <><QuietButton onClick={() => { setName(group.name); setAsking('rename'); }}>Rename</QuietButton><QuietButton onClick={() => { setTold(''); setAsking('renew'); }}>Replace invite link</QuietButton></> : null}<QuietButton onClick={() => { setTold(''); setAsking('leave'); }}>{group.members.length > 1 ? 'Leave' : 'Close group'}</QuietButton></Foot>}
      {error ? <Wrong role="alert">{error}</Wrong> : null}
    </Card>
  );
}

export function GroupsPage({ groups, me, books, authed, onSignIn, onViewReader, ...actions }: GroupActions & {
  groups: GroupView[]; me?: string; books: DiscoverCopy[]; authed: boolean; onSignIn: () => void; onViewReader: (id: string) => void;
}): React.JSX.Element {
  return (
    <>
      <Head><Title>Your groups</Title><Text>People in a group see the books each other are offering, and nobody else does. Your private books stay private.</Text></Head>
      {!authed ? <PrimaryButton onClick={onSignIn}>Sign in</PrimaryButton> : <>
        {groups.map((group) => <Group key={group.id} group={group} me={me} books={books} actions={actions} onViewReader={onViewReader} />)}
        <NewGroup key={groups.length ? 'more' : 'first'} first={!groups.length} onCreate={actions.onCreate} />
      </>}
    </>
  );
}

/** Where an invite link lands. */
export function JoinPage({ code, authed, profile, groups, onSignIn, onJoin, onOpen }: {
  code: string; authed: boolean; profile?: PublicProfile; groups: GroupView[];
  onSignIn: () => void; onJoin: (code: string, name: string) => Promise<void>; onOpen: () => void;
}): React.JSX.Element {
  const [invite, setInvite] = React.useState<InviteView>();
  const [gone, setGone] = React.useState('');
  const [name, setName] = React.useState('');
  const { busy, error, run } = useDoing();
  const look = React.useCallback(async () => {
    setGone('');
    try {
      const response = await fetch(cellPath(`/api/invites/${encodeURIComponent(code)}`));
      const body = await response.json() as InviteView & { error?: string };
      if (response.ok) setInvite(body); else setGone(body.error ?? 'This invitation couldn’t be opened.');
    } catch { setGone('This invitation couldn’t be opened. Check your connection and try again.'); }
  }, [code]);
  React.useEffect(() => { void look(); }, [look]);
  const unnamed = !profile || profile.displayName === profile.handle;
  if (gone) return <Head><Title>That link didn’t work.</Title><Text role="alert">{gone}</Text><Foot><QuietButton onClick={() => void look()}>Try again</QuietButton></Foot></Head>;
  if (!invite) return <Head aria-busy="true"><Title>Opening your invitation.</Title><Text role="status">One moment…</Text></Head>;
  if (groups.some((group) => group.code === code)) return <Head><Title>You’re already in {invite.name}.</Title><Foot><PrimaryButton onClick={onOpen}>See your groups</PrimaryButton></Foot></Head>;
  return (
    <Head>
      <Title>Join {invite.name}</Title>
      <Text>{invite.runBy} runs this group on Shelved, where friends borrow each other’s books. {people(invite.members)} so far.</Text>
      <Text>Once you’re in, you’ll see the books they’re offering. They’ll see your name and parc.land username, and only the books you choose to offer.</Text>
      {!authed ? <Foot><PrimaryButton onClick={onSignIn}>Sign in to join</PrimaryButton></Foot> : <Form onSubmit={(event: React.FormEvent) => { event.preventDefault(); void run(() => onJoin(code, name)); }}>
        {unnamed ? <Label>What should they call you?<Field autoComplete="given-name" maxLength={60} value={name} onChange={(event) => setName(event.target.value)} /></Label> : null}
        <PrimaryButton type="submit" disabled={busy || (unnamed && !name.trim())}>{busy ? 'Joining…' : `Join ${invite.name}`}</PrimaryButton>
      </Form>}
      {error ? <Wrong role="alert">{error}</Wrong> : null}
    </Head>
  );
}

/** Signed in, but nobody has asked them in yet. */
export const Uninvited = (): React.JSX.Element => <Head><Title>Shelved is by invitation.</Title><Text>Ask someone who uses it to send you the link to their group. Opening it lets you in, and gives you shelves of your own.</Text></Head>;
