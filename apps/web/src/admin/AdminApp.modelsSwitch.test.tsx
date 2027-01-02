// M4c (second half): the AI version switch part on the admin page, tested through AdminApp for each row of the
// brief's table. The models answer carries the real switch facts (rev, prices, hasPrevious) per group, and the
// models-list news names the offered versions. All model names, ids and numbers are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse } from '@arzi/core/apiAdmin';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type {
  AdminModelsListAnswer, AdminModelsResponse, AdminModelsRow, AdminModelsSwitchFact, AdminModelsSwitchFacts,
  AdminVersionOffered,
} from '@arzi/core/limits';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type {
  AdminLaterClient, ModelSwitchActAnswer, ModelSwitchBackRequest, ModelSwitchSwitchRequest,
} from '../contractAdminLater';
import { AdminApp } from './AdminApp';

const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;
const EMAIL = 'advocate@example.com';

const OVERVIEW: AdminOverviewResponse = {
  refreshedAtMs: NOW,
  meters: {
    drafting: { used: 3_000_000, ceiling: 20_000_000 },
    ik: { used: 1_500_000, ceiling: 20_000_000 },
    dictation: { used: 300, ceiling: 12_000 },
  },
  paused: { drafting: false, ik: false, dictation: false },
  audit: [],
  advocates: [],
};
const ERRORS: AdminErrorsResponse = { days: [] };
const ok = <T,>(value: T): Promise<AdminCall<T>> => Promise.resolve({ ok: true as const, value });
type SwitchFn = (req: ModelSwitchSwitchRequest) => Promise<AdminCall<ModelSwitchActAnswer>>;
type BackFn = (req: ModelSwitchBackRequest) => Promise<AdminCall<ModelSwitchActAnswer>>;

const PRICES = { inputPerMillionUsd: 3, outputPerMillionUsd: 15, cacheReadPerMillionUsd: 0.3, cacheWritePerMillionUsd: 3.75 };

const rowOfFn = (fn: string, model: string, level = 'low'): AdminModelsRow =>
  ({ fn, task: 'x', model, level, calls: 1, microUsd: 100, answeredModel: null });

const fact = (over: Partial<AdminModelsSwitchFact> = {}): AdminModelsSwitchFact =>
  ({ prices: PRICES, level: 'low', hasPrevious: false, rev: 4, ...over });

const switchingOf = (over: Partial<AdminModelsSwitchFacts> = {}): AdminModelsSwitchFacts => ({
  draft: fact({ rev: 2 }),
  facts: fact(),
  change: fact(),
  support: fact(),
  read: fact(),
  ...over,
});

const answer = (rows: AdminModelsRow[], switching?: AdminModelsSwitchFacts): AdminModelsResponse => ({
  month: '2030-01',
  source: 'settings_file',
  rows,
  otherModels: [],
  ...(switching === undefined ? {} : { switching }),
});

const offered = (line: string, id: string, displayName = 'Newer ' + line): AdminVersionOffered =>
  ({ id, displayName, line, createdAt: '2030-01-14T20:00:00Z' });

const news = (offeredList: AdminVersionOffered[]): AdminModelsListAnswer =>
  ({ lastGoodAtMs: NOW, failed: false, news: { offered: offeredList, warnings: [] } });

const makeClient = (): AdminClient => ({
  nonce: vi.fn(),
  overview: vi.fn(() => ok(OVERVIEW)),
  previewBonus: vi.fn(),
  giveBonus: vi.fn(),
  pause: vi.fn(),
  allowAdd: vi.fn(),
  allowRemove: vi.fn(),
  audit: vi.fn(() => ok({ rows: [], next: null })),
  signOut: vi.fn(() => Promise.resolve()),
});

