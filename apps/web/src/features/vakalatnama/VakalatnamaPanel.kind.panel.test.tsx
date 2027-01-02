import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import type { VakalatnamaFields, VakalatnamaGap } from '@arzi/core/vakalatnama/contract';
import { UiLangProvider } from '../../i18n/language';
import { VakalatnamaPanel } from './VakalatnamaPanel';
import type { VakalatnamaCore } from './VakalatnamaPanel';

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: 'Invented Minor', aliases: [], description: '', age: '17' },
  { id: 'p2', role: 'respondent', order: 2, name: 'Invented Adult', aliases: [], description: '', age: '45' },
];
const EMPTY: VakalatnamaFields = {
  clients: [], advocates: '', address: '', mobile: '', email: '', signatory: '', signatoryFor: '', place: '', date: '',
  settle: false, money: false, witness: false, clientKinds: {},
};
const matter: MatterBodyV1 = { ...emptyMatter(), paperLayout: 2, parties };

let fields: VakalatnamaFields = EMPTY;
const read = vi.fn(() => fields);
const write = vi.fn((_matter: MatterBodyV1, key: string, value: unknown) => ({ [`vakalatnama.${key}`]: String(value) }));
const gaps = vi.fn((): VakalatnamaGap[] => []);
const clients = vi.fn((): Party[] => parties);
const core = { read, write, gaps, clients } as unknown as VakalatnamaCore;
const onFields = vi.fn();
const save = vi.fn(() => Promise.resolve('saved' as const));
const onClose = vi.fn();
const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);
const panel = () => <VakalatnamaPanel t={t} matter={matter} core={core} onFields={onFields} save={save} onClose={onClose} />;

beforeEach(() => {
  fields = { ...EMPTY, clients: ['p1', 'p2'] };
  read.mockClear();
  write.mockClear();
  gaps.mockReturnValue([]);
  clients.mockReturnValue(parties);
  onFields.mockReset();
});
afterEach(() => { cleanup(); });

it('offers adult, minor or needs a guardian, and not answered beside each ticked client only', () => {
  const { rerender } = render(panel());
  const minor = screen.getByLabelText('Invented Minor: This client') as HTMLSelectElement;
  expect(minor.value).toBe('minor');
  expect((screen.getByLabelText('Invented Adult: This client') as HTMLSelectElement).value).toBe('adult');
  const labels = Array.from(minor.options).map((o) => o.textContent);
  expect(labels).toEqual(['Adult (signs personally)', 'Minor or needs a guardian', 'Not answered']);
  fireEvent.change(minor, { target: { value: 'not_answered' } });
  expect(write).toHaveBeenLastCalledWith(matter, 'clientKinds', { p1: 'not_answered' });
  fields = { ...EMPTY, clients: ['p1'] };
  rerender(panel());
  expect(screen.getAllByLabelText(/This client/)).toHaveLength(1);
});

it('shows the not-answered gap sentence in English and Hindi', () => {
  fields = { ...EMPTY, clients: ['p1'] };
  const unread: Party[] = [{ ...(parties[0] as Party), age: '17 yrs approx' }, parties[1] as Party];
  clients.mockReturnValue(unread);
  gaps.mockReturnValue(['client_unanswered']);
  const { unmount } = render(panel());
  expect(screen.getByText(translate('en', 'vakalatnama.client_unanswered_gap', { name: 'Invented Minor' }))).toBeTruthy();
  unmount();
  const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);
  render(
    <UiLangProvider value="hi">
      <VakalatnamaPanel t={hi} matter={matter} core={core} onFields={onFields} save={save} onClose={onClose} />
    </UiLangProvider>,
  );
  expect(screen.getByText(translate('hi', 'vakalatnama.client_unanswered_gap', { name: 'Invented Minor' }))).toBeTruthy();
});

it('shows the contradiction sentence when an adult choice meets an age under 18', () => {
  fields = { ...EMPTY, clients: ['p1'], clientKinds: { p1: 'adult' } };
  gaps.mockReturnValue(['client_age_conflict']);
  render(panel());
  expect(screen.getByText(translate('en', 'vakalatnama.client_age_conflict_gap', { name: 'Invented Minor' }))).toBeTruthy();
});

it('an old draft shows no kind choice beside a ticked client, in English and Hindi', () => {
  const old: MatterBodyV1 = { ...emptyMatter(), parties };
  delete old.paperLayout;
  fields = { ...EMPTY, clients: ['p1', 'p2'], clientKinds: { p2: 'minor' } };
  const { unmount } = render(
    <VakalatnamaPanel t={t} matter={old} core={core} onFields={onFields} save={save} onClose={onClose} />,
  );
  expect(screen.queryAllByLabelText(/This client/)).toHaveLength(0);
  unmount();
  const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);
  render(
    <UiLangProvider value="hi">
      <VakalatnamaPanel t={hi} matter={old} core={core} onFields={onFields} save={save} onClose={onClose} />
    </UiLangProvider>,
  );
  expect(screen.queryAllByLabelText(new RegExp(translate('hi', 'vakalatnama.client_kind')))).toHaveLength(0);
});
