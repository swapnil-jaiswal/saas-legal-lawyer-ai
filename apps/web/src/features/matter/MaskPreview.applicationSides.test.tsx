// The mask preview and the outgoing readable view label a party token with the open draft's side words: an old
// general application keeps Petitioner and Respondent, a new draft shows Applicant and Opposite party, in English
// and Hindi. Invented names only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import type { Party } from '@arzi/core/matter';
import type { MaskPreview as Preview } from '@arzi/core/masking';
import { rememberPartiesApplicationSides } from '@arzi/core/causeLabels';
import { translate } from '@arzi/core/i18n';
import { UiLangProvider } from '../../i18n/language';
import { MaskPreview, tokenLabels } from './MaskPreview';
import { SentContent } from '../sections/SentContent';

afterEach(cleanup);

const baseParties = (): Party[] => [
  { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
  { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
];

/** The open draft's answer carried on its party objects, as the autosave hook marks them. */
const marked = (newSides: boolean): Party[] => {
  const parties = baseParties();
  rememberPartiesApplicationSides(parties, newSides);
  return parties;
};

const masked = 'Against [[PARTY_1]] and [[PARTY_2]]';
const spanOf = (token: string) => {
  const start = masked.indexOf(token);
  return { start, end: start + token.length, token };
};
const preview: Preview = {
  masked,
  spans: [spanOf('[[PARTY_1]]'), spanOf('[[PARTY_2]]')],
  unmaskedHits: [],
  warnings: [],
};

const maskProps = {
  preview, suggestedNotInRegister: [], onConfirm: vi.fn(), onCancel: vi.fn(), onAddName: vi.fn(),
  onRefresh: vi.fn(), visibleParts: [], onHidePart: vi.fn(),
};

const chipTexts = (container: HTMLElement, token: string): string[] =>
  [...container.querySelectorAll(`[data-token="${token}"]`)].map((chip) => chip.textContent ?? '');

const renderMask = (newSides: boolean, lang: 'en' | 'hi'): HTMLElement => {
  const view = render(
    <UiLangProvider value={lang}>
      <MaskPreview {...maskProps} docType="misc_application" parties={marked(newSides)} />
    </UiLangProvider>,
  );
  return view.container;
};

const sentJson = JSON.stringify({
  docType: 'misc_application', matter: { facts: [{ text: 'Against [[PARTY_1]] and [[PARTY_2]]' }] },
});

const renderSent = (newSides: boolean, lang: 'en' | 'hi'): HTMLElement => {
  const view = render(
    <UiLangProvider value={lang}>
      <SentContent json={sentJson} parties={marked(newSides)} docType="misc_application" />
    </UiLangProvider>,
  );
  return view.container;
};

describe('the side words of the mask preview and the outgoing view', () => {
  it('shows Petitioner and Respondent on an old draft in English and Hindi', () => {
    const en = renderMask(false, 'en');
    expect(chipTexts(en, '[[PARTY_1]]')).toEqual(['Petitioner 1']);
    expect(chipTexts(en, '[[PARTY_2]]')).toEqual(['Respondent 1']);
    cleanup();
    const hi = renderMask(false, 'hi');
    expect(chipTexts(hi, '[[PARTY_1]]')).toEqual(['याचिकाकर्ता 1']);
    expect(chipTexts(hi, '[[PARTY_2]]')).toEqual(['प्रतिवादी 1']);
  });

  it('shows Applicant and Opposite party on a new draft in English and Hindi', () => {
    const en = renderMask(true, 'en');
    expect(chipTexts(en, '[[PARTY_1]]')).toEqual(['Applicant 1']);
    expect(chipTexts(en, '[[PARTY_2]]')).toEqual(['Opposite party 1']);
    cleanup();
    const hi = renderMask(true, 'hi');
    expect(chipTexts(hi, '[[PARTY_1]]')).toEqual(['आवेदक 1']);
    expect(chipTexts(hi, '[[PARTY_2]]')).toEqual(['प्रत्यर्थी 1']);
  });

  it('keeps Petitioner and Respondent in the outgoing view of an old draft in English and Hindi', () => {
    const en = renderSent(false, 'en');
    expect(chipTexts(en, '[[PARTY_1]]')).toEqual(['Petitioner 1']);
    expect(chipTexts(en, '[[PARTY_2]]')).toEqual(['Respondent 1']);
    cleanup();
    const hi = renderSent(false, 'hi');
    expect(chipTexts(hi, '[[PARTY_1]]')).toEqual(['याचिकाकर्ता 1']);
    expect(chipTexts(hi, '[[PARTY_2]]')).toEqual(['प्रतिवादी 1']);
  });

  it('shows Applicant and Opposite party in the outgoing view of a new draft in English and Hindi', () => {
    const en = renderSent(true, 'en');
    expect(chipTexts(en, '[[PARTY_1]]')).toEqual(['Applicant 1']);
    expect(chipTexts(en, '[[PARTY_2]]')).toEqual(['Opposite party 1']);
    cleanup();
    const hi = renderSent(true, 'hi');
    expect(chipTexts(hi, '[[PARTY_1]]')).toEqual(['आवेदक 1']);
    expect(chipTexts(hi, '[[PARTY_2]]')).toEqual(['प्रत्यर्थी 1']);
  });

  it('keeps the old words when the draft answer is not known', () => {
    const labels = tokenLabels(baseParties(), (key) => translate('en', key), 'misc_application');
    expect(labels.get('[[PARTY_1]]')).toBe('Petitioner 1');
    expect(labels.get('[[PARTY_2]]')).toBe('Respondent 1');
  });
});
