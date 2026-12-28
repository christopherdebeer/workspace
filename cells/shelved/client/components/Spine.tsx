import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { Pose } from '../../shared/types';
import { hash, sizeOf, useSpineColours, type ShelvedBook } from '../lib/spines';
import { usePhoto } from '../lib/photos';

const Body = styled.span`
  position: relative; display: block; flex: none; border-radius: 2px 2px 1px 1px; box-shadow: 2px 1px 5px rgba(72,53,37,.34); user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
  &::after { content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; background: linear-gradient(90deg, rgba(0,0,0,.3), rgba(255,255,255,.15) 16%, transparent 40%, transparent 68%, rgba(0,0,0,.32)); }
  &[data-pose="face"]::after { background: linear-gradient(90deg, rgba(255,255,255,.2), rgba(0,0,0,.18) 3%, transparent 6%, transparent 94%, rgba(0,0,0,.16)); }
  &[data-pose="flat"]::after { background: linear-gradient(180deg, rgba(255,255,255,.2), transparent 30%, rgba(0,0,0,.34)); }
`;
const Picture = styled.img`position: absolute; inset: 0; display: block; width: 100%; height: 100%; border-radius: inherit; pointer-events: none;`;
const Lettering = styled.span`position: absolute; inset: 0; overflow: hidden; display: flex; align-items: center; justify-content: space-between; white-space: nowrap; text-align: left; line-height: 1; & b, & i { font-style: normal; font-weight: 600; } & i { font-family: ${theme.sans}; }`;
const Band = styled.span`position: absolute; left: 0; right: 0; top: 4%; height: 2.5%; border: solid; border-width: 1px 0; opacity: .7;`;

/** How wide and tall a book stands, in millimetres. */
export function footprint(book: ShelvedBook, pose: Pose): { w: number; h: number } {
  const { w, h } = sizeOf(book);
  return pose === 'flat' ? { w: h, h: w } : pose === 'face' ? { w: h * (book.photos?.cover?.ratio ?? 0.65), h } : { w, h };
}

export function Spine({ book, pose, unit }: { book: ShelvedBook; pose: Pose; /** Pixels to the millimetre. */ unit: number }): React.JSX.Element {
  const spine = usePhoto(book.id, 'spine', pose === 'face' ? undefined : book.photos?.spine);
  const coverPhoto = usePhoto(book.id, 'cover', book.photos?.cover);
  const cover = coverPhoto ?? book.coverUrl;
  const colours = useSpineColours(book, cover);
  const [broken, setBroken] = React.useState<string>();
  const { w, h } = sizeOf(book);
  const size = footprint(book, pose);
  const box = { width: size.w * unit, height: size.h * unit, background: colours.back, color: colours.text };
  const author = book.authors[0]?.trim().split(/\s+/).pop() ?? '';

  if (pose === 'face') return (
    <Body data-pose="face" style={box}>
      <Lettering style={{ flexDirection: 'column', whiteSpace: 'normal', textAlign: 'center', padding: '14% 8%', lineHeight: 1.2, fontFamily: theme.serif, overflowWrap: 'anywhere' }}><b style={{ fontSize: 16 * unit }}>{book.title}</b><i style={{ fontSize: 10 * unit }}>{author}</i></Lettering>
      {cover && cover !== broken ? <Picture src={cover} alt="" draggable={false} style={{ objectFit: 'cover' }} onError={() => setBroken(cover)} /> : null}
    </Body>
  );
  // No two publishers set a spine alike, so neither do these.
  const look = hash(book.title);
  const caps = look % 4 === 1; const band = look % 5 < 2;
  const authorSize = Math.max(7 * unit, Math.min(10 * unit, w * unit * 0.5));
  const room = (h - 18 - (band ? 14 : 0)) * unit - author.length * authorSize * 0.68 - 10;
  const titleSize = Math.min(w * unit * 0.66, 24 * unit, room / (book.title.length * (caps ? 0.78 : 0.6)));
  const small = titleSize < 6 * unit; // a very long title: let it run out rather than vanish
  return (
    <Body data-pose={pose} style={box}>
      {band && pose === 'spine' ? <Band /> : null}
      <Lettering style={{ ...(pose === 'spine' ? { writingMode: 'vertical-rl', padding: `${(band ? 20 : 9) * unit}px 0 ${9 * unit}px` } : { padding: `0 ${9 * unit}px` }), gap: 5, fontFamily: look % 3 ? theme.serif : '"Arial Narrow", "Helvetica Neue", Inter, sans-serif' }}>
        <b style={{ fontSize: Math.max(titleSize, 6 * unit), textTransform: caps ? 'uppercase' : 'none', overflow: 'hidden', textOverflow: 'ellipsis' }}>{book.title}</b>{small ? null : <i style={{ fontSize: authorSize }}>{author}</i>}
      </Lettering>
      {/* Over the lettering, which shows until the photo is here. A photo is always
          upright, so for a book lying down it is laid down too. */}
      {spine && spine !== broken ? <Picture src={spine} alt="" draggable={false} onError={() => setBroken(spine)} style={pose === 'flat' ? { inset: 'auto', left: 0, top: '100%', width: w * unit, height: h * unit, maxWidth: 'none', transformOrigin: '0 0', transform: 'rotate(-90deg)' } : undefined} /> : null}
    </Body>
  );
}
