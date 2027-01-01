// @vitest-environment jsdom
// The panel's blank-line warning follows the document the paper is built for, not the draft's own type.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { emptyMatter } from '@arzi/core/matterOps';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { DocumentId, MatterBodyV1 } from '@arzi/core/matter';
import type { RunExport } from '../contract45';
import { UiLangProvider } from '../i18n/language';
import { DraftToolPanel } from './DraftTools';

const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const matter = (docTypeId: DocumentId): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId,
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Invented Vaidehi', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Invented Board of Clerks', aliases: [], description: '' }],
  docAnswers: { court: 'Invented District Court', suit_number: 'Invented Suit 7 of 2026' },
  fieldValues: { 'vakalatnama.advocates': 'Invented Mira', 'vakalatnama.address': '9 Invented Chambers',
    'vakalatnama.mobile': '00000 00000', 'vakalatnama.place': 'Invented Town', 'vakalatnama.date': '2026-12-24' },
});
const input = (m: MatterBodyV1, document: DocumentId): Parameters<RunExport>[0] => {
  let n = 0;
  return { fileName: 'Invented writ.docx', gateInput: {} as Parameters<RunExport>[0]['gateInput'],
    build: { matter: m, document, template, usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented writ', labels: new Map(),
      now: '2026-12-23T09:00:00.000Z', newId: () => `n${(n += 1)}`,
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null } } };
};
const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);
const panel = (m: MatterBodyV1, document: DocumentId) => render(
  <UiLangProvider value="en">
    <DraftToolPanel t={t} tool="vakalatnama" matter={m} title="Invented draft" court="Invented Court" nextDate={null}
      orderNote="" annexureLabelOf={(k) => `Annexure ${k}`} draftInput={() => input(m, document)}
      steps={{} as Parameters<RunExport>[1]} savePdf={vi.fn()} onFieldValues={vi.fn()} onClose={vi.fn()} />
  </UiLangProvider>,
);

afterEach(() => { cleanup(); });

describe('the vakalatnama panel blanks for the paper document', () => {
  it('names no court, bench or case number blank when the paper is the injunction application', () => {
    panel(matter('petition'), 'injunction_application');
    expect(screen.queryByText(/These will print as a blank line/)).toBeNull();
  });
  it('names court, bench and case number blanks when the paper is the petition', () => {
    panel(matter('injunction_application'), 'petition');
    const hint = screen.getByText(/These will print as a blank line/);
    expect(hint.textContent).toContain(translate('en', 'vakalatnama.gap.court'));
    expect(hint.textContent).toContain(translate('en', 'vakalatnama.gap.bench'));
    expect(hint.textContent).toContain(translate('en', 'vakalatnama.gap.case_number'));
  });
});