const makeLater = (over: Partial<AdminLaterClient> = {}): AdminLaterClient => ({
  refusals: vi.fn(() => ok({ email: EMAIL, days: [], override: {}, base: {}, overrideMaxFactor: 4, overrideAccountsMax: 25 })),
  errors: vi.fn(() => ok(ERRORS)),
  setOverride: vi.fn(() => ok({ result: 'applied' as const, before: {}, after: {} })),
  announce: vi.fn(() => ok({ result: 'applied' as const, before: '', after: '' })),
  ...over,
});

const renderAdmin = (models: () => Promise<AdminCall<AdminModelsResponse>>, later: Partial<AdminLaterClient> = {}) =>
  render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater({ models, ...later })} />);

const rowOf = (text: string): HTMLElement => {
  const rows = screen.getAllByRole('row').filter((r) => (r.textContent ?? '').includes(text));
  const first = rows[0];
  if (first === undefined) throw new Error(`no row with ${text}`);
  return first;
};

const runTest = async (user: ReturnType<typeof userEvent.setup>, scope: HTMLElement): Promise<void> => {
  await user.click(within(scope).getByRole('button', { name: 'Run the test' }));
  await within(scope).findByText(/Passed\. Cost:/);
};

const switchNow = async (user: ReturnType<typeof userEvent.setup>, scope: HTMLElement): Promise<void> => {
  const box = within(scope).getByLabelText('Why do you switch without a comparison?');
  await user.clear(box);
  await user.type(box, 'A newer version is cheaper and faster here.');
  await user.click(within(scope).getByRole('button', { name: 'Switch' }));
};

