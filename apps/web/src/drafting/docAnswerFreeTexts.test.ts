// Every free-text answer of every document type is scanned and hidden before it can reach the relay: the typed
// answers and the interview answer standing in for a question that reuses a version 1 interview topic (interviewKey,
// such as the injunction's Urgency). Invented names and phones only; legal phrases, dates and amounts stay clear.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes';
import { buildMaskMapFromParties, maskDeep, unmaskDeep } from '@arzi/core/masking';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { withDocAnswerHidden } from './docAnswerNames';

const REGISTERED = 'Zorvan Quillfeather';
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: REGISTERED, aliases: [],
  description: '' }];
const INVENTED_NAME = 'Ramesh Kumar Verma';
const PHONE = ['98765', '43210'].join('');
const ANSWER = `Contact ${INVENTED_NAME} on ${PHONE} about the application.`;
const INJUNCTION = 'injunction_application';

const maskedBy = (definition: DocTypeDefinition, answers: Record<string, string | boolean>,
  interview: { key: string; answer: string }[]): { masked: string; map: ReturnType<typeof withDocAnswerHidden> } => {
  const map = withDocAnswerHidden(buildMaskMapFromParties(PARTIES), definition, answers, [], interview);
  return { masked: (maskDeep({ text: ANSWER }, map) as { text: string }).text, map };
};

describe('every free-text answer field of every document type is masked', () => {
  for (const definition of ALL_DEFINITIONS) {
    it(`${definition.id}: hides the invented name and phone, and restores them`, () => {
      const answers: Record<string, string | boolean> = {};
      const interview: { key: string; answer: string }[] = [];
      for (const question of definition.questions) {
        if ((question.kind ?? 'text') !== 'text') continue;
        if (question.interviewKey !== null) interview.push({ key: question.interviewKey, answer: ANSWER });
        else answers[question.key] = ANSWER;
      }
      if (Object.keys(answers).length === 0 && interview.length === 0) return;
      const { masked, map } = maskedBy(definition, answers, interview);
      expect(masked, definition.id).not.toContain(INVENTED_NAME);
      expect(masked, definition.id).not.toContain(PHONE);
      expect(masked, definition.id).toMatch(/\[\[PARTY_\d+\]\]/);
      expect((unmaskDeep({ text: masked }, map) as { text: string }).text, definition.id).toBe(ANSWER);
    });
  }
});

describe("the injunction application's Urgency answer", () => {
  it('is hidden through the interview answer that stands in for the urgency question', () => {
    const definition = definitionFor(INJUNCTION);
    expect(definition).not.toBeNull();
    if (definition === null) return;
    const urgency = definition.questions.find((question) => question.key === 'urgency');
    expect(urgency?.interviewKey).toBe('urgency');
    expect(urgency?.kind ?? 'text').toBe('text');
    const answers = { court: 'In the Court of the Civil Judge (Senior Division), Lucknow',
      suit_number: 'Original Suit No. 17 of 2031', ex_parte_ad_interim: true };
    const { masked, map } = maskedBy(definition, answers, [{ key: 'urgency', answer: ANSWER }]);
    expect(masked).not.toContain(INVENTED_NAME);
    expect(masked).not.toContain(PHONE);
    expect(masked).not.toContain('Ramesh');
    expect(masked).toMatch(/\[\[PARTY_\d+\]\]/);
    expect((unmaskDeep({ text: masked }, map) as { text: string }).text).toBe(ANSWER);
    // The court name stays in clear, and a yes/no answer holds no free text to scan.
    const courtClear = (maskDeep({ text: answers.court }, map) as { text: string }).text;
    expect(courtClear).toBe(answers.court);
  });
});
