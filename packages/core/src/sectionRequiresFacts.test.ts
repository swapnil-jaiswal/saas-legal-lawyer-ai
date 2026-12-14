// One rule for whether a section needs a confirmed fact: it is read from the document type's own definition, and a
// section the definition does not hold needs none.
import { describe, expect, it } from 'vitest';
import { sectionRequiresFacts } from './buildDocument';

describe('sectionRequiresFacts', () => {
  it('reads the rule from the document type definition', () => {
    expect(sectionRequiresFacts('petition', 'facts')).toBe(true);
    expect(sectionRequiresFacts('petition', 'grounds')).toBe(true);
    expect(sectionRequiresFacts('petition', 'verification')).toBe(false);
    expect(sectionRequiresFacts('petition', 'cause_title')).toBe(false);
    expect(sectionRequiresFacts('stay', 'stay_application')).toBe(true);
  });

  it('answers false for a section the definition does not hold and for an unknown type', () => {
    expect(sectionRequiresFacts('petition', 'invented_section')).toBe(false);
    expect(sectionRequiresFacts('no_such_type', 'facts')).toBe(false);
  });
});
