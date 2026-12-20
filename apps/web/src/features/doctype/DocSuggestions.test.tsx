// Wiring of the appeal suggestions (review r21): a late appeal suggests the condonation of delay, and an appeal with
// no impugned order or decree in its annexure list suggests adding it. Nothing shows for any other answer or type.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { DocSuggestions } from './DocSuggestions';

type Parts = Pick<MatterBodyV1, 'interview' | 'questions' | 'annexures' | 'impugnedOrder'>;
const matter = (over: Partial<Parts> = {}): Parts => ({
  interview: [], questions: [], annexures: [], impugnedOrder: null, ...over,
});
const late = (answer: string): Partial<Parts> => ({
  interview: [{ key: 'appeal_late', answer, notApplicable: false, answeredAt: '2099-01-01T10:00:00.000Z' }],
});

describe('DocSuggestions', () => {
  it('suggests the condonation of delay and the impugned decree for a late first appeal', () => {
    render(<DocSuggestions docTypeId="first_appeal" matter={matter(late('Yes, 40 days late'))} />);
    expect(screen.getByText('Follow-up document: Condonation of delay')).toBeInTheDocument();
    expect(screen.getByText('Suggested annexure: Impugned decree')).toBeInTheDocument();
  });

  it('says nothing when the appeal is in time and its impugned order is already listed', () => {
    render(<DocSuggestions docTypeId="fafo" matter={matter({
      ...late('No'), annexures: [{ id: 'a-1', label: 'Annexure A-1', description: 'Impugned order',
        date: null, attached: true, scanned: false }],
    })} />);
    expect(screen.queryByText('Suggested for this draft')).not.toBeInTheDocument();
  });

  it('says nothing for a document that is not an appeal', () => {
    render(<DocSuggestions docTypeId="petition" matter={matter(late('Yes'))} />);
    expect(screen.queryByText('Suggested for this draft')).not.toBeInTheDocument();
  });
});
