// Every label the three document-type panels show (questions, appeal particulars, date fields) reads in Hindi on a Hindi
// screen, and every one has a Hindi word in the catalogue. The English screen keeps the definition's labels.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { appealFieldsOf, appealParticularsView } from '@arzi/core/doctypes/appeals';
import { translate } from '@arzi/core/i18n';
import type { DateFieldsView } from '@arzi/core/signaturesNext';
import { UiLangProvider } from '../../i18n/language';
import { AppealParticularsPanel } from './AppealParticularsPanel';
import { DateFieldsPanel } from './DateFieldsPanel';
import { DocQuestionsPanel } from './DocQuestionsPanel';
import { dateFieldName, docFieldName, docQuestionName } from './docTypeName';

const DEVANAGARI = /[\u0900-\u097F]/;
const hi = (key: string): string => translate('hi', key);
const en = (key: string): string => translate('en', key);
const noop = (): void => undefined;
const labelTexts = (container: HTMLElement): string[] =>
  Array.from(container.querySelectorAll('label, legend')).map((node) => node.textContent ?? '');

const APPEAL_IDS = ALL_DEFINITIONS.filter((definition) => appealFieldsOf(definition.id).length > 0).map((d) => d.id);

describe('document-type questions in Hindi', () => {
  it('shows the Hindi word of every question the panel asks, and no English label is left', () => {
    for (const definition of ALL_DEFINITIONS) {
      const asked = definition.questions.filter((question) => question.interviewKey === null && question.hidden !== true);
      if (asked.length === 0) continue;
      const { container, unmount } = render(
        <UiLangProvider value="hi">
          <DocQuestionsPanel definition={definition} answers={{ ex_parte_ad_interim: true, setting_aside_abatement: true }} onChange={noop} />
        </UiLangProvider>,
      );
      const shown = labelTexts(container);
      for (const question of asked) {
        const word = docQuestionName(definition.id, question, hi);
        expect(word, `${definition.id}.${question.key} has no Hindi word`).toMatch(DEVANAGARI);
        expect(shown.some((text) => text.startsWith(word)), `${definition.id}.${question.key} in Hindi`).toBe(true);
        if (word !== question.label) {
          expect(shown.some((text) => text.startsWith(question.label)), `${definition.id}.${question.key} English`)
            .toBe(false);
        }
      }
      unmount();
    }
  });

  it('shows the Hindi labels of the appeal questions and the stated answer words', () => {
    const { container } = render(
      <UiLangProvider value="hi">
        <DocQuestionsPanel definition={ALL_DEFINITIONS.find((d) => d.id === 'first_appeal')!} answers={{}}
          onChange={noop} />
      </UiLangProvider>,
    );
    expect(screen.getByText(hi('doctype.question.filed_under'))).toBeInTheDocument();
    expect(screen.getByText(hi('doctype.question.appeal_late'))).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: hi('doctype.answer.yes') })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: hi('doctype.answer.no') })).toBeInTheDocument();
    expect(labelTexts(container).some((text) => text.startsWith('Filed under'))).toBe(false);
  });

  it('keeps the English labels on an English screen', () => {
    const substitution = ALL_DEFINITIONS.find((d) => d.id === 'substitution_application')!;
    render(<DocQuestionsPanel definition={substitution} answers={{}} onChange={noop} />);
    expect(screen.getByText('Is setting aside of abatement also sought?')).toBeInTheDocument();
    expect(en('doctype.question.setting_aside_abatement')).toBe('Is setting aside of abatement also sought?');
  });
});

describe('appeal particulars in Hindi', () => {
  it('shows the Hindi label of every typed particular of every appeal', () => {
    expect(APPEAL_IDS.length).toBeGreaterThan(0);
    for (const id of APPEAL_IDS) {
      const { container, unmount } = render(
        <UiLangProvider value="hi">
          <AppealParticularsPanel definitionId={id} values={undefined} onChange={noop} />
        </UiLangProvider>,
      );
      const shown = labelTexts(container);
      for (const field of appealFieldsOf(id)) {
        const word = docFieldName(field.key, field.label, hi);
        expect(word, `${id}.${field.key} has no Hindi word`).toMatch(DEVANAGARI);
        expect(shown.some((text) => text.startsWith(word)), `${id}.${field.key} in Hindi`).toBe(true);
        expect(shown.some((text) => text.startsWith(field.label)), `${id}.${field.key} English`).toBe(false);
      }
      unmount();
    }
  });

  it('shows the court fee in Hindi on a first appeal and the English label on an English screen', () => {
    const { unmount } = render(
      <UiLangProvider value="hi">
        <AppealParticularsPanel definitionId="first_appeal" values={{}} onChange={noop} />
      </UiLangProvider>,
    );
    expect(screen.getByLabelText(new RegExp(`^${escape(hi('doctype.field.court_fee'))}`))).toBeInTheDocument();
    unmount();
    render(<AppealParticularsPanel definitionId="first_appeal" values={{}} onChange={noop} />);
    expect(screen.getByLabelText(new RegExp('^Court fee paid on the memo of appeal'))).toBeInTheDocument();
    expect(appealParticularsView('first_appeal', {}).rows.some((row) => row.key === 'court_fee')).toBe(true);
  });
});

describe('date fields in Hindi', () => {
  it('shows the Hindi name of every date field of every document type', () => {
    for (const definition of ALL_DEFINITIONS) {
      if (definition.dateFields.length === 0) continue;
      const view: DateFieldsView = {
        rows: definition.dateFields.map((field) => ({
          key: field.key, label: field.label, required: false, value: '2026-12-01', status: 'ok',
        })),
        missingRequired: [],
        showLimitationNotice: false,
      };
      const { unmount } = render(<DateFieldsPanel t={hi} view={view} onChange={noop} />);
      for (const field of definition.dateFields) {
        const word = dateFieldName(field.key, field.label, hi);
        expect(word, `${definition.id}.${field.key} has no Hindi word`).toMatch(DEVANAGARI);
        expect(screen.getByLabelText(word), `${definition.id}.${field.key} in Hindi`).toBeInTheDocument();
      }
      unmount();
    }
  });
});

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
