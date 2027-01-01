// The substitution application's questions screen: its two hints, the optional questions, the reason row that
// follows the abatement choice, Hindi with no English left, and an invented name in the new answers hidden before
// sending the way legal_representatives is hidden. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import { buildMaskMapFromParties, maskDeep } from '@arzi/core/masking';
import { translate } from '@arzi/core/i18n';
import type { DocAnswers } from '@arzi/core/docAnswers';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft } from '../../i18n/testing';
import { outgoingNamesNotInRegister, withOutgoingHidden } from '../../drafting/docAnswerNames';
import { DocQuestionsPanel } from './DocQuestionsPanel';

const substitution = definitionFor('substitution_application')!;
const hi = (key: string) => translate('hi', key);
const AT = '2026-12-21T10:00:00.000Z';
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
const matterOf = (answers: DocAnswers): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [],
  interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  docTypeId: 'substitution_application', docAnswers: answers, paperLayout: 2,
}) as unknown as MatterBodyV1;

describe('the substitution questions screen', () => {
  it('shows the two hints and the optional questions, and hides the reason until abatement is sought', () => {
    const { rerender } = render(<DocQuestionsPanel definition={substitution} answers={{}} onChange={vi.fn()} />);
    expect(screen.getByText('Order XXII, Rule 3 if a plaintiff or petitioner died, Rule 4 if a defendant or respondent died; add Rule 9 to set aside the abatement and Rule 11 in an appeal')).toBeTruthy();
    expect(screen.getByText("Each one's name, relation to the deceased, age and address")).toBeTruthy();
    expect(screen.getByLabelText("Which side was the deceased party on: the applicant's or the opposite party's?")).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Does the right to sue survive?' })).toBeTruthy();
    expect(screen.queryByLabelText('What is the reason for the delay?')).toBeNull();
    rerender(<DocQuestionsPanel definition={substitution} answers={{ setting_aside_abatement: true }} onChange={vi.fn()} />);
    expect(screen.getByLabelText('What is the reason for the delay?')).toBeTruthy();
    rerender(<DocQuestionsPanel definition={substitution} answers={{ setting_aside_abatement: false }} onChange={vi.fn()} />);
    expect(screen.queryByLabelText('What is the reason for the delay?')).toBeNull();
    cleanup();
  });

  it('reads the questions and both hints in Hindi with no English left behind', () => {
    const { container } = render(
      <UiLangProvider value="hi">
        <DocQuestionsPanel definition={substitution} answers={{ setting_aside_abatement: true }} onChange={vi.fn()} />
      </UiLangProvider>,
    );
    const allowed = [hi('doctype.questions_heading'), hi('doctype.question.filed_under'),
      hi('doctype.question.deceased_party'), hi('doctype.question.deceased_side'),
      hi('doctype.question.legal_representatives'), hi('doctype.question.setting_aside_abatement'),
      hi('doctype.question.right_to_sue_survives'), hi('doctype.question.abatement_reason'),
      hi('doctype.guidance.substitution_application.filed_under'),
      hi('doctype.guidance.substitution_application.legal_representatives'),
      hi('doctype.answer.yes'), hi('doctype.answer.no')];
    expect(englishLeft(container, allowed)).toEqual([]);
  });

  it('keeps the same choice made twice and a reopened answer unchanged on the screen', () => {
    const onChange = vi.fn();
    const { unmount } = render(<DocQuestionsPanel definition={substitution}
      answers={{ setting_aside_abatement: true, abatement_reason: 'Invented reason kept.' }} onChange={onChange} />);
    const reason = screen.getByLabelText('What is the reason for the delay?') as HTMLInputElement;
    expect(reason.value).toBe('Invented reason kept.');
    fireEvent.click(screen.getByRole('group', { name: 'Does the right to sue survive?' })
      .querySelector('input[type="radio"]')!);
    expect(onChange).toHaveBeenCalledWith('right_to_sue_survives', true);
    unmount();
    render(<DocQuestionsPanel definition={substitution}
      answers={{ setting_aside_abatement: true, abatement_reason: 'Invented reason kept.' }} onChange={vi.fn()} />);
    expect((screen.getByLabelText('What is the reason for the delay?') as HTMLInputElement).value)
      .toBe('Invented reason kept.');
    cleanup();
  });

  it('hides an invented name in legal_representatives and in abatement_reason before sending', () => {
    const NAME = 'Ramesh Kumar Verma';
    const docAnswers: DocAnswers = {
      setting_aside_abatement: true,
      legal_representatives: `${NAME}, son of the deceased, aged 42`,
      abatement_reason: `${NAME} told the applicants of the death later.`,
    };
    const def = definitionFor('substitution_application');
    const m = matterOf(docAnswers);
    const names = outgoingNamesNotInRegister(def, m, ['Zorvan Quillfeather']);
    expect(names).toContain(NAME);
    const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), def, m);
    const masked = maskDeep({ docAnswers }, map) as { docAnswers: Record<string, string> };
    for (const key of ['legal_representatives', 'abatement_reason']) {
      expect(masked.docAnswers[key], key).not.toContain(NAME);
      expect(masked.docAnswers[key], key).toMatch(/\[\[PARTY_\d+\]\]/);
    }
  });
});
