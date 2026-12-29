import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { DiscoverCopy, LoanView, PublicBookView, UserBookState } from '../../shared/types';
import { BookCover } from '../../shared/components/BookCover';
import { Field, PrimaryButton, QuietButton } from '../../shared/components/Layout';
import { RateBook, Stars } from '../../shared/components/Stars';
import { isOpen } from '../../shared/loans';
import { Dialog } from './Dialog';

const Book = styled.div`display: grid; grid-template-columns: 155px minmax(0, 1fr); gap: 24px; @media (max-width: 540px) { grid-template-columns: 110px minmax(0, 1fr); gap: 15px; }`;
const Eyebrow = styled.p`margin: 0 0 7px; color: ${theme.clay}; font-size: 12px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase;`;
const Title = styled.h2`margin: 0 0 7px; font: 600 clamp(26px, 6vw, 44px)/1.02 ${theme.serif}; overflow-wrap: break-word; letter-spacing: -.03em;`;
const Author = styled.p`margin: 0 0 13px; color: ${theme.quiet};`;
const Meta = styled.p`margin: 5px 0; color: ${theme.quiet}; font-size: 12px; line-height: 1.45;`;
const Chips = styled.div`display: flex; flex-wrap: wrap; gap: 6px; margin-top: 13px;`;
const Chip = styled.span`border: 1px solid ${theme.line}; border-radius: 999px; padding: 5px 8px; color: ${theme.moss}; font-size: 12px;`;
const Reading = styled.section`margin-top: 22px; padding: 15px; border-radius: 14px; background: ${theme.mossSoft};`;
const Label = styled.strong`display: block; margin-bottom: 9px; color: ${theme.moss}; font-size: 12px;`;
const StateRow = styled.div`display: flex; flex-wrap: wrap; gap: 7px;`;
const State = styled.button`min-height: 44px; border: 1px solid ${theme.line}; border-radius: 999px; padding: 7px 10px; background: ${theme.paperRaised}; color: ${theme.ink}; cursor: pointer; &[aria-pressed="true"] { border-color: ${theme.moss}; background: ${theme.moss}; color: white; }`;
const Copies = styled.section`margin-top: 24px; padding-top: 20px; border-top: 1px solid ${theme.line};`;
const CopiesTitle = styled.h3`margin: 0 0 5px; font: 600 24px/1 ${theme.serif};`;
const Friends = styled.section`margin-top: 22px; & ul { margin: 0; padding: 0; list-style: none; } & li { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; border-top: 1px solid ${theme.line}; } & button { min-height: 44px; border: 0; padding: 0; background: none; color: ${theme.ink}; font-size: 15px; font-weight: 650; text-align: left; overflow-wrap: anywhere; cursor: pointer; }`;
const Mine = styled.div`margin-top: 14px;`;
const CopiesIntro = styled.p`margin: 0 0 13px; color: ${theme.quiet}; font-size: 12px;`;
const Copy = styled.div`width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-top: 8px; border: 1px solid ${theme.line}; border-radius: 12px; padding: 12px; background: ${theme.paper}; color: ${theme.ink}; &[data-selected="true"] { border-color: ${theme.clay}; box-shadow: inset 0 0 0 1px ${theme.clay}; }`;
const CopySelect = styled.button`min-height: 44px; flex: 1; border: 0; padding: 0; background: none; color: inherit; cursor: pointer; text-align: left;`;
const CopyOwner = styled.strong`display: block; font-size: 13px;`;
const CopyMeta = styled.span`display: block; margin-top: 3px; color: ${theme.quiet}; font-size: 12px;`;
const OwnerLink = styled.button`min-height: 44px; border: 0; padding: 0; background: none; color: ${theme.clay}; cursor: pointer; font-size: 12px; font-weight: 750;`;
const Ask = styled.div`display: grid; gap: 10px; margin-top: 14px;`;
const AskLabel = styled.label`display: grid; gap: 5px; color: ${theme.quiet}; font-size: 13px; font-weight: 700;`;
const Message = styled.textarea`width: 100%; min-height: 76px; resize: vertical; font-size: 16px; font-weight: 400; border: 1px solid ${theme.line}; border-radius: 10px; padding: 11px 12px; background: #fffdf7; color: ${theme.ink};`;
const Actions = styled.div`display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px;`;
const Note = styled.p`margin: 12px 0 0; color: ${theme.moss}; font-size: 12px; font-weight: 700;`;
const ErrorText = styled.p`margin: 12px 0 0; color: ${theme.clay}; font-size: 12px;`;

const availability = (copy: DiscoverCopy): string => copy.availability === 'pass' ? 'Pass it on' : copy.availability === 'lend' ? 'Available to borrow' : 'Ask to borrow';

