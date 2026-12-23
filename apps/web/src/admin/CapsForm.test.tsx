// The safety limits form: every text from the brief, one advocate and all advocates, exact dollar-to-micro-USD
// conversion by digits, each field's bad input, only changed values sent after one question that lists each change,
// Back to the default, both order warnings that still allow saving, a repeated click while busy, and an error answer
// that keeps what was typed.
import { useCallback, useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { CapsForm, type CapsFormProps, type CapsKey, type CapsValues } from './CapsForm';
import { UiLangProvider } from '../i18n/language';

const MONEY_ERROR = 'Enter dollars with at most two decimals, for example 12.50.';
const DRAFTS_ERROR = 'Enter a whole number of drafts.';
const WARN_DOC_ABOVE_HOUR = 'Dollars for one document is above dollars in one hour. You can still save.';
const WARN_HOUR_ABOVE_DAY = 'Dollars in one hour is above dollars in one day (India time). You can still save.';
const WARN_BELOW_LARGEST_CALL = 'At this limit even one long call can be refused. You can still save.';
const LARGEST_UNKNOWN_EN = "Largest call unknown, so the low-limit warning can't be checked.";
const LARGEST_UNKNOWN_HI = 'सबसे बड़ी कॉल की राशि पता नहीं है, इसलिए सीमा कम होने की चेतावनी जाँची नहीं जा सकती।';

const LABELS = {
  perDocumentMicroUsd: 'Dollars for one document',
  perHourMicroUsd: 'Dollars in one hour',
  perDayMicroUsd: 'Dollars in one day (India time)',
  draftsPerDay: 'Drafts in one day (India time)',
  autoRenew: 'Renew the allowance by itself when it ends',
} as const;

const ALL_KEYS: CapsKey[] = [
  'perDocumentMicroUsd', 'perHourMicroUsd', 'perDayMicroUsd', 'draftsPerDay', 'autoRenew',
];

const defaults: CapsValues = {
  perDocumentMicroUsd: 1_000_000,
  perHourMicroUsd: 5_000_000,
  perDayMicroUsd: 20_000_000,
  draftsPerDay: 10,
  autoRenew: true,
};

const base: CapsValues = {
  perDocumentMicroUsd: 2_500_000,
  perHourMicroUsd: 10_000_000,
  perDayMicroUsd: 50_000_000,
  draftsPerDay: 20,
  autoRenew: false,
};

interface RenderOptions {
  who?: string | null;
  values?: CapsValues;
  defaults?: CapsValues | null;
  own?: CapsKey[];
  largestCallMicroUsd?: number | null;
  busy?: boolean;
  error?: string | null;
  onSave?: CapsFormProps['onSave'];
  onBackToDefault?: CapsFormProps['onBackToDefault'];
  lang?: 'en' | 'hi';
}

const renderForm = (options: RenderOptions = {}) => {
  const props: CapsFormProps = {
    who: options.who === undefined ? null : options.who,
    values: options.values ?? defaults,
    defaults: options.defaults === undefined ? defaults : options.defaults,
    own: options.own ?? [],
    ...(options.largestCallMicroUsd === undefined ? {} : { largestCallMicroUsd: options.largestCallMicroUsd }),
    busy: options.busy ?? false,
    error: options.error ?? null,
    onSave: options.onSave ?? vi.fn(),
    onBackToDefault: options.onBackToDefault ?? vi.fn(),
  };
  const view = options.lang === 'hi'
    ? render(<UiLangProvider value="hi"><CapsForm {...props} /></UiLangProvider>)
    : render(<CapsForm {...props} />);
  return { ...view, props, onSave: props.onSave as ReturnType<typeof vi.fn>, onBack: props.onBackToDefault as ReturnType<typeof vi.fn> };
};

const type = (key: keyof typeof LABELS, value: string): void => {
  fireEvent.change(screen.getByLabelText(LABELS[key]), { target: { value } });
};

const openQuestion = (): HTMLElement => {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  return screen.getByRole('dialog');
};

const confirmQuestion = (): void => {
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Yes, save these changes' }));
};

describe('CapsForm', () => {
  it('shows the heading, every field label and the tick box, with This is the default under each for all advocates', () => {
    renderForm();
    expect(screen.getByRole('heading', { name: 'Safety limits' })).toBeInTheDocument();
    expect(screen.getByLabelText(LABELS.perDocumentMicroUsd)).toHaveValue('1.00');
    expect(screen.getByLabelText(LABELS.perHourMicroUsd)).toHaveValue('5.00');
    expect(screen.getByLabelText(LABELS.perDayMicroUsd)).toHaveValue('20.00');
    expect(screen.getByLabelText(LABELS.draftsPerDay)).toHaveValue('10');
    expect(screen.getByLabelText(LABELS.autoRenew)).toBeChecked();
    expect(screen.getAllByText('This is the default.')).toHaveLength(5);
    expect(screen.queryByRole('button', { name: 'Back to the default' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('shows the default value and Back to the default only under the limits set for this advocate', () => {
    const { onBack } = renderForm({
      who: 'advocate@example.com',
      values: base,
      own: ['perDocumentMicroUsd', 'draftsPerDay', 'autoRenew'],
    });
    expect(screen.getAllByText('Set for this advocate. The default is $1.00.')).toHaveLength(1);
    expect(screen.getAllByText('Set for this advocate. The default is 10.')).toHaveLength(1);
    expect(screen.getAllByText('Set for this advocate. The default is On.')).toHaveLength(1);
    expect(screen.getAllByText('This is the default.')).toHaveLength(2);
    const backs = screen.getAllByRole('button', { name: 'Back to the default' });
    expect(backs).toHaveLength(3);
    fireEvent.click(backs[0]!);
    expect(onBack).toHaveBeenCalledWith(['perDocumentMicroUsd']);
    // Once the real default shows, that field no longer offers Back to the default.
    const renewField = screen.getByLabelText(LABELS.autoRenew).closest('.caps-field') as HTMLElement;
    fireEvent.click(within(renewField).getByRole('button', { name: 'Back to the default' }));
    expect(onBack).toHaveBeenCalledWith(['autoRenew']);
  });

  it('turns typed dollars into exact whole micro-dollars and sends only the changed field after the question', () => {
    const onSave = vi.fn();
    renderForm({ onSave });
    type('perDocumentMicroUsd', '0.29');
    const dialog = openQuestion();
    expect(onSave).not.toHaveBeenCalled();
    expect(within(dialog).getByText('Save these changes for all advocates?')).toBeInTheDocument();
    expect(within(dialog).getByText('Dollars for one document: from $1.00 to $0.29')).toBeInTheDocument();
    confirmQuestion();
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({ perDocumentMicroUsd: 290_000 });
    expect(Object.keys(onSave.mock.calls[0]?.[0] as object)).toEqual(['perDocumentMicroUsd']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lists each change for one advocate and sends only the changed fields', () => {
    const onSave = vi.fn();
    renderForm({ who: 'advocate@example.com', values: base, own: ['perHourMicroUsd'], onSave });
    type('perHourMicroUsd', '12.50');
    fireEvent.click(screen.getByLabelText(LABELS.autoRenew));
    const dialog = openQuestion();
    expect(within(dialog).getByText('Save these changes for advocate@example.com?')).toBeInTheDocument();
    expect(within(dialog).getByText('Dollars in one hour: from $10.00 to $12.50')).toBeInTheDocument();
    expect(within(dialog).getByText('Renew the allowance by itself when it ends: from Off to On')).toBeInTheDocument();
    confirmQuestion();
    expect(onSave).toHaveBeenCalledWith({ perHourMicroUsd: 12_500_000, autoRenew: true });
    expect(Object.keys(onSave.mock.calls[0]?.[0] as object).sort()).toEqual(['autoRenew', 'perHourMicroUsd']);
  });

  it('refuses bad money input in each of the three money fields and sends nothing', () => {
    for (const key of ['perDocumentMicroUsd', 'perHourMicroUsd', 'perDayMicroUsd'] as const) {
      for (const bad of ['', 'abc', '1.005', '-3', '1,000']) {
        const view = renderForm();
        type(key, bad);
        expect(screen.getByRole('alert')).toHaveTextContent(MONEY_ERROR);
        expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(view.onSave).not.toHaveBeenCalled();
        view.unmount();
      }
      const ok = renderForm();
      type(key, '2');
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
      ok.unmount();
    }
  });

  it('refuses drafts that are not whole', () => {
    for (const bad of ['', 'abc', '1.5', '-2']) {
      const view = renderForm();
      type('draftsPerDay', bad);
      expect(screen.getByRole('alert')).toHaveTextContent(DRAFTS_ERROR);
      expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
      view.unmount();
    }
    const ok = renderForm();
    type('draftsPerDay', '1');
    expect(screen.queryByRole('alert')).toBeNull();
    const dialog = openQuestion();
    expect(within(dialog).getByText('Drafts in one day (India time): from 10 to 1')).toBeInTheDocument();
    confirmQuestion();
    expect(ok.onSave).toHaveBeenCalledWith({ draftsPerDay: 1 });
  });

  it('does not offer to save when nothing changed, including after typing the same amount back', () => {
    const { onSave } = renderForm();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    type('perDocumentMicroUsd', '1');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    type('perDocumentMicroUsd', '1.00');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.click(screen.getByLabelText(LABELS.autoRenew));
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    fireEvent.click(screen.getByLabelText(LABELS.autoRenew));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('warns but still saves when a document limit is above the hour limit', () => {
    const onSave = vi.fn();
    renderForm({ onSave });
    type('perDocumentMicroUsd', '6.00');
    expect(screen.getByText(WARN_DOC_ABOVE_HOUR)).toBeInTheDocument();
    expect(screen.queryByText(WARN_HOUR_ABOVE_DAY)).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    const dialog = openQuestion();
    expect(within(dialog).getByText('Dollars for one document: from $1.00 to $6.00')).toBeInTheDocument();
    confirmQuestion();
    expect(onSave).toHaveBeenCalledWith({ perDocumentMicroUsd: 6_000_000 });
  });

  it('warns but still saves when an hour limit is above the day limit', () => {
    const onSave = vi.fn();
    renderForm({ onSave });
    type('perDayMicroUsd', '4.00');
    expect(screen.getByText(WARN_HOUR_ABOVE_DAY)).toBeInTheDocument();
    expect(screen.queryByText(WARN_DOC_ABOVE_HOUR)).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    openQuestion();
    confirmQuestion();
    expect(onSave).toHaveBeenCalledWith({ perDayMicroUsd: 4_000_000 });
  });

  it('disables Save and every Back to the default while busy and sends nothing', () => {
    const { onSave, onBack } = renderForm({ own: ['perDocumentMicroUsd'], busy: true });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Back to the default' })).toBeDisabled();
    expect(document.querySelector('.caps-form')?.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back to the default' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('sends once however fast the confirm button is clicked', () => {
    const onSave = vi.fn();
    renderForm({ onSave });
    type('perDocumentMicroUsd', '3.00');
    openQuestion();
    const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: 'Yes, save these changes' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({ perDocumentMicroUsd: 3_000_000 });
  });

  it('keeps what was typed and shows the error when the save fails', () => {
    const onSave = vi.fn();
    const view = renderForm({ onSave });
    type('perDocumentMicroUsd', '3.50');
    openQuestion();
    confirmQuestion();
    expect(onSave).toHaveBeenCalledTimes(1);
    const message = 'The relay did not accept these values. Check them and try again.';
    view.rerender(<CapsForm {...view.props} error={message} />);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText(LABELS.perDocumentMicroUsd)).toHaveValue('3.50');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    openQuestion();
    confirmQuestion();
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave).toHaveBeenLastCalledWith({ perDocumentMicroUsd: 3_500_000 });
  });

  it('accepts 0 as no limit in every field, shows a stored 0 as 0 with No limit beside it and saves it', () => {
    const onSave = vi.fn();
    const zeros: CapsValues = {
      perDocumentMicroUsd: 0, perHourMicroUsd: 0, perDayMicroUsd: 0, draftsPerDay: 0, autoRenew: false,
    };
    const view = renderForm({
      who: 'advocate@example.com', values: zeros, defaults: defaults, own: [], onSave,
    });
    for (const key of ['perDocumentMicroUsd', 'perHourMicroUsd', 'perDayMicroUsd', 'draftsPerDay'] as const) {
      expect(screen.getByLabelText(LABELS[key])).toHaveValue('0');
    }
    expect(screen.getAllByText('No limit')).toHaveLength(4);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    type('draftsPerDay', '5');
    const dialog = openQuestion();
    expect(within(dialog).getByText('Drafts in one day (India time): from 0 (No limit) to 5')).toBeInTheDocument();
    confirmQuestion();
    expect(onSave).toHaveBeenCalledWith({ draftsPerDay: 5 });
    view.unmount();
  });

  it('asks once in plain words naming the limit before saving a 0, for money and drafts', () => {
    const onSave = vi.fn();
    const view = renderForm({ onSave });
    type('perHourMicroUsd', '0');
    expect(screen.getByText('No limit')).toBeInTheDocument();
    const dialog = openQuestion();
    expect(within(dialog).getByText('Dollars in one hour: from $5.00 to 0 (No limit)')).toBeInTheDocument();
    expect(within(dialog).getByText('Dollars in one hour will have no limit.')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    confirmQuestion();
    expect(onSave).toHaveBeenCalledWith({ perHourMicroUsd: 0 });
    view.unmount();

    const second = vi.fn();
    const drafts = renderForm({ onSave: second });
    type('draftsPerDay', '0');
    const ask = openQuestion();
    expect(within(ask).getByText('Drafts in one day (India time): from 10 to 0 (No limit)')).toBeInTheDocument();
    expect(within(ask).getByText('Drafts in one day (India time) will have no limit.')).toBeInTheDocument();
    confirmQuestion();
    expect(second).toHaveBeenCalledWith({ draftsPerDay: 0 });
    drafts.unmount();
  });

  it('does not warn above the hour or day limit when that limit is 0 (no limit)', () => {
    renderForm();
    type('perHourMicroUsd', '0');
    type('perDocumentMicroUsd', '9.00');
    expect(screen.queryByText(WARN_DOC_ABOVE_HOUR)).toBeNull();
    type('perHourMicroUsd', '4.00');
    type('perDayMicroUsd', '0');
    expect(screen.queryByText(WARN_HOUR_ABOVE_DAY)).toBeNull();
    type('perHourMicroUsd', '3.00');
    type('perDayMicroUsd', '2.00');
    expect(screen.getByText(WARN_HOUR_ABOVE_DAY)).toBeInTheDocument();
  });

  it('shows a dash, never NaN or a minus sign, for values that cannot be shown, and shows the largest values', () => {
    const odd: CapsValues = {
      perDocumentMicroUsd: Number.NaN,
      perHourMicroUsd: -5,
      perDayMicroUsd: 900_719_925_474_000,
      draftsPerDay: 0,
      autoRenew: false,
    };
    const view = renderForm({ who: 'advocate@example.com', values: odd, defaults: odd, own: ALL_KEYS });
    expect(screen.getAllByText('Set for this advocate. The default is —.')).toHaveLength(2);
    expect(screen.getByText('Set for this advocate. The default is $900719925.47.')).toBeInTheDocument();
    expect(screen.getByLabelText(LABELS.perDocumentMicroUsd)).toHaveValue('—');
    expect(screen.getByLabelText(LABELS.perDayMicroUsd)).toHaveValue('900719925.47');
    expect(screen.getByLabelText(LABELS.draftsPerDay)).toHaveValue('0');
    expect(screen.getByText('Set for this advocate. The default is 0 (No limit).')).toBeInTheDocument();
    expect(screen.getByText('No limit')).toBeInTheDocument();
    expect(view.container.textContent ?? '').not.toMatch(/NaN/);
    expect(view.container.textContent ?? '').not.toMatch(/-\$/);
    expect(view.container.textContent ?? '').not.toMatch(/−/);
  });

  it('accepts the largest safe amount typed and sends it exactly', () => {
    const onSave = vi.fn();
    renderForm({ onSave });
    type('perDocumentMicroUsd', '9007199254.74');
    openQuestion();
    confirmQuestion();
    expect(onSave).toHaveBeenCalledWith({ perDocumentMicroUsd: 9_007_199_254_740_000 });
  });

  it('moves focus into the question and back to Save after Cancel, and typing closes the question', () => {
    renderForm();
    type('perDocumentMicroUsd', '2.00');
    const dialog = openQuestion();
    expect(within(dialog).getByRole('button', { name: 'Yes, save these changes' })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
    openQuestion();
    const field = screen.getByLabelText(LABELS.perDocumentMicroUsd);
    field.focus();
    type('perDocumentMicroUsd', '2.50');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(field).toHaveFocus();
  });

  it('never sends a limit nobody touched, even when its stored amount holds a part of a cent', () => {
    const { onSave } = renderForm({ values: { ...base, perHourMicroUsd: 10_004_000 } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    type('draftsPerDay', '21');
    openQuestion();
    confirmQuestion();
    expect(onSave).toHaveBeenCalledWith({ draftsPerDay: 21 });
  });

  it('Back to the default shows the real default at once, before any answer comes back', () => {
    const { onBack } = renderForm({
      who: 'advocate@example.com',
      values: base,
      own: ['perDocumentMicroUsd', 'draftsPerDay'],
    });
    expect(screen.getByLabelText(LABELS.perDocumentMicroUsd)).toHaveValue('2.50');
    expect(screen.getByLabelText(LABELS.draftsPerDay)).toHaveValue('20');
    const docField = screen.getByLabelText(LABELS.perDocumentMicroUsd).closest('.caps-field') as HTMLElement;
    fireEvent.click(within(docField).getByRole('button', { name: 'Back to the default' }));
    expect(onBack).toHaveBeenCalledWith(['perDocumentMicroUsd']);
    expect(screen.getByLabelText(LABELS.perDocumentMicroUsd)).toHaveValue('1.00');
    // The field now reads as the default and Save has nothing new to send.
    const field = screen.getByLabelText(LABELS.perDocumentMicroUsd).closest('.caps-field') as HTMLElement;
    expect(within(field).getByText('This is the default.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  // Decision: amounts are compared as numbers, not as text: "3", "3.00" and "03" are the same saved amount.
  it('compares amounts as numbers so 3, 3.00 and 03 match a saved 3.00', () => {
    const values: CapsValues = { ...defaults, perDocumentMicroUsd: 3_000_000, draftsPerDay: 3 };
    renderForm({ who: 'advocate@example.com', values, defaults, own: ['perDocumentMicroUsd', 'draftsPerDay'] });
    const docField = (): HTMLElement =>
      screen.getByLabelText(LABELS.perDocumentMicroUsd).closest('.caps-field') as HTMLElement;
    const draftsField = (): HTMLElement =>
      screen.getByLabelText(LABELS.draftsPerDay).closest('.caps-field') as HTMLElement;
    for (const text of ['3', '3.00', '03']) {
      type('perDocumentMicroUsd', text);
      expect(within(docField()).queryByText('Not saved yet.')).toBeNull();
      expect(within(docField()).getByText('Set for this advocate. The default is $1.00.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    }
    for (const text of ['3', '03']) {
      type('draftsPerDay', text);
      expect(within(draftsField()).queryByText('Not saved yet.')).toBeNull();
      expect(within(draftsField()).getByText('Set for this advocate. The default is 10.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    }
  });

  // Decision: a failed Back to the default puts the saved value back on screen with the error.
  it('a failed Back to the default shows the saved value again and the error', () => {
    const onBack = vi.fn(() => true);
    const view = renderForm({
      who: 'advocate@example.com',
      values: base,
      defaults,
      own: ['perDocumentMicroUsd', 'autoRenew'],
      onBackToDefault: onBack,
    });
    const docField = (): HTMLElement =>
      screen.getByLabelText(LABELS.perDocumentMicroUsd).closest('.caps-field') as HTMLElement;
    fireEvent.click(within(docField()).getByRole('button', { name: 'Back to the default' }));
    expect(onBack).toHaveBeenCalledWith(['perDocumentMicroUsd']);
    expect(screen.getByLabelText(LABELS.perDocumentMicroUsd)).toHaveValue('1.00');
    expect(screen.getByLabelText(LABELS.autoRenew)).not.toBeChecked();
    const message = 'The change did not go through. Try again.';
    view.rerender(<CapsForm {...view.props} busy={true} />);
    view.rerender(<CapsForm {...view.props} busy={false} error={message} />);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText(LABELS.perDocumentMicroUsd)).toHaveValue('2.50');
    expect(within(docField()).getByText('Set for this advocate. The default is $1.00.')).toBeInTheDocument();
    expect(screen.getByLabelText(LABELS.autoRenew)).not.toBeChecked();
  });

  it('without the relay defaults claims nothing about defaults', () => {
    renderForm({ who: 'advocate@example.com', values: base, defaults: null, own: [] });
    expect(screen.queryByText('This is the default.')).toBeNull();
    expect(screen.queryByText(/The default is/)).toBeNull();
    expect(screen.queryByText(/Set for this advocate\./)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back to the default' })).toBeNull();
    expect(screen.getByLabelText(LABELS.perDocumentMicroUsd)).toHaveValue('2.50');
  });

  it('does not warn about the built-in defaults ($3 a document above $2 an hour) until one of those fields is changed', () => {
    const builtIn: CapsValues = {
      perDocumentMicroUsd: 3_000_000,
      perHourMicroUsd: 2_000_000,
      perDayMicroUsd: 6_000_000,
      draftsPerDay: 10,
      autoRenew: false,
    };
    renderForm({ who: 'advocate@example.com', values: builtIn, defaults: builtIn, own: [] });
    expect(screen.queryByText(WARN_DOC_ABOVE_HOUR)).toBeNull();
    expect(screen.queryByText(WARN_HOUR_ABOVE_DAY)).toBeNull();
    type('perDocumentMicroUsd', '4.00');
    expect(screen.getByText(WARN_DOC_ABOVE_HOUR)).toBeInTheDocument();
    type('perDocumentMicroUsd', '3.00');
    expect(screen.queryByText(WARN_DOC_ABOVE_HOUR)).toBeNull();
    type('perHourMicroUsd', '1.00');
    expect(screen.getByText(WARN_DOC_ABOVE_HOUR)).toBeInTheDocument();
  });

  it('says Not saved yet in a field just changed, and This is the default again once the same text is typed back', () => {
    renderForm();
    const docField = (): HTMLElement =>
      screen.getByLabelText(LABELS.perDocumentMicroUsd).closest('.caps-field') as HTMLElement;
    expect(within(docField()).getByText('This is the default.')).toBeInTheDocument();
    type('perDocumentMicroUsd', '4.00');
    expect(within(docField()).getByText('Not saved yet.')).toBeInTheDocument();
    expect(within(docField()).queryByText('This is the default.')).toBeNull();
    type('perDocumentMicroUsd', '1.00');
    expect(within(docField()).queryByText('Not saved yet.')).toBeNull();
    expect(within(docField()).getByText('This is the default.')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(LABELS.autoRenew));
    const tickField = screen.getByLabelText(LABELS.autoRenew).closest('.caps-field') as HTMLElement;
    expect(within(tickField).getByText('Not saved yet.')).toBeInTheDocument();
  });

  // Decision: a null largest-call figure says in one plain note that the low-limit warning could not be checked,
  // in both languages. An absent prop means Spending is not loaded or failed, as the three-state contract says,
  // so nothing is shown; a damaged value also shows no note, and a real figure shows a warning or no note.
  it('shows one plain note when the largest call is null, in English and Hindi, with no warning styling', () => {
    const first = renderForm({ values: base, largestCallMicroUsd: null });
    expect(screen.getAllByText(LARGEST_UNKNOWN_EN)).toHaveLength(1);
    expect(screen.queryByText(WARN_BELOW_LARGEST_CALL)).toBeNull();
    const note = screen.getByText(LARGEST_UNKNOWN_EN);
    expect(note.tagName).toBe('P');
    expect(note).toHaveClass('caps-unknown');
    expect(note).not.toHaveAttribute('role');
    expect(note.closest('.caps-warn')).toBeNull();
    expect(first.container.querySelectorAll('.caps-warn')).toHaveLength(0);
    // Still saves: the note is not an error and does not block the form.
    expect(screen.queryByRole('alert')).toBeNull();
    first.unmount();

    renderForm({ values: base, largestCallMicroUsd: null, lang: 'hi' });
    expect(screen.getAllByText(LARGEST_UNKNOWN_HI)).toHaveLength(1);
    expect(screen.queryByText(LARGEST_UNKNOWN_EN)).toBeNull();
    expect(screen.queryByText(WARN_BELOW_LARGEST_CALL)).toBeNull();
    expect(document.querySelectorAll('.caps-warn')).toHaveLength(0);
  });

  it('shows no largest-call note when a real figure is below the limit, nor when it is above it', () => {
    const below = renderForm({ values: base, largestCallMicroUsd: 1_000_000 });
    expect(screen.queryByText(LARGEST_UNKNOWN_EN)).toBeNull();
    expect(screen.queryByText(LARGEST_UNKNOWN_HI)).toBeNull();
    expect(screen.queryByText(WARN_BELOW_LARGEST_CALL)).toBeNull();
    below.unmount();

    renderForm({ values: base, largestCallMicroUsd: 100_000_000 });
    expect(screen.queryByText(LARGEST_UNKNOWN_EN)).toBeNull();
    expect(screen.queryByText(LARGEST_UNKNOWN_HI)).toBeNull();
    expect(screen.getAllByText(WARN_BELOW_LARGEST_CALL)).toHaveLength(3);
  });

  it('shows no largest-call warning or note when the prop is absent because Spending is not loaded or failed', () => {
    renderForm({ values: base });
    expect(screen.queryByText(WARN_BELOW_LARGEST_CALL)).toBeNull();
    expect(screen.queryByText(LARGEST_UNKNOWN_EN)).toBeNull();
  });

  it('warns for each dollar limit above 0 but below the largest call, and not for an equal or larger limit', () => {
    const view = renderForm({
      values: { ...defaults, perDocumentMicroUsd: 1_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 3_000_000 },
      largestCallMicroUsd: 2_000_000,
    });
    expect(screen.getAllByText(WARN_BELOW_LARGEST_CALL)).toHaveLength(1);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(document.querySelectorAll('.caps-warn')).toHaveLength(1);
    view.unmount();

    const all = renderForm({
      values: { ...defaults, perDocumentMicroUsd: 1_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 3_000_000 },
      largestCallMicroUsd: 3_500_000,
    });
    expect(screen.getAllByText(WARN_BELOW_LARGEST_CALL)).toHaveLength(3);
    expect(document.querySelectorAll('.caps-warn')).toHaveLength(3);
    all.unmount();

    renderForm({ values: base, largestCallMicroUsd: 2_500_000 });
    expect(screen.queryByText(WARN_BELOW_LARGEST_CALL)).toBeNull();
  });

  it('shows the warning from a stored limit and follows what is typed, with nothing for 0 or no limit', () => {
    renderForm({ who: 'advocate@example.com', values: base, largestCallMicroUsd: 3_000_000 });
    expect(screen.getByText(WARN_BELOW_LARGEST_CALL)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    type('perDocumentMicroUsd', '0');
    expect(screen.queryByText(WARN_BELOW_LARGEST_CALL)).toBeNull();
    expect(screen.getByText('No limit')).toBeInTheDocument();
    type('perDocumentMicroUsd', '2.99');
    expect(screen.getByText(WARN_BELOW_LARGEST_CALL)).toBeInTheDocument();
    type('perDocumentMicroUsd', '3.00');
    expect(screen.queryByText(WARN_BELOW_LARGEST_CALL)).toBeNull();
    type('perDocumentMicroUsd', '3.01');
    expect(screen.queryByText(WARN_BELOW_LARGEST_CALL)).toBeNull();
  });

  it('never warns for a 0 limit and still saves a limit below the largest call', () => {
    const onSave = vi.fn();
    const zeros: CapsValues = {
      perDocumentMicroUsd: 0, perHourMicroUsd: 0, perDayMicroUsd: 0, draftsPerDay: 0, autoRenew: false,
    };
    const view = renderForm({ who: 'advocate@example.com', values: zeros, largestCallMicroUsd: 5_000_000, onSave });
    expect(screen.queryByText(WARN_BELOW_LARGEST_CALL)).toBeNull();
    type('perHourMicroUsd', '1.00');
    expect(screen.getByText(WARN_BELOW_LARGEST_CALL)).toBeInTheDocument();
    const dialog = openQuestion();
    expect(within(dialog).getByText('Dollars in one hour: from 0 (No limit) to $1.00')).toBeInTheDocument();
    confirmQuestion();
    expect(onSave).toHaveBeenCalledWith({ perHourMicroUsd: 1_000_000 });
    view.unmount();
  });

  it('keeps focus in the note when the admin moves there while a save is busy and the save then settles', () => {
    const onSave = vi.fn();
    const onBackToDefault = vi.fn();
    let settle: () => void = () => {};
    // Models the real parent: onSave goes busy in the same update that closes the question.
    const Parent = (): ReactElement => {
      const [busy, setBusy] = useState(false);
      const save = useCallback((changed: Partial<CapsValues>): void => {
        onSave(changed);
        setBusy(true);
      }, []);
      settle = () => { setBusy(false); };
      return (
        <>
          <CapsForm
            who="advocate@example.com"
            values={base}
            defaults={defaults}
            own={[]}
            busy={busy}
            error={null}
            onSave={save}
            onBackToDefault={onBackToDefault}
          />
          <label htmlFor="admin-note">Note</label>
          <textarea id="admin-note" />
        </>
      );
    };
    render(<Parent />);
    type('draftsPerDay', '21');
    openQuestion();
    confirmQuestion();
    expect(onSave).toHaveBeenCalledWith({ draftsPerDay: 21 });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('.caps-form')?.getAttribute('aria-busy')).toBe('true');
    // The save is busy now; the admin moves into the note while it runs, and the answer then comes back.
    const note = screen.getByLabelText('Note');
    note.focus();
    expect(note).toHaveFocus();
    act(() => { settle(); });
    expect(document.querySelector('.caps-form')?.getAttribute('aria-busy')).toBe('false');
    expect(note).toHaveFocus();
  });

  it('ignores a damaged largest-call value and never warns on a damaged limit', () => {
    const bads: unknown[] = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -5, 0, '5', {}];
    for (const bad of bads) {
      const view = renderForm({ values: base, largestCallMicroUsd: bad as number });
      expect(screen.queryByText(WARN_BELOW_LARGEST_CALL)).toBeNull();
      expect(screen.queryByText(LARGEST_UNKNOWN_EN)).toBeNull();
      view.unmount();
    }
    renderForm({
      values: { ...defaults, perDocumentMicroUsd: Number.NaN, perHourMicroUsd: -1, perDayMicroUsd: 1_000_000 },
      largestCallMicroUsd: 5_000_000,
    });
    expect(screen.getAllByText(WARN_BELOW_LARGEST_CALL)).toHaveLength(1);
  });

  it('keeps a field the admin typed into when loaded values arrive late, while untouched fields take the load', () => {
    // Decision: a late load never changes a field the admin has already edited; untouched fields may still take it.
    const view = renderForm({ who: 'advocate@example.com', values: base, defaults: null });
    type('draftsPerDay', '7');
    const loaded: CapsValues = { ...base, perDocumentMicroUsd: 3_000_000, draftsPerDay: 10 };
    view.rerender(<CapsForm {...view.props} values={loaded} />);
    expect(screen.getByLabelText(LABELS.draftsPerDay)).toHaveValue('7');
    expect(screen.getByLabelText(LABELS.perDocumentMicroUsd)).toHaveValue('3.00');
  });
});