beforeEach(() => { vi.stubEnv('VITE_MODELS_SWITCH', 'on'); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('AdminApp: real switch facts passed to the AI version switch', () => {
  it('facts with rev 4, prices and hasPrevious true: boxes start with those prices, Go back shows, switch sends rev 4', async () => {
    const user = userEvent.setup();
    const switchTo = vi.fn<SwitchFn>(() => ok<ModelSwitchActAnswer>({ applied: true, rev: 5 }));
    const models = vi.fn(() => ok(answer([rowOfFn('extract', 'model-sonnet-v1')],
      switchingOf({ facts: fact({ hasPrevious: true }) }))));
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([offered('sonnet', 'model-sonnet-v2')]))),
      modelsTest: vi.fn(() => ok({ passed: true, reason: null, costUsd: 0.04, testedAtMs: NOW })),
      modelsSwitch: switchTo,
      modelsBack: vi.fn(() => ok<ModelSwitchActAnswer>({ applied: true, rev: 5 })),
    });
    await screen.findByRole('region', { name: 'AI models' });
    const row = await waitFor(() => rowOf('Find facts in papers'));
    await within(row).findByRole('button', { name: 'Try it' });
    expect(within(row).getByRole('button', { name: 'Go back' })).toBeTruthy();
    await user.click(within(row).getByRole('button', { name: 'Try it' }));
    expect((within(row).getByLabelText('Input price per million tokens (USD)') as HTMLInputElement).value).toBe('3');
    expect((within(row).getByLabelText('Output price per million tokens (USD)') as HTMLInputElement).value).toBe('15');
    expect((within(row).getByLabelText('Cache read price per million tokens (USD)') as HTMLInputElement).value).toBe('0.3');
    expect((within(row).getByLabelText('Cache write price per million tokens (USD)') as HTMLInputElement).value).toBe('3.75');
    await runTest(user, row);
    await switchNow(user, row);
    await waitFor(() => expect(switchTo).toHaveBeenCalledTimes(1));
    expect(switchTo.mock.calls[0]![0]).toMatchObject({ group: 'facts', model: 'model-sonnet-v2', rev: 4 });
  });

  it('switching absent (an older relay): no switch part at all on any row', async () => {
    const models = vi.fn(() => ok(answer([rowOfFn('extract', 'model-sonnet-v1'), rowOfFn('reading.summary', 'model-opus-v1')])));
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([offered('sonnet', 'model-sonnet-v2'), offered('opus', 'model-opus-v2')]))),
      modelsTest: vi.fn(),
      modelsSwitch: vi.fn(),
      modelsBack: vi.fn(),
    });
    await screen.findByRole('region', { name: 'AI models' });
    await waitFor(() => { expect(rowOf('Find facts in papers')).toBeTruthy(); });
    await waitFor(() => expect(screen.getByText(/New version available: Newer sonnet/)).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Try it' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Go back' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Upgrade to|Back to/ })).toBeNull();
  });

  it('switching.<group>.prices null: the boxes start empty', async () => {
    const user = userEvent.setup();
    const models = vi.fn(() => ok(answer([rowOfFn('extract', 'model-sonnet-v1')],
      switchingOf({ facts: fact({ prices: null }) }))));
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([offered('sonnet', 'model-sonnet-v2')]))),
      modelsTest: vi.fn(), modelsSwitch: vi.fn(), modelsBack: vi.fn(),
    });
    await screen.findByRole('region', { name: 'AI models' });
    const row = rowOf('Find facts in papers');
    await within(row).findByRole('button', { name: 'Try it' });
    await user.click(within(row).getByRole('button', { name: 'Try it' }));
    expect((within(row).getByLabelText('Input price per million tokens (USD)') as HTMLInputElement).value).toBe('');
    expect((within(row).getByLabelText('Output price per million tokens (USD)') as HTMLInputElement).value).toBe('');
    expect((within(row).getByLabelText('Cache read price per million tokens (USD)') as HTMLInputElement).value).toBe('');
    expect((within(row).getByLabelText('Cache write price per million tokens (USD)') as HTMLInputElement).value).toBe('');
  });

  it('hasPrevious false: no "Go back"', async () => {
    const models = vi.fn(() => ok(answer([rowOfFn('extract', 'model-sonnet-v1')],
      switchingOf({ facts: fact({ hasPrevious: false }) }))));
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([offered('sonnet', 'model-sonnet-v2')]))),
      modelsTest: vi.fn(), modelsSwitch: vi.fn(), modelsBack: vi.fn(),
    });
    await screen.findByRole('region', { name: 'AI models' });
    const row = rowOf('Find facts in papers');
    await within(row).findByRole('button', { name: 'Try it' });
    expect(within(row).queryByRole('button', { name: 'Go back' })).toBeNull();
  });

  it('after an applied switch the answer is read again; the row shows the new version and rev and Go back; a second switch sends the NEW rev', async () => {
    const user = userEvent.setup();
    const switchTo = vi.fn<SwitchFn>(() => ok<ModelSwitchActAnswer>({ applied: true, rev: 2 }));
    const models = vi.fn<() => Promise<AdminCall<AdminModelsResponse>>>()
      .mockResolvedValueOnce({ ok: true as const, value: answer([rowOfFn('extract', 'model-sonnet-v1')],
        switchingOf({ facts: fact({ rev: 1, hasPrevious: false }) })) })
      .mockResolvedValueOnce({ ok: true as const, value: answer([rowOfFn('extract', 'model-sonnet-v2')],
        switchingOf({ facts: fact({ rev: 2, hasPrevious: true }) })) })
      .mockResolvedValue({ ok: true as const, value: answer([rowOfFn('extract', 'model-sonnet-v2')],
        switchingOf({ facts: fact({ rev: 3, hasPrevious: true }) })) });
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([offered('sonnet', 'model-sonnet-v2')]))),
      modelsTest: vi.fn(() => ok({ passed: true, reason: null, costUsd: 0.04, testedAtMs: NOW })),
      modelsSwitch: switchTo,
      modelsBack: vi.fn(() => ok<ModelSwitchActAnswer>({ applied: true, rev: 3 })),
    });
    await screen.findByRole('region', { name: 'AI models' });
    let row = rowOf('Find facts in papers');
    await within(row).findByRole('button', { name: 'Try it' });
    await user.click(within(row).getByRole('button', { name: 'Try it' }));
    await runTest(user, row);
    await switchNow(user, row);
    await waitFor(() => expect(models).toHaveBeenCalledTimes(2));
    await waitFor(() => { expect(within(rowOf('Find facts in papers')).getByText('model-sonnet-v2')).toBeTruthy(); });
    row = rowOf('Find facts in papers');
    expect(within(row).getByRole('button', { name: 'Go back' })).toBeTruthy();
    await within(row).findByRole('button', { name: 'Try it' });
    await user.click(within(row).getByRole('button', { name: 'Try it' }));
    await runTest(user, row);
    await switchNow(user, row);
    await waitFor(() => expect(switchTo).toHaveBeenCalledTimes(2));
    expect(switchTo.mock.calls[0]![0]).toMatchObject({ rev: 1 });
    expect(switchTo.mock.calls[1]![0]).toMatchObject({ rev: 2, group: 'facts' });
  });

  it('after an applied go back the answer is read again and the row shows the restored version', async () => {
    const user = userEvent.setup();
    const back = vi.fn<BackFn>(() => ok<ModelSwitchActAnswer>({ applied: true, rev: 8 }));
    const models = vi.fn<() => Promise<AdminCall<AdminModelsResponse>>>()
      .mockResolvedValueOnce({ ok: true as const, value: answer([rowOfFn('extract', 'model-sonnet-v2')],
        switchingOf({ facts: fact({ rev: 7, hasPrevious: true }) })) })
      .mockResolvedValue({ ok: true as const, value: answer([rowOfFn('extract', 'model-sonnet-v1')],
        switchingOf({ facts: fact({ rev: 8, hasPrevious: false }) })) });
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([]))),
      modelsTest: vi.fn(), modelsSwitch: vi.fn(), modelsBack: back,
    });
    await screen.findByRole('region', { name: 'AI models' });
    const row = rowOf('Find facts in papers');
    await within(row).findByRole('button', { name: 'Go back' });
    await user.click(within(row).getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
    expect(back.mock.calls[0]![0]).toEqual({ group: 'facts', rev: 7 });
    await waitFor(() => expect(models).toHaveBeenCalledTimes(2));
    await waitFor(() => { expect(within(rowOf('Find facts in papers')).getByText('model-sonnet-v1')).toBeTruthy(); });
    expect(within(rowOf('Find facts in papers')).queryByRole('button', { name: 'Go back' })).toBeNull();
  });

  it('refused "changed": the answer is read again and the plain sentence shows', async () => {
    const user = userEvent.setup();
    const switchTo = vi.fn<SwitchFn>(() => ok<ModelSwitchActAnswer>({ refused: 'changed' }));
    const models = vi.fn(() => ok(answer([rowOfFn('extract', 'model-sonnet-v1')], switchingOf())));
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([offered('sonnet', 'model-sonnet-v2')]))),
      modelsTest: vi.fn(() => ok({ passed: true, reason: null, costUsd: 0.04, testedAtMs: NOW })),
      modelsSwitch: switchTo,
      modelsBack: vi.fn(() => ok<ModelSwitchActAnswer>({ applied: true, rev: 5 })),
    });
    await screen.findByRole('region', { name: 'AI models' });
    const row = rowOf('Find facts in papers');
    await within(row).findByRole('button', { name: 'Try it' });
    await user.click(within(row).getByRole('button', { name: 'Try it' }));
    await runTest(user, row);
    await switchNow(user, row);
    await waitFor(() => expect(models).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Somebody changed these settings meanwhile. Reload and try again.')).toBeTruthy();
  });

  it('row 4: a lost answer on switch shows the may-have-been-made sentence and reads the models card again once', async () => {
    const user = userEvent.setup();
    const switchTo = vi.fn<SwitchFn>(() => Promise.resolve({ ok: false as const, kind: 'network' as const }));
    const models = vi.fn(() => ok(answer([rowOfFn('extract', 'model-sonnet-v1')], switchingOf())));
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([offered('sonnet', 'model-sonnet-v2')]))),
      modelsTest: vi.fn(() => ok({ passed: true, reason: null, costUsd: 0.04, testedAtMs: NOW })),
      modelsSwitch: switchTo,
      modelsBack: vi.fn(() => ok<ModelSwitchActAnswer>({ applied: true, rev: 5 })),
    });
    await screen.findByRole('region', { name: 'AI models' });
    const row = rowOf('Find facts in papers');
    await within(row).findByRole('button', { name: 'Try it' });
    await user.click(within(row).getByRole('button', { name: 'Try it' }));
    await runTest(user, row);
    await switchNow(user, row);
    await waitFor(() => expect(models).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('No answer came back, so the change may have been made. The list below is read again.')).toBeTruthy();
    expect(screen.queryByText('Nothing was changed.')).toBeNull();
    expect(screen.queryByText(/Now in use/)).toBeNull();
    expect(models).toHaveBeenCalledTimes(2);
  });

  it('row 6: after Go back succeeds, Go back stays disabled until the card is read again; a second click sends nothing', async () => {
    const user = userEvent.setup();
    const back = vi.fn<BackFn>(() => ok<ModelSwitchActAnswer>({ applied: true, rev: 8 }));
    let resolveModels: (v: AdminCall<AdminModelsResponse>) => void = () => undefined;
    const models = vi.fn<() => Promise<AdminCall<AdminModelsResponse>>>()
      .mockResolvedValueOnce({ ok: true as const, value: answer([rowOfFn('extract', 'model-sonnet-v2')],
        switchingOf({ facts: fact({ rev: 7, hasPrevious: true }) })) })
      .mockImplementationOnce(() => new Promise((r) => { resolveModels = r; }));
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([]))),
      modelsTest: vi.fn(), modelsSwitch: vi.fn(), modelsBack: back,
    });
    await screen.findByRole('region', { name: 'AI models' });
    await within(rowOf('Find facts in papers')).findByRole('button', { name: 'Go back' });
    await user.click(within(rowOf('Find facts in papers')).getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(models).toHaveBeenCalledTimes(2));
    const btn = within(rowOf('Find facts in papers')).getByRole('button', { name: 'Go back' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    await user.click(btn);
    expect(back).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveModels({ ok: true as const, value: answer([rowOfFn('extract', 'model-sonnet-v1')],
        switchingOf({ facts: fact({ rev: 8, hasPrevious: false }) })) });
    });
    await waitFor(() => { expect(within(rowOf('Find facts in papers')).getByText('model-sonnet-v1')).toBeTruthy(); });
    expect(within(rowOf('Find facts in papers')).queryByRole('button', { name: 'Go back' })).toBeNull();
    expect(screen.queryByText('Reload the page to see what is in use.')).toBeNull();
  });

  it('row 6: if the models card cannot be read again, Go back stays disabled and the message says reload the page', async () => {
    const user = userEvent.setup();
    const back = vi.fn<BackFn>(() => ok<ModelSwitchActAnswer>({ applied: true, rev: 8 }));
    const models = vi.fn<() => Promise<AdminCall<AdminModelsResponse>>>()
      .mockResolvedValueOnce({ ok: true as const, value: answer([rowOfFn('extract', 'model-sonnet-v2')],
        switchingOf({ facts: fact({ rev: 7, hasPrevious: true }) })) })
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const });
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([]))),
      modelsTest: vi.fn(), modelsSwitch: vi.fn(), modelsBack: back,
    });
    await screen.findByRole('region', { name: 'AI models' });
    await within(rowOf('Find facts in papers')).findByRole('button', { name: 'Go back' });
    await user.click(within(rowOf('Find facts in papers')).getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(models).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Reload the page to see what is in use.')).toBeTruthy();
    const btn = within(rowOf('Find facts in papers')).getByRole('button', { name: 'Go back' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    await user.click(btn);
    expect(back).toHaveBeenCalledTimes(1);
  });
});

