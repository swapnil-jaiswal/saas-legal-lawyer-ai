// One date as the screen shows it: 5 Dec 1984 in English, 5 दिसंबर 1984 in Hindi, through one shared function.
import { describe, expect, it } from 'vitest';
import { screenDateBy } from './screenDate';
import { translate } from './i18n';

describe('screenDateBy', () => {
  it('shows a stored date as 5 Dec 1984 in English', () => {
    expect(screenDateBy('2031-12-05', (key) => translate('en', key))).toBe('5 Dec 2031');
  });
  it('shows the Hindi month in full', () => {
    expect(screenDateBy('2031-12-05', (key) => translate('hi', key))).toBe('5 दिसम्बर 2031');
  });
  it('leaves a value that is not a real date as it stands and an empty one as nothing', () => {
    expect(screenDateBy('2031-02-30', (key) => translate('en', key))).toBe('2031-02-30');
    expect(screenDateBy(null, (key) => translate('en', key))).toBe('');
    expect(screenDateBy('', (key) => translate('en', key))).toBe('');
  });
});
