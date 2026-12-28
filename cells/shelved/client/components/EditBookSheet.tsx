import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { BookCopy } from '../../shared/types';
import { Field, PrimaryButton, QuietButton } from '../../shared/components/Layout';
import { Dialog } from './Dialog';

const Form = styled.form`display: grid; gap: 14px;`;
const Label = styled.label`display: grid; gap: 5px; color: ${theme.quiet}; font-size: 13px; font-weight: 700;`;
const Actions = styled.div`display: flex; flex-wrap: wrap; gap: 8px;`;
const Remove = styled.div`margin-top: 22px; padding-top: 16px; border-top: 1px solid ${theme.line};`;
const Text = styled.p`margin: 0 0 10px; color: ${theme.quiet}; font-size: 14px; line-height: 1.5;`;
const ErrorText = styled.p`margin: 12px 0 0; color: ${theme.clay}; font-size: 14px;`;

export function EditBookSheet({ book, onClose, onSave, onRemove }: {
  book: BookCopy; onClose: () => void;
  onSave: (patch: { title: string; authors: string[] }) => Promise<void>;
  onRemove: () => Promise<void>;
}): React.JSX.Element {
  const [title, setTitle] = React.useState(book.title);
  const [authors, setAuthors] = React.useState(book.authors.join(', '));
  const [sure, setSure] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const run = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true); setError('');
    try { await work(); onClose(); } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  return (
    <Dialog label={`Edit ${book.title}`} title="Edit this book" onClose={onClose}>
      <Form onSubmit={(event: React.FormEvent) => { event.preventDefault(); void run(() => onSave({ title: title.trim(), authors: authors.split(',').map((a) => a.trim()).filter(Boolean) })); }}>
        <Label>Title<Field value={title} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setTitle(event.target.value)} /></Label>
        <Label>Authors, separated by commas<Field value={authors} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setAuthors(event.target.value)} /></Label>
        <Actions><PrimaryButton type="submit" disabled={busy || !title.trim()}>Save</PrimaryButton></Actions>
      </Form>
      <Remove>
        {book.loan ? <Text>This book is promised or out on loan, so it can’t be removed yet.</Text>
          : sure ? <><Text>Take “{book.title}” off your shelf? Your reading history stays.</Text><Actions><PrimaryButton disabled={busy} onClick={() => void run(onRemove)}>Yes, remove it</PrimaryButton><QuietButton disabled={busy} onClick={() => setSure(false)}>Keep it</QuietButton></Actions></>
            : <QuietButton onClick={() => setSure(true)}>Remove from my shelf</QuietButton>}
      </Remove>
      {error ? <ErrorText role="alert">{error}</ErrorText> : null}
    </Dialog>
  );
}
