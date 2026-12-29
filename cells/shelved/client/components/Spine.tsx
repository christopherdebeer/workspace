import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { Pose } from '../../shared/types';
import { depthOf, hash, isHardback, sizeOf, useSpineColours, type ShelvedBook } from '../lib/spines';
import { usePhoto } from '../lib/photos';

const fill = 'position: absolute; inset: 0;';
/** Light falls from the upper left. `data-lit="top"` is for a book lying down,
 *  whose right-hand edge has become its upper one. */
const Face = styled.span`
  ${fill} display: block; overflow: hidden; border-radius: 1.5px; user-select: none; -webkit-user-select: none;
  &[data-hard="true"] { border-radius: 3px 3px 1.5px 1.5px / 2px; }
  & > * { pointer-events: none; }
`;
const Light = styled.span`
  ${fill} border-radius: inherit;
  background: linear-gradient(90deg, rgba(0,0,0,.3), rgba(255,255,255,.26) 1.6px, rgba(255,255,255,.12) 12%, rgba(255,255,255,.05) 40%, transparent 62%, rgba(0,0,0,.14) 88%, rgba(0,0,0,.4));
  box-shadow: inset 0 1px rgba(255,255,255,.28), inset 0 -2px 3px rgba(0,0,0,.24);
  &[data-hard="true"] { background: linear-gradient(90deg, rgba(0,0,0,.34), rgba(255,255,255,.2) 1.5px, rgba(255,255,255,.08) 3px, rgba(0,0,0,.26) 4px, rgba(255,255,255,.24) 5.5px, rgba(255,255,255,.1) 34%, transparent 58%, rgba(0,0,0,.16) calc(100% - 6px), rgba(0,0,0,.36) calc(100% - 4px), rgba(255,255,255,.1) calc(100% - 3px), rgba(0,0,0,.42)); }
  &[data-lit="top"] { background: linear-gradient(270deg, rgba(255,255,255,.34), rgba(255,255,255,.13) 14%, transparent 45%, rgba(0,0,0,.2) 82%, rgba(0,0,0,.46)); }
`;
/** Bookcloth, for boards with no picture on them. */
const Cloth = styled.span`${fill} background: repeating-linear-gradient(0deg, rgba(255,255,255,.07) 0 .7px, transparent .7px 2px), repeating-linear-gradient(90deg, rgba(0,0,0,.1) 0 .7px, transparent .7px 2px);`;
const Wrap = styled.img`position: absolute; left: 0; top: 0; height: 100%; max-width: none; opacity: .3;`;
const Picture = styled.img`${fill} display: block; width: 100%; height: 100%;`;
const Lettering = styled.span`${fill} display: flex; align-items: center; justify-content: space-between; writing-mode: vertical-rl; white-space: nowrap; line-height: 1; & b, & i { font-style: normal; font-weight: 600; } & b { flex: 0 1 auto; line-height: 1.45; overflow: hidden; text-overflow: ellipsis; } & i { flex: none; font-family: ${theme.sans}; }`;
const Rule = styled.span`position: absolute; left: 0; right: 0; border: solid; border-width: 1px 0; opacity: .75;`;
const Rib = styled.span`position: absolute; left: 0; right: 0; background: linear-gradient(180deg, rgba(255,255,255,.34), rgba(255,255,255,.04) 45%, rgba(0,0,0,.42)); box-shadow: 0 2px 2px rgba(0,0,0,.28);`;
const Crease = styled.span`position: absolute; top: 3%; bottom: 3%; width: 1px; background: linear-gradient(180deg, transparent, rgba(255,255,255,.5) 12%, rgba(255,255,255,.2) 46%, rgba(255,255,255,.5) 80%, transparent); box-shadow: 1px 0 rgba(0,0,0,.2);`;
const Mark = styled.span`flex: none; display: block; border: 1.2px solid; opacity: .8;`;

const useLook = (book: ShelvedBook) => {
  const photo = usePhoto(book.id, 'cover', book.photos?.cover);
  const [broken, setBroken] = React.useState<string>();
  const found = photo ?? book.coverUrl;
  const colours = useSpineColours(book, found);
  return { colours, cover: found && found !== broken ? found : undefined, failed: () => setBroken(found) };
};
const surname = (book: ShelvedBook): string => book.authors[0]?.trim().split(/\s+/).pop() ?? '';

