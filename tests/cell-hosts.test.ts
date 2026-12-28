/** A cell with its own address is trusted exactly as its cell host is, and no other name is (ADR-0096 A2). */
process.env.CELL_DOMAIN_SUFFIX = '.on.parc.land';
process.env.PUBLIC_BASE_URL = 'https://parc.land';
import { cellForHost, isCellOrigin } from '../platform/runtime/cell-hosts';
import { frameAncestors, handleToken } from '../services/auth/oauth';
import { requesterIdentity, requesterName } from '../services/auth/client/copy';

const suffix = '.on.parc.land';
const imposters = ['shelved.parc.land.evil.example', 'x.shelved.parc.land', 'evilshelved.parc.land', 'other.parc.land', 'constructor', '__proto__'];

it('knows the cell at a listed host and at a cell host, and at nothing else', () => {
  expect(cellForHost('shelved.parc.land', suffix)).toEqual({ owner: 'c15r', name: 'shelved' });
  expect(cellForHost('c15r-my-cell.on.parc.land', suffix)).toEqual({ owner: 'c15r', name: 'my-cell' });
  for (const host of [...imposters, 'parc.land', 'nohyphen.on.parc.land']) expect(cellForHost(host, suffix)).toBeNull();
});
it('reflects only https origins it knows, and none when cells have no domain', () => {
  expect(isCellOrigin('https://shelved.parc.land', suffix)).toBe(true);
  expect(isCellOrigin('https://c15r-lit.on.parc.land', suffix)).toBe(true);
  for (const origin of ['http://shelved.parc.land', 'https://shelved.parc.land:8443', 'https://parc.land', undefined, ...imposters.map((h) => `https://${h}`)]) expect(isCellOrigin(origin, suffix)).toBe(false);
  expect(isCellOrigin('https://shelved.parc.land', undefined)).toBe(false);
});
it('lets it frame the consent screen', () => {
  expect(frameAncestors()).toBe("frame-ancestors 'self' https://*.on.parc.land https://shelved.parc.land");
});
it('names it on the consent screen, and does not name an imposter', () => {
  expect(requesterName('https://shelved.parc.land/join/abc', 'https://parc.land')).toBe('Shelved');
  for (const u of ['http://shelved.parc.land', ...imposters.slice(0, 4).map((h) => `https://${h}`)]) expect(requesterName(u, 'https://parc.land')).toBeNull();
  // Not on some other platform's sign-in page either.
  expect(requesterName('https://shelved.parc.land', 'https://evil.example')).toBeNull();
  expect(requesterIdentity('https://shelved.parc.land', 'https://parc.land', 'parc.land')).toMatchObject({ kind: 'cell', name: 'Shelved' });
});
