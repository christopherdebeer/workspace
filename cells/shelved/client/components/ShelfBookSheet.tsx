import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { Availability, BookCopy, PhotoKind, Pose, ReadingState, ShelfLayout } from '../../shared/types';
import { place, turn } from '../../shared/shelves';
import { Field, PrimaryButton, QuietButton, Select } from '../../shared/components/Layout';
import { RateBook } from '../../shared/components/Stars';
import { sizeOf } from '../lib/spines';
import { CropPhoto, openPhoto } from './CropPhoto';
import { Dialog } from './Dialog';
import { Spine } from './Spine';

const Top = styled.div`display: flex; align-items: flex-end; gap: 16px; & h2 { margin: 0; font: 600 25px/1.12 ${theme.serif}; overflow-wrap: anywhere; } & p { margin: 5px 0 0; color: ${theme.quiet}; font-size: 15px; line-height: 1.4; }`;
const Pictures = styled.div`display: flex; align-items: flex-end; gap: 7px; flex: none;`;
const Pair = styled.div`display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 18px;`;
const Label = styled.label`display: grid; gap: 5px; align-content: start; color: ${theme.quiet}; font-size: 13px; font-weight: 700;`;
const Out = styled.p`margin: 0; padding: 12px 0; color: ${theme.moss}; font-size: 15px;`;
const Part = styled.section`margin-top: 20px; & h3 { margin: 0 0 8px; font-size: 15px; }`;
const Row = styled.div`display: flex; flex-wrap: wrap; align-items: center; gap: 8px; & + & { margin-top: 8px; } & > span { width: 48px; color: ${theme.quiet}; font-size: 14px; }`;
const Choice = styled(QuietButton)`font-size: 15px; &[aria-pressed="true"] { border-color: ${theme.moss}; background: ${theme.mossSoft}; }`;
const Pick = styled.label`position: relative; display: inline-flex; align-items: center; min-height: 44px; padding: 9px 14px; border: 1px solid ${theme.line}; border-radius: 999px; background: ${theme.paperRaised}; font-size: 15px; font-weight: 650; cursor: pointer; & input { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; } &:focus-within { outline: 3px solid ${theme.gold}; outline-offset: 2px; }`;
const Details = styled.details`margin-top: 20px; padding-top: 6px; border-top: 1px solid ${theme.line}; & summary { min-height: 44px; padding: 11px 0; font-weight: 700; font-size: 15px; cursor: pointer; }`;
const Form = styled.form`display: grid; gap: 14px; margin-bottom: 20px;`;
const Text = styled.p`margin: 0 0 10px; color: ${theme.quiet}; font-size: 14px; line-height: 1.5;`;
const ErrorText = styled.p`margin: 12px 0 0; color: ${theme.clay}; font-size: 14px;`;

type Patch = Partial<Pick<BookCopy, 'readingState' | 'availability' | 'title' | 'authors'>>;

