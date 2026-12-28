import * as React from 'react';
import styled from '../../shared/styled';
import { theme } from '../../shared/theme';
import type { PhotoKind } from '../../shared/types';
import { PrimaryButton, QuietButton } from '../../shared/components/Layout';
import { isFourSided, shapeOf, straighten, type Point } from '../lib/straighten';

const Text = styled.p`margin: 0; color: ${theme.quiet}; font-size: 15px; line-height: 1.5;`;
const Stage = styled.div`position: relative; margin: 12px auto 0; border-radius: 6px; background: #111; touch-action: none; user-select: none; -webkit-user-select: none; & svg { position: absolute; inset: 0; width: 100%; height: 100%; }`;
const View = styled.canvas`display: block; width: 100%; height: 100%; border-radius: 6px;`;
const Handle = styled.button`position: absolute; width: 52px; height: 52px; margin: -26px 0 0 -26px; padding: 0; border: 0; background: none; touch-action: none; cursor: grab; &::after { content: ''; position: absolute; inset: 13px; border-radius: 50%; border: 3px solid ${theme.clay}; background: rgba(255,250,241,.85); box-shadow: 0 1px 5px rgba(0,0,0,.6); } &:focus-visible { outline: 3px solid ${theme.gold}; }`;
const Loupe = styled.canvas`position: absolute; top: 2px; z-index: 3; width: 120px; height: 120px; border: 3px solid ${theme.paperRaised}; border-radius: 50%; box-shadow: 0 3px 14px rgba(0,0,0,.6); pointer-events: none;`;
const Result = styled.div`display: flex; align-items: flex-end; gap: 16px; min-height: 130px; margin-top: 12px; & canvas { flex: none; height: 130px; width: auto; border-radius: 3px; box-shadow: 2px 4px 10px rgba(72,53,37,.3); }`;
const Actions = styled.div`display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px;`;
const ErrorText = styled.p`margin: 12px 0 0; color: ${theme.clay}; font-size: 14px;`;
const corners = ['Top left', 'Top right', 'Bottom right', 'Bottom left'];

/** The photo on a canvas of workable size. Redrawing it also leaves behind
 *  everything a phone hides in the file, such as where it was taken. */
export async function openPhoto(file: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = url; await image.decode();
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale); canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch { throw new Error('That picture couldn’t be opened. Try a JPEG or PNG.'); }
  finally { URL.revokeObjectURL(url); }
}

