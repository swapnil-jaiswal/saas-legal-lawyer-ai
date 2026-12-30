// In a new draft whose paper prints the deponent's particulars, a deponent's sheet shows the details fold open while
// age, parentage or address is blank, with one short line saying the affidavit prints them. Other parties stay
// folded and an old draft is unchanged. Opening the fold moves neither the keyboard nor the scroll place. Invented
// words only.
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { Party } from '@arzi/core/matter';
import { renderHindi } from '../../i18n/testing';
import { PartySheet } from './PartySheet';

const deponent: Party = { id: 'p1', role: 'deponent', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
const petitioner: Party = { ...deponent, role: 'petitioner' };
const filled: Party = { ...deponent, age: '44', parentage: 'son of Invented Father', address: '9 Invented Lane' };
const LINE_KEY = 'stagesix_parties.deponent_prints_particulars';
const foldButton = (lang: 'en' | 'hi' = 'en'): HTMLElement =>
  screen.getByRole('button', { name: translate(lang, 'stagesix_parties.address_details') });
// How many places on screen show the sentence, the short line or the long hint that ends with it.
const sentenceShownCount = (lang: 'en' | 'hi'): number => {
  const line = translate(lang, LINE_KEY);
  return screen.getAllByText((_, element) => element !== null && element.children.length === 0
    && (element.textContent ?? '').includes(line)).length;
};

const cleanups: (() => void)[] = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()!();
  cleanup();
  vi.restoreAllMocks();
});

const withScroll = (): ReturnType<typeof vi.fn> => {
  const before = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
  const scroll = vi.fn();
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, writable: true, value: scroll });
  cleanups.push(() => {
    if (before === undefined) Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    else Object.defineProperty(Element.prototype, 'scrollIntoView', before);
  });
  return scroll;
};

const Controlled = ({ start, onPatch, newDraft = true }:
  { start: Party; onPatch?: (patch: Partial<Party>) => void; newDraft?: boolean }) => {
  const [party, setParty] = useState(start);
  return (
    <PartySheet open newDraft={newDraft} printsDeponentParticulars party={party}
      onPatch={(patch) => { onPatch?.(patch); setParty((current) => ({ ...current, ...patch })); }}
      onClose={() => {}} />
  );
};

describe('the party sheet in a new draft whose paper prints the deponent particulars', () => {
  it('opens the details fold for a deponent with a blank particular, with one short line shown once', async () => {
    render(<PartySheet open newDraft printsDeponentParticulars party={deponent} onPatch={() => {}} onClose={() => {}} />);
    await waitFor(() => expect(foldButton()).toHaveAttribute('aria-expanded', 'true'));
    expect(sentenceShownCount('en')).toBe(1);
    fireEvent.click(foldButton());
    await waitFor(() => expect(foldButton()).toHaveAttribute('aria-expanded', 'false'));
    expect(screen.getByText(translate('en', LINE_KEY))).toBeInTheDocument();
  });

  it('says the same line in Hindi, shown once', async () => {
    renderHindi(<PartySheet open newDraft printsDeponentParticulars party={deponent} onPatch={() => {}} onClose={() => {}} />);
    await waitFor(() => expect(foldButton('hi')).toHaveAttribute('aria-expanded', 'true'));
    expect(sentenceShownCount('hi')).toBe(1);
  });

  it('leaves another party folded and shows no line for it', async () => {
    render(<PartySheet open newDraft printsDeponentParticulars party={petitioner} onPatch={() => {}} onClose={() => {}} />);
    await waitFor(() => expect(foldButton()).toHaveAttribute('aria-expanded', 'false'));
    expect(screen.queryByText(translate('en', LINE_KEY))).not.toBeInTheDocument();
  });

  it('is unchanged for an old draft', async () => {
    render(<PartySheet open printsDeponentParticulars party={deponent} onPatch={() => {}} onClose={() => {}} />);
    await waitFor(() => expect(foldButton()).toHaveAttribute('aria-expanded', 'false'));
    expect(screen.queryByText(translate('en', LINE_KEY))).not.toBeInTheDocument();
  });

  it('stays folded for a deponent whose three particulars are filled', async () => {
    render(<PartySheet open newDraft printsDeponentParticulars party={filled} onPatch={() => {}} onClose={() => {}} />);
    await waitFor(() => expect(foldButton()).toHaveAttribute('aria-expanded', 'false'));
    expect(screen.queryByText(translate('en', LINE_KEY))).not.toBeInTheDocument();
  });

  it('opens without moving the focus or the scroll place while the advocate types', async () => {
    const scroll = withScroll();
    render(<Controlled start={deponent} />);
    await waitFor(() => expect(foldButton()).toHaveAttribute('aria-expanded', 'true'));
    expect(scroll).not.toHaveBeenCalled();
    const age = screen.getByRole('textbox', { name: translate('en', 'parties.register.age') });
    expect(age).not.toHaveFocus();
    age.focus();
    fireEvent.change(age, { target: { value: '44' } });
    expect(age).toHaveFocus();
    expect(foldButton()).toHaveAttribute('aria-expanded', 'true');
    expect(scroll).not.toHaveBeenCalled();
  });

  it('opens the fold when the role is changed to deponent, keeping the keyboard on the role', async () => {
    const scroll = withScroll();
    render(<Controlled start={petitioner} />);
    await waitFor(() => expect(foldButton()).toHaveAttribute('aria-expanded', 'false'));
    const role = screen.getByRole('combobox', { name: translate('en', 'stagesix_parties.choose_role') });
    role.focus();
    fireEvent.change(role, { target: { value: 'deponent' } });
    await waitFor(() => expect(foldButton()).toHaveAttribute('aria-expanded', 'true'));
    expect(role).toHaveFocus();
    expect(scroll).not.toHaveBeenCalled();
  });

  it('keeps an old draft fold as the advocate left it when the role changes', async () => {
    render(<Controlled start={petitioner} newDraft={false} />);
    await waitFor(() => expect(foldButton()).toHaveAttribute('aria-expanded', 'false'));
    fireEvent.click(foldButton());
    await waitFor(() => expect(foldButton()).toHaveAttribute('aria-expanded', 'true'));
    const role = screen.getByRole('combobox', { name: translate('en', 'stagesix_parties.choose_role') });
    fireEvent.change(role, { target: { value: 'deponent' } });
    await waitFor(() => expect(role).toHaveValue('deponent'));
    expect(foldButton()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByText(translate('en', LINE_KEY))).not.toBeInTheDocument();
  });
});
