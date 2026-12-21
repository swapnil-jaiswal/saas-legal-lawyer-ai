// Doc-type questions, typed particulars and suggested annexures on a Hindi screen: the catalogue's label when it has
// one, else the definition's own English label, while the English screen is unchanged.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import { translate } from '@arzi/core/i18n';
import { UiLangProvider } from '../../i18n/language';
import { DocTypeLabels } from './DocTypeLabels';
import { annexureName, docFieldName, docQuestionName } from './docTypeName';

const hi = (key: string): string => translate('hi', key);
const FIRST_APPEAL = definitionFor('first_appeal')!;

describe('document type labels on a Hindi screen', () => {
  it('shows the Hindi label of a question, a typed particular and a suggested annexure', () => {
    render(
      <UiLangProvider value="hi">
        <DocTypeLabels definition={FIRST_APPEAL} />
      </UiLangProvider>,
    );
    expect(screen.getByText(hi('doctype.question.filed_under'))).toBeInTheDocument();
    expect(screen.getByText(hi('doctype.question.appeal_late'))).toBeInTheDocument();
    expect(screen.getByText(hi('doctype.field.court_fee'))).toBeInTheDocument();
    expect(screen.getByText(hi('doctype.field.maintainability'))).toBeInTheDocument();
    expect(screen.getByText(hi('doctype.annexure.impugned_decree'))).toBeInTheDocument();
    expect(screen.queryByText('Court fee paid on the memo of appeal')).toBeNull();
  });

  it('labels the party-label control as what the sides are called, not the names of parties', () => {
    render(
      <UiLangProvider value="hi">
        <DocTypeLabels definition={FIRST_APPEAL} />
      </UiLangProvider>,
    );
    expect(screen.getByLabelText('पक्षकारों को क्या कहा जाए')).toBeInTheDocument();
    expect(screen.queryByText('पक्षकारों के नाम')).toBeNull();
  });

  it('keeps the English screen and falls back to the definition label when no key exists', () => {
    render(
      <UiLangProvider value="en">
        <DocTypeLabels definition={FIRST_APPEAL} />
      </UiLangProvider>,
    );
    expect(screen.getByText('Filed under (section, order or rule, and the Act)')).toBeInTheDocument();
    // No catalogue key was added for this question: the definition's English label stays.
    expect(screen.getByText('Which decree is under appeal?')).toBeInTheDocument();
    expect(screen.getByText('Court fee paid on the memo of appeal')).toBeInTheDocument();
    expect(screen.getByText('Impugned decree')).toBeInTheDocument();
    expect(docQuestionName('unknown_question', 'Unknown question', hi)).toBe('Unknown question');
    expect(docFieldName('unknown_field', 'Unknown field', hi)).toBe('Unknown field');
    expect(annexureName('Unknown annexure', hi)).toBe('Unknown annexure');
  });
});
