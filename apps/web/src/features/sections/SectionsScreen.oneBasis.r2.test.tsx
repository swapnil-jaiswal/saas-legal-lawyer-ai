// Behaviour of the panel that gives one basis to the paragraphs the advocate ticks, on the Draft screen.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { catalogueOf } from '@arzi/core/doctypeRegistry';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import type { SectionsScreenProps } from '../../contract';
import { renderHindi } from '../../i18n/testing';
import { SectionsScreen } from './SectionsScreen';

const AT = '2030-01-01T10:00:00.000Z';
const factsSpec: SectionSpec = { id: 'facts', document: 'petition', title: 'Facts', source: 'model',
  requiresFacts: false, contextFrom: [] };
type Paragraph = SectionDraft['revisions'][number]['paragraphs'][number];
const withParagraphs = (paragraphs: Paragraph[]): SectionDraft => ({ sectionId: 'facts', status: 'drafted',
  currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null,
    promptVersion: null, paragraphs }] });
const facts = withParagraphs([{ id: 'f1', text: 'Invented fact paragraph.', factIds: ['fact-1'], basis: null }]);
const mixed = withParagraphs([
  { id: 'f1', text: 'Invented paragraph one.', factIds: ['fact-1'], basis: null },
  { id: 'f2', text: 'Invented paragraph two.', factIds: [], basis: 'legal_advice' },
  { id: 'f3', text: 'Invented paragraph marked not set.', factIds: [], basis: null, basisNotSet: true },
]);
const labels = new Map([['f1', '1'], ['f2', '2'], ['f3', '3']]);

function screenProps(over: Partial<SectionsScreenProps> = {}): SectionsScreenProps & Record<string, unknown> {
  return { catalogue: [factsSpec], document: 'petition', onDocument: vi.fn(), sections: { facts: mixed },
    labels, render: (text) => text, baseParagraphs: () => [], busy: null, error: null,
    onGenerate: vi.fn(), onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(),
    onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), ...over };
}

describe('section title in the selected-paragraphs list', () => {
  it('shows the section title as text and in the checkbox name in English', () => {
    render(<SectionsScreen {...screenProps({ sections: { facts } })} />);
    const group = screen.getByRole('group', { name: 'Give selected paragraphs one basis' });
    expect(within(group).getByText('Facts')).toBeInTheDocument();
    expect(within(group).getByRole('checkbox', { name: /Facts/ })).toBeInTheDocument();
  });

  it('shows the section title as text and in the checkbox name in Hindi', () => {
    renderHindi(<SectionsScreen {...screenProps({ sections: { facts } })} />);
    const group = screen.getByRole('group', { name: 'चुने हुए पैराग्राफ़ों को एक आधार दें' });
    expect(within(group).getByText('तथ्य')).toBeInTheDocument();
    expect(within(group).getByRole('checkbox', { name: /तथ्य/ })).toBeInTheDocument();
  });

  it('names the section for a paragraph with no label', () => {
    render(<SectionsScreen {...screenProps({ sections: { facts }, labels: new Map() })} />);
    const group = screen.getByRole('group', { name: 'Give selected paragraphs one basis' });
    expect(within(group).getByRole('checkbox', { name: /Facts.*Invented fact paragraph\./ })).toBeInTheDocument();
  });
});

describe('verification preview when only not-set paragraphs are ticked', () => {
  const pick = () => screen.getByRole('combobox', { name: 'Basis for the selected paragraphs' });

  it('shows no verification sentence and keeps Apply disabled in English', async () => {
    render(<SectionsScreen {...screenProps({ sections: { facts: mixed } })} />);
    await userEvent.click(screen.getByRole('checkbox', { name: /Invented paragraph marked not set/ }));
    await userEvent.selectOptions(pick(), 'records');
    expect(screen.queryByText(/Verification will read:/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply to selected paragraphs' })).toBeDisabled();
  });

  it('shows no verification sentence and keeps Apply disabled in Hindi', async () => {
    renderHindi(<SectionsScreen {...screenProps({ sections: { facts: mixed } })} />);
    await userEvent.click(screen.getByRole('checkbox', { name: /Invented paragraph marked not set/ }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'चुने हुए पैराग्राफ़ों का आधार' }), 'records');
    expect(screen.queryByText(/सत्यापन में लिखा जाएगा:/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'चुने हुए पैराग्राफ़ों पर लागू करें' })).toBeDisabled();
  });
});