export function CropPhoto({ photo, kind, height, audience, onUse, onCancel }: {
  photo: HTMLCanvasElement; kind: PhotoKind;
  /** The book's height in millimetres, to say how thick the photo makes it. */
  height: number;
  /** Who will see it, said before it is saved. */
  audience: string;
  onUse: (data: string, ratio: number) => Promise<void>; onCancel: () => void;
}): React.JSX.Element {
  const [pic, setPic] = React.useState(photo);
  const start = (p: HTMLCanvasElement): Point[] => { const a = p.width * (kind === 'spine' ? 0.36 : 0.16); const b = p.height * 0.1; return [[a, b], [p.width - a, b], [p.width - a, p.height - b], [a, p.height - b]]; };
  const [q, setQ] = React.useState(() => start(photo));
  const [held, setHeld] = React.useState<number>();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [room, setRoom] = React.useState(() => ({ w: Math.min(624, innerWidth - 36), h: Math.max(240, innerHeight * 0.5) }));
  const view = React.useRef<HTMLCanvasElement>(null); const loupe = React.useRef<HTMLCanvasElement>(null); const result = React.useRef<HTMLDivElement>(null);
  const grab = React.useRef<Point>([0, 0]);
  const scale = Math.min(room.w / pic.width, room.h / pic.height);
  const pixels = React.useMemo(() => pic.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, pic.width, pic.height), [pic]);

  React.useEffect(() => { const fit = (): void => setRoom({ w: Math.min(624, innerWidth - 36), h: Math.max(240, innerHeight * 0.5) }); addEventListener('resize', fit); return () => removeEventListener('resize', fit); }, []);
  React.useEffect(() => { const c = view.current!; c.width = pic.width * scale * devicePixelRatio; c.height = pic.height * scale * devicePixelRatio; c.getContext('2d')!.drawImage(pic, 0, 0, c.width, c.height); }, [pic, scale]);
  React.useEffect(() => { if (held !== undefined) return; const canvas = straighten(pixels, q, 260); canvas.setAttribute('aria-hidden', 'true'); result.current!.replaceChildren(canvas); }, [pixels, q, held]);
  React.useEffect(() => {
    if (held === undefined) return;
    const c = loupe.current!.getContext('2d')!; const [x, y] = q[held]; const r = 30 / scale;
    c.fillStyle = '#111'; c.fillRect(0, 0, 240, 240); c.drawImage(pic, x - r, y - r, r * 2, r * 2, 0, 0, 240, 240);
    c.strokeStyle = theme.paperRaised; c.lineWidth = 3; c.beginPath();
    for (const n of [q[(held + 3) % 4], q[(held + 1) % 4]]) { const l = Math.hypot(n[0] - x, n[1] - y); c.moveTo(120, 120); c.lineTo(120 + (n[0] - x) / l * 200, 120 + (n[1] - y) / l * 200); }
    c.stroke();
  }, [held, q, pic, scale]);

  const move = (i: number, x: number, y: number): void => setQ((now) => {
    const next = now.map((p, k): Point => k === i ? [Math.min(pic.width, Math.max(0, x)), Math.min(pic.height, Math.max(0, y))] : p);
    return isFourSided(next) ? next : now;
  });
  const nudge = (i: number) => (event: React.KeyboardEvent): void => {
    const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Point>)[event.key];
    if (!by) return;
    event.preventDefault(); const n = (event.shiftKey ? 10 : 2) / scale; move(i, q[i][0] + by[0] * n, q[i][1] + by[1] * n);
  };
  const rotate = (): void => {
    const c = document.createElement('canvas'); c.width = pic.height; c.height = pic.width;
    const x = c.getContext('2d')!; x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(pic, 0, 0);
    setPic(c); setQ(start(c));
  };
  const use = async (): Promise<void> => {
    setBusy(true); setError('');
    try {
      let tall = 640; let data: string;
      do { data = straighten(pixels, q, tall).toDataURL('image/jpeg', 0.82).split(',')[1]; tall = Math.round(tall * 0.8); } while (data.length > 190_000);
      await onUse(data, shapeOf(q));
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  const [w, h] = [pic.width * scale, pic.height * scale];
  const p = q.map(([x, y]) => [x * scale, y * scale]);
  const thick = Math.round(Math.min(90, Math.max(9, height * shapeOf(q))));
  return (
    <>
      <Text>Drag each corner onto the book. It’s straightened for you.</Text>
      <Stage style={{ width: w, height: h }}>
        <View ref={view} />
        <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><path fill="#000" fillOpacity=".5" fillRule="evenodd" d={`M0 0H${w}V${h}H0ZM${p.map((a) => a.join(' ')).join('L')}Z`} /><polygon fill="none" stroke={theme.paperRaised} strokeWidth="2" points={p.join(' ')} /></svg>
        {corners.map((name, i) => <Handle key={name} type="button" aria-label={`${name} corner. Arrow keys nudge it.`} style={{ left: p[i][0], top: p[i][1] }}
          onPointerDown={(e: React.PointerEvent<HTMLButtonElement>) => { e.preventDefault(); e.currentTarget.focus({ preventScroll: true }); e.currentTarget.setPointerCapture(e.pointerId); grab.current = [q[i][0] - e.clientX / scale, q[i][1] - e.clientY / scale]; setHeld(i); }}
          onPointerMove={(e: React.PointerEvent) => { if (held === i) move(i, grab.current[0] + e.clientX / scale, grab.current[1] + e.clientY / scale); }}
          onPointerUp={() => setHeld(undefined)} onPointerCancel={() => setHeld(undefined)} onKeyDown={nudge(i)} />)}
        {held === undefined ? null : <Loupe ref={loupe} width={240} height={240} style={{ left: p[held][0] < w / 2 ? w - 122 : 2 }} />}
      </Stage>
      <Result><div ref={result} /><Text>{kind === 'spine' ? `About ${thick} mm thick, judging by its height.` : 'This is how it will look face out.'} {audience}</Text></Result>
      <Actions><PrimaryButton disabled={busy} onClick={() => void use()}>{busy ? 'Saving…' : 'Use this photo'}</PrimaryButton><QuietButton disabled={busy} onClick={rotate}>Turn it</QuietButton><QuietButton disabled={busy} onClick={onCancel}>Cancel</QuietButton></Actions>
      {error ? <ErrorText role="alert">{error}</ErrorText> : null}
    </>
  );
}
