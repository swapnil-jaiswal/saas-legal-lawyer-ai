// A message names the action the screen really offers: the app's own button is "Try again", never "retry".
import { describe, expect, it } from 'vitest';
import { UI_CATALOGUE } from '../i18n';

describe('workspace screen words', () => {
  it('asks the advocate to try again in words that match the Try again button', () => {
    const entry = UI_CATALOGUE['workspace.app.account_unchecked'];
    expect(entry?.en).toBe('Your account could not be checked with the office. Check the connection, then try again.');
    expect(entry?.en).not.toMatch(/\bretry\b/i);
    expect(entry?.hi).toBe('कार्यालय से आपका खाता जाँचा नहीं जा सका। कनेक्शन जाँचें, फिर दोबारा कोशिश करें।');
  });
});
