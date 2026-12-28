import * as React from 'react';
import styled from '../styled';
import { theme } from '../theme';

const Frame = styled.div`
  position: relative;
  overflow: hidden;
  flex: none;
  border-radius: 5px 9px 9px 5px;
  box-shadow: 5px 8px 16px rgba(45, 34, 28, .2), inset 4px 0 rgba(255,255,255,.1);
  &::after { content: ''; position: absolute; z-index: 2; inset: 0 auto 0 7px; width: 1px; background: rgba(255,255,255,.22); }
`;
const Image = styled.img`position: absolute; z-index: 1; inset: 0; width: 100%; height: 100%; object-fit: cover;`;
const LetterCover = styled.div`
  position: absolute; inset: 0; display: grid; place-items: center; overflow: hidden; padding: 8%; overflow-wrap: anywhere;
  color: #fff8e9; font: 600 12px/1.25 ${theme.serif}; text-align: center;
`;

/** Cloth for books with no picture. By title, so a book keeps its colour. */
const CLOTH = [[theme.moss, '#1d382f'], [theme.clayDeep, '#5e2519'], ['#3f5d6e', '#263c49'], ['#74532a', '#4c3518']];
const clothFor = (title: string): string => { const [from, to] = CLOTH[[...title].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7) % CLOTH.length]; return `linear-gradient(145deg, ${from}, ${to})`; };

/** `width` is the most it will take: in a narrower column it shrinks to fit. */
export function BookCover({ title, url, width = 92, height = 138 }: { title: string; url?: string; width?: number; height?: number }): React.JSX.Element {
  return <Frame style={{ width, maxWidth: '100%', aspectRatio: `${width} / ${height}`, background: clothFor(title) }}><LetterCover style={{ fontSize: width < 70 ? 8 : width < 150 ? 13 : 18 }}>{title}</LetterCover>{url ? <Image src={url} alt={`Cover of ${title}`} loading="lazy" onError={(event) => { event.currentTarget.style.display = 'none'; }} /> : null}</Frame>;
}