/** The side with the title on it, upright. Fills whatever it is put in. */
export function SpineFace({ book, unit, lit = 'left' }: { book: ShelvedBook; unit: number; lit?: 'left' | 'top' }): React.JSX.Element {
  const photo = usePhoto(book.id, 'spine', book.photos?.spine);
  const { colours, cover, failed } = useLook(book);
  const [broken, setBroken] = React.useState(false);
  if (photo && !broken) return <Face style={{ background: colours.back }}><Picture src={photo} alt="" draggable={false} onError={() => setBroken(true)} /><Light data-lit={lit} style={{ opacity: 0.55 }} /></Face>;

  // No two publishers set a spine alike, so neither do these.
  const { w, h } = sizeOf(book); const look = hash(book.title); const hard = isHardback(book);
  const style = hard ? ['ribs', 'rules', 'label'][look % 3] : ['plain', 'rules', 'block', 'author', 'plain', 'label'][look % 6];
  const caps = look % 4 === 1; const author = surname(book); const mark = w > 13 && look % 7 < 5;
  const markSize = Math.min(w * 0.42, 9) * unit;
  const authorSize = Math.max(7 * unit, Math.min(10 * unit, w * unit * 0.46));
  const top = ({ ribs: 25, rules: 19, block: 34 } as Record<string, number>)[style] ?? 10; const foot = style === 'ribs' ? 25 : style === 'rules' ? 17 : 9;
  const room = (h - top - foot) * unit - author.length * authorSize * 0.68 - (mark ? markSize + 9 : 0) - (style === 'label' ? 22 : 12);
  const titleSize = Math.min(w * unit * (style === 'label' ? 0.52 : 0.62), 24 * unit, room / (book.title.length * (caps ? 0.76 : 0.58)));
  const small = titleSize < 6 * unit; // a very long title: let it run out rather than vanish
  const label = style === 'label' ? { background: colours.text, color: colours.back, alignSelf: 'stretch', display: 'grid', placeItems: 'center', margin: `0 ${Math.max(2.5, w * 0.1) * unit}px`, padding: `${6 * unit}px 0`, borderRadius: 1, boxShadow: '0 1px 1px rgba(0,0,0,.35)' } as const : {};
  const title = <b key="title" style={{ fontSize: Math.max(titleSize, 6 * unit), textTransform: caps ? 'uppercase' : 'none', letterSpacing: caps ? '.02em' : undefined, ...label }}>{book.title}</b>;
  const by = small || !author ? null : <i key="by" style={{ fontSize: authorSize }}>{author}</i>;
  const last = mark ? <Mark key="mark" style={{ width: markSize, height: markSize, borderRadius: look % 3 ? '50%' : 1, transform: look % 3 ? undefined : 'rotate(45deg) scale(.8)' }} /> : <span key="mark" />;
  return (
    <Face data-hard={hard} style={{ background: colours.back, color: colours.text }}>
      {cover ? <Wrap src={cover} alt="" draggable={false} onError={failed} style={{ width: w * unit / 0.07 }} /> : hard ? <Cloth /> : null}
      {style === 'block' ? <span style={{ position: 'absolute', inset: '0 0 auto', height: 27 * unit, background: colours.text, opacity: 0.92 }} /> : null}
      {style === 'rules' ? <><Rule style={{ top: 9 * unit, height: 4.5 * unit }} /><Rule style={{ bottom: 8 * unit, height: 4.5 * unit }} /></> : null}
      {style === 'ribs' ? [9, 18].flatMap((at) => [<Rib key={at} style={{ top: at * unit, height: 3.2 * unit }} />, <Rib key={-at} style={{ bottom: at * unit, height: 3.2 * unit }} />]) : null}
      {!hard && w > 12 && book.readingState === 'read' ? <><Crease style={{ left: `${15 + look % 6}%` }} /><Crease style={{ left: `${80 + look % 6}%`, opacity: 0.7 }} /></> : null}
      <Lettering style={{ padding: `${top * unit}px 0 ${foot * unit}px`, gap: 6, textShadow: cover && style !== 'label' ? `0 0 2px ${colours.back}, 0 0 4px ${colours.back}, 0 0 7px ${colours.back}` : undefined, fontFamily: look % 3 ? theme.serif : '"Avenir Next Condensed", "Arial Narrow", "Helvetica Neue", Inter, sans-serif' }}>
        {style === 'author' && by ? [by, title, last] : [title, <span key="foot" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 9 }}>{by}{last}</span>]}
      </Lettering>
      <Light data-hard={hard} data-lit={lit} />
    </Face>
  );
}

const Board = styled(Face)`border-radius: 1.5px 3px 3px 1.5px; &::after { content: ''; ${fill} border-radius: inherit; background: linear-gradient(90deg, rgba(0,0,0,.26), rgba(255,255,255,.3) 1.2%, rgba(255,255,255,.06) 3.6%, rgba(0,0,0,.2) 4.8%, rgba(255,255,255,.14) 6.2%, transparent 11%, transparent 82%, rgba(0,0,0,.1)), linear-gradient(118deg, rgba(255,255,255,.17), transparent 34%); box-shadow: inset 0 0 0 .6px rgba(0,0,0,.22), inset 0 1px rgba(255,255,255,.26); }`;
const Drawn = styled.span`position: absolute; inset: 6% 7% 6% 11%; display: flex; flex-direction: column; align-items: center; justify-content: space-between; border: 1px solid; padding: 13% 7% 9%; text-align: center; line-height: 1.16; overflow-wrap: anywhere; & b { font-weight: 600; } & i { font-style: normal; opacity: .85; } &::before { content: ''; position: absolute; inset: 3px; border: .5px solid; opacity: .5; }`;

