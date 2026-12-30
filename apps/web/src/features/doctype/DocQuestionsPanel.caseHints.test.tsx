// The impleadment and stay vacation questions are offered what the draft already holds: a confirmed fact, the
// order read in or the case details. Every hint, held or likely, is only an offer with its source named and a
// button 'Use this answer'; nothing is written into a box without a press, and a typed answer is never offered over.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerHints } from '@arzi/core/doctypeAnswerHints';
import { translate } from '@arzi/core/i18n';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import type { Fact, MatterBodyV1 } from '@arzi/core/matter';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft } from '../../i18n/testing';
import { DocQuestionsPanel } from './DocQuestionsPanel';
import { docQuestionName } from './docTypeName';

const NOW = '2031-04-05T09:00:00.000Z';
const IDS = ['other_party_application', 'interim_order_application'] as const;
const byId = (id: string): DocTypeDefinition => definitionFor(id)!;
const hi = (key: string) => translate('hi', key);
const FROM = 'From your facts';
const FROM_DETAILS = 'From the case details';
const FROM_ORDER = 'From the order';
const fact = (text: string, status: Fact['status'], source: Fact['source'] = 'advocate'): Fact =>
  ({ id: `f-${text.length}`, text, source, status, quote: null, createdAt: NOW });
type HintMatter = Pick<MatterBodyV1, 'facts' | 'impugnedOrder' | 'caseDetails' | 'docAnswers'>;

describe('questions offered from what the draft holds', () => {
  it('offers a held answer with its source and button, leaves the box empty until a press, and never offers over a typed one', () => {
    const definition = byId('other_party_application');
    const matter: HintMatter = { facts: [], impugnedOrder: null,
      caseDetails: { caseNumber: 'Writ 7 of 2031', counselFor: 'Respondent' }, docAnswers: { made_by_new_party: true } };
    const onChange = vi.fn();
    const hints = docAnswerHints(definition, matter);
    render(<DocQuestionsPanel definition={definition} answers={{}} hints={hints} onChange={onChange} />);
    const mainCase = screen.getByLabelText('In which pending case is this application filed?');
    // Nothing is written into the box before a press.
    expect(mainCase).toHaveValue('');
    expect(screen.getByText('Likely answer: Writ 7 of 2031')).toBeTruthy();
    expect(screen.getByText(FROM_DETAILS)).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: 'Use this answer' });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]!);
    expect(onChange).toHaveBeenCalledWith('main_case', 'Writ 7 of 2031');

    const addedAs = screen.getByLabelText('Is the person to be added as a petitioner or as a respondent?');
    expect(addedAs).toHaveValue('');
    expect(screen.getByText('Likely answer: petitioner')).toBeTruthy();
    fireEvent.click(buttons[1]!);
    expect(onChange).toHaveBeenCalledWith('added_as', 'petitioner');
    cleanup();

    render(<DocQuestionsPanel definition={definition}
      answers={{ main_case: 'My typed case', added_as: 'respondent' }} hints={hints} onChange={onChange} />);
    expect(screen.getByLabelText('In which pending case is this application filed?')).toHaveValue('My typed case');
    expect(screen.getByLabelText('Is the person to be added as a petitioner or as a respondent?'))
      .toHaveValue('respondent');
    expect(screen.queryByRole('button', { name: 'Use this answer' })).toBeNull();
  });

  it('offers the stay vacation order with its source, and never offers a ground for vacating from the facts', () => {
    const definition = byId('interim_order_application');
    const matter: HintMatter = {
      facts: [fact('The order was passed without hearing the applicant.', 'confirmed')],
      impugnedOrder: { text: 'The sale is stayed.', date: null, authority: '', reference: 'R-1' },
      caseDetails: { caseNumber: 'Writ 7 of 2031' },
    };
    const onChange = vi.fn();
    render(<DocQuestionsPanel definition={definition} answers={{}} hints={docAnswerHints(definition, matter)}
      onChange={onChange} />);
    expect(screen.getByLabelText('What does the interim order say?')).toHaveValue('');
    expect(screen.getByLabelText('Why should the order be vacated or changed?')).toHaveValue('');
    expect(screen.getByText('Likely answer: The sale is stayed.')).toBeTruthy();
    expect(screen.queryByText('Likely answer: The order was passed without hearing the applicant.')).toBeNull();
    expect(screen.getByText(FROM_ORDER)).toBeTruthy();
    expect(screen.queryByText(FROM)).toBeNull();
    expect(screen.getByText(FROM_DETAILS)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Use this answer' })).toHaveLength(2);
    cleanup();

    render(<DocQuestionsPanel definition={definition}
      answers={{ grounds_to_vacate: 'My own ground' }} hints={docAnswerHints(definition, matter)} onChange={onChange} />);
    expect(screen.getByLabelText('Why should the order be vacated or changed?')).toHaveValue('My own ground');
    expect(screen.getAllByRole('button', { name: 'Use this answer' })).toHaveLength(2);
  });

  it.each(IDS)('%s asks every one of its questions in English and in Hindi, and marks the offer source in Hindi', (id) => {
    const definition = byId(id);
    const matter: HintMatter = {
      facts: [fact('आदेश बिना सुनवाई पारित हुआ।', 'confirmed')],
      impugnedOrder: { text: 'विक्रय रोका गया।', date: null, authority: '', reference: '' },
      caseDetails: { caseNumber: 'याचिका ७ सन् २०३१', counselFor: 'प्रतिवादी' },
    };
    const hints = docAnswerHints(definition, matter);
    for (const question of definition.questions) {
      const en = question.interviewKey === null;
      if (!en) continue;
      const label = docQuestionName(definition.id, question, (k: string) => translate('en', k));
      render(<DocQuestionsPanel definition={definition} answers={{}} hints={hints} onChange={() => undefined} />);
      if (question.kind === 'yes_no') expect(screen.getByText(label)).toBeTruthy();
      else expect(screen.getByLabelText(label)).toBeTruthy();
      cleanup();
    }
    const t = (k: string) => translate('hi', k);
    const hiLabels = definition.questions.filter((q) => q.interviewKey === null)
      .map((q) => docQuestionName(definition.id, q, t));
    const { container } = render(
      <UiLangProvider value="hi"><DocQuestionsPanel definition={definition} answers={{}} hints={hints}
        onChange={() => undefined} /></UiLangProvider>,
    );
    for (const one of hiLabels) expect(container.textContent).toContain(one.slice(0, 12));
    expect(screen.getAllByText(hi('doctype.answer.use_offer')).length).toBeGreaterThan(0);
    const allowed = [hi('doctype.questions_heading'), ...hiLabels, hi('doctype.answer.from_facts'),
      hi('doctype.answer.from_case_details'), hi('doctype.answer.from_order'), hi('doctype.answer.use_offer'),
      'Order I Rule __ of the Code of Civil Procedure, 1908', hi('doctype.answer.yes'), hi('doctype.answer.no'),
      ...hints.flatMap((one) => [hi('doctype.answer.likely').replace('{answer}', one.answer),
        hi(`doctype.answer.from_${one.origin === 'case_details' ? 'case_details' : one.origin}`)])];
    expect(englishLeft(container, allowed)).toEqual([]);
  });
});
