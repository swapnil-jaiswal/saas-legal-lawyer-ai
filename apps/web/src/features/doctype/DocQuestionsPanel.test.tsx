// The document type's own questions on the Questions step: yes/no as two radio options, text as a box, and both
// languages from the catalogue. Files from the same type carry the question in English and Hindi.
import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import { emptyMatter, parseMatterBody } from '@arzi/core/matterOps';
import { exportGate } from '@arzi/core/exportGate';
import { suggestedApplicationsFor } from '@arzi/core/doctypes/appeals';
import { translate } from '@arzi/core/i18n';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft } from '../../i18n/testing';
import { DocQuestionsPanel } from './DocQuestionsPanel';
import { DocSuggestions } from './DocSuggestions';
import { docQuestionName, docTypeDisplayTitle } from './docTypeName';

const substitution = definitionFor('substitution_application')!;
const notice = definitionFor('notice_tpa_106')!;
const hi = (key: string) => translate('hi', key);
const firstAppeal = definitionFor('first_appeal')!;
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const PanelHarness = ({ onChange }: { onChange(answers: Record<string, string | boolean>): void }) => {
  const [answers, setAnswers] = useState<Record<string, string | boolean>>({});
  return <DocQuestionsPanel definition={firstAppeal} answers={answers}
    onChange={(key, value) => {
      const next = { ...answers };
      if (value === undefined) delete next[key];
      else next[key] = value;
      setAnswers(next);
      onChange(next);
    }} />;
};
const AppealPanelHarness = ({ initialMatter, onMatter }: {
  initialMatter: MatterBodyV1;
  onMatter(matter: MatterBodyV1): void;
}) => {
  const [matter, setMatter] = useState(initialMatter);
  return <DocQuestionsPanel definition={firstAppeal} answers={matter.docAnswers ?? {}}
    onChange={(key, value) => {
      const docAnswers = { ...(matter.docAnswers ?? {}) };
      if (value === undefined) delete docAnswers[key];
      else docAnswers[key] = value;
      const next = { ...matter, docAnswers };
      setMatter(next);
      onMatter(next);
    }} />;
};