export function CoverFace({ book, unit }: { book: ShelvedBook; unit: number }): React.JSX.Element {
  const { colours, cover, failed } = useLook(book);
  const longest = Math.max(...book.title.split(/\s+/).map((word) => word.length));
  return (
    <Board style={{ background: colours.back, color: colours.text }}>
      <Cloth /><Drawn style={{ fontFamily: theme.serif }}><b style={{ fontSize: Math.min(18, 128 / longest, book.title.length > 34 ? 12 : 18) * unit }}>{book.title}</b><i style={{ fontSize: 8.5 * unit }}>{book.authors[0] ?? ''}</i></Drawn>
      {cover ? <Picture src={cover} alt="" draggable={false} style={{ objectFit: 'cover' }} onError={failed} /> : null}
    </Board>
  );
}

const Bars = styled.span`position: absolute; right: 9%; bottom: 6%; width: 38%; height: 15%; padding: 3% 3% 0; border-radius: 1px; background: #fdfbf6; color: #28211d; font: 500 5px/1 ${theme.sans}; text-align: center; & > span { display: block; height: 72%; margin-bottom: 2px; background: repeating-linear-gradient(90deg, #28211d 0 1px, transparent 1px 2.5px, #28211d 2.5px 4.5px, transparent 4.5px 5.5px, #28211d 5.5px 6px, transparent 6px 8px); }`;
/** The back of the book: its colour, and the number we know it by. */
export function BackFace({ book }: { book: ShelvedBook }): React.JSX.Element {
  const { colours, cover, failed } = useLook(book);
  return <Board style={{ background: colours.back, transform: 'scaleX(-1)' }}>{cover ? <Wrap src={cover} alt="" draggable={false} onError={failed} style={{ width: '700%', opacity: 0.35 }} /> : <Cloth />}{book.isbn ? <Bars style={{ transform: 'scaleX(-1)' }}><span />{book.isbn}</Bars> : null}</Board>;
}

/** How wide and tall a book stands, in millimetres. */
export function footprint(book: ShelvedBook, pose: Pose): { w: number; h: number } {
  const { w, h } = sizeOf(book);
  return pose === 'flat' ? { w: h, h: w } : pose === 'face' ? { w: depthOf(book), h } : { w, h };
}

/** Seen from a little above, so the top of every book shows. */
export const TILT = 3;
const Body = styled.span`
  position: relative; display: block; flex: none; -webkit-touch-callout: none; border-radius: 2px;
  box-shadow: 0 2px 2px rgba(40,26,14,.42), 7px -1px 13px -1px rgba(72,53,37,.26), 2px 0 3px rgba(40,26,14,.26);
`;
const Pages = styled.span`position: absolute; bottom: calc(100% - 1px); left: 0; right: 0; border: solid; border-width: 0 1.5px; border-radius: 1px 1px 0 0; background: linear-gradient(180deg, rgba(74,50,28,.5), transparent 75%), repeating-linear-gradient(90deg, #f3e9d2 0 1px, #d8c8a6 1px 1.8px); &[data-hard="true"] { border-width: 0 2.5px; box-shadow: inset 0 -1.5px ${theme.clay}; }`;
const Ribbon = styled.span`position: absolute; left: 50%; bottom: 100%; width: 7px; height: 17px; margin-left: -3px; border-radius: 1px 1px 0 0; background: linear-gradient(90deg, #dcae5e, ${theme.gold} 60%, #ad7c31); box-shadow: 1px 0 2px rgba(40,26,14,.3);`;

/** A book at rest on a shelf. */
export function Spine({ book, pose, unit }: { book: ShelvedBook; pose: Pose; /** Pixels to the millimetre. */ unit: number }): React.JSX.Element {
  const { colours } = useLook(book); const { w, h } = sizeOf(book);
  const size = footprint(book, pose); const hard = isHardback(book);
  const rise = Math.sin(TILT * Math.PI / 180) * (pose === 'face' ? w : depthOf(book)) * unit;
  return (
    <Body data-pose={pose} style={{ width: size.w * unit, height: size.h * unit }}>
      {book.readingState === 'reading' && pose !== 'flat' ? <Ribbon /> : null}
      {pose === 'flat'
        ? <span style={{ position: 'absolute', left: 0, right: 0, bottom: 'calc(100% - 1px)', height: rise, borderRadius: '2px 2px 0 0', background: `linear-gradient(180deg, rgba(0,0,0,.28), rgba(255,255,255,.2)), ${colours.back}` }} />
        : <Pages data-hard={hard} style={{ height: rise + 1, borderColor: colours.back }} />}
      {pose === 'face' ? <CoverFace book={book} unit={unit} />
        : pose === 'spine' ? <SpineFace book={book} unit={unit} />
          : <span style={{ position: 'absolute', left: 0, top: '100%', width: w * unit, height: h * unit, transformOrigin: '0 0', transform: 'rotate(-90deg)' }}><SpineFace book={book} unit={unit} lit="top" /></span>}
    </Body>
  );
}
