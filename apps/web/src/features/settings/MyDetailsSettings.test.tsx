// "My details": the advocate's own particulars kept in this browser for one account, never sent, cleared on sign-out.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { MyDetailsSettings } from './MyDetailsSettings';
import { clearMyDetails, loadMyDetails, myDetailsKey, saveMyDetails } from './myDetails';

const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  translate('en', key, params) as string;

afterEach(() => {
  window.localStorage.clear();
});

describe('My details', () => {
  it('shows one place under Settings and keeps what is typed for this account only', () => {
    saveMyDetails('sub-a', { name: '', enrolment: '', address: '', place: '', phone: '', court: 'Allahabad High Court', bench: 'Lucknow Bench' });
    render(<MyDetailsSettings t={t} accountKey="sub-a" />);
    expect(screen.getByRole('heading', { name: 'My details' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Usual court')).toBeNull();
    expect(screen.queryByLabelText('Usual bench')).toBeNull();
    fireEvent.change(screen.getByLabelText("Advocate's name"), { target: { value: 'Zorvan Quillfeather' } });
    fireEvent.change(screen.getByLabelText('Enrolment number'), { target: { value: 'UP/0001/2026' } });
    fireEvent.change(screen.getByLabelText('Address for service'), { target: { value: '1 Invented Lane' } });
    fireEvent.change(screen.getByLabelText('Place'), { target: { value: 'Zentapur' } });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '0000000000' } });
    expect(loadMyDetails('sub-a')).toEqual({ name: 'Zorvan Quillfeather', enrolment: 'UP/0001/2026', address: '1 Invented Lane',
      place: 'Zentapur', phone: '0000000000', court: 'Allahabad High Court', bench: 'Lucknow Bench' });
    expect(loadMyDetails('sub-b')).toEqual({ name: '', enrolment: '', address: '', place: '', phone: '', court: '', bench: '' });
  });

  it('saves only the field changed in this tab, on top of what is stored at that moment', () => {
    render(<MyDetailsSettings t={t} accountKey="sub-a" />);
    render(<MyDetailsSettings t={t} accountKey="sub-a" />);
    const names = screen.getAllByLabelText("Advocate's name");
    const phones = screen.getAllByLabelText('Phone');
    fireEvent.change(names[0]!, { target: { value: 'Zorvan Quillfeather' } });
    fireEvent.change(phones[1]!, { target: { value: '0000000000' } });
    expect(loadMyDetails('sub-a')).toEqual({ name: 'Zorvan Quillfeather', enrolment: '', address: '', place: '',
      phone: '0000000000', court: '', bench: '' });
  });

  it('keeps the typed words in the open form and says so when the browser refuses the write', () => {
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('invented full storage', 'QuotaExceededError');
    });
    try {
      render(<MyDetailsSettings t={t} accountKey="sub-a" />);
      fireEvent.change(screen.getByLabelText("Advocate's name"), { target: { value: 'Zorvan Quillfeather' } });
      fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '0000000000' } });
      expect(screen.getByLabelText("Advocate's name")).toHaveValue('Zorvan Quillfeather');
      expect(screen.getByLabelText('Phone')).toHaveValue('0000000000');
      expect(loadMyDetails('sub-a').name).toBe('');
      expect(screen.getByRole('status')).toHaveTextContent(translate('en', 'case_names.not_saved_device') as string);
    } finally {
      refuse.mockRestore();
    }
  });

  it('says the details travel with a draft made from them, not that they are never sent', () => {
    render(<MyDetailsSettings t={t} accountKey="sub-a" />);
    const note = screen.getByText(/Kept in this browser/).textContent ?? '';
    expect(note).toContain('name, enrolment number and place');
    expect(note).not.toMatch(/usual court/i);
    expect(note).not.toContain('never sent');
    expect(note).toMatch(/draft/i);
    expect(translate('hi', 'settings.my_details.note')).not.toContain('कभी नहीं भेजा');
  });

  it('says address and phone go into the fields of the paper that prints them', () => {
    render(<MyDetailsSettings t={t} accountKey="sub-a" />);
    const note = screen.getByText(/Kept in this browser/).textContent ?? '';
    expect(note).toMatch(/address/i);
    expect(note).toMatch(/phone/i);
    expect(note).toMatch(/vakalatnama fields that print them/i);
    expect(note).not.toMatch(/not yet used/i);
    const hindi = translate('hi', 'settings.my_details.note') as string;
    expect(hindi).toContain('तामील का पता');
    expect(hindi).toContain('फ़ोन');
    expect(hindi).toContain('वकालतनामे');
    expect(hindi).not.toContain('उपयोग नहीं');
  });

  it('stores nothing when every field is blank, and forgets one account on clear', () => {
    saveMyDetails('sub-a', { name: 'Zorvan Quillfeather', enrolment: '', address: '', place: '', phone: '', court: '', bench: '' });
    expect(window.localStorage.getItem(myDetailsKey('sub-a'))).not.toBeNull();
    saveMyDetails('sub-a', { name: '  ', enrolment: '', address: '', place: '', phone: '', court: '', bench: '' });
    expect(window.localStorage.getItem(myDetailsKey('sub-a'))).toBeNull();
    saveMyDetails('sub-a', { name: 'Zorvan Quillfeather', enrolment: '', address: '', place: '', phone: '', court: '', bench: '' });
    clearMyDetails('sub-a');
    expect(loadMyDetails('sub-a').name).toBe('');
  });
});
