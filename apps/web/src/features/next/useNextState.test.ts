// The next-step state from a matter: typed words with no fact brought back lead to the send sheet, never to a grey
// draft button; every paper names its own two sides in English and Hindi; and for a table of 25 states the button
// the line leads to is one the screen really enables.
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { emptyMatter } from '@arzi/core/matterOps';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { translate } from '@arzi/core/i18n';
import { nextStep } from '@arzi/core/nextStep';
import { withDateFacts } from '@arzi/core/dateFacts';
import { definitionFor, sectionRequiresFacts } from '@arzi/core/buildDocument';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import type { NextStep } from '@arzi/core/nextStep';
import { buildNextState, nextSummaryOf, useNextGo } from './useNextState';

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

const confirmedFact = () => [{ id: 'f1', text: 'Invented fact.', source: 'bare_facts' as const, status: 'confirmed' as const,
  quote: null, createdAt: NOW }];
const sectionDraft = (key: string, status: string) => ({
  sectionId: key, status, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text: 'Invented paragraph.', factIds: [], basis: 'personal_knowledge' }] }],
});

describe('buildNextState: judgments asked only before a section whose definition cites them', () => {
  it('a petition with synopsis approved and no judgments drafts the Facts next, never asking for judgments', () => {
    const state = stateOf({ parties: named(), facts: confirmedFact(),
      sections: { synopsis: sectionDraft('synopsis', 'approved') } as unknown as MatterBodyV1['sections'] });
    const step = nextStep(state);
    expect(state.nextSectionTakesAuthorities).toBe(false);
    expect(step.place).toBe('section');
    expect(translate('en', step.key, step.params)).toBe('Next: draft the Facts');
    expect(step.alt).toBeUndefined();
  });

  it('before the Grounds, whose definition cites judgments, a petition asks for them with the way on', () => {
    const state = stateOf({ parties: named(), facts: confirmedFact(),
      sections: { synopsis: sectionDraft('synopsis', 'approved'),
        facts: sectionDraft('facts', 'approved') } as unknown as MatterBodyV1['sections'] });
    const step = nextStep(state);
    expect(state.nextSectionTakesAuthorities).toBe(true);
    expect(step.place).toBe('authorities');
    expect(translate('en', step.key, step.params)).toBe('Next: add the judgments you rely on, then draft the Grounds.');
    expect(step.alt).toBe('draft_without_judgments');
  });

  it('in Hindi the section title is Hindi and the jump names the section key', () => {
    const state = stateOf({ parties: named(), facts: confirmedFact(),
      sections: { synopsis: sectionDraft('synopsis', 'approved') } as unknown as MatterBodyV1['sections'] }, 'hi');
    expect(state.sections.nextName).toBe('तथ्य');
    const step = nextStep(state);
    expect(step.place).toBe('section');
    expect(step.focus).toBe('facts');
    expect(translate('hi', step.key, step.params)).toBe('आगे: तथ्य तैयार करें');
    const label = translate('hi', step.button ?? '', step.buttonParams ?? {});
    expect(label).toContain('तथ्य');
    expect(label).not.toContain('Facts');
  });

  it('the saved summary holds the section title in both languages, from the paper\'s definition, not the key', () => {
    const matter = body({ parties: named(), facts: confirmedFact(),
      sections: { synopsis: sectionDraft('synopsis', 'approved') } as unknown as MatterBodyV1['sections'] });
    const summary = nextSummaryOf('petition', matter);
    expect(summary.key).toBe('next_step.section');
    expect(summary.params).toEqual({ name: 'Facts', nameHi: 'तथ्य' });
    expect(summary.focus).toBe('facts');
  });

  it('an appeal saves the grounds of appeal title in both languages, and the judgments line saves it too', () => {
    const matter = body({ parties: named(), facts: confirmedFact(),
      sections: { facts: sectionDraft('facts', 'approved') } as unknown as MatterBodyV1['sections'] });
    const summary = nextSummaryOf('first_appeal', matter);
    expect(summary.key).toBe('next_step.authorities_add');
    expect(summary.params).toEqual({ name: 'Grounds of appeal', nameHi: 'अपील के आधार' });
  });

  it('a replication saves its own reply title in both languages, not the shared key words', () => {
    const matter = body({ parties: named(), facts: confirmedFact(),
      sections: { verification: sectionDraft('verification', 'approved') } as unknown as MatterBodyV1['sections'] });
    const summary = nextSummaryOf('replication', matter);
    expect(summary.key).toBe('next_step.section');
    expect(summary.params).toEqual({ name: 'Reply to the written statement', nameHi: 'लिखित कथन का उत्तर' });
    expect(summary.focus).toBe('reply');
  });

  it('an appeal with an open question reads the remedies line; a plaint is its own kind', () => {
    const appeal = ALL_DEFINITIONS.find((d) => d.id === 'first_appeal') ?? null;
    const matter = body({ parties: named(), facts: confirmedFact(),
      sections: { facts: sectionDraft('facts', 'approved') } as unknown as MatterBodyV1['sections'] });
    const state = buildNextState({ docType: 'first_appeal', matter, definition: appeal, blockingCount: 0,
      lastDownloaded: null, openQuestions: 1 });
    expect(state.extraRemedies).toBe(true);
    const step = nextStep(state);
    expect(step.place).toBe('questions');
    expect(translate('en', step.key, step.params))
      .toBe('You can draft without these. Check delay and other remedies before filing.');
    const pleading = ALL_DEFINITIONS.find((d) => d.family === 'pleading' && !/vakalat/i.test(d.id)) ?? null;
    if (pleading !== null) {
      const plaint = buildNextState({ docType: pleading.id, matter, definition: pleading, blockingCount: 0,
        lastDownloaded: null });
      expect(plaint.docKind).toBe('plaint');
      expect(plaint.extraRemedies).toBe(false);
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

describe('useNextGo: a Check review step opens the section in Draft', () => {
  it('routes review to Draft cards and focuses the keyed heading even when it is asked from Check', async () => {
    const panel = document.createElement('div');
    panel.id = 'panel-draft';
    const card = document.createElement('div');
    card.setAttribute('data-section-key', 'synopsis');
    const heading = document.createElement('h2');
    heading.textContent = 'Invented heading';
    card.appendChild(heading);
    panel.appendChild(card);
    document.body.appendChild(panel);
    const setStage = vi.fn();
    const setDraftView = vi.fn();
    const { result } = renderHook(() => useNextGo({
      setStage, setStep: vi.fn(), requestReveal: vi.fn(), setDraftView,
    }));
    const step: NextStep = { place: 'review', stage: 'check', focus: 'synopsis', count: 1,
      key: 'next_step.not_approved_one', params: { n: 1 }, button: 'next_step.btn_go_to_section' };
    act(() => { result.current(step); });
    expect(setStage).toHaveBeenCalledWith('draft');
    expect(setDraftView).toHaveBeenCalledWith('cards');
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 60); }); });
    expect(document.activeElement).toBe(heading);
    panel.remove();
  });
});

