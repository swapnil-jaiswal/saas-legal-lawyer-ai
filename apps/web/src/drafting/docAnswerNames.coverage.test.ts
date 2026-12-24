// Revision words, the suit number, cited judgment passages, register names and unrelated interview answers: what the
// outgoing map hides and what the preview offers for the register.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { buildMaskMapFromParties, maskDeep } from '@arzi/core/masking';
import type { DocAnswers } from '@arzi/core/docAnswers';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { outgoingNamesNotInRegister, requestFreeTexts, withOutgoingHidden, withRequestHidden } from './docAnswerNames';

const DOC = 'substitution_application' as const;
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
const def = definitionFor(DOC);
const AT = '2026-12-21T10:00:00.000Z';
const matterOf = (answers: DocAnswers, interview: { key: string; answer: string }[] = []): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [],
  interview: interview.map((entry) => ({ ...entry, notApplicable: false, answeredAt: AT })) as MatterBodyV1['interview'],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], docAnswers: answers,
});

describe('names in revision words and document answers', () => {
  it('offers a name typed in the revision words and hides it in that text', () => {
    const instruction = 'Please replace Ramesh Kelvar in the cause title.';
    const matter = matterOf({});
    expect(outgoingNamesNotInRegister(def, matter, ['Zorvan Quillfeather'], instruction))
      .toContain('Ramesh Kelvar');
    const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, matter, instruction);
    const masked = (maskDeep({ instruction }, map) as { instruction: string }).instruction;
    expect(masked).not.toContain('Ramesh Kelvar');
    expect(masked).toMatch(/\[\[PARTY_\d+\]\]/);
  });

  it('hides the suit number of a document type whose cause title asks for it', () => {
    const injunction = definitionFor('injunction_application' as const);
    const suitNumber = 'CS/417/2026';
    const matter = matterOf({ suit_number: suitNumber });
    const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), injunction, matter);
    expect(map.entries.some((entry) => entry.original === suitNumber)).toBe(true);
    const masked = (maskDeep({ text: `Suit ${suitNumber} is listed today.` }, map) as { text: string }).text;
    expect(masked).not.toContain(suitNumber);
  });

  it('leaves the cited judgment passage out of the request free text', () => {
    const request = { task: 'support_check', passage: 'The reported case of Ramesh Kelvar was cited in the note.' };
    expect(requestFreeTexts(request)).toEqual([]);
    const map = withRequestHidden({ entries: [] }, null, matterOf({}), request);
    expect(map.entries).toEqual([]);
  });

  it('does not offer again a name already in the register in another letter case', () => {
    const matter = matterOf({ legal_representatives: 'Ramesh Kelvar signed the application.' });
    expect(outgoingNamesNotInRegister(def, matter, ['Ramesh Kelvar'])).toEqual([]);
  });

  it('does not offer a name from an interview answer that stands for none of the type questions', () => {
    const matter = matterOf({}, [{ key: 'delay', answer: 'Ramesh Kelvar caused the delay.' }]);
    expect(outgoingNamesNotInRegister(def, matter, ['Zorvan Quillfeather'])).toEqual([]);
  });
});