/** One of the reader's own books, taken down to look at. */
export function ShelfBookSheet({ book, layout, loanNote, showPhotos, onClose, onArrange, onChange, onRate, onPhoto, onRemovePhoto, onRemove }: {
  book: BookCopy; layout: ShelfLayout;
  /** Where the book is, while it is promised or out. Replaces the lending choice. */
  loanNote?: string;
  /** Whether others see the reader's photos of books on offer. */
  showPhotos: boolean;
  onClose: () => void;
  onArrange: (next: ShelfLayout) => void;
  onChange: (patch: Patch) => Promise<void>;
  onRate: (rating: number) => Promise<void>;
  onPhoto: (kind: PhotoKind, data: string, ratio: number) => Promise<void>;
  onRemovePhoto: (kind: PhotoKind) => Promise<void>;
  onRemove: () => Promise<void>;
}): React.JSX.Element {
  const [title, setTitle] = React.useState(book.title);
  const [authors, setAuthors] = React.useState(book.authors.join(', '));
  const [sure, setSure] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [crop, setCrop] = React.useState<{ kind: PhotoKind; photo: HTMLCanvasElement }>();
  const run = async (work: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true); setError('');
    try { await work(); return true; } catch (err) { setError((err as Error).message); return false; } finally { setBusy(false); }
  };
  const pose: Pose = layout.pose[book.id] ?? 'spine';
  const shelf = layout.shelves.find((s) => s.books.includes(book.id)) ?? layout.shelves[0];
  const at = shelf.books.indexOf(book.id);
  const camera = React.useMemo(() => matchMedia('(pointer: coarse)').matches, []);

  const audience = !showPhotos ? 'Only you will see it.'
    : book.availability === 'private' ? 'Only you will see it while this book is just yours. If you offer it, people in your groups will too.'
      : 'People in your groups will see it.';
  if (crop) return (
    <Dialog key="crop" label={`Crop the ${crop.kind}`} title={`Crop the ${crop.kind}`} onClose={() => setCrop(undefined)}>
      <CropPhoto photo={crop.photo} kind={crop.kind} height={sizeOf(book).h} audience={audience} onCancel={() => setCrop(undefined)}
        onUse={async (data, ratio) => { await onPhoto(crop.kind, data, ratio); setCrop(undefined); }} />
    </Dialog>
  );
  const picker = (kind: PhotoKind, label: string, capture: boolean) => (
    <Pick>{label}<input type="file" accept="image/*" aria-label={`${label}: ${kind}`} {...(capture ? { capture: 'environment' as const } : {})} onChange={(event: React.ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void run(async () => setCrop({ kind, photo: await openPhoto(file) })); }} /></Pick>
  );
  const photos = (kind: PhotoKind) => (
    <Row><span>{kind === 'spine' ? 'Spine' : 'Cover'}</span>{camera ? picker(kind, 'Take a photo', true) : null}{picker(kind, camera ? 'Choose one' : 'Choose a photo', false)}
      {book.photos?.[kind] ? <Choice disabled={busy} aria-label={`Remove ${kind} photo`} onClick={() => void run(() => onRemovePhoto(kind))}>Remove</Choice> : null}</Row>
  );
  return (
    <Dialog key="book" label={book.title} onClose={onClose}>
      <Top><Pictures aria-hidden="true"><Spine book={book} pose="spine" unit={0.62} /><Spine book={book} pose="face" unit={0.62} /></Pictures><div><h2>{book.title}</h2><p>{book.authors.join(', ') || 'Unknown author'}</p></div></Top>
      <Pair>
        <Label>Reading<Select aria-label={`Reading state for ${book.title}`} value={book.readingState} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => void run(() => onChange({ readingState: e.target.value as ReadingState }))}>
          <option value="unread">Unread</option><option value="reading">Reading</option><option value="read">Read</option><option value="want">Want to read</option><option value="dnf">Did not finish</option>
        </Select></Label>
        <Label>Lending{loanNote ? <Out>{loanNote}</Out> : <Select aria-label={`Availability for ${book.title}`} value={book.availability} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => void run(() => onChange({ availability: e.target.value as Availability }))}>
          <option value="private">Just mine</option><option value="ask">Ask me</option><option value="lend">Happy to lend</option><option value="pass">Ready to pass on</option>
        </Select>}</Label>
      </Pair>
      {book.workId ? <Part><h3>What did you make of it?</h3><RateBook title={book.title} value={book.rating} busy={busy} onRate={(rating) => void run(() => onRate(rating))} /></Part> : null}
      <Part><h3>How it stands</h3><Row>{([['spine', 'Spine out'], ['face', 'Face out'], ['flat', 'Lying flat']] as const).map(([value, label]) => <Choice key={value} aria-pressed={pose === value} onClick={() => onArrange(turn(layout, book.id, value))}>{label}</Choice>)}</Row></Part>
      <Part><h3>Make it look like yours</h3>{photos('spine')}{photos('cover')}</Part>
      <Part><h3>Move it</h3><Row>
        <Choice disabled={at <= 0} onClick={() => onArrange(place(layout, book.id, shelf.id, shelf.books[at - 1]))}>Left</Choice>
        <Choice disabled={at === shelf.books.length - 1} onClick={() => onArrange(place(layout, book.id, shelf.id, shelf.books[at + 2]))}>Right</Choice>
        {layout.shelves.filter((s) => s.id !== shelf.id).map((s) => <Choice key={s.id} onClick={() => onArrange(place(layout, book.id, s.id))}>To {s.name}</Choice>)}
      </Row></Part>
      {error ? <ErrorText role="alert">{error}</ErrorText> : null}
      <Details><summary>Correct or remove this book</summary>
        <Form onSubmit={(event: React.FormEvent) => { event.preventDefault(); void run(() => onChange({ title: title.trim(), authors: authors.split(',').map((a) => a.trim()).filter(Boolean) })).then((ok) => { if (ok) onClose(); }); }}>
          <Label>Title<Field value={title} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setTitle(event.target.value)} /></Label>
          <Label>Authors, separated by commas<Field value={authors} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setAuthors(event.target.value)} /></Label>
          <Row><PrimaryButton type="submit" disabled={busy || !title.trim()}>Save</PrimaryButton></Row>
        </Form>
        {book.loan ? <Text>This book is promised or out on loan, so it can’t be removed yet.</Text>
          : sure ? <><Text>Take “{book.title}” off your shelf? Your photos of it go too. Your reading history stays.</Text><Row><PrimaryButton disabled={busy} onClick={() => void run(onRemove).then((ok) => { if (ok) onClose(); })}>Yes, remove it</PrimaryButton><QuietButton disabled={busy} onClick={() => setSure(false)}>Keep it</QuietButton></Row></>
            : <QuietButton onClick={() => setSure(true)}>Remove from my shelf</QuietButton>}
      </Details>
    </Dialog>
  );
}