describe('after one basis is applied to the selected paragraphs', () => {
  it('clears the ticks and the chosen basis and disables Apply in English', async () => {
    const onSetBasis = vi.fn();
    render(<SectionsScreen {...screenProps({ sections: { facts: mixed }, onSetBasis })} />);
    const box = screen.getByRole('checkbox', { name: /Invented paragraph one\./ });
    await userEvent.click(box);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Basis for the selected paragraphs' }), 'records');
    await userEvent.click(screen.getByRole('button', { name: 'Apply to selected paragraphs' }));
    expect(onSetBasis).toHaveBeenCalledTimes(1);
    expect(box).not.toBeChecked();
    expect(screen.getByRole('combobox', { name: 'Basis for the selected paragraphs' })).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Apply to selected paragraphs' })).toBeDisabled();
  });

  it('clears the ticks and the chosen basis and disables Apply in Hindi', async () => {
    const onSetBasis = vi.fn();
    renderHindi(<SectionsScreen {...screenProps({ sections: { facts: mixed }, onSetBasis })} />);
    const box = screen.getByRole('checkbox', { name: /Invented paragraph one\./ });
    await userEvent.click(box);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'चुने हुए पैराग्राफ़ों का आधार' }), 'records');
    await userEvent.click(screen.getByRole('button', { name: 'चुने हुए पैराग्राफ़ों पर लागू करें' }));
    expect(onSetBasis).toHaveBeenCalledTimes(1);
    expect(box).not.toBeChecked();
    expect(screen.getByRole('combobox', { name: 'चुने हुए पैराग्राफ़ों का आधार' })).toHaveValue('');
    expect(screen.getByRole('button', { name: 'चुने हुए पैराग्राफ़ों पर लागू करें' })).toBeDisabled();
  });
});

describe('empty option of the selected-paragraphs basis select', () => {
  it('labels the empty option as a placeholder in English', () => {
    render(<SectionsScreen {...screenProps()} />);
    const select = screen.getByRole('combobox', { name: 'Basis for the selected paragraphs' }) as HTMLSelectElement;
    expect(select.selectedOptions[0]?.textContent).toBe('Choose a basis');
  });

  it('labels the empty option as a placeholder in Hindi', () => {
    renderHindi(<SectionsScreen {...screenProps()} />);
    const select = screen.getByRole('combobox', { name: 'चुने हुए पैराग्राफ़ों का आधार' }) as HTMLSelectElement;
    expect(select.selectedOptions[0]?.textContent).toBe('आधार चुनें');
  });
});

describe('selected-paragraph ticks when the open document changes', () => {
  const applicationAffidavit: SectionDraft = { sectionId: 'application_affidavit', status: 'drafted',
    currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null,
      promptVersion: null, paragraphs: [{ id: 'aa1', text: 'Invented shared paragraph.', factIds: [], basis: null }] }] };
  const full = catalogueOf(ALL_DEFINITIONS);
  const props = (document: string) => screenProps({ catalogue: full, document, sections: { application_affidavit: applicationAffidavit },
    labels: new Map([['aa1', '1']]) });

  it('clears the tick and the chosen basis on a document switch in English', async () => {
    const { rerender } = render(<SectionsScreen {...props('misc_application')} />);
    await userEvent.click(screen.getByRole('checkbox', { name: /Invented shared paragraph\./ }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Basis for the selected paragraphs' }), 'records');
    rerender(<SectionsScreen {...props('condonation_application')} />);
    expect(screen.getByRole('checkbox', { name: /Invented shared paragraph\./ })).not.toBeChecked();
    expect(screen.getByRole('combobox', { name: 'Basis for the selected paragraphs' })).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Apply to selected paragraphs' })).toBeDisabled();
  });

  it('clears the tick and the chosen basis on a document switch in Hindi', async () => {
    const { rerender } = renderHindi(<SectionsScreen {...props('misc_application')} />);
    await userEvent.click(screen.getByRole('checkbox', { name: /Invented shared paragraph\./ }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'चुने हुए पैराग्राफ़ों का आधार' }), 'records');
    rerender(<SectionsScreen {...props('condonation_application')} />);
    expect(screen.getByRole('checkbox', { name: /Invented shared paragraph\./ })).not.toBeChecked();
    expect(screen.getByRole('combobox', { name: 'चुने हुए पैराग्राफ़ों का आधार' })).toHaveValue('');
    expect(screen.getByRole('button', { name: 'चुने हुए पैराग्राफ़ों पर लागू करें' })).toBeDisabled();
  });
});

