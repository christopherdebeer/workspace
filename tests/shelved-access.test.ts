import { explainFailure } from '../cells/shelved/shared/access';

describe('what shelved tells a reader whose call failed', () => {
  it.each([
    'grant_denied: not authorised for cell "shelved-1" tool "add_book".',
    'Unknown target "@c15r/shelved.add_book"',
  ])('explains a refusal: %s', (message) => {
    expect(explainFailure(new Error(message))).toContain('doesn’t have access to Shelved');
  });
  it('passes any other error through', () => {
    expect(explainFailure(new Error('title is required'))).toBe('title is required');
  });
});
