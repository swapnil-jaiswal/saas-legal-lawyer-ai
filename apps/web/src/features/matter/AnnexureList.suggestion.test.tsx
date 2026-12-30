// On the Annexures step of an appeal with an empty list, the suggested annexure from DocSuggestions is named here
// with a one-press add that fills its description. A list that is not empty, a petition or an absent matter is as before.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Annexure, MatterBodyV1 } from '@arzi/core/matter'
import type { CourtTemplate } from '@arzi/core/template'
import { AnnexureList } from './AnnexureList'
import { renderHindi } from '../../i18n/testing'
import { translate } from '@arzi/core/i18n'

const template: CourtTemplate = { id: 'test-only', defaultPaperSize: 'A4',
  annexure: { pattern: 'Exhibit Q-{n}', style: 'arabic' }, numbering: {} };
type Parts = Pick<MatterBodyV1, 'interview' | 'questions' | 'docAnswers' | 'annexures' | 'impugnedOrder'>;
const matter = (over: Partial<Parts> = {}): Parts => ({
  interview: [], questions: [], docAnswers: {}, annexures: [], impugnedOrder: null, ...over,
});
const listed: Annexure = { id: 'q1', label: 'Exhibit Q-1', description: 'Invented receipt',
  date: null, attached: true, scanned: false };

function setup(annexures: Annexure[], docType: string | undefined, suggestionMatter: Parts | undefined) {
  const onChange = vi.fn<(next: Annexure[], numberedAgain?: boolean) => void>();
  render(<AnnexureList annexures={annexures} onChange={onChange} template={template} docType={docType}
    suggestionMatter={suggestionMatter} />);
  return { onChange, last: () => onChange.mock.calls.at(-1)![0] };
}

describe('AnnexureList, suggested annexure on an empty list', () => {
  it('names the suggested decree of an appeal and adds it with its description in one press', async () => {
    const { onChange, last } = setup([], 'first_appeal', matter());
    expect(screen.getByText('No annexures yet')).toBeInTheDocument();
    expect(screen.getByText('Suggested for this draft')).toBeInTheDocument();
    expect(screen.getByText('Suggested annexure: Impugned decree')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add Impugned decree' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(last()).toHaveLength(1);
    expect(last()[0]!.description).toBe('Impugned decree');
    expect(last()[0]!.attached).toBe(false);
  });

  it('shows nothing extra for a petition', () => {
    render(<AnnexureList annexures={[]} onChange={vi.fn()} template={template}
      docType="petition" suggestionMatter={matter()} />);
    expect(screen.getByText('No annexures yet')).toBeInTheDocument();
    expect(screen.queryByText('Suggested for this draft')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Add Impugned/ })).not.toBeInTheDocument();
  });

  it('names the suggested decree with the step props alone, as the workspace passes them', async () => {
    const onChange = vi.fn<(next: Annexure[], numberedAgain?: boolean) => void>();
    render(<AnnexureList annexures={[]} docType="first_appeal" onChange={onChange} template={template}
      references={[]} used={0} />);
    expect(screen.getByText('No annexures yet')).toBeInTheDocument();
    expect(screen.getByText('Suggested for this draft')).toBeInTheDocument();
    expect(screen.getByText('Suggested annexure: Impugned decree')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add Impugned decree' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls.at(-1)![0]).toHaveLength(1);
    expect(onChange.mock.calls.at(-1)![0][0]!.description).toBe('Impugned decree');
  });

  it('keeps the suggestion off a list that already has the impugned decree', () => {
    const impugned: Annexure = { id: 'q2', label: 'Exhibit Q-2', description: 'Impugned decree',
      date: null, attached: true, scanned: false };
    setup([impugned], 'first_appeal', matter({ annexures: [impugned] }));
    expect(screen.queryByText('Suggested for this draft')).not.toBeInTheDocument();
  });

  it('shows the suggestion on a list that holds no impugned decree, and adds a row beside it', async () => {
    const { onChange, last } = setup([listed], 'first_appeal', matter({ annexures: [listed] }));
    expect(screen.getByText('Suggested for this draft')).toBeInTheDocument();
    expect(screen.getByText('Suggested annexure: Impugned decree')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add Impugned decree' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(last()).toHaveLength(2);
    expect(last()[0]!.id).toBe('q1');
    expect(last()[1]!.description).toBe('Impugned decree');
  });

  it('shows the suggestion with the step props alone on a list without the impugned decree', () => {
    render(<AnnexureList annexures={[listed]} docType="first_appeal" onChange={vi.fn()} template={template}
      references={[]} used={0} />);
    expect(screen.getByText('Suggested annexure: Impugned decree')).toBeInTheDocument();
  });

  it('speaks the suggestion heading and add button in Hindi with the Hindi name of the decree', async () => {
    const onChange = vi.fn<(next: Annexure[], numberedAgain?: boolean) => void>();
    renderHindi(<AnnexureList annexures={[]} onChange={onChange} template={template} docType="first_appeal"
      suggestionMatter={matter()} />);
    expect(screen.getByText(translate('hi', 'doctype.suggestions.heading'))).toBeInTheDocument();
    expect(screen.getByText('सुझाया गया संलग्नक: आक्षेपित डिक्री')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'आक्षेपित डिक्री जोड़ें' }));
    expect(onChange.mock.calls.at(-1)![0][0]!.description).toBe('Impugned decree');
  });
});