describe('questions of a document type', () => {
  it('asks a yes/no question as two radios and a text question as a box', () => {
    const onChange = vi.fn();
    render(<DocQuestionsPanel definition={substitution} answers={{}} onChange={onChange} />);
    expect(screen.getByText('Is setting aside of abatement also sought?')).toBeTruthy();
    const group = screen.getByRole('group', { name: 'Is setting aside of abatement also sought?' });
    fireEvent.click(within(group).getByRole('radio', { name: 'Yes' }));
    expect(onChange).toHaveBeenCalledWith('setting_aside_abatement', true);
    fireEvent.click(within(group).getByRole('radio', { name: 'No' }));
    expect(onChange).toHaveBeenCalledWith('setting_aside_abatement', false);

    cleanup();
    render(<DocQuestionsPanel definition={notice} answers={{}} onChange={onChange} />);
    const box = screen.getByLabelText('How the notice is sent');
    fireEvent.change(box, { target: { value: 'Invented by post' } });
    expect(onChange).toHaveBeenCalledWith('notice_mode', 'Invented by post');
  });

  it('shows the notice sender label prefilled as Sender, saves an edit and keeps a cleared field', () => {
    const onChange = vi.fn();
    const { unmount } = render(<DocQuestionsPanel definition={notice} answers={{}} onChange={onChange} />);
    const box = screen.getByLabelText("The sender's label");
    expect(box).toHaveValue('Sender');
    fireEvent.change(box, { target: { value: 'Landlord' } });
    expect(onChange).toHaveBeenCalledWith('sender_label', 'Landlord');
    unmount();
    render(<DocQuestionsPanel definition={notice} answers={{ sender_label: '' }} onChange={onChange} />);
    expect(screen.getByLabelText("The sender's label")).toHaveValue('');
  });

  it('shows the notice sender label question in Hindi', () => {
    const { container, unmount } = render(
      <UiLangProvider value="hi"><DocQuestionsPanel definition={notice} answers={{}} onChange={() => undefined} /></UiLangProvider>,
    );
    expect(screen.getByLabelText(hi('doctype.question.sender_label'))).toBeTruthy();
    expect(englishLeft(container, [hi('doctype.questions_heading'), hi('doctype.question.filed_under'),
      hi('doctype.question.sender_label'), hi('doctype.question.notice_mode'), hi('doctype.question.notice_address'),
      hi('doctype.guidance.notice_tpa_106.sender_label'), hi('doctype.guidance.notice_tpa_106.notice_mode'),
      'Sender', 'Section 106 of the Transfer of Property Act, 1882'])).toEqual([]);
    unmount();
  });

  it('reads the questions and the two answers in Hindi with no English left behind', () => {
    const { container } = render(
      <UiLangProvider value="hi"><DocQuestionsPanel definition={substitution} answers={{}} onChange={() => undefined} /></UiLangProvider>,
    );
    expect(screen.getAllByRole('radio', { name: hi('doctype.answer.yes') })[0]).toBeTruthy();
    expect(screen.getAllByRole('radio', { name: hi('doctype.answer.no') })[0]).toBeTruthy();
    expect(englishLeft(container, [hi('doctype.questions_heading'), hi('doctype.question.filed_under'),
      hi('doctype.question.deceased_party'), hi('doctype.question.deceased_side'),
      hi('doctype.question.legal_representatives'), hi('doctype.question.setting_aside_abatement'),
      hi('doctype.question.right_to_sue_survives'),
      hi('doctype.guidance.substitution_application.filed_under'),
      hi('doctype.guidance.substitution_application.legal_representatives'),
      hi('doctype.answer.yes'), hi('doctype.answer.no')])).toEqual([]);
  });

  it('saves filed_under through the panel path and the export gate passes', () => {
    let saved: Record<string, string | boolean> = {};
    render(<PanelHarness onChange={(next) => { saved = next; }} />);
    const box = screen.getByLabelText('Filed under (section, order or rule, and the Act)');
    fireEvent.change(box, { target: { value: 'Section 96 of the Invented Code of Civil Procedure' } });
    expect(saved).toEqual({ filed_under: 'Section 96 of the Invented Code of Civil Procedure' });
    const matter = { ...emptyMatter(), docTypeId: 'first_appeal', docAnswers: saved };
    const gate = exportGate({
      matter, documentId: 'first_appeal', template: template(), unconfirmed: [],
      citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [],
    });
    expect(gate.items.find((item) => item.id === 'filed_under_missing')?.status).toBe('pass');
    expect(gate.blockedBy).not.toContain('filed_under_missing');
  });

  it('asks whether the appeal is late through the panel, stores it in docAnswers and shows the condonation suggestion', () => {
    const parsed = parseMatterBody(JSON.parse(JSON.stringify({
      ...emptyMatter(), docTypeId: 'first_appeal',
    })) as Record<string, unknown>);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    let latest = parsed.matter;
    render(<AppealPanelHarness initialMatter={parsed.matter} onMatter={(matter) => { latest = matter; }} />);
    const legend = screen.getByText('Is the appeal filed after the limitation period?');
    const field = legend.closest('fieldset') as HTMLElement;
    expect(field).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }));
    expect(latest.docAnswers).toEqual({ appeal_late: true });
    expect(suggestedApplicationsFor('first_appeal', latest)).toEqual(['condonation_application']);
    cleanup();
    render(<DocSuggestions docTypeId="first_appeal" matter={latest} />);
    expect(screen.getByText('Follow-up document: Condonation of delay')).toBeTruthy();

    cleanup();
    render(<AppealPanelHarness initialMatter={latest} onMatter={(matter) => { latest = matter; }} />);
    fireEvent.click(screen.getByRole('radio', { name: 'No' }));
    expect(latest.docAnswers).toEqual({ appeal_late: false });
    expect(suggestedApplicationsFor('first_appeal', latest)).toEqual([]);
  });

  it('asks the stay vacation harm question with the other questions of the type, in English and in Hindi', () => {
    const stayVacation = definitionFor('interim_order_application')!;
    render(<DocQuestionsPanel definition={stayVacation} answers={{}} onChange={vi.fn()} />);
    expect(screen.getByLabelText('What harm does the order cause while it stands?')).toBeInTheDocument();
    cleanup();
    render(
      <UiLangProvider value="hi">
        <DocQuestionsPanel definition={stayVacation} answers={{}} onChange={vi.fn()} />
      </UiLangProvider>,
    );
    expect(screen.getByLabelText(translate('hi', 'doctype.question.interim_order_application.urgency')))
      .toBeInTheDocument();
  });

  it('names each question in both languages and shows the selected title variant', () => {
    for (const definition of [substitution, notice]) {
      for (const question of definition.questions) {
        const key = `doctype.question.${definition.id}.${question.key}`;
        if (translate('en', key) === key) continue;
        expect(docQuestionName(definition.id, question, (k: string) => translate('en', k))).toBe(question.label);
        expect(translate('hi', key)).toMatch(/[\u0900-\u097F]/);
      }
    }
    const en = (k: string) => translate('en', k);
    const hiT = (k: string) => translate('hi', k);
    const variant = 'Application for substitution and for setting aside abatement';
    expect(docTypeDisplayTitle(substitution, { setting_aside_abatement: true }, en)).toBe(variant);
    expect(docTypeDisplayTitle(substitution, { setting_aside_abatement: false }, en)).toBe('Substitution application');
    expect(docTypeDisplayTitle(substitution, { setting_aside_abatement: true }, hiT))
      .toBe(hi('doctype.title_variant.substitution_application.setting_aside_abatement.yes'));
  });
});
