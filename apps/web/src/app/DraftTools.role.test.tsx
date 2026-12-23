// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { emptyMatter } from '@arzi/core/matterOps';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument } from '@arzi/core/document';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { RunExport } from '../contract45';
import { UiLangProvider } from '../i18n/language';
import { DraftToolPanel, saveVakalatnama } from './DraftTools';

const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const matter = (): MatterBodyV1 => ({
  ...emptyMatter(),
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Invented Unsure', aliases: [], description: '', roleChosen: false },
    { id: 'r1', role: 'respondent', order: 1, name: 'State of Invented Pradesh', aliases: [], description: '' },
  ],
  fieldValues: { 'vakalatnama.advocates': 'Invented Mira', 'vakalatnama.address': '9 Invented Chambers',
    'vakalatnama.mobile': '00000 00000', 'vakalatnama.place': 'Lucknow', 'vakalatnama.date': '2026-12-24' },
});
const input = (m: MatterBodyV1): Parameters<RunExport>[0] => {
  let n = 0;
  return { fileName: 'Invented writ.docx', gateInput: {} as Parameters<RunExport>[0]['gateInput'],
    build: { matter: m, document: 'petition', template, usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented writ', labels: new Map(),
      now: '2026-12-23T09:00:00.000Z', newId: () => `n${(n += 1)}`,
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null } } };
};
const steps = () => {
  const parts = vi.fn<(doc: CaseDocument) => unknown>(() => ({}));
  const save = vi.fn<(file: { fileName: string }) => void>();
  return { parts, save, write: () => new Uint8Array([1]) };
};

afterEach(() => { cleanup(); });

describe('a party whose role is not chosen', () => {
  it('stops the download before the file is made', async () => {
    const m = matter();
    const d = steps();
    expect(await saveVakalatnama(m, input(m), d as unknown as Parameters<RunExport>[1])).not.toBe('saved');
    expect(d.save).not.toHaveBeenCalled();
  });

  it('says which party in English and in Hindi', async () => {
    const m = matter();
    const t = (lang: 'en' | 'hi') => (key: string, params?: Readonly<Record<string, string | number>>) => translate(lang, key, params);
    const renderPanel = (lang: 'en' | 'hi') => render(
      <UiLangProvider value={lang}>
        <DraftToolPanel t={t(lang)} tool="vakalatnama" matter={m} title="Invented draft" court="Invented Court" nextDate={null}
          orderNote="" annexureLabelOf={(k) => `Annexure ${k}`} draftInput={() => input(m)} steps={steps() as unknown as Parameters<RunExport>[1]}
          savePdf={vi.fn()} onFieldValues={vi.fn()} onClose={vi.fn()} />
      </UiLangProvider>,
    );
    renderPanel('en');
    fireEvent.click(screen.getByRole('button', { name: translate('en', 'vakalatnama.download') }));
    const en = await screen.findByText(new RegExp('Invented Unsure'));
    expect(en.textContent).toContain('Invented Unsure');
    expect(en.textContent).not.toBe(translate('en', 'vakalatnama.failed'));
    cleanup();
    renderPanel('hi');
    fireEvent.click(screen.getByRole('button', { name: translate('hi', 'vakalatnama.download') }));
    const hi = await screen.findByText(new RegExp('Invented Unsure'));
    expect(hi.textContent).toContain('Invented Unsure');
    expect(hi.textContent).toBe(translate('hi', 'vakalatnama.role_not_chosen', { party: 'Invented Unsure' }));
  });
});
