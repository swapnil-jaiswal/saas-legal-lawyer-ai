// Piece N-11-web-settings: the edge cases of the language settings, the picker and the store that
// the piece test does not reach. Same fake `t`, no other fixture.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { LanguageSettings } from './LanguageSettings';
import { DocTypePicker } from '../doctype/DocTypePicker';
import { UI_LANG_STORAGE_KEY } from '../../contractNext';
import type { DocTypeChoice } from '../../contractNext';

const t = (key: string): string => `[${key}]`;
const base = {
  t,
  uiLang: 'en' as const,
  onUiLang: () => undefined,
  draftLanguage: 'en' as const,
  onDraftLanguage: () => undefined,
  devanagariNumerals: false,
  onDevanagariNumerals: () => undefined,
};

describe('LanguageSettings side by side', () => {
  it('gives every radio a name of its own, so two screens never share a group', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { container } = render(
      <>
        <LanguageSettings {...base} onDraftLanguage={first} />
        <LanguageSettings {...base} onDraftLanguage={second} />
      </>,
    );

    const radios = [...container.querySelectorAll('input[type="radio"]')];
    expect(radios).toHaveLength(8);
    const names = radios.map((radio) => radio.getAttribute('name'));
    expect(new Set(names).size).toBe(4);

    const groups = screen.getAllByRole('radiogroup', { name: '[settings.draft_language]' });
    fireEvent.click(within(groups[1]!).getByLabelText('[settings.lang.hi]'));
    expect(second).toHaveBeenCalledWith('hi');
    expect(first).not.toHaveBeenCalled();
  });

  it('keeps the numerals option when the legacy font option is gone', () => {
    render(<LanguageSettings {...base} draftLanguage="hi" devanagariNumerals />);
    expect(screen.getByLabelText('[settings.devanagari_numerals]')).toBeChecked();
    expect(screen.queryByLabelText('[settings.legacy_font]')).toBeNull();
    expect(screen.queryByText('[settings.legacy_font_warning]')).toBeNull();
  });

  it('says nothing about a legacy font when the draft is in English', () => {
    render(<LanguageSettings {...base} />);
    // The numerals option is there but off limits; no legacy font control or warning is drawn.
    expect(screen.getByLabelText('[settings.devanagari_numerals]')).toBeDisabled();
    expect(screen.queryByText('[settings.legacy_font_warning]')).toBeNull();
    expect(screen.queryByText('[polish_q.more_typing_options]')).toBeNull();
  });
});

describe('DocTypePicker as the choice changes', () => {
  const choices: DocTypeChoice[] = [
    { id: 'petition', title: 'Writ petition', confirmed: true, family: 'petition' },
    { id: 'condonation_application', title: 'Condonation of delay', confirmed: false, family: 'application' },
  ];

  it('keeps the unconfirmed line once above the list while the list holds an unconfirmed type, whichever type is chosen', () => {
    const { rerender } = render(
      <DocTypePicker t={t} choices={choices} value="condonation_application" onChange={() => undefined} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('[doctype.unconfirmed]');
    rerender(<DocTypePicker t={t} choices={choices} value="petition" onChange={() => undefined} />);
    // The list still holds the unconfirmed type, so the line stays once above it.
    expect(screen.getAllByText('[doctype.unconfirmed]')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('[doctype.unconfirmed]');
    // Once every choice is confirmed, the line is gone.
    rerender(<DocTypePicker t={t} choices={choices.filter((choice) => choice.confirmed)} value="petition" onChange={() => undefined} />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows an empty choice for a value not in the list and lists the papers under their headings', () => {
    render(<DocTypePicker t={t} choices={[...choices].reverse()} value="stay" onChange={() => undefined} />);
    // The list holds an unconfirmed type, so the line is shown once above it.
    expect(screen.getAllByText('[doctype.unconfirmed]')).toHaveLength(1);
    const options = screen.getAllByRole('option').map((option) => (option as HTMLOptionElement).value);
    // Grouped order: Petitions and suits first, then Applications.
    expect(options).toEqual(['petition', 'condonation_application']);
    expect(screen.getByLabelText('[doctype.label]')).toHaveValue('');
  });
});

describe('the store with a storage it cannot trust', () => {
  it('reads nothing when the module is imported, only when load() is called', async () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    vi.resetModules();
    try {
      await import('../../lib/uiLanguage');
      expect(getItem).not.toHaveBeenCalled();
      expect(setItem).not.toHaveBeenCalled();
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  });

  it('accepts only the exact saved value', () => {
    const withValue = (value: unknown) => ({
      getItem: () => value as string,
      setItem: () => undefined,
    });
    const parse = async (): Promise<(value: unknown) => string> => {
      const { createUiLanguageStore } = await import('../../lib/uiLanguage');
      return (value) => createUiLanguageStore(withValue(value)).load();
    };
    return parse().then((load) => {
      expect(load('hi')).toBe('hi');
      expect(load('HI')).toBe('en');
      expect(load('')).toBe('en');
      expect(load(undefined)).toBe('en');
      expect(load(null)).toBe('en');
    });
  });

  it('writes under the contract key and reports no failure', () => {
    const setItem = vi.fn();
    const failing = { getItem: () => null, setItem };
    return import('../../lib/uiLanguage').then(({ createUiLanguageStore }) => {
      createUiLanguageStore(failing).save('en');
      expect(setItem).toHaveBeenCalledWith(UI_LANG_STORAGE_KEY, 'en');
      expect(UI_LANG_STORAGE_KEY).toBe('arzi.uiLang');
    });
  });
});
