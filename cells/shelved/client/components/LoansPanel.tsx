import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { BookCopy, BorrowRequest, LoanView, UserBook } from '../../shared/types';
import { conversation, hasUnread, isOpen, isOverdue, needs, stepsFor, toRate } from '../../shared/loans';
import { BookCover } from '../../shared/components/BookCover';
import { Field, PrimaryButton, QuietButton } from '../../shared/components/Layout';
import { RateBook } from '../../shared/components/Stars';
import { Dialog } from './Dialog';

const Strip = styled.section`display: flex; gap: 10px; overflow-x: auto; margin: 0 -16px 14px; padding: 4px 16px 8px; scrollbar-width: none; &::-webkit-scrollbar { display: none; }`;
const Slip = styled.button`flex: 0 0 min(292px, 84%); display: grid; grid-template-columns: 38px minmax(0, 1fr); gap: 11px; align-items: center; min-height: 72px; padding: 8px 12px 8px 9px; border: 1px solid ${theme.line}; border-radius: 13px; background: ${theme.paperRaised}; color: ${theme.ink}; text-align: left; cursor: pointer; &[data-needs="true"] { border-color: ${theme.clay}; } &:focus-visible { outline: 3px solid ${theme.gold}; } & strong, & em { display: block; overflow: hidden; text-overflow: ellipsis; } & strong { white-space: nowrap; font: 600 16px/1.25 ${theme.serif}; } & em { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; margin-top: 2px; color: ${theme.quiet}; font-style: normal; font-size: 13px; line-height: 1.35; } &[data-needs="true"] em { color: ${theme.clayDeep}; font-weight: 650; }`;
const Row = styled.div`display: grid; grid-template-columns: 58px minmax(0, 1fr); gap: 12px;`;
const Title = styled.h3`margin: 2px 0 5px; font: 600 19px/1.15 ${theme.serif}; overflow-wrap: anywhere;`;
const Meta = styled.p`margin: 4px 0; color: ${theme.quiet}; font-size: 13px; line-height: 1.45; overflow-wrap: anywhere;`;
const Status = styled.p`margin: 6px 0 0; font-size: 14px; font-weight: 700; line-height: 1.4;`;
const Talk = styled.ul`display: grid; gap: 6px; max-height: 240px; overflow: auto; margin: 13px 0 0; padding: 0; list-style: none;`;
const Bubble = styled.li`justify-self: start; max-width: 88%; padding: 8px 12px; border-radius: 13px; background: ${theme.paper}; font-size: 14px; line-height: 1.45; overflow-wrap: anywhere; white-space: pre-wrap; &[data-mine="true"] { justify-self: end; background: ${theme.mossSoft}; }`;
const Reply = styled.form`display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; margin-top: 10px;`;
const DueRow = styled.div`display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px;`;
const Due = styled.label`display: grid; gap: 5px; margin-top: 12px; color: ${theme.quiet}; font-size: 13px;`;
const Actions = styled.div`display: flex; flex-wrap: wrap; gap: 8px; margin-top: 13px;`;
const ErrorText = styled.p`margin: 10px 0 0; color: ${theme.clay}; font-size: 13px;`;
const Ask = styled.section`margin-top: 16px; padding: 14px 15px 15px; border-radius: 13px; background: ${theme.mossSoft}; & h4 { margin: 0 0 4px; font: 600 19px/1.2 ${theme.serif}; } & > div { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }`;
const Past = styled.details`color: ${theme.quiet}; font-size: 14px; & summary { padding: 12px 0; cursor: pointer; } & li { margin: 6px 0; }`;

const day = (iso: string): string => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const todayIso = (): string => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

type Step = BorrowRequest['status'];

function statusLine(loan: LoanView, promisedTo?: string): string {
  const { name } = loan.other;
  const mine = loan.side === 'owner';
  const gift = loan.kind === 'pass';
  switch (loan.status) {
    case 'pending': return !mine ? `Waiting for ${name} to answer. ${gift ? 'It’s yours to keep if they say yes.' : 'It’s to borrow.'}`
      : loan.stuck === 'apart' ? `${name} asked for this, but you don’t share a group any more`
      : loan.stuck === 'private' ? `${name} asked for this, but you’ve since made it private. Offer it again if you’d like to say yes.`
      : promisedTo ? `${name} asked too, but it’s promised to ${promisedTo}` : `${name} would like ${gift ? 'to have' : 'to borrow'} this`;
    case 'accepted': return mine ? `Promised to ${name}. Arrange the handover below.` : `${name} said yes. Arrange the handover below.`;
    case 'delivered': return isOverdue(loan, todayIso())
      ? (mine ? `With ${name}. It was due back ${day(loan.dueAt!)}.` : `This was due back to ${name} on ${day(loan.dueAt!)}`)
      : `${mine ? `With ${name}` : `You have ${name}’s copy`}${loan.dueAt ? `, due back ${day(loan.dueAt)}` : ''}`;
    case 'returned': return mine ? `${name} says it’s back with you. Is it?` : `Waiting for ${name} to confirm it’s back`;
    case 'completed': return gift ? (mine ? `Passed on to ${name}` : `Passed on to you by ${name}`) : (mine ? `Lent to ${name}, and back home` : `Borrowed from ${name}, and returned`);
    case 'declined': return mine ? `You said no to ${name}` : `${name} said no this time`;
    case 'cancelled': return `Cancelled with ${name}`;
  }
}

