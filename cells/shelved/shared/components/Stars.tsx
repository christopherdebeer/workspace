import * as React from 'react';
import styled from '../styled';
import { theme } from '../theme';
import type { PeerRating } from '../types';

const Row = styled.span`color: ${theme.clay}; font-size: 15px; letter-spacing: .06em; white-space: nowrap; & i { color: ${theme.line}; font-style: normal; }`;
const Line = styled.span`display: block; margin-top: 7px; color: ${theme.quiet}; font-size: 13px; line-height: 1.4; & b { display: block; margin-top: 2px; color: ${theme.ink}; font-weight: 650; }`;
const Pick = styled.span`display: flex; margin-left: -8px;`;
const Star = styled.button`width: 44px; height: 44px; border: 0; padding: 0; background: none; color: #bfae96; font-size: 29px; line-height: 1; cursor: pointer; &[data-on="true"] { color: ${theme.clay}; } &:focus-visible { outline: 3px solid ${theme.gold}; outline-offset: -3px; border-radius: 10px; }`;
const Hint = styled.span`display: block; margin-top: 4px; color: ${theme.quiet}; font-size: 13px; line-height: 1.45;`;

export function Stars({ value }: { value: number }): React.JSX.Element {
  const full = Math.round(value);
  return <Row role="img" aria-label={`${Number.isInteger(value) ? value : value.toFixed(1)} out of 5`}>{'★'.repeat(full)}<i>{'★'.repeat(5 - full)}</i></Row>;
}

export const averageOf = (ratings: PeerRating[]): number => ratings.reduce((sum, { rating }) => sum + rating, 0) / ratings.length;

/** What the reader's friends gave a book, and which friends. */
export function FriendsLine({ ratings }: { ratings: PeerRating[] }): React.JSX.Element {
  const names = ratings.length > 2 ? `${ratings[0].name} and ${ratings.length - 1} others` : ratings.map(({ name }) => name).join(' and ');
  const average = averageOf(ratings);
  return <Line><Stars value={average} />{Number.isInteger(average) ? null : <span aria-hidden="true"> {average.toFixed(1)}</span>}<b>{names}</b></Line>;
}

/** The reader's own rating. Tapping the star they already chose takes it away. */
export function RateBook({ title, value, busy, onRate }: { title: string; value?: number; busy?: boolean; onRate: (rating: number) => void }): React.JSX.Element {
  return <span role="group" aria-label={`Your rating of ${title}`}><Pick>{[1, 2, 3, 4, 5].map((n) => <Star key={n} type="button" disabled={busy} data-on={n <= (value ?? 0)} aria-pressed={n === value} aria-label={`${n} star${n === 1 ? '' : 's'}`} onClick={() => onRate(n === value ? 0 : n)}>★</Star>)}</Pick>
    <Hint>{value ? 'Your groups can see this. Tap the same star to take it back.' : 'Rating a book marks it as read, and shows your groups what you thought.'}</Hint></span>;
}
