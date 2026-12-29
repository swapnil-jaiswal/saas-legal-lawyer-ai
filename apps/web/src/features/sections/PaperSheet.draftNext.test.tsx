import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionSpec } from '@arzi/core/matter';
import { PaperSheet } from './PaperSheet';
import { registerDraftAll, resetDraftAllStore } from '../../app/draftAllStore';

const spec = (id: SectionSpec['id'], title: string): SectionSpec =>
  ({ id, document: 'petition', title, source: 'model', requiresFacts: false, contextFrom: [] });
const catalogue = [spec('synopsis', 'Synopsis'), spec('facts', 'Facts')];

afterEach(() => { cleanup(); resetDraftAllStore(); });

describe('PaperSheet Draft the next section', () => {
  it('opens that section\'s preview through the live drafting hook', async () => {
    const previewSection = vi.fn(() => true);
    const off = registerDraftAll({ start: vi.fn(), stop: vi.fn(), goOn: vi.fn(), cancel: vi.fn(), confirm: vi.fn(),
      previewSection });
    const onOpenSection = vi.fn();
    render(<PaperSheet catalogue={catalogue} document="petition" sections={{}} labels={new Map()}
      render={(text: string) => text} wide onOpenSection={onOpenSection} />);
    const sheet = screen.getByRole('article', { name: 'Reading view' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Draft the next section: Synopsis' }));
    expect(previewSection).toHaveBeenCalledWith('synopsis');
    expect(onOpenSection).toHaveBeenCalledWith('synopsis');
    off();
  });
});
