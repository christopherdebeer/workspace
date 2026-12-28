import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { PublicProfile } from '../../shared/types';
import { Field, PrimaryButton, QuietButton } from '../../shared/components/Layout';
import { Dialog } from './Dialog';

const Text = styled.p`margin: 0 0 16px; color: ${theme.quiet}; font-size: 15px; line-height: 1.5;`;
const Form = styled.form`display: grid; gap: 14px;`;
const Label = styled.label`display: grid; gap: 5px; color: ${theme.quiet}; font-size: 13px; font-weight: 700;`;
const About = styled.textarea`width: 100%; min-height: 96px; resize: vertical; padding: 11px 12px; border: 1px solid ${theme.line}; border-radius: 10px; background: #fffdf7; color: ${theme.ink}; font-size: 16px; font-weight: 400;`;
const Actions = styled.div`display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px;`;
const ErrorText = styled.p`margin: 0; color: ${theme.clay}; font-size: 14px;`;

/** What other readers know about this one. */
export function ProfileSheet({ profile, onSave, onClose }: { profile: PublicProfile; onSave: (patch: Partial<PublicProfile>) => Promise<void>; onClose: () => void }): React.JSX.Element {
  const [form, setForm] = React.useState({
    // “A reader” is what we call someone who hasn't said.
    displayName: profile.displayName === 'A reader' ? '' : profile.displayName,
    handle: profile.handle, location: profile.location ?? '', bio: profile.bio ?? '', genres: profile.favouriteGenres?.join(', ') ?? '',
  });
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((value) => ({ ...value, [key]: event.target.value })) });
  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault(); setSaving(true); setError('');
    const { genres, ...rest } = form;
    try { await onSave({ ...rest, favouriteGenres: genres.split(',').map((genre) => genre.trim()).filter(Boolean) }); onClose(); }
    catch (err) { setError((err as Error).message); setSaving(false); }
  };
  return (
    <Dialog label="Edit profile" title="Edit profile" onClose={onClose}>
      <Text>Anyone can see this on your page.</Text>
      <Form onSubmit={(event: React.FormEvent) => void save(event)}>
        <Label>Name<Field maxLength={60} placeholder="What should people call you?" {...field('displayName')} /></Label>
        <Label>Handle<Field maxLength={28} autoCapitalize="none" autoCorrect="off" spellCheck={false} {...field('handle')} /></Label>
        <Label>Rough area, never your address<Field maxLength={80} placeholder="Edinburgh" {...field('location')} /></Label>
        <Label>Favourite genres, separated by commas<Field {...field('genres')} /></Label>
        <Label>About your reading life<About maxLength={280} placeholder="A sentence or two" {...field('bio')} /></Label>
        {error ? <ErrorText role="alert">{error}</ErrorText> : null}
        <Actions><PrimaryButton type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</PrimaryButton><QuietButton type="button" disabled={saving} onClick={onClose}>Cancel</QuietButton></Actions>
      </Form>
    </Dialog>
  );
}
