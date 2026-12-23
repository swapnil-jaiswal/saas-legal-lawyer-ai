// F1: each role select is named by its party, in both languages, with two parties. Words come from the real catalogue.
// Invented names.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { newPaperWords } from '@arzi/core/i18n-areas/new_paper';
import type { CarryOffer } from '@arzi/core/newPaperTypes';
import type { CarryChoice, CarryListProps } from '../../contractNewPaper';
import { CarryList } from './CarryList';

afterEach(cleanup);
const offer = (key: CarryOffer['key'], over: Partial<CarryOffer> = {}): CarryOffer =>
  ({ key, available: true, ticked: true, locked: false, count: 1, ...over });
const OFFERS: CarryOffer[] = [offer('parties', { count: 2 }), offer('hidden_words', { locked: true })];
const START: CarryChoice = { picks: { parties: true, court: false, case_number: false, advocate: false, facts: false,
  chronology: false, impugned_order: false, bare_facts: false }, roles: {}, rolesConfirmed: false };
const PARTIES: CarryListProps['parties'] = [{ id: 'a', name: 'Zorvan Quillfeather', role: 'petitioner' },
  { id: 'b', name: 'Mirel Tandakar', role: 'respondent', roleChosen: false }];
const ROLE_OPTIONS: CarryListProps['roleOptions'] = ['petitioner', 'respondent', 'other_person'];
const NAMES: Record<'en' | 'hi', (name: string) => string> = {
  en: (name) => `Role of ${name}`,
  hi: (name) => `${name} की भूमिका`,
};

// The catalogue's words with their {name} filled in, as the app's t does.
const wordsIn = (lang: 'en' | 'hi'): CarryListProps['t'] => (key, params) =>
  (newPaperWords[key]?.[lang] ?? key).replace(/\{([a-z_]+)\}/g, (_match, name: string) => String(params?.[name] ?? ''));

describe('CarryList role selects', () => {
  for (const lang of ['en', 'hi'] as const) {
    it(`names each role select by its party in ${lang}`, () => {
      const onChange = vi.fn<CarryListProps['onChange']>();
      const t = wordsIn(lang);
      render(<CarryList t={t} offers={OFFERS} parties={PARTIES} roleOptions={ROLE_OPTIONS} value={START} onChange={onChange}
        showRolesRequired={false} />);

      expect(screen.getAllByRole('combobox')).toHaveLength(2);
      const first = screen.getByRole('combobox', { name: NAMES[lang]('Zorvan Quillfeather') }) as HTMLSelectElement;
      const second = screen.getByRole('combobox', { name: NAMES[lang]('Mirel Tandakar') }) as HTMLSelectElement;
      expect(first.value).toBe('petitioner');
      expect(second.value).toBe('');

      fireEvent.change(second, { target: { value: 'other_person' } });
      expect(onChange).toHaveBeenLastCalledWith({ ...START, roles: { b: 'other_person' }, rolesConfirmed: false });
    });
  }
});
