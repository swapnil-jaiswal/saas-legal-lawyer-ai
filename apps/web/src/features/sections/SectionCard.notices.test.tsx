// The card says what the checks left out, names a counter paragraph no paragraph answers, and says when a
// preliminary section has nothing to answer; each line offers "Draft again" where drafting again can help.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SectionCard } from './SectionCard';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';

const AT = '2099-01-01T00:00:00.000Z';
const spec: SectionSpec = { id: 'rejoinder_para_wise', document: 'writ_rejoinder_affidavit',
  title: 'Para-wise reply to the counter affidavit', source: 'model', requiresFacts: true, contextFrom: [] };
const draft: SectionDraft = { sectionId: 'rejoinder_para_wise', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text: 'Invented reply about paragraph 4.', factIds: ['f4'], basis: null }] }] };

const mount = (over: Partial<React.ComponentProps<typeof SectionCard>> = {}) => {
  const props: React.ComponentProps<typeof SectionCard> = {
    spec, draft, labels: new Map([['p1', '1']]), render: (text) => text, busy: false, instruction: '',
    onGenerate: vi.fn(), onRevise: vi.fn(), onInstruction: vi.fn(), onSelectRevision: vi.fn(),
    onApprove: vi.fn(), onSetBasis: vi.fn(), ...over,
  };
  render(<SectionCard {...props} />);
  return props;
};

describe('SectionCard notices', () => {
  it('names a counter paragraph that is not answered and offers Draft again beside it', async () => {
    const props = mount({ notices: [{ text: 'Counter paragraph 8 is not answered', draftAgain: true }] });
    const region = screen.getByRole('region', { name: 'Para-wise reply to the counter affidavit' });
    expect(within(region).getByText(/Counter paragraph 8 is not answered/)).toBeInTheDocument();
    await userEvent.click(within(region).getByRole('button', { name: 'Draft again' }));
    expect(props.onGenerate).toHaveBeenCalledTimes(1);
  });

  it('says which words were left out and why', () => {
    mount({ notices: [{ text: 'Left out of the draft: "Invented words about ration cards.". It gave no fact to stand on.', draftAgain: true }] });
    expect(screen.getByText(/Left out of the draft: "Invented words about ration cards\."\. It gave no fact to stand on\./)).toBeInTheDocument();
  });

  it('shows no notice block when there is nothing to say', () => {
    mount({ notices: [] });
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });
});