describe('AdminApp: the other family beside the row', () => {
  it('a sonnet row with an offered opus version shows Upgrade to Opus and switches to that id', async () => {
    const user = userEvent.setup();
    const switchTo = vi.fn<SwitchFn>(() => ok<ModelSwitchActAnswer>({ applied: true, rev: 5 }));
    const models = vi.fn(() => ok(answer([rowOfFn('extract', 'model-sonnet-v1')],
      switchingOf({ facts: fact({ hasPrevious: true }) }))));
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([offered('opus', 'model-opus-v9')]))),
      modelsTest: vi.fn(() => ok({ passed: true, reason: null, costUsd: 0.04, testedAtMs: NOW })),
      modelsSwitch: switchTo,
      modelsBack: vi.fn(() => ok<ModelSwitchActAnswer>({ applied: true, rev: 5 })),
    });
    await screen.findByRole('region', { name: 'AI models' });
    const row = rowOf('Find facts in papers');
    await user.click(await within(row).findByRole('button', { name: 'Upgrade to Opus' }));
    expect(within(row).queryByRole('button', { name: /Back to/ })).toBeNull();
    await runTest(user, row);
    await switchNow(user, row);
    await waitFor(() => expect(switchTo).toHaveBeenCalledTimes(1));
    expect(switchTo.mock.calls[0]![0]).toMatchObject({ group: 'facts', model: 'model-opus-v9' });
  });

  it('a sonnet row with an offered haiku version shows Back to Haiku, raised false, and switches to that id', async () => {
    const user = userEvent.setup();
    const switchTo = vi.fn<SwitchFn>(() => ok<ModelSwitchActAnswer>({ applied: true, rev: 5 }));
    const models = vi.fn(() => ok(answer([rowOfFn('reading.summary', 'model-sonnet-v1')],
      switchingOf({ facts: fact({ hasPrevious: true }) }))));
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([offered('haiku', 'model-haiku-v9')]))),
      modelsTest: vi.fn(() => ok({ passed: true, reason: null, costUsd: 0.04, testedAtMs: NOW })),
      modelsSwitch: switchTo,
      modelsBack: vi.fn(() => ok<ModelSwitchActAnswer>({ applied: true, rev: 5 })),
    });
    await screen.findByRole('region', { name: 'AI models' });
    const row = rowOf('Read a document');
    await user.click(await within(row).findByRole('button', { name: 'Back to Haiku' }));
    await runTest(user, row);
    await switchNow(user, row);
    await waitFor(() => expect(switchTo).toHaveBeenCalledTimes(1));
    expect(switchTo.mock.calls[0]![0]).toMatchObject({ group: 'read', model: 'model-haiku-v9' });
  });

  it('an opus row is never offered fable (fable is never offered here)', async () => {
    const models = vi.fn(() => ok(answer([rowOfFn('revise', 'model-opus-v1')],
      switchingOf({ change: fact({ hasPrevious: true }) }))));
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([offered('fable', 'model-fable-v9')]))),
      modelsTest: vi.fn(), modelsSwitch: vi.fn(), modelsBack: vi.fn(),
    });
    await screen.findByRole('region', { name: 'AI models' });
    const row = rowOf('Change a section');
    await waitFor(() => { expect(row).toBeTruthy(); });
    expect(within(row).queryByRole('button', { name: /Upgrade to Fable|Back to Fable/ })).toBeNull();
    expect(within(row).queryByRole('button', { name: /Upgrade to|Back to/ })).toBeNull();
  });

  it('a row whose family is an end family (haiku) gets no other family', async () => {
    const models = vi.fn(() => ok(answer([rowOfFn('support_check', 'model-haiku-v1')],
      switchingOf({ support: fact({ hasPrevious: true }) }))));
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([offered('sonnet', 'model-sonnet-v9')]))),
      modelsTest: vi.fn(), modelsSwitch: vi.fn(), modelsBack: vi.fn(),
    });
    await screen.findByRole('region', { name: 'AI models' });
    await waitFor(() => { expect(rowOf('Check a judgment supports the point')).toBeTruthy(); });
    expect(screen.queryByRole('button', { name: /Upgrade to|Back to/ })).toBeNull();
  });
});

