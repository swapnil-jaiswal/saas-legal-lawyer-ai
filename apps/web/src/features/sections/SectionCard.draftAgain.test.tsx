// The inline question before drafting a section again when nothing changed. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionsScreenProps } from '../../contract';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { SectionsScreen } from './SectionsScreen';
import type { SectionsScreenInstructionProps } from './SectionsScreen';

const Q_EN = 'Nothing has changed since this draft. Draft it again? This uses AI credit.';
const GO_EN = 'Draft again';
const CANCEL_EN = 'Cancel';
const ASK_OWN_EN = 'This section holds your own words';

const Q_HI = 'इस मसौदे के बाद कुछ नहीं बदला है। फिर से तैयार करें? इसमें AI क्रेडिट लगेगा।';
const GO_HI = 'फिर से तैयार करें';
const CANCEL_HI = 'रद्द करें';

const at = '2026-02-01T10:00:00.000Z';
const spec: SectionSpec = { id: 'grounds', document: 'petition', title: 'Grounds', source: 'model',
  requiresFacts: false, contextFrom: [] };

interface Row {
  label: string;
  model: string | null;
  status: SectionDraft['status'];
  staleBecause: string | null;
  instruction: string;
  ownWords: boolean;
  expected: 'draft' | 'own' | 'again';
}

const rows: Row[] = [];
for (const model of [null, 'invented-model']) {
  for (const status of ['drafted', 'approved', 'stale'] as const) {
    for (const instruction of ['', 'Make it shorter']) {
      for (const ownWords of [false, true]) {
        const staleBecause = status === 'stale' ? 'Facts changed' : null;
        const qualifies = model !== null && status !== 'stale' && staleBecause === null
          && instruction.trim() === '' && !ownWords;
        rows.push({
          label: `model=${String(model)} status=${status} staleBecause=${String(staleBecause)} instruction=${
            instruction === '' ? 'empty' : 'typed'} ownWords=${String(ownWords)}`,
          model, status, staleBecause, instruction, ownWords,
          expected: ownWords ? 'own' : qualifies ? 'again' : 'draft',
        });
      }
    }
  }
}
// staleBecause set on a drafted or approved section also drafts at once.
for (const status of ['drafted', 'approved'] as const) {
  rows.push({
    label: `model=invented-model status=${status} staleBecause=Facts changed instruction=empty ownWords=false`,
    model: 'invented-model', status, staleBecause: 'Facts changed', instruction: '', ownWords: false,
    expected: 'draft',
  });
}

const makeSections = (row: Pick<Row, 'model' | 'status' | 'staleBecause' | 'ownWords'>): Record<string, SectionDraft> => ({
  grounds: {
    sectionId: 'grounds', status: row.status, currentRev: 1, staleBecause: row.staleBecause,
    revisions: [{
      rev: 1, createdAt: at, instruction: null, model: row.model, promptVersion: row.model === null ? null : 'v1',
      paragraphs: [{ id: 'g1', text: 'An invented ground for Qorvath.', factIds: [], basis: null,
        ...(row.ownWords ? { editedBy: 'advocate' as const, editedAt: at } : {}) }],
    }],
  },
});

function setup(row: Pick<Row, 'model' | 'status' | 'staleBecause' | 'ownWords' | 'instruction'>) {
  const props: SectionsScreenProps & SectionsScreenInstructionProps = {
    catalogue: [spec], document: 'petition', onDocument: vi.fn(),
    sections: makeSections(row), labels: new Map([['g1', '1']]), render: (text) => text,
    baseParagraphs: () => [], busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(),
    onSelectRevision: vi.fn(), onApprove: vi.fn(), onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(),
    instructions: { grounds: row.instruction },
  };
  render(<SectionsScreen {...props} />);
  return { ...props, card: within(screen.getByRole('region', { name: 'Grounds' })) };
}

const draftButton = (card: ReturnType<typeof setup>['card']) =>
  card.getByRole('button', { name: /^Draft this section / });

