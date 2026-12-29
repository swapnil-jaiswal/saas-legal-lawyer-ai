// The document type picker in Hindi and in English: Hindi screens show the catalogue's names, English screens are unchanged.
import { describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { DocTypePicker } from './DocTypePicker';

const choices = [
  { id: 'petition' as const, title: 'Writ petition', confirmed: true, family: 'petition' },
  { id: 'condonation_application' as const, title: 'Condonation of delay', confirmed: false, family: 'application' },
];

describe('DocTypePicker in both languages', () => {
  it('shows the Hindi name of every type in Hindi, with one unconfirmed line below the list', () => {
    const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);
    render(<DocTypePicker t={t} choices={choices} value="condonation_application" onChange={() => undefined} />);
    expect(screen.getByRole('option', { name: translate('hi', 'doctype.title.petition') })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: translate('hi', 'doctype.title.condonation_application') }))
      .toBeInTheDocument();
    expect(screen.getAllByText(translate('hi', 'doctype.unconfirmed'))).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent(translate('hi', 'doctype.unconfirmed'));
  });

  it('leaves the English option text plain, with the unconfirmed line once', () => {
    const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);
    render(<DocTypePicker t={t} choices={choices} value="condonation_application" onChange={() => undefined} />);
    expect(screen.getByRole('option', { name: 'Writ petition' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Condonation of delay' })).toBeInTheDocument();
    expect(screen.getAllByText('Not yet confirmed')).toHaveLength(1);
  });

  it('groups the papers under their headings in order, in both languages', () => {
    const many = [
      ...choices,
      { id: 'replication', title: 'Replication to a written statement', confirmed: false, family: 'pleading' },
      { id: 'first_appeal', title: 'MEMO OF APPEAL', confirmed: false, family: 'appeal' },
      { id: 'notice_tpa_106', title: 'LEGAL NOTICE', confirmed: false, family: 'notice' },
    ];
    for (const lang of ['en', 'hi'] as const) {
      const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate(lang, key, params);
      render(<DocTypePicker t={t} choices={many} value="petition" onChange={() => undefined} />);
      expect(screen.getAllByRole('group').map((group) => group.getAttribute('label'))).toEqual([
        translate(lang, 'doctype.group.writ_and_applications'),
        translate(lang, 'doctype.group.affidavits_and_replies'),
        translate(lang, 'doctype.group.appeals'),
        translate(lang, 'doctype.group.notices'),
      ]);
      for (const key of ['writ_and_applications', 'affidavits_and_replies', 'appeals', 'notices']) {
        expect(screen.getByRole('group', { name: translate(lang, `doctype.group.${key}`) })).toBeInTheDocument();
      }
      cleanup();
    }
  });
});