describe('AdminApp: the drafting row and one switch part per group', () => {
  it('draft: other is null, the offered newer version shows the comparison sentence and there is no Switch button', async () => {
    const user = userEvent.setup();
    const models = vi.fn(() => ok(answer([rowOfFn('section.grounds', 'model-opus-v1')],
      switchingOf({ draft: fact({ rev: 2, hasPrevious: true }) }))));
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([offered('opus', 'model-opus-v2', 'Newer Draft'), offered('sonnet', 'model-sonnet-v2')]))),
      modelsTest: vi.fn(() => ok({ passed: true, reason: null, costUsd: 0.04, testedAtMs: NOW })),
      modelsSwitch: vi.fn(), modelsBack: vi.fn(),
    });
    await screen.findByRole('region', { name: 'AI models' });
    const row = rowOf('Draft sections and other papers');
    await within(row).findByRole('button', { name: 'Try it' });
    expect(within(row).getByText('Drafted sections stay on Opus. A change needs a comparison first.')).toBeTruthy();
    expect(within(row).queryByRole('button', { name: /Upgrade to|Back to/ })).toBeNull();
    await user.click(within(row).getByRole('button', { name: 'Try it' }));
    await runTest(user, row);
    expect(within(row).queryByRole('button', { name: 'Switch' })).toBeNull();
    expect(within(row).getByText('Drafted sections stay on Opus. A change needs a comparison first.')).toBeTruthy();
  });

  it('the read group with four functions shows one switch part and names the four functions that change together', async () => {
    const models = vi.fn(() => ok(answer([
      rowOfFn('reading.summary', 'model-opus-v1'), rowOfFn('reading.review', 'model-opus-v1'),
      rowOfFn('reading.followup', 'model-opus-v1'), rowOfFn('reading.join', 'model-opus-v1'),
    ], switchingOf())));
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([offered('opus', 'model-opus-v2')]))),
      modelsTest: vi.fn(), modelsSwitch: vi.fn(), modelsBack: vi.fn(),
    });
    await screen.findByRole('region', { name: 'AI models' });
    const row = rowOf('Read a document');
    await within(row).findByText('These 4 functions change together: reading.summary, reading.review, reading.followup, reading.join.');
    expect(within(row).getAllByRole('button', { name: 'Try it' })).toHaveLength(1);
  });

  it('several rows of one group: the switch part shows once, on the first row of the group', async () => {
    const models = vi.fn(() => ok(answer([
      rowOfFn('reading.summary', 'model-opus-v1', 'high'),
      rowOfFn('reading.review', 'model-opus-v1', 'low'),
    ], switchingOf())));
    renderAdmin(models, {
      modelsList: vi.fn(() => ok(news([offered('opus', 'model-opus-v2')]))),
      modelsTest: vi.fn(), modelsSwitch: vi.fn(), modelsBack: vi.fn(),
    });
    await screen.findByRole('region', { name: 'AI models' });
    const region = await screen.findByRole('region', { name: 'AI models' });
    await within(region).findByText(/These 2 functions change together: reading.summary, reading.review\./);
    const readRows = within(region).getAllByRole('row').filter((r) => (r.textContent ?? '').includes('Read a document'));
    expect(readRows.length).toBe(2);
    expect(within(readRows[0] as HTMLElement).getByRole('button', { name: 'Try it' })).toBeTruthy();
    expect(within(readRows[1] as HTMLElement).queryByRole('button', { name: 'Try it' })).toBeNull();
    expect(within(region).getAllByRole('button', { name: 'Try it' })).toHaveLength(1);
  });
});
