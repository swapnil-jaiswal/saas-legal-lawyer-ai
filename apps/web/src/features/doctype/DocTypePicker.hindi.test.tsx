// The document type picker in Hindi and in English: Hindi screens show the catalogue's names, English screens are unchanged.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { DocTypePicker } from './DocTypePicker';

const choices = [
  { id: 'petition' as const, title: 'Writ petition', confirmed: true, family: 'petition' },
  { id: 'condonation_application' as const, title: 'Condonation of delay', confirmed: false, family: 'application' },
];

describe('DocTypePicker in both languages', () => {
  it('shows the Hindi name of every type in Hindi, with the unconfirmed mark', () => {
    const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);
    render(<DocTypePicker t={t} choices={choices} value="petition" onChange={() => undefined} />);
    expect(screen.getByRole('option', { name: translate('hi', 'doctype.title.petition') })).toBeInTheDocument();
    expect(screen.getByRole('option', {
      name: `${translate('hi', 'doctype.title.condonation_application')} ${translate('hi', 'doctype.unconfirmed')}`,
    })).toBeInTheDocument();
  });

  it('leaves the English option text as it was', () => {
    const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);
    render(<DocTypePicker t={t} choices={choices} value="petition" onChange={() => undefined} />);
    expect(screen.getByRole('option', { name: 'Writ petition' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Condonation of delay Not yet confirmed' })).toBeInTheDocument();
  });
});
