// The hint over the party's particulars: the vakalatnama is named only while the new papers are switched on, and
// the Hindi names the parentage in the words of the box beside it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { Party } from '@arzi/core/matter';
import { renderHindi } from '../../i18n/testing';
import { PartySheet } from './PartySheet';

const zorvan: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const hint = async (lang: 'en' | 'hi', env: string): Promise<string> => {
  vi.stubEnv('VITE_NEW_PAPERS', env);
  const ui = <PartySheet open party={zorvan} onPatch={() => {}} onClose={() => {}} />;
  if (lang === 'hi') renderHindi(ui);
  else render(ui);
  await userEvent.click(screen.getByRole('button', { name: translate(lang, 'stagesix_parties.address_details') }));
  const age = screen.getByRole('textbox', { name: translate(lang, 'parties.register.age') });
  const id = age.getAttribute('aria-describedby');
  expect(id).not.toBeNull();
  return document.getElementById(id!)!.textContent!.trim();
};

describe('the particular hint on the party sheet', () => {
  it('off in English: no vakalatnama, the memo of parties and the affidavit line as before', async () => {
    const text = await hint('en', '');
    expect(text).toContain('memo of parties');
    expect(text).toContain("deponent's affidavit line");
    expect(text).not.toMatch(/vakalatnama/i);
  });

  it('off in Hindi: no वकालतनामा, and the parentage is the box\'s own माता-पिता, never पिता या पति', async () => {
    const text = await hint('hi', 'off');
    expect(text).toContain(translate('hi', 'parties.register.parentage').split(' (')[0]!);
    expect(text).toContain('पक्षकारों का ज्ञापन');
    expect(text).toContain('शपथपत्र वाली पंक्ति');
    expect(text).not.toContain('पिता या पति');
    expect(text).not.toContain('वकालतनामा');
  });

  it('on in English: names the vakalatnama and keeps the true places', async () => {
    const text = await hint('en', 'on');
    expect(text).toMatch(/vakalatnama/i);
    expect(text).toContain('memo of parties');
    expect(text).toContain("deponent's affidavit line");
  });

  it('names the vakalatnama when the paper list switches it on alone', async () => {
    vi.stubEnv('VITE_NEW_PAPERS', '');
    vi.stubEnv('VITE_READY_PAPERS', 'vakalatnama');
    render(<PartySheet open party={zorvan} onPatch={() => {}} onClose={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: translate('en', 'stagesix_parties.address_details') }));
    const age = screen.getByRole('textbox', { name: translate('en', 'parties.register.age') });
    const id = age.getAttribute('aria-describedby');
    expect(document.getElementById(id!)!.textContent!.trim()).toMatch(/vakalatnama/i);
  });

  it('on in Hindi: names वकालतनामा and says माता-पिता, never पिता या पति', async () => {
    const text = await hint('hi', 'on');
    expect(text).toContain('वकालतनामे');
    expect(text).toContain('माता-पिता का नाम');
    expect(text).not.toContain('पिता या पति');
  });

  it('shows the particulars hint before the address fold is opened', () => {
    vi.stubEnv('VITE_NEW_PAPERS', '');
    render(<PartySheet open party={zorvan} onPatch={() => {}} onClose={() => {}} />);
    expect(screen.getByText(/memo of parties/)).toBeVisible();
  });
});
