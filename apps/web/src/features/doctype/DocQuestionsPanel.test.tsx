// The document type's own questions on the Questions step: yes/no as two radio options, text as a box, and both
// languages from the catalogue. Files from the same type carry the question in English and Hindi.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import { translate } from '@arzi/core/i18n';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft } from '../../i18n/testing';
import { DocQuestionsPanel } from './DocQuestionsPanel';
import { docQuestionName, docTypeDisplayTitle } from './docTypeName';

const substitution = definitionFor('substitution_application')!;
const notice = definitionFor('notice_tpa_106')!;
const hi = (key: string) => translate('hi', key);

describe('questions of a document type', () => {
  it('asks a yes/no question as two radios and a text question as a box', () => {
    const onChange = vi.fn();
    render(<DocQuestionsPanel definition={substitution} answers={{}} onChange={onChange} />);
    expect(screen.getByText('Is setting aside of abatement also sought?')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }));
    expect(onChange).toHaveBeenCalledWith('setting_aside_abatement', true);
    fireEvent.click(screen.getByRole('radio', { name: 'No' }));
    expect(onChange).toHaveBeenCalledWith('setting_aside_abatement', false);

    cleanup();
    render(<DocQuestionsPanel definition={notice} answers={{}} onChange={onChange} />);
    const box = screen.getByLabelText('How the notice is sent');
    fireEvent.change(box, { target: { value: 'Invented by post' } });
    expect(onChange).toHaveBeenCalledWith('notice_mode', 'Invented by post');
  });

  it('reads the questions and the two answers in Hindi with no English left behind', () => {
    const { container } = render(
      <UiLangProvider value="hi"><DocQuestionsPanel definition={substitution} answers={{}} onChange={() => undefined} /></UiLangProvider>,
    );
    expect(screen.getByRole('radio', { name: hi('doctype.answer.yes') })).toBeTruthy();
    expect(screen.getByRole('radio', { name: hi('doctype.answer.no') })).toBeTruthy();
    expect(englishLeft(container, [hi('doctype.questions_heading'), hi('doctype.question.deceased_party'),
      hi('doctype.question.legal_representatives'), hi('doctype.question.setting_aside_abatement')])).toEqual([]);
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