export function CanonicalBookSheet({ view, from, authed, ownBookIds, loans, unnamed, onClose, onSignIn, onManage, onRequest, onSetUserBook, onRate, onViewProfile }: {
  view: PublicBookView;
  /** The reader whose shelf it was taken from, so it is their copy that is asked for. */
  from?: string;
  authed: boolean; ownBookIds: Set<string>; loans: LoanView[];
  /** Known only by their username, so worth asking what to be called. */
  unnamed: boolean;
  onClose: () => void; onSignIn: () => void; onManage: () => void;
  onRequest: (book: DiscoverCopy, message: string, name: string) => Promise<void>;
  onSetUserBook: (workId: string, state: UserBookState) => Promise<void>;
  onRate: (workId: string, rating: number) => Promise<void>;
  onViewProfile: (profileId: string) => void;
}): React.JSX.Element {
  const firstBorrowable = view.copies.find((copy) => copy.shelfId === from) ?? view.copies.find((copy) => !ownBookIds.has(copy.id)) ?? view.copies[0];
  const [selectedId, setSelectedId] = React.useState(firstBorrowable?.id ?? '');
  const [message, setMessage] = React.useState('');
  const [name, setName] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [state, setState] = React.useState<UserBookState | undefined>(view.userBook?.state);
  const [error, setError] = React.useState('');
  const selected = view.copies.find((copy) => copy.id === selectedId);
  const isOwn = selected ? ownBookIds.has(selected.id) : false;
  const asked = selected ? loans.some((loan) => loan.side === 'requester' && loan.copyId === selected.id && isOpen(loan.status)) : false;
  React.useEffect(() => { setSelectedId(firstBorrowable?.id ?? ''); setState(view.userBook?.state); setMessage(''); setError(''); }, [view.work.id]);
  const saveState = async (next: UserBookState): Promise<void> => { if (!authed) { onSignIn(); return; } setBusy(true); setError(''); try { await onSetUserBook(view.work.id, next); setState(next); } catch (err) { setError((err as Error).message); } finally { setBusy(false); } };
  const rate = async (rating: number): Promise<void> => { if (!authed) { onSignIn(); return; } setBusy(true); setError(''); try { await onRate(view.work.id, rating); if (rating) setState('read'); } catch (err) { setError((err as Error).message); } finally { setBusy(false); } };
  const request = async (): Promise<void> => { if (!selected) return; if (!authed) { onSignIn(); return; } setBusy(true); setError(''); try { await onRequest(selected, message, name); } catch (err) { setError((err as Error).message); } finally { setBusy(false); } };
  return <Dialog label={view.work.title} onClose={onClose}><Book><div data-held="-90"><BookCover title={view.work.title} url={view.work.coverUrl} width={155} height={228} /></div><div><Eyebrow>Book</Eyebrow><Title id="canonical-title">{view.work.title}</Title><Author>{view.work.authors.join(', ') || 'Unknown author'}</Author>{view.work.firstPublished ? <Meta>First published {view.work.firstPublished}</Meta> : null}{view.work.editionIsbns.length > 1 ? <Meta>{view.work.editionIsbns.length} known editions</Meta> : null}{view.work.genres?.length ? <Chips>{view.work.genres.map((genre) => <Chip key={genre}>{genre}</Chip>)}</Chips> : null}</div></Book><Reading><Label>Your reading life</Label><StateRow>{([['want','Want to read'],['reading','Reading'],['read','Read'],['dnf','Did not finish']] as Array<[UserBookState,string]>).map(([value,label]) => <State key={value} aria-pressed={state === value} disabled={busy} onClick={() => void saveState(value)}>{state === value ? '✓ ' : ''}{label}</State>)}</StateRow>{state === 'want' ? <Note>You’ll be notified when a copy becomes available.</Note> : null}<Mine><Label>What did you make of it?</Label><RateBook title={view.work.title} value={view.userBook?.rating} busy={busy} onRate={(rating) => void rate(rating)} /></Mine></Reading>{view.ratings?.length ? <Friends><CopiesTitle>What your friends thought</CopiesTitle><ul>{view.ratings.map((one) => <li key={one.profileId}><button onClick={() => onViewProfile(one.profileId)}>{one.name}</button><Stars value={one.rating} /></li>)}</ul></Friends> : null}<Copies><CopiesTitle>{!authed ? 'Who has a copy?' : view.copies.length ? 'In your groups' : 'Nobody is offering this yet'}</CopiesTitle><CopiesIntro>{!authed ? 'Sign in to see whether anyone in your groups is offering it.' : view.copies.length ? 'Choose whose copy to ask for. If they say yes, you arrange where to meet here.' : 'Mark it “Want to read” and we’ll tell you when someone in your groups offers it.'}</CopiesIntro>{view.copies.map((copy) => <Copy key={copy.id} data-selected={selectedId === copy.id}><CopySelect aria-pressed={selectedId === copy.id} onClick={() => setSelectedId(copy.id)}><CopyOwner>{copy.shelfLabel}</CopyOwner><CopyMeta>{copy.title !== view.work.title ? `Theirs is “${copy.title}” · ` : ''}{availability(copy)}{copy.condition ? ` · ${copy.condition.replace('-', ' ')}` : ''}</CopyMeta></CopySelect><OwnerLink onClick={() => onViewProfile(copy.shelfId)}>View reader</OwnerLink></Copy>)}{selected && authed && !isOwn && !asked ? <Ask>{unnamed ? <AskLabel>What should they call you?<Field value={name} maxLength={60} onChange={(event) => setName(event.target.value)} /></AskLabel> : null}<AskLabel>Add a note (optional)<Message value={message} maxLength={500} placeholder="Say hello, and where you could meet" onChange={(event) => setMessage(event.target.value)} /></AskLabel></Ask> : null}{asked ? <Note role="status">You’ve asked for this copy. Follow it on My shelf.</Note> : null}<Actions>{selected ? isOwn ? <PrimaryButton onClick={onManage}>Manage my copy</PrimaryButton> : asked ? <PrimaryButton onClick={onManage}>Open My shelf</PrimaryButton> : <PrimaryButton disabled={busy} onClick={() => void request()}>{authed ? 'Ask this reader' : 'Sign in to ask'}</PrimaryButton> : !authed ? <PrimaryButton onClick={onSignIn}>Sign in</PrimaryButton> : null}<QuietButton onClick={onClose}>Close</QuietButton></Actions>{error ? <ErrorText>{error}</ErrorText> : null}</Copies></Dialog>;
}
