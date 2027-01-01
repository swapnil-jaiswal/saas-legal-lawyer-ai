// M6: two petitioners and no respondent (or the reverse) is one side only, not both sides.
import { describe, expect, it } from 'vitest';
import { nextStep, type NextState } from './nextStep';

const base = (): NextState => ({
  docKind: 'petition',
  petitioners: 2,
  respondents: 1,
  hasTwoSides: true,
  partyFirst: 'petitioner',
  partySecond: 'respondent',
  extraRemedies: true,
  orderAndFactsGiven: true,
  factsUnconfirmed: 0,
  datesUnconfirmed: 0,
  stoppingQuestions: 0,
  sections: { total: 3, drafted: 0, nextName: 'Facts' },
  sectionsToReview: [],
  sectionsAwaiting: [],
  basisParagraphs: [],
  downloadBlockers: 0,
  downloaded: false,
  lastDownloaded: null,
  nextSectionTakesAuthorities: false,
});

describe('one side only when the other side has no named party', () => {
  it('two petitioners and no respondent asks for the respondent', () => {
    const step = nextStep({ ...base(), petitioners: 2, respondents: 0 });
    expect(step.place).toBe('parties');
    expect(step.key).toBe('next_step.one_side');
    expect(step.focus).toBe('respondent');
  });

  it('two respondents and no petitioner asks for the petitioner', () => {
    const step = nextStep({ ...base(), petitioners: 0, respondents: 2 });
    expect(step.place).toBe('parties');
    expect(step.key).toBe('next_step.one_side');
    expect(step.focus).toBe('petitioner');
  });

  it('a named party on each side keeps the step it had', () => {
    const step = nextStep({ ...base(), petitioners: 2, respondents: 1 });
    expect(step.key).not.toBe('next_step.one_side');
    expect(step.place).toBe('send');
  });
});
