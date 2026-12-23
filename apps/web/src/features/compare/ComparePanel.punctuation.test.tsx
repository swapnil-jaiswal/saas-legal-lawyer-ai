import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import { translate } from '@arzi/core/i18n';
import type { DraftRecord } from '@arzi/core/types';
import type { DraftStore } from '../../contract';
import { ComparePanel } from './ComparePanel';

const AT = '2026-12-13T10:00:00.000Z';
const TITLE = 'Invented writ petition';
const t = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('en', key, params);
const rev = (n: number, text: string): SectionDraft['revisions'][number] => ({
  rev: n, createdAt: AT, instruction: null, model: null, promptVersion: null,
  paragraphs: [{ id: 'p0', text, factIds: [], basis: null }],
});
const matter: MatterBodyV1 = {
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 2, staleBecause: null,
    revisions: [rev(1, 'The notice was served.'), rev(2, 'The notice was served,')] } },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
};
const matterWith = (before: string, after: string): MatterBodyV1 => ({
  ...matter,
  sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 2, staleBecause: null,
    revisions: [rev(1, before), rev(2, after)] } },
});
const record: DraftRecord = {
  schemaVersion: 1,
  meta: { id: 'd1', title: TITLE, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: AT, updatedAt: AT, versions: { d1: 1 }, revision: 1, deleted: false },
  body: matter as unknown as Record<string, unknown>,
};
const store: DraftStore = {
  list: async () => [record.meta], get: async () => record, put: async () => undefined,
  replaceIf: async () => true, remove: async () => true, all: async () => [record],
};
const catalogue = [{ id: 'grounds' as const, document: 'petition' as const, title: 'Grounds', source: 'model' as const,
  requiresFacts: false, contextFrom: [] }];

describe('ComparePanel word counts', () => {
  it('does not count a changed punctuation mark as an added and a removed word', async () => {
    render(<ComparePanel t={t} store={store} draftId="d1" draftTitle={TITLE} matter={matter}
      catalogue={catalogue} onTakeParagraph={vi.fn()} />);
    expect(await screen.findByText('0 words added, 0 words removed')).toBeInTheDocument();
  });

  it('counts an amount written with a comma as one added word and one removed word', async () => {
    const withAmount = matterWith('The fee was Rs. 500.', 'The fee was Rs. 1,000.');
    render(<ComparePanel t={t} store={store} draftId="d1" draftTitle={TITLE} matter={withAmount}
      catalogue={catalogue} onTakeParagraph={vi.fn()} />);
    expect(await screen.findByText('1 words added, 1 words removed')).toBeInTheDocument();
  });

  it('counts a citation written with full stops as two added words and none removed', async () => {
    const withCitation = matterWith('The order was passed.', 'The order was passed. See A.I.R.');
    render(<ComparePanel t={t} store={store} draftId="d1" draftTitle={TITLE} matter={withCitation}
      catalogue={catalogue} onTakeParagraph={vi.fn()} />);
    expect(await screen.findByText('2 words added, 0 words removed')).toBeInTheDocument();
  });
});
