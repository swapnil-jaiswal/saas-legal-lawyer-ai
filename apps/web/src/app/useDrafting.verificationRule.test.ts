// C1: the petition's verification by rule, behind an off switch. On a new draft (paperLayout 2) in English and
// latin numerals, with the switch on, the verification is written from the printed facts and affidavit paragraphs
// and their bases, with no model call. An old draft and a Hindi or Devanagari draft keep the existing path. A
// clause whose printed words are unchanged writes nothing. Invented data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import type { Basis, MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { buildSectionRequest, revisionInForce } from '@arzi/core/sections';
import { definitionFor, VERIFICATION_SOURCE_CHANGED_REASON, verificationRuleNeedsReview,
  verificationRulePromptVersion } from '@arzi/core/buildDocument';
import { UiLangProvider } from '../i18n/language';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import type { DraftingCore, DraftingResult } from '../contract';
import { buildOutgoing } from '../drafting/outgoing';
import { useDrafting } from './useDrafting';
import type { DraftingOptions } from './useDrafting';

const AT = '2030-01-10T10:00:00.000Z';
const CLAUSE = 'I, the deponent above named, do hereby verify that the contents of paragraph 1 of the facts and '
  + 'paragraph 1 of the affidavit are true to my personal knowledge.';

const draftOf = (sectionId: string, paras: [string, string, Basis | null][],
  promptVersion: string | null = null): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion,
    paragraphs: paras.map(([id, text, basis]) => ({ id, text, factIds: [], basis })) }],
});

const bodyOf = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', paperLayout: 2, docTypeId: 'petition',
  impugnedOrder: null, bareFacts: 'Invented facts', reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: 'The order came by post.', source: 'advocate', status: 'confirmed', quote: null,
    createdAt: AT }],
  chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [],
  sections: {
    facts: draftOf('facts', [['fp1', 'Invented fact one.', 'personal_knowledge']]),
    affidavit: draftOf('affidavit', [['ap1', 'Invented first paragraph.', 'personal_knowledge']]),
  },
  ...over,
});

const core = { buildMaskMapFromParties, buildSectionRequest } as unknown as DraftingCore;
const runSectionFn = vi.fn(async (): Promise<DraftingResult> => ({ ok: true, matter: bodyOf(),
  usage: { model: 'm', promptVersion: 'v', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 }, addedQuestions: 0 }));
const runExtractFn = vi.fn();

let lastChange: ((m: MatterBodyV1) => MatterBodyV1) | null = null;
const editLine = vi.fn(async (_line: string, change: (m: MatterBodyV1) => MatterBodyV1) => {
  lastChange = change;
  return 'here' as const;
});

const setup = (body: MatterBodyV1, lang?: 'hi') => {
  let n = 0;
  const options: DraftingOptions = {
    matterId: 'd1', matter: body, template: DEFAULT_TEMPLATE, runSectionFn, runExtractFn, core,
    client: { call: vi.fn() }, deps: { build: buildOutgoing, now: () => AT, newId: () => `id-${++n}` },
    passageText: () => null, currentLine: () => 'line-1', editLine,
  };
  return renderHook(() => useDrafting(options), lang === undefined ? undefined
    : { wrapper: ({ children }: { children: ReactNode }) => createElement(UiLangProvider, { value: lang }, children) });
};

const flush = async (): Promise<void> => { await new Promise((resolve) => setTimeout(resolve, 0)); };

