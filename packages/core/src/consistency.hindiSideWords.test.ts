// Hindi side words of the paper: every word the cause title can print for a side (the Hindi lines switch off and on),
// its plural and oblique forms, a number after it, and a word inside a longer word. Invented names only.
import { describe, expect, it } from 'vitest';
import { ALL_DEFINITIONS } from './doctypes';
import { findContradictions } from './consistency';
import { paperSidesFor } from './paperSideWords';
import { DEFAULT_TEMPLATE } from './template';
import type { DocTypeDefinition } from './doctype';
import type { MatterBodyV1, Party, SectionDraft } from './matter';

const FIRST = 'काल्पनिक अ';
const SECOND = 'काल्पनिक ब';
const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' });
const sec = (text: string): SectionDraft => ({ sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: '2030-01-15T12:00:00Z', instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'f1', text, factIds: [], basis: null }] }] });
const matter = (id: string, text: string, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [party('p1', 'petitioner', 1, FIRST), party('r1', 'respondent', 2, SECOND)],
  facts: [], chronology: [], annexures: [], interview: [], sections: { facts: sec(text) }, questions: [],
  earlierProceedingRefs: [], authorities: [], confirmations: [], docTypeId: id as MatterBodyV1['docTypeId'],
  draftLanguage: 'hi', paperLayout: 2, applicationSides: 'applicant', ...over,
});
const kinds = (m: MatterBodyV1): string[] => findContradictions(m, DEFAULT_TEMPLATE, () => 'c').map((c) => c.kind);
const twoRespondents = [
  party('p1', 'petitioner', 1, FIRST), party('r1', 'respondent', 2, SECOND), party('r2', 'respondent', 3, SECOND + '२'),
];

const sideWords = (definition: DocTypeDefinition, m: MatterBodyV1): [string, 'petitioner' | 'respondent'][] => {
  const out = new Map<string, 'petitioner' | 'respondent'>();
  for (const hindiLines of [false, true]) {
    const sides = paperSidesFor(definition, m, { hindiLines });
    if (sides === null) continue;
    out.set(sides.petitioner, 'petitioner');
    out.set(sides.respondent, 'respondent');
  }
  return [...out.entries()];
};

describe('Hindi side words of the paper: the table', () => {
  it('first appeal, Hindi: प्रत्यर्थी beside the petitioner warns, beside the respondent does not', () => {
    expect(kinds(matter('first_appeal', `प्रत्यर्थी ${FIRST}`))).toEqual(['party_role_mismatch']);
    expect(kinds(matter('first_appeal', `प्रत्यर्थी ${SECOND}`))).toEqual([]);
  });

  it('first appeal, Hindi: the oblique plural प्रत्यर्थियों is read', () => {
    expect(kinds(matter('first_appeal', `प्रत्यर्थियों में से ${FIRST}`))).toEqual(['party_role_mismatch']);
    expect(kinds(matter('first_appeal', `प्रत्यर्थियों में से ${SECOND}`))).toEqual([]);
  });

  it('first appeal, Hindi: प्रत्यर्थी संख्या 2 beside respondent number 1 warns, सं. १ beside him does not', () => {
    expect(kinds(matter('first_appeal', `प्रत्यर्थी संख्या 2 ${SECOND}`, { parties: twoRespondents })))
      .toEqual(['party_role_mismatch']);
    expect(kinds(matter('first_appeal', `प्रत्यर्थी सं. १ ${SECOND}`, { parties: twoRespondents }))).toEqual([]);
  });

  it('plaint, Hindi: प्रतिवादी beside the petitioner warns, वादी beside the petitioner does not', () => {
    expect(kinds(matter('injunction_application', `प्रतिवादी ${FIRST}`))).toEqual(['party_role_mismatch']);
    expect(kinds(matter('injunction_application', `वादी ${FIRST}`))).toEqual([]);
  });

  it('plaint, Hindi: an oblique side word beside the wrong party warns, "on behalf of" a side does not', () => {
    expect(kinds(matter('injunction_application', `वादियों में से ${SECOND}`))).toEqual(['party_role_mismatch']);
    // Correct prose: the notice went to the second side on behalf of the first.
    expect(kinds(matter('injunction_application', `वादी की ओर से ${SECOND} को नोटिस दिया गया।`))).toEqual([]);
    expect(kinds(matter('injunction_application', `वादियों की ओर से ${SECOND} को नोटिस दिया गया।`))).toEqual([]);
    expect(kinds(matter('first_appeal', `प्रत्यर्थी की ओर से ${FIRST} को नोटिस दिया गया।`))).toEqual([]);
  });

  it('application moved by the respondent, Hindi: आवेदक beside the respondent is as in English today', () => {
    const parties = [party('p1', 'petitioner', 1, FIRST), party('r1', 'respondent', 1, SECOND)];
    const english = matter('misc_application', `The applicant ${SECOND} seeks relief`, { draftLanguage: 'en', parties });
    const hindi = matter('misc_application', `आवेदक ${SECOND} राहत चाहता है।`, { parties });
    expect(kinds(hindi)).toEqual(kinds(english));
  });

  it('a sentence about the court below stays outside', () => {
    expect(kinds(matter('first_appeal', `निचली अदालत में ${FIRST} प्रतिवादी था`))).toEqual([]);
    expect(kinds(matter('injunction_application', `निचली अदालत में ${FIRST} प्रतिवादी था`))).toEqual([]);
  });

  it('every paper of ALL_DEFINITIONS: its own Hindi side word beside the right party warns none', () => {
    const failures: string[] = [];
    for (const definition of ALL_DEFINITIONS) {
      const m = matter(definition.id, '');
      for (const [word, role] of sideWords(definition, m)) {
        const name = role === 'petitioner' ? FIRST : SECOND;
        const found = kinds(matter(definition.id, `${word} ${name}`));
        if (found.length !== 0) failures.push(`${definition.id} "${word} ${name}": ${found.join(',')}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('every paper of ALL_DEFINITIONS: its own Hindi side word beside the wrong party warns once', () => {
    const failures: string[] = [];
    for (const definition of ALL_DEFINITIONS) {
      const m = matter(definition.id, '');
      for (const [word, role] of sideWords(definition, m)) {
        const name = role === 'petitioner' ? SECOND : FIRST;
        const found = kinds(matter(definition.id, `${word} ${name}`));
        if (found.length !== 1 || found[0] !== 'party_role_mismatch') {
          failures.push(`${definition.id} "${word} ${name}": ${found.join(',') || 'none'}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('an old draft keeps the start words only', () => {
    const old = { paperLayout: undefined };
    expect(kinds(matter('first_appeal', `प्रत्यर्थी ${FIRST}`, old))).toEqual([]);
    expect(kinds(matter('first_appeal', `प्रतिवादी ${FIRST}`, old))).toEqual(['party_role_mismatch']);
    expect(kinds(matter('injunction_application', `वादी ${SECOND}`, old))).toEqual([]);
  });
});
