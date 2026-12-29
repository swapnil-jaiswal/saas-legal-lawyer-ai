// The next-step state from a matter: typed words with no fact brought back lead to the send sheet, never to a grey
// draft button; every paper names its own two sides in English and Hindi; and for a table of 25 states the button
// the line leads to is one the screen really enables.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { translate } from '@arzi/core/i18n';
import { nextStep } from '@arzi/core/nextStep';
import { withDateFacts } from '@arzi/core/dateFacts';
import { sectionRequiresFacts } from '@arzi/core/buildDocument';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { buildNextState } from './useNextState';

const NOW = '2026-12-01T10:00:00.000Z';
const party = (role: 'petitioner' | 'respondent', name: string): Party =>
  ({ id: `${role}-1`, role, order: 1, name, aliases: [], description: '' });
const named = (): Party[] => [party('petitioner', 'Zorvan Quillfeather'), party('respondent', 'Mirel Tandakar')];

const body = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  ...over,
});

const stateOf = (over: Partial<MatterBodyV1> = {}, lang: 'en' | 'hi' = 'en') => buildNextState({
  docType: 'petition', matter: body(over), definition: ALL_DEFINITIONS.find((d) => d.id === 'petition') ?? null,
  blockingCount: 0, lastDownloaded: null, lang,
});

describe('buildNextState: typed words, no fact brought back', () => {
  it('leads to Check what will be sent, not to a grey draft button', () => {
    const state = stateOf({ bareFacts: 'The order was passed.', parties: named() });
    const step = nextStep(state);
    expect(step.place).toBe('send');
    expect(translate('en', step.key, step.params))
      .toBe('Check exactly what the AI will receive, including any names still visible.');
    expect(translate('en', step.button ?? '', step.buttonParams ?? {})).toBe('Check what will be sent');
    expect(state.orderAndFactsGiven).toBe(false);
  });
});

describe('buildNextState: every paper names its own two sides', () => {
  it.each(ALL_DEFINITIONS.flatMap((definition) =>
    (['en', 'hi'] as const).map((lang) => [definition.id, definition, lang] as const)))('%s %s', (_id, definition, lang) => {
    const matter = body({ facts: [{ id: 'f1', text: 'Invented fact.', source: 'bare_facts', status: 'confirmed',
      quote: null, createdAt: NOW }], parties: [party('petitioner', 'Zorvan Quillfeather')] });
    const state = buildNextState({ docType: definition.id, matter, definition, blockingCount: 0, lastDownloaded: null, lang });
    const step = nextStep(state);
    expect(step.place).toBe('parties');
    const second = definition.parties.find((side) => side.role === 'respondent')?.label ?? 'Respondent';
    const label = translate(lang, step.button ?? '', step.buttonParams ?? {});
    if (lang === 'en') expect(label).toBe(`Add ${second}`);
    else {
      expect(label).not.toContain(second);
      expect(label).toMatch(/[\u0900-\u097F]/);
    }
  });
});

describe('buildNextState: 25 states, the button the line leads to is usable', () => {
  const typed = [false, true];
  const facts: ('none' | 'proposed' | 'confirmed')[] = ['none', 'proposed', 'confirmed'];
  const sides: ('none' | 'one' | 'both')[] = ['none', 'one', 'both'];
  const drafted = [0, 1, 3];
  const states: number[] = [];
  for (let n = 0; n < 25; n += 1) states.push(n);
  const one = (n: number) => {
    const theyTyped = typed[n % 2];
    const factState = facts[Math.floor(n / 2) % 3];
    const sideState = sides[Math.floor(n / 6) % 3];
    const draftedCount = drafted[Math.floor(n / 18) % 3] ?? 0;
    const definition = ALL_DEFINITIONS.find((d) => d.id === 'petition') ?? null;
    const matter = body({
      bareFacts: theyTyped ? 'The order was passed.' : '',
      parties: sideState === 'none' ? [] : sideState === 'one' ? [party('petitioner', 'Zorvan Quillfeather')] : named(),
      facts: factState === 'none' ? [] : [{ id: 'f1', text: 'Invented fact.', source: 'bare_facts' as const,
        status: factState === 'proposed' ? 'proposed' as const : 'confirmed' as const, quote: null, createdAt: NOW }],
      sections: draftedCount === 0 ? {} : draftedCount === 1
        ? { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
          revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
            paragraphs: [{ id: 'p1', text: 'Invented paragraph.', factIds: [], basis: null }] }] } }
        : {
          facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
            revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
              paragraphs: [{ id: 'p1', text: 'Invented paragraph.', factIds: [], basis: null }] }] },
          grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
            revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
              paragraphs: [{ id: 'p1', text: 'Invented paragraph.', factIds: [], basis: null }] }] },
          synopsis: { sectionId: 'synopsis', status: 'drafted', currentRev: 1, staleBecause: null,
            revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
              paragraphs: [{ id: 'p1', text: 'Invented paragraph.', factIds: [], basis: null }] }] },
        } as unknown as MatterBodyV1['sections'],
    });
    const state = buildNextState({ docType: 'petition', matter, definition, blockingCount: 0, lastDownloaded: null });
    const step = nextStep(state);
    const hasConfirmedFact = withDateFacts(matter, definition).facts.some((fact) => fact.status === 'confirmed');
    return { state, step, hasConfirmedFact, definition };
  };

  it.each(states.map((n) => [n, n] as const))('state %i leads to a usable button', (n) => {
    const { state, step, hasConfirmedFact } = one(n);
    if (step.place === 'section') {
      const spec = state.sections.nextName;
      const requires = spec !== null && sectionRequiresFacts('petition', spec.toLowerCase());
      // Same rule the section card uses to grey its Draft button.
      expect(!requires || hasConfirmedFact).toBe(true);
    }
    if (step.place === 'send') expect(state.petitioners + state.respondents).toBeGreaterThan(0);
    if (step.place === 'facts') expect(state.factsUnconfirmed).toBeGreaterThan(0);
    if (step.place === 'review') expect(state.sectionsAwaiting?.length ?? 0).toBeGreaterThan(0);
    if (step.place === 'basis') expect(state.basisParagraphs.length).toBeGreaterThan(0);
    if (step.place === 'done') expect(step.button).toBeNull();
    expect(step.button === null || translate('en', step.button, step.buttonParams ?? {})).not.toBe('');
  });
});
