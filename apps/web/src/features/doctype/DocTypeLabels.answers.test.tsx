// The export screen lists the paper's questions with the answers already entered on the Questions step.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import { UiLangProvider } from '../../i18n/language';
import { DocTypeLabels } from './DocTypeLabels';

const REJOINDER = definitionFor('writ_rejoinder_affidavit')!;
const ANSWERS = {
  reply_being_answered: 'Invented counter affidavit of 2026',
  deponent_authority: 'The deponent is the petitioner and knows the facts from the record.',
  new_facts: 'Invented new fact raised in the counter affidavit',
};

describe('document type labels with entered answers', () => {
  it('shows each answer beside its question in English', () => {
    render(<DocTypeLabels definition={REJOINDER} answers={ANSWERS} />);
    expect(screen.getByText('Whose counter affidavit does this answer?')).toBeInTheDocument();
    expect(screen.getByText('Invented counter affidavit of 2026')).toBeInTheDocument();
    expect(screen.getByText('The deponent is the petitioner and knows the facts from the record.')).toBeInTheDocument();
    expect(screen.getByText('Invented new fact raised in the counter affidavit')).toBeInTheDocument();
  });

  it('shows the answer beside the Hindi question on a Hindi screen', () => {
    render(
      <UiLangProvider value="hi">
        <DocTypeLabels definition={REJOINDER} answers={ANSWERS} />
      </UiLangProvider>,
    );
    expect(screen.getByText('Invented counter affidavit of 2026')).toBeInTheDocument();
  });
});