describe('buildNextState: a paragraph waiting for a basis names its section', () => {
  it('names the section of each paragraph waiting for a basis, so two sections do not read as the same number', () => {
    const waiting = (key: 'facts' | 'affidavit') => ({
      sectionId: key, status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p1', text: 'Invented paragraph.', factIds: [], basis: null }] }],
    });
    const state = stateOf({ parties: named(), bareFacts: 'Invented words.',
      facts: [{ id: 'f1', text: 'Invented fact.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: NOW }],
      sections: { facts: waiting('facts'), affidavit: waiting('affidavit') } as unknown as MatterBodyV1['sections'] });
    expect(state.basisParagraphs).toEqual(['Facts, paragraph 1', 'Affidavit, paragraph 1']);
    const step = nextStep(state);
    expect(step.place).toBe('basis');
    expect(step.count).toBe(2);
  });
});

// The next-step line reads the draft-wide basis the same way the papers and the gate do: a sworn paragraph with no
// basis of its own but covered by the whole-draft choice is not waiting for a basis.
describe('buildNextState: the draft-wide basis', () => {
  const AT = '2026-12-29T10:00:00.000Z';
  const draftedSections = (definition: NonNullable<ReturnType<typeof definitionFor>>) => Object.fromEntries(
    definition.sections.map((section) => [section.key, {
      sectionId: section.key, status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: `p-${section.key}`, text: 'Invented paragraph text.', factIds: [], basis: null }] }],
    }])) as unknown as MatterBodyV1['sections'];
  const definition = definitionFor('petition');
  const matter = (oneBasis?: MatterBodyV1['oneBasis']) => ({
    kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'Invented bare fact.',
    reliefSought: '', stay: { sought: false, interimRelief: '' },
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    facts: [{ id: 'f1', text: 'Invented confirmed fact.', source: 'bare_facts', status: 'confirmed', quote: null,
      createdAt: AT }],
    chronology: [], annexures: [], interview: [],
    sections: draftedSections(definition as NonNullable<typeof definition>), questions: [],
    earlierProceedingRefs: [], authorities: [], confirmations: [], ...(oneBasis === undefined ? {} : { oneBasis }),
  }) as unknown as MatterBodyV1;

  it('does not list paragraphs whose basis comes from the whole-draft choice', () => {
    const withoutChoice = buildNextState({ docType: 'petition', matter: matter(), definition, blockingCount: 0,
      lastDownloaded: null });
    expect(withoutChoice.basisParagraphs.length).toBeGreaterThan(0);
    const withChoice = buildNextState({ docType: 'petition', matter: matter('personal_knowledge'), definition,
      blockingCount: 0, lastDownloaded: null });
    expect(withChoice.basisParagraphs).toEqual([]);
    expect(nextStep(withChoice)).toMatchObject({ key: 'next_step.download', stage: 'check', place: 'download' });
  });
});
