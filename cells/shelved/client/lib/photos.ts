/** The reader's own pictures. Some are private and have no address, so all come
 *  through the signed-in connection, a few at a time, and are kept here after. */
import * as React from 'react';
import type { Photo, PhotoKind } from '../../shared/types';
import type { ShelvedPhoto } from './spines';
import { read } from './substrate';

const STORE = 'shelved-photos';
const held = new Map<string, string>();
const waiting = new Map<string, Array<(src?: string) => void>>();
let queue: Array<{ copyId: string; kind: PhotoKind; id: string }> = [];

const disk = async (): Promise<Cache | undefined> => { try { return await caches.open(STORE); } catch { return undefined; } };
const slot = (id: string): string => `/shelved-photo/${id}`;

/** Remember a picture just taken, so it shows without a round trip. */
export function keepPhoto(id: string, src: string): void {
  held.set(id, src);
  void disk().then((cache) => cache?.put(slot(id), new Response(src))).catch(() => undefined);
}
export const forgetPhotos = async (): Promise<void> => { held.clear(); try { await caches.delete(STORE); } catch { /* nothing was kept */ } };

function settle(id: string, src?: string): void {
  waiting.get(id)?.forEach((done) => done(src));
  waiting.delete(id);
}

async function flush(): Promise<void> {
  const cache = await disk();
  const batch = queue; queue = [];
  const missing: typeof batch = [];
  await Promise.all(batch.map(async (want) => {
    const src = await cache?.match(slot(want.id)).then((hit) => hit?.text()).catch(() => undefined);
    if (src) { held.set(want.id, src); settle(want.id, src); } else missing.push(want);
  }));
  for (let i = 0; i < missing.length; i += 8) {
    const some = missing.slice(i, i + 8);
    try {
      const { photos } = await read<{ photos: Photo[] }>('@c15r/shelved.get_photos', { photos: some.map(({ copyId, kind }) => ({ copyId, kind })) });
      for (const photo of photos) { keepPhoto(photo.id, `data:image/jpeg;base64,${photo.data}`); settle(photo.id, held.get(photo.id)); }
    } catch { /* the drawn spine stays; asked again next time */ }
    some.forEach((want) => settle(want.id));
  }
}

/** A picture's source, once it is here. Until then, draw the book without it. */
export function usePhoto(copyId: string, kind: PhotoKind, ref?: ShelvedPhoto): string | undefined {
  const [, redraw] = React.useState(0);
  const id = ref?.url ? undefined : ref?.id;
  React.useEffect(() => {
    if (!id || held.has(id)) return;
    let here = true;
    const done = (): void => { if (here) redraw((n) => n + 1); };
    const others = waiting.get(id);
    if (others) others.push(done);
    else { waiting.set(id, [done]); if (!queue.length) setTimeout(() => void flush(), 20); queue.push({ copyId, kind, id }); }
    return () => { here = false; };
  }, [copyId, kind, id]);
  return ref?.url ?? (id ? held.get(id) : undefined);
}
