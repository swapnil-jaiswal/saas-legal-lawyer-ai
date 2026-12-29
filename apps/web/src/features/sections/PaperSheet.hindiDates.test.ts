// The heading of the list of dates reads on the screen as the Word file prints it: in Hindi for a Hindi paper.
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { buildCaseDocument, definitionFor } from '@arzi/core/buildDocument';
import { parseCourtTemplate } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { emptyMatter } from '@arzi/core/matterOps';
import type { ChronologyEntry, MatterBodyV1, SectionSpec } from '@arzi/core/matter';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { BuildIndexPlanFn, BuildPartFn, ResolveExportRefsFn } from '@arzi/core/signatures45';
import { renderHindi } from '../../i18n/testing';
import { PaperSheet, paperListOfDates } from './PaperSheet';

const NOW = '2026-12-12T10:00:00.000Z';
const ROW: ChronologyEntry = {
  id: 'c1', date: null, dateText: '1 March 2024', event: 'The order was passed.', factIds: [], annexureId: null,
  quote: null, status: 'confirmed',
};
const matter = (draftLanguage: 'en' | 'hi'): MatterBodyV1 => ({ ...emptyMatter(), draftLanguage, chronology: [ROW] });
const template = (): CourtTemplateV1 => {
  const parsed = parseCourtTemplate(structuredClone(COURT_TEMPLATE_DATA[0]));
  if (!parsed.ok) throw new Error(`template invalid: ${parsed.errors.join('; ')}`);
  return parsed.template;
};
const listSpec: SectionSpec = {
  id: 'list_of_dates', document: 'petition', title: 'List of dates', source: 'code',
  requiresFacts: false, contextFrom: [],
};

/** The heading the Word file prints for the list of dates, read from the built document. */
const wordHeading = (m: MatterBodyV1, t: CourtTemplateV1): string => {
  let n = 0;
  const refs = vi.fn<ResolveExportRefsFn>((text) => ({ text, missingRefs: [], citations: [], damaged: [] }));
  const part = vi.fn<BuildPartFn>(() => ({ blocks: [], warnings: [] }));
  const indexPlan = vi.fn<BuildIndexPlanFn>(() => ({ rows: [], pageSource: 'field', noteKey: 'index_by_field' }));
  const doc = buildCaseDocument({
    matter: m, document: 'petition', template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented petition', labels: new Map(),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: NOW, newId: () => `id-${++n}`,
  }, { refs, part, indexPlan });
  const section = doc.sections.find((one) => one.sectionId === 'list_of_dates');
  if (section === undefined) throw new Error('no list of dates section');
  const headingBlock = section.blocks.find((block) => block.kind === 'heading');
  if (headingBlock === undefined || headingBlock.kind !== 'heading') throw new Error('no heading block');
  return headingBlock.runs.map((run) => run.text).join('');
};

/** The heading shown on the paper for the list of dates, read from the screen. */
const shownHeading = (lang: 'en' | 'hi', m: MatterBodyV1, t: CourtTemplateV1): string => {
  const listOfDates = paperListOfDates(m, t, definitionFor('petition'));
  const sheet = createElement(PaperSheet, {
    catalogue: [listSpec], document: 'petition', sections: {}, labels: new Map(), render: (text: string) => text,
    wide: true, onOpenParagraph: vi.fn(), onOpenSection: vi.fn(), listOfDates,
  });
  if (lang === 'hi') renderHindi(sheet); else render(sheet);
  const region = screen.getByRole('region', { name: lang === 'hi' ? 'तारीखों की सूची' : 'List of dates' });
  return within(region).getByRole('heading', { level: 2 }).textContent ?? '';
};

describe('the heading of the list of dates', () => {
  it('reads on the screen in Hindi in a Hindi paper, as the Word file prints it, and the template\'s own in an English one', () => {
    const t = template();
    const hindi = matter('hi');
    const hindiShown = shownHeading('hi', hindi, t);
    expect(hindiShown).toBe(wordHeading(hindi, t));
    expect(hindiShown).toMatch(/^[\u0900-\u097F ]+$/);
    cleanup();
    const english = matter('en');
    const englishShown = shownHeading('en', english, t);
    expect(englishShown).toBe(wordHeading(english, t));
    expect(englishShown).toBe(t.sectionTitles.list_of_dates ?? t.listOfDates.title);
    cleanup();
  });
});