function stepLabel(step: Step, loan: LoanView): string {
  const mine = loan.side === 'owner';
  if (step === 'accepted') return 'Say yes';
  if (step === 'declined') return 'Say no';
  if (step === 'cancelled') return loan.status === 'pending' ? 'Cancel request' : 'Call it off';
  if (step === 'returned') return 'I’ve given it back';
  if (step === 'completed' && loan.kind !== 'pass') return 'It’s back with me';
  return mine ? 'I’ve handed it over' : 'I’ve got it';
}

export interface LoanActions {
  onStep: (requestId: string, status: Step) => Promise<void>;
  onMessage: (requestId: string, text: string) => Promise<void>;
  onDueDate: (requestId: string, dueAt: string) => Promise<void>;
  onRate: (workId: string, rating: number) => Promise<void>;
  onUnfinished: (workId: string) => Promise<void>;
  onSkipRating: (requestId: string) => Promise<void>;
}

function LoanCard({ loan, promisedTo, asking, rating, onStep, onMessage, onDueDate, onRate, onUnfinished, onSkipRating, onDone }: LoanActions & { loan: LoanView; promisedTo?: string; /** Not yet said what they made of it. */ asking: boolean; rating?: number; onDone: () => void }): React.JSX.Element {
  const [text, setText] = React.useState('');
  const [due, setDue] = React.useState(loan.dueAt ?? '');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const talk = React.useRef<HTMLUListElement>(null);
  const said = conversation(loan);
  React.useEffect(() => { setDue(loan.dueAt ?? ''); }, [loan.dueAt]);
  React.useEffect(() => { if (talk.current) talk.current.scrollTop = talk.current.scrollHeight; }, [said.length]);
  const run = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true); setError('');
    try { await work(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  const steps = stepsFor(loan, loan.side).filter((step) => !((promisedTo || loan.stuck) && step === 'accepted'));
  const canSetDue = loan.side === 'owner' && loan.kind !== 'pass' && ['accepted', 'delivered'].includes(loan.status);
  return (
    <div>
      <Row>
        <BookCover title={loan.title} url={loan.coverUrl} width={58} height={86} />
        <div>
          <Title>{loan.title}</Title>
          <Status>{statusLine(loan, promisedTo)}</Status>
          <Meta>{loan.other.name} signs in as @{loan.other.account}{loan.other.location ? ` · ${loan.other.location}` : ''}</Meta>
        </div>
      </Row>
      {asking || rating ? (
        <Ask>
          <h4>What did you make of it?</h4>
          <RateBook title={loan.title} value={rating} busy={busy} onRate={(stars) => void run(() => onRate(loan.workId!, stars))} />
          {asking ? <div><QuietButton disabled={busy} onClick={() => void run(async () => { await onUnfinished(loan.workId!); onDone(); })}>Didn’t finish it</QuietButton><QuietButton disabled={busy} onClick={() => void run(async () => { await onSkipRating(loan.id); onDone(); })}>Not now</QuietButton></div> : null}
        </Ask>
      ) : null}
      {said.length ? <Talk ref={talk} tabIndex={0} aria-label={`Messages with ${loan.other.name}`}>{said.map((m, i) => <Bubble key={i} data-mine={m.from === loan.side}>{m.text}</Bubble>)}</Talk> : null}
      {isOpen(loan.status) ? <Reply onSubmit={(event: React.FormEvent) => { event.preventDefault(); if (text.trim()) void run(async () => { await onMessage(loan.id, text); setText(''); }); }}>
        <Field aria-label={`Message ${loan.other.name}`} placeholder={loan.status === 'accepted' && !said.length ? 'Where and when suits you?' : `Message ${loan.other.name}`} maxLength={500} value={text} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setText(event.target.value)} />
        <QuietButton type="submit" disabled={busy || !text.trim()}>Send</QuietButton>
      </Reply> : null}
      {canSetDue ? (
        <Due>Back by (optional)
          <DueRow>
            <Field type="date" value={due} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setDue(event.target.value)} />
            {due !== (loan.dueAt ?? '') ? <QuietButton disabled={busy} onClick={() => void run(() => onDueDate(loan.id, due))}>{due ? 'Set date' : 'Clear date'}</QuietButton> : null}
          </DueRow>
        </Due>
      ) : null}
      {steps.length ? <Actions>{steps.map((step) => {
        const Button = step === 'cancelled' || step === 'declined' ? QuietButton : PrimaryButton;
        return <Button key={step} disabled={busy} onClick={() => void run(() => onStep(loan.id, step))}>{stepLabel(step, loan)}</Button>;
      })}</Actions> : null}
      {error ? <ErrorText role="alert">{error}</ErrorText> : null}
    </div>
  );
}

