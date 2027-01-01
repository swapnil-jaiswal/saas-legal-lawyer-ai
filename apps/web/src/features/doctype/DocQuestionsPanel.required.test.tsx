// A question the export gate requires shows the word Required beside it, in English and in Hindi.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import { translate } from '@arzi/core/i18n';
import { UiLangProvider } from '../../i18n/language';
import { DocQuestionsPanel } from './DocQuestionsPanel';

const misc = definitionFor('misc_application')!;
const LABEL = 'Filed under (section, order or rule, and the Act)';

describe('a required question of the document type', () => {
  it('marks the misc application Filed under box as required and shows the word beside it', () => {
    render(<DocQuestionsPanel definition={misc} answers={{}} onChange={vi.fn()} />);
    expect(screen.getByLabelText(LABEL)).toBeRequired();
    expect(screen.getByText('Required')).toBeTruthy();
  });

  it('shows the required word in Hindi beside the Filed under box', () => {
    render(
      <UiLangProvider value="hi"><DocQuestionsPanel definition={misc} answers={{}} onChange={vi.fn()} /></UiLangProvider>,
    );
    expect(screen.getByText(translate('hi', 'doctype.question.required'))).toBeTruthy();
    expect(translate('hi', 'doctype.question.required')).toMatch(/[\u0900-\u097F]/);
  });

  it('marks the section 138 cheque amount required in a new notice only', () => {
    const notice = definitionFor('notice_ni_138')!;
    const { unmount } = render(<DocQuestionsPanel definition={notice} answers={{}} onChange={vi.fn()} newDraft />);
    expect(screen.getByLabelText('The amount of the cheque')).toBeRequired();
    expect(screen.getAllByText('Required').length).toBeGreaterThan(0);
    unmount();
    render(<DocQuestionsPanel definition={notice} answers={{}} onChange={vi.fn()} newDraft={false} />);
    expect(screen.getByLabelText('The amount of the cheque')).not.toBeRequired();
  });
});
