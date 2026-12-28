import { explainFailure } from '../cells/shelved/shared/access';

describe('what shelved tells a reader whose call failed', () => {
  it.each([
    'Cell tool "home" failed (status 403): Shelved is by invitation. Ask someone who uses it for a link to their group.',
    'grant_denied: not authorised for cell "shelved-1" tool "add_book".',
    'Unknown target "@c15r/shelved.add_book"',
  ])('explains a refusal: %s', (message) => {
    expect(explainFailure(new Error(message))).toContain('Shelved is by invitation');
  });
  it('keeps the cell’s own sentence and drops the gateway framing', () => {
    expect(explainFailure(new Error('x returned an error: Cell tool "remove_copy" failed (status 409): This book is out.'))).toBe('This book is out.');
  });
  it('passes any other error through', () => {
    expect(explainFailure(new Error('title is required'))).toBe('title is required');
  });
});
