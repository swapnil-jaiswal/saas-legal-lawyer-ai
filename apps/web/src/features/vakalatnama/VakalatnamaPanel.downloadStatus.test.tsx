import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import type { VakalatnamaFields, VakalatnamaGap } from '@arzi/core/vakalatnama/contract';
import { VakalatnamaPanel } from './VakalatnamaPanel';
import type { VakalatnamaCore } from './VakalatnamaPanel';

type SaveResult = 'saved' | 'no_template' | 'failed' | 'hidden_name';

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: 'Invented Petitioner', aliases: [], description: '' },
];
const EMPTY: VakalatnamaFields = {
  clients: [], advocates: '', address: '', mobile: '', email: '', signatory: '', signatoryFor: '', place: '', date: '',
  settle: false, money: false, witness: false, clientKinds: {},
};
const matter: MatterBodyV1 = emptyMatter();
let fields: VakalatnamaFields = EMPTY;
const read = vi.fn(() => fields);
const write = vi.fn((_matter: MatterBodyV1, key: string, value: unknown) => ({ [`vakalatnama.${key}`]: String(value) }));
const gaps = vi.fn((): VakalatnamaGap[] => []);
const clients = vi.fn((): Party[] => parties);
const core = { read, write, gaps, clients } as unknown as VakalatnamaCore;
const onFields = vi.fn();
const save = vi.fn((): Promise<SaveResult> => Promise.resolve('saved'));
const onClose = vi.fn();
const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);
const panel = () => <VakalatnamaPanel t={t} matter={matter} core={core} onFields={onFields} save={save} onClose={onClose} />;
const download = () => screen.getByRole('button', { name: 'Download the vakalatnama (Word)' });

beforeEach(() => {
  fields = { ...EMPTY };
  read.mockClear();
  write.mockClear();
  gaps.mockReturnValue([]);
  clients.mockReturnValue(parties);
  onFields.mockReset();
  onClose.mockReset();
  save.mockReset().mockResolvedValue('saved');
});
afterEach(() => { cleanup(); });

it('clears the earlier status when a new download starts and shows only the failure when it fails', async () => {
  let reject: (error: Error) => void = () => undefined;
  save.mockResolvedValueOnce('saved');
  save.mockImplementationOnce(() => new Promise<SaveResult>((_resolve, fail) => { reject = fail; }));
  render(panel());
  fireEvent.click(download());
  expect(await screen.findByText('Downloaded.')).toBeTruthy();

  fireEvent.click(download());
  expect(screen.getByRole('status').textContent).toBe('');
  await act(async () => { reject(new Error('invented failure')); });
  expect(await screen.findByText('The file could not be made. Try again.')).toBeTruthy();
  expect(screen.queryByText('Downloaded.')).toBeNull();
});

it('calls save once when Download is pressed twice while the first download is still running', async () => {
  let resolve: (result: SaveResult) => void = () => undefined;
  save.mockImplementationOnce(() => new Promise<SaveResult>((done) => { resolve = done; }));
  render(panel());
  const button = download();
  act(() => { button.click(); button.click(); });
  expect(save).toHaveBeenCalledTimes(1);
  expect(button).toBeDisabled();

  await act(async () => { resolve('saved'); });
  expect(await screen.findByText('Downloaded.')).toBeTruthy();
  expect(download()).toBeEnabled();
  fireEvent.click(download());
  expect(save).toHaveBeenCalledTimes(2);
});
