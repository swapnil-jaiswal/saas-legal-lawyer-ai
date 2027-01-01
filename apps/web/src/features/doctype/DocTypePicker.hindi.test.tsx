// The document type picker in Hindi and in English: Hindi screens show the catalogue's names, English screens are unchanged.
import { describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { readNewPapersSetting, readReadyPapersSetting } from '../vakalatnama/vakalatnamaSetting';
import { DocTypePicker } from './DocTypePicker';

const choices = [
  { id: 'petition' as const, title: 'Writ petition', confirmed: true, family: 'petition' },
  { id: 'condonation_application' as const, title: 'Condonation of delay', confirmed: false, family: 'application' },
];

describe('DocTypePicker in both languages', () => {
  it('shows the Hindi name of every type in Hindi, with one unconfirmed line above the list', () => {
    const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);
    render(<DocTypePicker t={t} choices={choices} value="condonation_application" onChange={() => undefined} />);
    expect(screen.getByRole('option', { name: translate('hi', 'doctype.title.petition') })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: translate('hi', 'doctype.title.condonation_application') }))
      .toBeInTheDocument();
    expect(screen.getAllByText(translate('hi', 'doctype.unconfirmed'))).toHaveLength(1);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(translate('hi', 'doctype.unconfirmed'));
    const select = screen.getByLabelText(translate('hi', 'doctype.label'), { selector: 'select' });
    expect(status.compareDocumentPosition(select) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('leaves the English option text plain, with the unconfirmed line once above the list', () => {
    const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);
    render(<DocTypePicker t={t} choices={choices} value="condonation_application" onChange={() => undefined} />);
    expect(screen.getByRole('option', { name: 'Writ petition' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Condonation of delay' })).toBeInTheDocument();
    expect(screen.getAllByText('Template not yet confirmed')).toHaveLength(1);
    const status = screen.getByRole('status');
    const select = screen.getByLabelText('Document type', { selector: 'select' });
    expect(status.compareDocumentPosition(select) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says what Not yet confirmed means, in English and in Hindi', () => {
    for (const lang of ['en', 'hi'] as const) {
      const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate(lang, key, params);
      render(<DocTypePicker t={t} choices={choices} value="condonation_application" onChange={() => undefined} />);
      const hint = translate(lang, 'doctype.unconfirmed_hint');
      expect(hint).toMatch(lang === 'hi' ? /[\u0900-\u097F]/ : /trial paper/);
      expect(screen.getByText(hint)).toBeInTheDocument();
      cleanup();
    }
  });

  it('groups the papers under the five headings in order, in both languages', () => {
    const many = [
      ...choices,
      { id: 'replication', title: 'Replication to a written statement', confirmed: false, family: 'pleading' },
      { id: 'first_appeal', title: 'MEMO OF APPEAL', confirmed: false, family: 'appeal' },
      { id: 'notice_tpa_106', title: 'LEGAL NOTICE', confirmed: false, family: 'notice' },
    ];
    const keys = ['petitions_and_suits', 'applications', 'appeals', 'affidavits_and_replies', 'notices'];
    for (const lang of ['en', 'hi'] as const) {
      const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate(lang, key, params);
      render(<DocTypePicker t={t} choices={many} value="petition" onChange={() => undefined} />);
      expect(screen.getAllByRole('group').map((group) => group.getAttribute('label'))).toEqual([
        translate(lang, 'doctype.group.petitions_and_suits'),
        translate(lang, 'doctype.group.applications'),
        translate(lang, 'doctype.group.appeals'),
        translate(lang, 'doctype.group.affidavits_and_replies'),
        translate(lang, 'doctype.group.notices'),
      ]);
      for (const key of keys) {
        expect(screen.getByRole('group', { name: translate(lang, `doctype.group.${key}`) })).toBeInTheDocument();
      }
      cleanup();
    }
    expect(translate('en', 'doctype.group.petitions_and_suits')).toBe('Petitions and suits');
    expect(translate('en', 'doctype.group.applications')).toBe('Applications');
    expect(translate('en', 'doctype.group.appeals')).toBe('Appeals');
    expect(translate('en', 'doctype.group.affidavits_and_replies')).toBe('Affidavits and replies');
    expect(translate('en', 'doctype.group.notices')).toBe('Notices');
  });

  it('puts every offered paper under one heading and never twice, in both languages', () => {
    // The list the app offers with both switches off, built from the same settings readers the app uses.
    const switchesOff = () => {
      const trialOn = readNewPapersSetting({}).enabled;
      const ready = readReadyPapersSetting({}).enabled;
      return ALL_DEFINITIONS.filter((definition) => definition.trial !== true || trialOn || ready.has(definition.id));
    };
    const offeredOff = switchesOff().map((definition) => ({
      id: definition.id, title: definition.title, confirmed: definition.confirmed, family: definition.family,
    }));
    // The bail paper is offered only while its switch is on, so it is not among the offered ones here.
    expect(offeredOff.map((choice) => choice.id)).not.toContain('criminal_application');
    // Every registry definition, trial papers included, also has a heading it belongs to.
    const everyDefinition = ALL_DEFINITIONS.map((definition) => ({
      id: definition.id, title: definition.title, confirmed: definition.confirmed, family: definition.family,
    }));
    for (const [lang, offered] of [['en', offeredOff], ['hi', offeredOff], ['en', everyDefinition], ['hi', everyDefinition]] as const) {
      const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate(lang, key, params);
      render(<DocTypePicker t={t} choices={[...offered]} value="petition" onChange={() => undefined} />);
      const headings = [
        translate(lang, 'doctype.group.petitions_and_suits'),
        translate(lang, 'doctype.group.applications'),
        translate(lang, 'doctype.group.appeals'),
        translate(lang, 'doctype.group.affidavits_and_replies'),
        translate(lang, 'doctype.group.notices'),
      ];
      expect(screen.getAllByRole('group').map((group) => group.getAttribute('label'))).toEqual(headings);
      const options = screen.getAllByRole('option') as HTMLOptionElement[];
      // Every option sits inside one of the five headings: none is left loose under the select list.
      for (const option of options) {
        expect(option.parentElement?.tagName, option.value).toBe('OPTGROUP');
        expect(headings, option.value).toContain(option.parentElement?.getAttribute('label'));
      }
      const values = options.map((option) => option.value);
      expect(values).toHaveLength(offered.length);
      expect(new Set(values).size).toBe(offered.length);
      expect([...values].sort()).toEqual(offered.map((choice) => choice.id).sort());
      cleanup();
    }
    // The bail paper is grouped like any other when it is offered: its option sits under Applications.
    for (const lang of ['en', 'hi'] as const) {
      const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate(lang, key, params);
      render(<DocTypePicker t={t} choices={[...everyDefinition]} value="petition" onChange={() => undefined} />);
      const option = screen.getAllByRole('option')
        .find((one) => (one as HTMLOptionElement).value === 'criminal_application');
      expect(option?.parentElement?.tagName).toBe('OPTGROUP');
      expect(option?.parentElement?.getAttribute('label')).toBe(translate(lang, 'doctype.group.applications'));
      cleanup();
    }
  });
});
