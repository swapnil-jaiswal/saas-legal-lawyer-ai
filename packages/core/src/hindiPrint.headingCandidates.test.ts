import { describe, expect, it } from 'vitest';
import { COUNTER_AFFIDAVIT_DEFINITIONS } from './doctypes/counterAffidavit';
import { hindiHeading } from './hindiPrint';

describe('Hindi headings of a counter affidavit', () => {
  it('prints the para-wise heading in Hindi when every candidate holds the same Hindi', () => {
    expect(hindiHeading('Para-wise reply to the writ petition', 'para_wise_reply'))
      .toBe('रिट याचिका का पैरा-वार उत्तर');
  });

  it('prints every model section heading in Hindi for a Hindi draft', () => {
    const definition = COUNTER_AFFIDAVIT_DEFINITIONS[0]!;
    for (const section of definition.sections) {
      const hi = hindiHeading(section.title, section.key);
      expect(hi, `${section.key} (${section.title})`).not.toBeNull();
      expect(hi, `${section.key} (${section.title})`).toMatch(/[\u0900-\u097F]/);
    }
  });
});
