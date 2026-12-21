// Legal and institutional phrases in a document-type answer stay in clear: they are no person's name. A real-looking
// invented person name is still hidden and still offered in the preview as a possible name.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { buildMaskMapFromParties, maskDeep } from '@arzi/core/masking';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { docAnswerNamesNotInRegister, withDocAnswerHidden } from './docAnswerNames';

const DOC = 'substitution_application' as const;
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
const def = definitionFor(DOC);
const answersOf = (text: string): DocAnswers => ({ legal_representatives: text });

describe('legal and institutional phrases in document-type answers', () => {
  const legal = [
    'Hindu Succession Act',
    'Negotiable Instruments Act',
    'Motor Accident Claims Tribunal',
    'State Bank of India',
    'Delhi High Court',
    'Punjab National Bank',
    'Life Insurance Corporation',
  ];

  for (const phrase of legal) {
    it(`leaves "${phrase}" in clear and offers it as no name`, () => {
      const answers = answersOf(`${phrase} is invoked.`);
      const names = docAnswerNamesNotInRegister(def, answers, ['Zorvan Quillfeather']);
      expect(names).not.toContain(phrase);
      const map = withDocAnswerHidden(buildMaskMapFromParties(PARTIES), def, answers);
      const hidden = maskDeep({ text: `${phrase} is invoked.` }, map) as { text: string };
      expect(hidden.text).toBe(`${phrase} is invoked.`);
      expect(hidden.text).not.toMatch(/\[\[PARTY_\d+\]\]/);
    });
  }

  it('still hides a real-looking invented person name and offers it in the preview', () => {
    const answers = answersOf('Ramesh Kumar Verma signed the application.');
    expect(docAnswerNamesNotInRegister(def, answers, ['Zorvan Quillfeather'])).toContain('Ramesh Kumar Verma');
    const map = withDocAnswerHidden(buildMaskMapFromParties(PARTIES), def, answers);
    const hidden = maskDeep({ text: 'Ramesh Kumar Verma signed the application.' }, map) as { text: string };
    expect(hidden.text).not.toContain('Ramesh Kumar Verma');
    expect(hidden.text).toMatch(/\[\[PARTY_\d+\]\]/);
  });
});