beforeEach(() => {
  vi.stubEnv('VITE_VERIFICATION_RULE', 'on');
  editLine.mockClear();
  lastChange = null;
  runSectionFn.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('petition verification by rule in the drafting hook', () => {
  it('writes the clause from the facts and affidavit bases on a new draft, with no model call', async () => {
    const body = bodyOf();
    const view = setup(body);
    await act(async () => { view.result.current.generate('verification'); await flush(); });
    expect(runSectionFn).not.toHaveBeenCalled();
    expect(editLine).toHaveBeenCalledTimes(1);
    const next = lastChange!(body);
    const written = revisionInForce(next.sections.verification);
    expect(written?.paragraphs[0]?.text).toBe(CLAUSE);
    expect(written?.promptVersion).toContain('rule-verification:v1:');
  });

  it('leaves an old draft, with no paperLayout 2, to the existing preview path', async () => {
    const body = bodyOf({ paperLayout: undefined });
    const view = setup(body);
    await act(async () => { view.result.current.generate('verification'); await flush(); });
    expect(editLine).not.toHaveBeenCalled();
    expect(view.result.current.preview?.sectionId).toBe('verification');
  });

  it('leaves a Hindi or Devanagari draft to the existing preview path', async () => {
    for (const variant of [{ draftLanguage: 'hi' as const }, { draftNumerals: 'devanagari' as const }]) {
      editLine.mockClear();
      const body = bodyOf(variant);
      const view = setup(body);
      await act(async () => { view.result.current.generate('verification'); await flush(); });
      expect(editLine, JSON.stringify(variant)).not.toHaveBeenCalled();
      expect(view.result.current.preview?.sectionId, JSON.stringify(variant)).toBe('verification');
    }
  });

  it('writes nothing when the printed paragraphs already are the same clause, even with a blank paragraph', async () => {
    const body = bodyOf({
      sections: {
        facts: draftOf('facts', [['fp1', 'Invented fact one.', 'personal_knowledge']]),
        affidavit: draftOf('affidavit', [['ap1', 'Invented first paragraph.', 'personal_knowledge']]),
        verification: draftOf('verification', [['v1', CLAUSE, 'records'], ['v2', '   ', null]]),
      },
    });
    const view = setup(body);
    await act(async () => { view.result.current.generate('verification'); await flush(); });
    expect(editLine).toHaveBeenCalledTimes(1);
    const next = lastChange!(body);
    expect(next).toBe(body);
    expect(revisionInForce(next.sections.verification)?.paragraphs[0]?.basis).toBe('records');
    expect(next.sections.verification?.revisions).toHaveLength(1);
  });

  it('restamps a rule clause whose source changed when drafted again, even when the words are the same', async () => {
    const definition = definitionFor('petition')!;
    const base = bodyOf();
    const stamp = verificationRulePromptVersion(base, definition);
    const stale: SectionDraft = {
      ...draftOf('verification', [['v1', CLAUSE, null]], stamp),
      status: 'stale', staleBecause: VERIFICATION_SOURCE_CHANGED_REASON,
    };
    const body = bodyOf({ sections: { ...base.sections, verification: stale } });
    const view = setup(body);
    await act(async () => { view.result.current.generate('verification'); await flush(); });
    expect(editLine).toHaveBeenCalledTimes(1);
    const next = lastChange!(body);
    expect(revisionInForce(next.sections.verification)?.paragraphs[0]?.text).toBe(CLAUSE);
    expect(next.sections.verification?.status).toBe('drafted');
    expect(next.sections.verification?.staleBecause).toBeNull();
    expect(next.sections.verification?.revisions).toHaveLength(2);
    expect(next.sections.verification?.revisions[0]?.paragraphs[0]?.text).toBe(CLAUSE);
    expect(revisionInForce(next.sections.verification)?.promptVersion).toBe(stamp);
  });

  it('does not overwrite a clause the advocate edited by hand when drafted again', async () => {
    const definition = definitionFor('petition')!;
    const base = bodyOf();
    const stamp = verificationRulePromptVersion(base, definition);
    const hand: SectionDraft = draftOf('verification',
      [['v1', 'My own verification words.', 'personal_knowledge']], stamp);
    const body = bodyOf({ sections: { ...base.sections, verification: hand } });
    const view = setup(body);
    await act(async () => { view.result.current.generate('verification'); await flush(); });
    const next = lastChange!(body);
    expect(revisionInForce(next.sections.verification)?.paragraphs[0]?.text).toBe('My own verification words.');
    expect(next.sections.verification?.revisions).toHaveLength(1);
  });

  it('writes the new clause when a basis changed after the rule wrote the old one', async () => {
    const definition = definitionFor('petition')!;
    const before = bodyOf();
    const written = draftOf('verification', [['v1', CLAUSE, null]], verificationRulePromptVersion(before, definition));
    for (const status of ['stale', 'drafted', 'approved'] as const) {
      const body = bodyOf({ sections: { ...before.sections,
        facts: draftOf('facts', [['fp1', 'Invented fact one.', 'records']]),
        verification: { ...written, status, staleBecause: status === 'stale' ? VERIFICATION_SOURCE_CHANGED_REASON : null } } });
      editLine.mockClear();
      const view = setup(body);
      await act(async () => { view.result.current.generate('verification'); await flush(); });
      const next = lastChange!(body);
      const inForce = revisionInForce(next.sections.verification);
      expect(inForce?.paragraphs[0]?.text, status).not.toBe(CLAUSE);
      expect(inForce?.promptVersion, status).toBe(verificationRulePromptVersion(body, definition));
      expect(next.sections.verification?.revisions[0]?.paragraphs[0]?.text, status).toBe(CLAUSE);
    }
  });

  it('writes no second revision when the same rule clause is drafted again and nothing changed', async () => {
    const definition = definitionFor('petition')!;
    const base = bodyOf();
    const stamp = verificationRulePromptVersion(base, definition);
    const body = bodyOf({ sections: { ...base.sections,
      verification: draftOf('verification', [['v1', CLAUSE, null]], stamp) } });
    const view = setup(body);
    await act(async () => { view.result.current.generate('verification'); await flush(); });
    expect(editLine).toHaveBeenCalledTimes(1);
    expect(lastChange!(body)).toBe(body);
  });

  const HAND_EN = 'You changed this clause yourself, so it stays as it is. Check it against the paragraphs and '
    + 'correct it by hand.';
  const HAND_HI = 'आपने यह वाक्य स्वयं बदला है, इसलिए यह जैसा है वैसा ही रहेगा। इसे अनुच्छेदों से मिलाकर देखें और '
    + 'हाथ से सुधारें।';

  // A rule clause changed by hand, then the facts basis changed: the block stands and the hand words stay.
  const handBody = (): MatterBodyV1 => {
    const definition = definitionFor('petition')!;
    const base = bodyOf();
    const stamp = verificationRulePromptVersion(base, definition);
    const first = draftOf('verification', [['v1', 'My own verification words.', 'personal_knowledge']], stamp);
    const hand: SectionDraft = { ...first, revisions: [{ ...first.revisions[0]!,
      paragraphs: [{ id: 'v1', text: 'My own verification words.', factIds: [], basis: 'personal_knowledge',
        editedBy: 'advocate' }] }] };
    return bodyOf({ sections: { ...base.sections,
      facts: draftOf('facts', [['fp1', 'Invented fact one.', 'records']]),
      verification: hand } });
  };

  it('row 4: Draft again at the block keeps the hand words and says so, never that it was drafted', async () => {
    const definition = definitionFor('petition')!;
    const body = handBody();
    expect(verificationRuleNeedsReview(body, definition)).toBe(true);
    const view = setup(body);
    await act(async () => { view.result.current.generate('verification'); await flush(); });
    const next = lastChange!(body);
    expect(revisionInForce(next.sections.verification)?.paragraphs[0]?.text).toBe('My own verification words.');
    expect(next.sections.verification?.revisions).toHaveLength(1);
    expect(view.result.current.status).toBe(HAND_EN);
    expect(view.result.current.status).not.toContain('was drafted');
  });

  it('row 4 Hindi: the same sentence in Hindi, as the unchecked Hindi line holds it', async () => {
    const body = handBody();
    const view = setup(body, 'hi');
    await act(async () => { view.result.current.generate('verification'); await flush(); });
    expect(view.result.current.status).toBe(HAND_HI);
  });

  it('row 1: Draft again on the untouched clause after a basis change writes the new clause and says drafted', async () => {
    const definition = definitionFor('petition')!;
    const before = bodyOf();
    const written = draftOf('verification', [['v1', CLAUSE, null]], verificationRulePromptVersion(before, definition));
    const body = bodyOf({ sections: { ...before.sections,
      facts: draftOf('facts', [['fp1', 'Invented fact one.', 'records']]),
      verification: { ...written, status: 'stale', staleBecause: VERIFICATION_SOURCE_CHANGED_REASON } } });
    const view = setup(body);
    await act(async () => { view.result.current.generate('verification'); await flush(); });
    const next = lastChange!(body);
    const inForce = revisionInForce(next.sections.verification);
    expect(inForce?.paragraphs[0]?.text).not.toBe(CLAUSE);
    expect(inForce?.promptVersion).toBe(verificationRulePromptVersion(body, definition));
    expect(verificationRuleNeedsReview(next, definition)).toBe(false);
    expect(view.result.current.status).toBe('The section was drafted. Read it before you approve it.');
  });

  it('row 10: switch off, a clause changed by hand takes the preview path as before', async () => {
    vi.stubEnv('VITE_VERIFICATION_RULE', 'off');
    const body = handBody();
    const view = setup(body);
    await act(async () => { view.result.current.generate('verification'); await flush(); });
    expect(editLine).not.toHaveBeenCalled();
    expect(view.result.current.preview?.sectionId).toBe('verification');
    expect(view.result.current.status).toBeNull();
  });
});
