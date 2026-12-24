// A revision that only puts the paragraphs in another order changes no word: the screen must still say what moved.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import { translate } from '@arzi/core/i18n';
import type { DraftStore } from '../../contract';
import { ComparePanel } from './ComparePanel';

const AT = '2026-12-13T10:00:00.000Z';
const t = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('en', key, params);
const rev = (n: number, ids: readonly string[]): SectionDraft['revisions'][number] => ({
  rev: n, createdAt: AT, instruction: null, model: null, promptVersion: null,
  paragraphs: ids.map((id) => ({ id, text: `Invented ground ${id}.`, factIds: [], basis: null })),
});
const matterWith = (before: readonly string[], after: readonly string[]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 2, staleBecause: null,
    revisions: [rev(1, before), rev(2, after)] } },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
});
const store: DraftStore = {
  list: async () => [], get: async () => null, put: async () => undefined,
  replaceIf: async () => true, remove: async () => true, all: async () => [],
};
const catalogue = [{ id: 'grounds' as const, document: 'petition' as const, title: 'Grounds', source: 'model' as const,
  requiresFacts: false, contextFrom: [] }];
const show = (matter: MatterBodyV1) => render(<ComparePanel t={t} store={store} draftId="d1" draftTitle="Invented petition"
  matter={matter} catalogue={catalogue} onTakeParagraph={vi.fn()} />);

describe('ComparePanel moved paragraphs', () => {
  it('says which paragraph a revision moved, though no word changed', async () => {
    show(matterWith(['a', 'b', 'c'], ['c', 'a', 'b']));
    const moved = await screen.findAllByText('This paragraph moved to another place. No word changed here.');
    expect(moved).toHaveLength(1);
    expect(moved[0]?.closest('li')).toHaveTextContent('Invented ground c.');
  });

  it('calls nothing moved when a paragraph is only added above or removed', async () => {
    show(matterWith(['a', 'b', 'c'], ['n', 'b', 'c']));
    expect(await screen.findAllByText('No word changed here.')).toHaveLength(2);
    expect(screen.queryByText(/moved to another place/)).toBeNull();
  });
});