/** Who a copy is promised to, when that is somebody other than this asker. */
const promisedElsewhere = (loan: LoanView, books: BookCopy[], loans: LoanView[]): string | undefined => {
  const held = loan.side === 'owner' && loan.status === 'pending' ? books.find((book) => book.id === loan.copyId)?.loan : undefined;
  return held && held.requestId !== loan.id ? loans.find((other) => other.id === held.requestId)?.other.name ?? 'someone else' : undefined;
};

export const loanNeedsMe = (loan: LoanView, books: BookCopy[], loans: LoanView[]): boolean =>
  needs(loan, loan.side, todayIso()) && !promisedElsewhere(loan, books, loans);

/** A line for each open loan, above the shelves. The whole of it opens on a tap. */
export function LoansPanel({ loans, books, reading, onSeen, ...actions }: LoanActions & { loans: LoanView[]; books: BookCopy[]; /** The reader's own reading life. Left out until it has loaded, so nobody is asked twice. */ reading?: UserBook[]; /** Its messages are on screen. */ onSeen: (loan: LoanView) => void }): React.JSX.Element | null {
  const [openId, setOpenId] = React.useState<string>();
  const asked = new Set((reading ? toRate(loans, reading) : []).map((loan) => loan.id));
  const live = loans.filter((loan) => isOpen(loan.status) || asked.has(loan.id));
  const ratingOf = (loan: LoanView): number | undefined => loan.side === 'requester' && loan.kind !== 'pass' && (loan.status === 'returned' || loan.status === 'completed') ? reading?.find((book) => book.workId === loan.workId)?.rating : undefined;
  // Stays open once rated, so a slip of the thumb can be put right.
  const opened = loans.find((loan) => loan.id === openId && (live.includes(loan) || ratingOf(loan)));
  React.useEffect(() => { if (opened) onSeen(opened); }, [opened?.id, opened?.updatedAt]);
  if (!live.length && !opened) return null;
  const urgent = (loan: LoanView): boolean => loanNeedsMe(loan, books, loans);
  const ordered = [...live.filter(urgent), ...live.filter((loan) => !urgent(loan))];
  const line = (loan: LoanView): string => asked.has(loan.id) && !hasUnread(loan, loan.side) ? 'What did you make of it?' : hasUnread(loan, loan.side) && loan.status !== 'pending'
    ? `${loan.other.name}: “${conversation(loan).filter((m) => m.from !== loan.side).pop()!.text}”`
    : statusLine(loan, promisedElsewhere(loan, books, loans)).replace(' Arrange the handover below.', ' Arrange the handover.');
  return (
    <>
      {live.length ? <Strip aria-label="Borrowing and lending">
        {ordered.map((loan) => <Slip key={loan.id} type="button" data-needs={urgent(loan)} onClick={() => setOpenId(loan.id)}><BookCover title={loan.title} url={loan.coverUrl} width={38} height={56} /><span><strong>{loan.title}</strong><em>{line(loan)}</em></span></Slip>)}
      </Strip> : null}
      {opened ? <Dialog label={`${opened.title}, ${opened.other.name}`} title={opened.side === 'owner' ? 'Your book' : 'Borrowing'} onClose={() => setOpenId(undefined)}><LoanCard key={opened.id} loan={opened} promisedTo={promisedElsewhere(opened, books, loans)} asking={asked.has(opened.id)} rating={ratingOf(opened)} onDone={() => setOpenId(undefined)} {...actions} /></Dialog> : null}
    </>
  );
}

export function PastLoans({ loans }: { loans: LoanView[] }): React.JSX.Element | null {
  const past = loans.filter((loan) => !isOpen(loan.status));
  if (!past.length) return null;
  return <Past><summary>Finished loans ({past.length})</summary><ul>{past.map((loan) => <li key={loan.id}><strong>{loan.title}</strong>: {statusLine(loan)}</li>)}</ul></Past>;
}
