// Piece S4A-4, the Hindi half: the same panel in the interface language, with no English left on it.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { DiaryEntry } from '@arzi/core/caseDiary';
import { englishLeft, renderHindi } from '../../i18n/testing';
import type { CaseDiaryPanelProps } from './CaseDiaryPanel';

const modPath = './CaseDiaryPanel';
const { CaseDiaryPanel } = (await import(/* @vite-ignore */ modPath)) as { CaseDiaryPanel: ComponentType<CaseDiaryPanelProps> };

const NOTE = 'Adjourned to 20 May';
const entry: DiaryEntry = { id: 'e1', hearingDate: '2026-04-02', orderNote: NOTE, nextDate: '2026-05-20',
  courtOrJudge: '', toDo: '', createdAt: '2030-01-10T10:00:00.000Z', updatedAt: '2030-01-10T10:00:00.000Z', removedAt: null };

const openHindi = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'केस डायरी' }));
};

describe('CaseDiaryPanel in Hindi', () => {
  it('is read in Hindi with no English left on it', async () => {
    renderHindi(<CaseDiaryPanel entries={[entry]} legacy={{ nextDate: '2026-03-01', orderNote: NOTE }} undoableId="e1"
      onAdd={vi.fn()} onChange={vi.fn()} onRemove={vi.fn()} onUndo={vi.fn()} />);
    await openHindi();
    const list = screen.getByRole('list', { name: 'केस डायरी की प्रविष्टियाँ' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    // The words the test itself put on the screen, the dates and the fixed signs may stay as they are. The fixed
    // signs are the product names the panel's Hindi lines keep in Latin letters: Drive, Word, Arzi and Cloudflare.
    expect(englishLeft(document.body, [NOTE, '2026-04-02', '2026-05-20', '2026-03-01', 'Drive', 'Word', 'Arzi', 'Cloudflare']))
      .toEqual([]);
    cleanup();
  });

  it('says in Hindi that the diary is full, with no English left on it', async () => {
    const tombstones: DiaryEntry[] = Array.from({ length: 200 }, (_, at) => ({
      id: `e${at}`, hearingDate: null, orderNote: '', nextDate: null, courtOrJudge: '', toDo: '',
      createdAt: '2030-01-10T10:00:00.000Z', updatedAt: '2030-01-10T10:00:00.000Z', removedAt: '2030-01-10T10:00:00.000Z',
    }));
    renderHindi(<CaseDiaryPanel entries={tombstones} legacy={{ nextDate: null, orderNote: '' }} undoableId={null}
      onAdd={vi.fn()} onChange={vi.fn()} onRemove={vi.fn()} onUndo={vi.fn()} />);
    await openHindi();
    expect(screen.getByText('यह डायरी भरी हुई है। इसमें हटाई गई प्रविष्टियों सहित 200 प्रविष्टियाँ रहती हैं।')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'प्रविष्टि जोड़ें' })).toBeDisabled();
    expect(englishLeft(document.body, ['Drive', 'Word', 'Arzi', 'Cloudflare'])).toEqual([]);
    cleanup();
  });
});