describe('SectionCard asks before drafting again with nothing changed', () => {
  it.each(rows)('$label -> $expected', async (row) => {
    const { card, onGenerate } = setup(row);
    await userEvent.click(draftButton(card));
    if (row.expected === 'own') {
      expect(card.getByRole('group', { name: ASK_OWN_EN })).toBeInTheDocument();
      expect(card.queryByRole('group', { name: Q_EN })).not.toBeInTheDocument();
      expect(onGenerate).not.toHaveBeenCalled();
    } else if (row.expected === 'again') {
      expect(card.getByRole('group', { name: Q_EN })).toBeInTheDocument();
      expect(card.queryByRole('group', { name: ASK_OWN_EN })).not.toBeInTheDocument();
      expect(onGenerate).not.toHaveBeenCalled();
    } else {
      expect(card.queryByRole('group', { name: Q_EN })).not.toBeInTheDocument();
      expect(card.queryByRole('group', { name: ASK_OWN_EN })).not.toBeInTheDocument();
      expect(onGenerate).toHaveBeenCalledTimes(1);
    }
    cleanup();
  });

  it('asks once with the exact words, focuses Cancel, and Cancel drafts nothing', async () => {
    const { card, onGenerate } = setup({ model: 'invented-model', status: 'drafted', staleBecause: null,
      ownWords: false, instruction: '' });
    const ask = draftButton(card);
    await userEvent.click(ask);
    const group = card.getByRole('group', { name: Q_EN });
    expect(within(group).getByText(Q_EN)).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: GO_EN })).toBeInTheDocument();
    const cancel = within(group).getByRole('button', { name: CANCEL_EN });
    expect(cancel).toHaveFocus();
    // A second press while the question stands opens no second question and sends nothing.
    await userEvent.click(ask);
    expect(card.getAllByRole('group', { name: Q_EN })).toHaveLength(1);
    expect(onGenerate).not.toHaveBeenCalled();
    await userEvent.click(cancel);
    expect(card.queryByRole('group', { name: Q_EN })).not.toBeInTheDocument();
    expect(onGenerate).not.toHaveBeenCalled();
    expect(ask).toHaveFocus();
  });

  it('makes the same choice twice: each press asks once and Cancel drafts nothing', async () => {
    const { card, onGenerate } = setup({ model: 'invented-model', status: 'drafted', staleBecause: null,
      ownWords: false, instruction: '' });
    const ask = draftButton(card);
    for (let time = 0; time < 2; time += 1) {
      await userEvent.click(ask);
      expect(card.getByRole('group', { name: Q_EN })).toBeInTheDocument();
      await userEvent.click(card.getByRole('button', { name: CANCEL_EN }));
      expect(onGenerate).not.toHaveBeenCalled();
      expect(ask).toHaveFocus();
    }
  });

  it('drafts once on "Draft again" and closes the question', async () => {
    const { card, onGenerate } = setup({ model: 'invented-model', status: 'drafted', staleBecause: null,
      ownWords: false, instruction: '' });
    await userEvent.click(draftButton(card));
    await userEvent.click(card.getByRole('button', { name: GO_EN }));
    expect(onGenerate).toHaveBeenCalledTimes(1);
    expect(card.queryByRole('group', { name: Q_EN })).not.toBeInTheDocument();
  });

  it('cancels on Escape and gives the focus back to the button that asked', async () => {
    const { card, onGenerate } = setup({ model: 'invented-model', status: 'drafted', staleBecause: null,
      ownWords: false, instruction: '' });
    const ask = draftButton(card);
    await userEvent.click(ask);
    await userEvent.keyboard('{Escape}');
    expect(card.queryByRole('group', { name: Q_EN })).not.toBeInTheDocument();
    expect(onGenerate).not.toHaveBeenCalled();
    expect(ask).toHaveFocus();
  });

  it('a reopened draft asks on the next press the same way', async () => {
    const row: Pick<Row, 'model' | 'status' | 'staleBecause' | 'ownWords' | 'instruction'> = {
      model: 'invented-model', status: 'drafted', staleBecause: null, ownWords: false, instruction: '' };
    const first = setup(row);
    await userEvent.click(draftButton(first.card));
    expect(first.card.getByRole('group', { name: Q_EN })).toBeInTheDocument();
    cleanup();
    const reopened = setup(row);
    await userEvent.click(draftButton(reopened.card));
    expect(reopened.card.getByRole('group', { name: Q_EN })).toBeInTheDocument();
    expect(reopened.onGenerate).not.toHaveBeenCalled();
  });

  it('reads the question and buttons in Hindi and drafts once on फिर से तैयार करें', async () => {
    const props: SectionsScreenProps & SectionsScreenInstructionProps = {
      catalogue: [spec], document: 'petition', onDocument: vi.fn(),
      sections: makeSections({ model: 'invented-model', status: 'drafted', staleBecause: null, ownWords: false }),
      labels: new Map([['g1', '1']]), render: (text) => text, baseParagraphs: () => [], busy: null, error: null,
      onGenerate: vi.fn(), onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(),
      onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), instructions: { grounds: '' },
    };
    renderHindi(<SectionsScreen {...props} />);
    const card = within(screen.getByRole('region', { name: 'आधार' }));
    const ask = card.getByRole('button', { name: /^यह खंड तैयार करें / });
    await userEvent.click(ask);
    const group = card.getByRole('group', { name: Q_HI });
    expect(within(group).getByText(Q_HI)).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: GO_HI })).toBeInTheDocument();
    const cancel = within(group).getByRole('button', { name: CANCEL_HI });
    expect(cancel).toHaveFocus();
    await userEvent.click(cancel);
    expect(props.onGenerate).not.toHaveBeenCalled();
    expect(ask).toHaveFocus();
    await userEvent.click(ask);
    await userEvent.click(within(card.getByRole('group', { name: Q_HI })).getByRole('button', { name: GO_HI }));
    expect(props.onGenerate).toHaveBeenCalledTimes(1);
    expect(englishLeft(document.body, ['AI', 'An invented ground for Qorvath.'])).toEqual([]);
  });
});