describe('a paragraph marked not set in the selected-paragraphs list', () => {
  it('shows its checkbox disabled with the reason in English', () => {
    render(<SectionsScreen {...screenProps({ sections: { facts: mixed } })} />);
    const group = screen.getByRole('group', { name: 'Give selected paragraphs one basis' });
    expect(within(group).getByRole('checkbox', { name: /Invented paragraph marked not set/ })).toBeDisabled();
    expect(within(group).getByRole('checkbox', { name: /Invented paragraph one\./ })).toBeEnabled();
    expect(within(group).getByText('Marked not set; not changed here')).toBeInTheDocument();
  });

  it('shows its checkbox disabled with the reason in Hindi', () => {
    renderHindi(<SectionsScreen {...screenProps({ sections: { facts: mixed } })} />);
    const group = screen.getByRole('group', { name: 'चुने हुए पैराग्राफ़ों को एक आधार दें' });
    expect(within(group).getByRole('checkbox', { name: /Invented paragraph marked not set/ })).toBeDisabled();
    expect(within(group).getByRole('checkbox', { name: /Invented paragraph one\./ })).toBeEnabled();
    expect(within(group).getByText('अभी तय नहीं; यहाँ नहीं बदला जाएगा')).toBeInTheDocument();
  });
});

describe('the selected-paragraphs group when the paper has no selectable paragraph', () => {
  it('is not shown in English for a paper with no basis-asking section', () => {
    render(<SectionsScreen {...screenProps({ catalogue: catalogueOf(ALL_DEFINITIONS), document: 'first_appeal', sections: {} })} />);
    expect(screen.queryByRole('group', { name: 'Give selected paragraphs one basis' })).not.toBeInTheDocument();
  });

  it('is not shown in Hindi for a paper with no basis-asking section', () => {
    renderHindi(<SectionsScreen {...screenProps({ catalogue: catalogueOf(ALL_DEFINITIONS), document: 'first_appeal', sections: {} })} />);
    expect(screen.queryByRole('group', { name: 'चुने हुए पैराग्राफ़ों को एक आधार दें' })).not.toBeInTheDocument();
  });

  it('is not shown in English for a petition before any section has text', () => {
    render(<SectionsScreen {...screenProps({ catalogue: catalogueOf(ALL_DEFINITIONS), document: 'petition', sections: {} })} />);
    expect(screen.queryByRole('group', { name: 'Give selected paragraphs one basis' })).not.toBeInTheDocument();
  });
});

describe('Hindi wording of the selected-paragraphs controls', () => {
  it('uses the standard चुने हुए पैराग्राफ़ों phrase for the group, label and button', () => {
    renderHindi(<SectionsScreen {...screenProps({ sections: { facts } })} />);
    const group = screen.getByRole('group', { name: 'चुने हुए पैराग्राफ़ों को एक आधार दें' });
    expect(within(group).getByRole('combobox', { name: 'चुने हुए पैराग्राफ़ों का आधार' })).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: 'चुने हुए पैराग्राफ़ों पर लागू करें' })).toBeInTheDocument();
  });
});

describe('paragraph checkboxes while a section is busy', () => {
  it('disables the checkboxes in English', () => {
    render(<SectionsScreen {...screenProps({ busy: 'facts' })} />);
    const list = screen.getByRole('list', { name: 'Sworn paragraphs in this document' });
    for (const box of within(list).getAllByRole('checkbox')) expect(box).toBeDisabled();
  });

  it('disables the checkboxes in Hindi', () => {
    renderHindi(<SectionsScreen {...screenProps({ busy: 'facts' })} />);
    const list = screen.getByRole('list', { name: 'इस दस्तावेज़ के शपथ पैराग्राफ़' });
    for (const box of within(list).getAllByRole('checkbox')) expect(box).toBeDisabled();
  });
});
