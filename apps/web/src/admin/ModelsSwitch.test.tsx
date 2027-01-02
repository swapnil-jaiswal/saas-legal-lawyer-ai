// M4c: the AI version switch part. One test for each row of the brief's table and each refusal of M4a, plus the
// double press, the network error, the pass taken away by a change and the card closed mid-request. All model
// names, ids and numbers are invented (model-a-1, model-b-2).
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AdminCall, AdminClientDeps } from '../contractAdmin';
import type {
  ModelSwitchActAnswer, ModelSwitchBackRequest, ModelSwitchRefusal, ModelSwitchSwitchRequest,
  ModelSwitchTestAnswer, ModelSwitchTestRequest,
} from '../contractAdminLater';
import { createAdminLaterClient } from './adminLaterClient';
import {
  ModelsSwitch, expectedTestCost, modelsSwitchOn, priceFarOff, refusalText, switchGroupOf, switchLevelOf,
  type ModelsSwitchProps,
} from './ModelsSwitch';

const PRICES = { inputPerMillionUsd: 3, outputPerMillionUsd: 15, cacheReadPerMillionUsd: 0.3, cacheWritePerMillionUsd: 3.75 };
const NOW = 1_800_000_000_000;

type TestFn = (req: ModelSwitchTestRequest) => Promise<AdminCall<ModelSwitchTestAnswer>>;
type SwitchFn = (req: ModelSwitchSwitchRequest) => Promise<AdminCall<ModelSwitchActAnswer>>;
type BackFn = (req: ModelSwitchBackRequest) => Promise<AdminCall<ModelSwitchActAnswer>>;

const passed = (costUsd = 0.04): Promise<AdminCall<ModelSwitchTestAnswer>> =>
  Promise.resolve({ ok: true, value: { passed: true, reason: null, costUsd, testedAtMs: NOW } });
const failed = (reason: 'format' | 'cut_off' | 'refused' | 'request' | 'no_answer'): Promise<AdminCall<ModelSwitchTestAnswer>> =>
  Promise.resolve({ ok: true, value: { passed: false, reason, costUsd: 0.02, testedAtMs: NOW } });
const refusedTest = (refused: ModelSwitchRefusal): Promise<AdminCall<ModelSwitchTestAnswer>> =>
  Promise.resolve({ ok: true, value: { refused } });
const applied = (rev = 7): Promise<AdminCall<ModelSwitchActAnswer>> =>
  Promise.resolve({ ok: true, value: { applied: true, rev } });

const baseProps = (over: Partial<ModelsSwitchProps> = {}): ModelsSwitchProps => ({
  group: 'facts',
  model: 'model-a-1',
  family: 'Alpha',
  level: 'high',
  rev: 5,
  offered: { model: 'model-b-2', name: 'Model B Two' },
  other: null,
  prices: PRICES,
  canGoBack: true,
  test: vi.fn<TestFn>(() => passed()),
  switchTo: vi.fn<SwitchFn>(() => applied()),
  back: vi.fn<BackFn>(() => applied(9)),
  ...over,
});

const renderSwitch = (over: Partial<ModelsSwitchProps> = {}) => {
  const props = baseProps(over);
  const view = render(<StrictMode><ModelsSwitch {...props} /></StrictMode>);
  return { props, ...view };
};

const openForm = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Try it' }));
};
const runTest = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Run the test' }));
  await act(async () => { await Promise.resolve(); });
};

describe('pure helpers', () => {
  it('reads the build setting and only "on" turns the part on', () => {
    expect(modelsSwitchOn({ VITE_MODELS_SWITCH: 'on' })).toBe(true);
    expect(modelsSwitchOn({ VITE_MODELS_SWITCH: 'off' })).toBe(false);
    expect(modelsSwitchOn({})).toBe(false);
  });

  it('maps a function name to its group and a level word to the wire level', () => {
    expect(switchGroupOf('extract')).toBe('facts');
    expect(switchGroupOf('section.grounds')).toBe('draft');
    expect(switchGroupOf('reading.summary')).toBe('read');
    expect(switchGroupOf('revise')).toBe('change');
    expect(switchGroupOf('support_check')).toBe('support');
    expect(switchLevelOf('medium')).toBe('medium');
    expect(switchLevelOf('x')).toBeNull();
  });

  it('works out the expected cost and asks about a far-off price', () => {
    expect(expectedTestCost(PRICES)).toBeCloseTo(0.0405, 6);
    expect(priceFarOff(PRICES, PRICES)).toBe(false);
    expect(priceFarOff({ ...PRICES, inputPerMillionUsd: 30 }, PRICES)).toBe(true);
    expect(priceFarOff({ ...PRICES, outputPerMillionUsd: 1 }, PRICES)).toBe(true);
    expect(priceFarOff(PRICES, null)).toBe(false);
  });
});

describe('the table rows', () => {
  it('offers a newer version with "Try it" and nothing is sent before a press', () => {
    renderSwitch();
    expect(screen.getByText('Newer version: Model B Two')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try it' })).toBeTruthy();
  });

  it('shows the family buttons: upgrade on the smaller family, back on the larger one', () => {
    renderSwitch({ offered: null, other: { family: 'Beta', model: 'model-b-2', raised: true } });
    expect(screen.getByRole('button', { name: 'Upgrade to Beta' })).toBeTruthy();
    renderSwitch({ offered: null, other: { family: 'Alpha', model: 'model-a-1', raised: false } });
    expect(screen.getByRole('button', { name: 'Back to Alpha' })).toBeTruthy();
  });

  it('says drafted sections stay on the family and needs a comparison', () => {
    renderSwitch({ group: 'draft' });
    openForm();
    expect(screen.getByText('Drafted sections stay on Alpha. A change needs a comparison first.')).toBeTruthy();
  });

  it('draft: the offered version shows the comparison sentence and there is no Switch button after a pass', async () => {
    renderSwitch({ group: 'draft' });
    expect(screen.getByText('Drafted sections stay on Alpha. A change needs a comparison first.')).toBeTruthy();
    openForm();
    await runTest();
    expect(screen.getByText('Passed. Cost: $0.04.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Switch' })).toBeNull();
  });

  it('shows the four level choices, the four price boxes filled from today and the price page link', () => {
    renderSwitch();
    openForm();
    const select = screen.getByLabelText('Thinking level') as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(['Standard', 'Low', 'Medium', 'High']);
    expect(select.value).toBe('high');
    expect((screen.getByLabelText('Input price per million tokens (USD)') as HTMLInputElement).value).toBe('3');
    expect((screen.getByLabelText('Output price per million tokens (USD)') as HTMLInputElement).value).toBe('15');
    expect((screen.getByLabelText('Cache read price per million tokens (USD)') as HTMLInputElement).value).toBe('0.3');
    expect((screen.getByLabelText('Cache write price per million tokens (USD)') as HTMLInputElement).value).toBe('3.75');
    const link = screen.getByRole('link', { name: "Check these on Anthropic's price page" });
    expect(link.getAttribute('href')).toContain('anthropic.com');
  });

  it('asks about a far-off price with one tick, and sends priceSeen only when ticked', async () => {
    const test = vi.fn<TestFn>(() => passed());
    renderSwitch({ test });
    openForm();
    const input = screen.getByLabelText('Input price per million tokens (USD)');
    fireEvent.change(input, { target: { value: '30' } });
    expect(screen.getByText("This price is very different from today's. Is it right?")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Run the test' }));
    expect(test).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox'));
    await runTest();
    await waitFor(() => expect(test).toHaveBeenCalledTimes(1));
    expect(test.mock.calls[0]![0].priceSeen).toBe(true);
  });

  it('step 2 states the number of calls and the expected cost with the most', () => {
    renderSwitch();
    openForm();
    expect(screen.getByText(/The test makes 3 small paid calls\. Expected cost: about \$0\.04, at most \$0\.50\./))
      .toBeTruthy();
    expect(screen.getByRole('button', { name: 'Run the test' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });

  it('a pass shows the cost, the reason box and Switch; Switch sends the typed reason and rev', async () => {
    const switchTo = vi.fn<SwitchFn>(() => applied());
    renderSwitch({ switchTo });
    openForm();
    await runTest();
    expect(screen.getByText('Passed. Cost: $0.04.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Why do you switch without a comparison?'), { target: { value: 'A newer version is cheaper and faster here.' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Switch' })); await Promise.resolve(); });
    await waitFor(() => expect(switchTo).toHaveBeenCalledTimes(1));
    const req = switchTo.mock.calls[0]![0];
    expect(req).toMatchObject({
      group: 'facts', model: 'model-b-2', level: 'high', prices: PRICES, rev: 5,
      reason: 'A newer version is cheaper and faster here.',
    });
    expect(screen.getByText('Now in use: Model B Two. Calls already running finish on the old version.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Go back' })).toBeTruthy();
  });

  it('a failed test says Failed: reason. Nothing was changed.', async () => {
    renderSwitch({ test: vi.fn<TestFn>(() => failed('cut_off')) });
    openForm();
    await runTest();
    expect(screen.getByText('Failed: the answer was cut off. Nothing was changed.')).toBeTruthy();
  });

  it('after the switch, Go back calls back with the group and the newest rev', async () => {
    const back = vi.fn<BackFn>(() => applied(10));
    renderSwitch({ back });
    openForm();
    await runTest();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Switch' })); await Promise.resolve(); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Go back' })).toBeTruthy());
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Go back' })); await Promise.resolve(); });
    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
    expect(back).toHaveBeenCalledWith({ group: 'facts', rev: 7 });
  });
});

describe('every refusal of M4a has its own sentence', () => {
  const expected: [ModelSwitchRefusal, string][] = [
    ['needs_test', 'Run the test first.'],
    ['needs_reason', 'Type a reason of at least 10 letters.'],
    ['needs_verdict', "Drafted sections can't be changed without a comparison."],
    ['drafting_locked', "Drafted sections can't be changed without a comparison."],
    ['bad_price', 'Type all prices as numbers above zero.'],
    ['check_price', "This price is very different from today's. Is it right?"],
    ['not_usable', 'These settings would stop drafting. Nothing was changed.'],
    ['nothing_before', 'There is nothing to go back to.'],
    ['stopped', 'That version has stopped. Nothing was changed.'],
    ['not_offered', "This version isn't offered. Press Check now."],
    ['changed', 'Somebody changed these settings meanwhile. Reload and try again.'],
    ['test_limit', 'The test limit for today is reached. Nothing was changed.'],
  ];

  it.each(expected)('refusal %s reads its sentence', (code, sentence) => {
    expect(refusalText(code)).toBe(sentence);
  });

  it.each(expected)('a test refusal %s shows its sentence', async (code, sentence) => {
    renderSwitch({ test: vi.fn<TestFn>(() => refusedTest(code)) });
    openForm();
    await runTest();
    expect(await screen.findByText(sentence)).toBeTruthy();
  });

  it.each(expected)('a switch refusal %s shows its sentence', async (code, sentence) => {
    const switchTo = vi.fn<SwitchFn>(() => Promise.resolve({ ok: true, value: { refused: code } }));
    renderSwitch({ switchTo });
    openForm();
    await runTest();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Switch' })); await Promise.resolve(); });
    expect(switchTo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toBe(sentence);
  });

  it('a back refusal shows its sentence', async () => {
    const back = vi.fn<BackFn>(() => Promise.resolve({ ok: true, value: { refused: 'nothing_before' } }));
    renderSwitch({ back });
    openForm();
    await runTest();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Switch' })); await Promise.resolve(); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Go back' })); await Promise.resolve(); });
    expect(await screen.findByText('There is nothing to go back to.')).toBeTruthy();
  });
});

describe('the extra behaviours', () => {
  it('"Run the test" pressed twice quickly sends one request', async () => {
    let resolve: (v: AdminCall<ModelSwitchTestAnswer>) => void = () => undefined;
    const test = vi.fn<TestFn>(() => new Promise((r) => { resolve = r; }));
    renderSwitch({ test });
    openForm();
    const btn = screen.getByRole('button', { name: 'Run the test' });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(test).toHaveBeenCalledTimes(1);
    await act(async () => { resolve({ ok: true, value: { passed: true, reason: null, costUsd: 0.04, testedAtMs: NOW } }); });
  });

  it('"Switch" pressed twice quickly sends one request', async () => {
    let resolve: (v: AdminCall<ModelSwitchActAnswer>) => void = () => undefined;
    const switchTo = vi.fn<SwitchFn>(() => new Promise((r) => { resolve = r; }));
    renderSwitch({ switchTo });
    openForm();
    await runTest();
    const btn = screen.getByRole('button', { name: 'Switch' });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(switchTo).toHaveBeenCalledTimes(1);
    await act(async () => { resolve({ ok: true, value: { applied: true, rev: 6 } }); });
  });

  it('a network error says the change may have been made and keeps the typed reason and prices', async () => {
    const switchTo = vi.fn<SwitchFn>(() => Promise.resolve({ ok: false, kind: 'network' }));
    renderSwitch({ switchTo });
    openForm();
    fireEvent.change(screen.getByLabelText('Input price per million tokens (USD)'), { target: { value: '4' } });
    await runTest();
    fireEvent.change(screen.getByLabelText('Why do you switch without a comparison?'), { target: { value: 'A reason long enough to pass.' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Switch' })); await Promise.resolve(); });
    expect(await screen.findByText('No answer came back, so the change may have been made. The list below is read again.')).toBeTruthy();
    expect(screen.queryByText('Nothing was changed.')).toBeNull();
    expect((screen.getByLabelText('Input price per million tokens (USD)') as HTMLInputElement).value).toBe('4');
    expect((screen.getByLabelText('Why do you switch without a comparison?') as HTMLTextAreaElement).value)
      .toBe('A reason long enough to pass.');
  });

  it('changing a price or the level after a pass takes the pass away', async () => {
    renderSwitch();
    openForm();
    await runTest();
    expect(screen.getByText('Passed. Cost: $0.04.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Output price per million tokens (USD)'), { target: { value: '16' } });
    expect(screen.queryByText('Passed. Cost: $0.04.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Run the test' })).toBeTruthy();
    await runTest();
    expect(screen.getByText('Passed. Cost: $0.04.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Thinking level'), { target: { value: 'low' } });
    expect(screen.queryByText('Passed. Cost: $0.04.')).toBeNull();
  });

  it('a bad price is refused on the screen with its sentence and nothing is sent', async () => {
    const test = vi.fn<TestFn>(() => passed());
    renderSwitch({ test });
    openForm();
    fireEvent.change(screen.getByLabelText('Output price per million tokens (USD)'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run the test' }));
    expect(screen.getByText('Type all prices as numbers above zero.')).toBeTruthy();
    expect(test).not.toHaveBeenCalled();
  });

  it('the card closed while a request runs shows no error', async () => {
    let resolve: (v: AdminCall<ModelSwitchTestAnswer>) => void = () => undefined;
    const test = vi.fn<TestFn>(() => new Promise((r) => { resolve = r; }));
    const { unmount } = renderSwitch({ test });
    openForm();
    fireEvent.click(screen.getByRole('button', { name: 'Run the test' }));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    unmount();
    await act(async () => { resolve({ ok: false, kind: 'network' }); });
    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });
});

describe('fx291: price confirm, lost answers and the read again', () => {
  const LOST = 'No answer came back, so the change may have been made. The list below is read again.';
  const UNKNOWN_PRICE = 'No earlier price is known for this version. Is this one right?';
  const FAR = "This price is very different from today's. Is it right?";
  const REASON = 'A newer version is cheaper and faster here.';
  const pressSwitch = async () => {
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Switch' })); await Promise.resolve(); });
  };
  const typeReason = () => {
    fireEvent.change(screen.getByLabelText('Why do you switch without a comparison?'), { target: { value: REASON } });
  };

  it('row 1: relay check_price while the screen saw no far-off price: message and tick box show; without the tick no second request; with it priceSeen true', async () => {
    const switchTo = vi.fn<SwitchFn>()
      .mockResolvedValueOnce({ ok: true, value: { refused: 'check_price' } })
      .mockResolvedValue({ ok: true, value: { applied: true, rev: 8 } });
    renderSwitch({ switchTo });
    openForm();
    fireEvent.change(screen.getByLabelText('Input price per million tokens (USD)'), { target: { value: '5' } });
    expect(screen.queryByRole('checkbox')).toBeNull();
    await runTest();
    typeReason();
    await pressSwitch();
    expect(switchTo).toHaveBeenCalledTimes(1);
    expect(switchTo.mock.calls[0]![0].priceSeen).toBeUndefined();
    expect(screen.getByRole('alert').textContent).toBe(FAR);
    expect(screen.getByRole('checkbox')).toBeTruthy();
    await pressSwitch();
    expect(switchTo).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('checkbox'));
    await pressSwitch();
    expect(switchTo).toHaveBeenCalledTimes(2);
    expect(switchTo.mock.calls[1]![0].priceSeen).toBe(true);
  });

  it('row 2: no known price (prices null) and relay check_price: says no earlier price is known, tick sends priceSeen', async () => {
    const switchTo = vi.fn<SwitchFn>()
      .mockResolvedValueOnce({ ok: true, value: { refused: 'check_price' } })
      .mockResolvedValue({ ok: true, value: { applied: true, rev: 8 } });
    renderSwitch({ switchTo, prices: null });
    openForm();
    fireEvent.change(screen.getByLabelText('Input price per million tokens (USD)'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Output price per million tokens (USD)'), { target: { value: '2.5' } });
    await runTest();
    typeReason();
    await pressSwitch();
    expect(screen.getByRole('alert').textContent).toBe(UNKNOWN_PRICE);
    expect(screen.getByRole('checkbox')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox'));
    await pressSwitch();
    expect(switchTo).toHaveBeenCalledTimes(2);
    expect(switchTo.mock.calls[1]![0].priceSeen).toBe(true);
  });

  it('row 2: with known prices the relay refusal keeps today\'s message', async () => {
    const switchTo = vi.fn<SwitchFn>(() => Promise.resolve({ ok: true, value: { refused: 'check_price' } }));
    renderSwitch({ switchTo });
    openForm();
    fireEvent.change(screen.getByLabelText('Input price per million tokens (USD)'), { target: { value: '5' } });
    await runTest();
    typeReason();
    await pressSwitch();
    expect(screen.getByRole('alert').textContent).toBe(FAR);
    expect(screen.queryByText(UNKNOWN_PRICE)).toBeNull();
  });

  it('row 3: the tick is cleared when a price changes and must be set again', async () => {
    const switchTo = vi.fn<SwitchFn>(() => Promise.resolve({ ok: true, value: { refused: 'check_price' } }));
    renderSwitch({ switchTo });
    openForm();
    await runTest();
    typeReason();
    await pressSwitch();
    fireEvent.click(screen.getByRole('checkbox'));
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(true);
    fireEvent.change(screen.getByLabelText('Input price per million tokens (USD)'), { target: { value: '4' } });
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
    await runTest();
    await pressSwitch();
    expect(switchTo).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('checkbox'));
    await pressSwitch();
    expect(switchTo).toHaveBeenCalledTimes(2);
    expect(switchTo.mock.calls[1]![0].priceSeen).toBe(true);
  });

  it('row 3: a far-off tick is cleared when a price changes', () => {
    renderSwitch();
    openForm();
    fireEvent.change(screen.getByLabelText('Input price per million tokens (USD)'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('checkbox'));
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(true);
    fireEvent.change(screen.getByLabelText('Input price per million tokens (USD)'), { target: { value: '31' } });
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
  });

  it('row 4: a network error, 500, 502 or 503 on Switch or Go back says the list is read again once and never Now in use', async () => {
    const switchFailures: AdminCall<ModelSwitchActAnswer>[] = [
      { ok: false, kind: 'network' },
      { ok: false, kind: 'refused', status: 500, code: 'internal' },
      { ok: false, kind: 'refused', status: 502, code: 'upstream_unavailable' },
      { ok: false, kind: 'refused', status: 503, code: 'upstream_error' },
    ];
    for (const failure of switchFailures) {
      const switchTo = vi.fn<SwitchFn>(() => Promise.resolve(failure));
      const onChanged = vi.fn();
      const view = renderSwitch({ switchTo, onChanged });
      openForm();
      await runTest();
      typeReason();
      await pressSwitch();
      expect(screen.getByRole('alert').textContent).toBe(LOST);
      expect(screen.queryByText('Nothing was changed.')).toBeNull();
      expect(screen.queryByText(/Now in use/)).toBeNull();
      expect(onChanged).toHaveBeenCalledTimes(1);
      view.unmount();
    }
    for (const failure of switchFailures) {
      const back = vi.fn<BackFn>(() => Promise.resolve(failure));
      const onChanged = vi.fn();
      const view = renderSwitch({ back, onChanged });
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Go back' })); await Promise.resolve(); });
      expect(screen.getByRole('alert').textContent).toBe(LOST);
      expect(screen.queryByText('Nothing was changed.')).toBeNull();
      expect(onChanged).toHaveBeenCalledTimes(1);
      view.unmount();
    }
  });

  it('row 5: a 4xx refusal on Switch or Go back is as today: Nothing was changed and no read again', async () => {
    const failure: AdminCall<ModelSwitchActAnswer> = { ok: false, kind: 'refused', status: 400, code: 'bad_request' };
    const switchTo = vi.fn<SwitchFn>(() => Promise.resolve(failure));
    const onChanged = vi.fn();
    const view = renderSwitch({ switchTo, onChanged });
    openForm();
    await runTest();
    typeReason();
    await pressSwitch();
    expect(screen.getByRole('alert').textContent).toBe('Nothing was changed.');
    expect(onChanged).not.toHaveBeenCalled();
    view.unmount();
    const back = vi.fn<BackFn>(() => Promise.resolve(failure));
    const onChangedBack = vi.fn();
    renderSwitch({ back, onChanged: onChangedBack });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Go back' })); await Promise.resolve(); });
    expect(screen.getByRole('alert').textContent).toBe('Nothing was changed.');
    expect(onChangedBack).not.toHaveBeenCalled();
  });

  it('row 6: after Go back succeeds, Go back stays disabled until the card is read again; a second click sends nothing', async () => {
    const back = vi.fn<BackFn>(() => applied(9));
    const onChanged = vi.fn();
    const { rerender, props } = renderSwitch({ back, onChanged });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Go back' })); await Promise.resolve(); });
    expect(back).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalledTimes(1);
    const btn = screen.getByRole('button', { name: 'Go back' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.click(btn);
    await act(async () => { await Promise.resolve(); });
    expect(back).toHaveBeenCalledTimes(1);
    rerender(<StrictMode><ModelsSwitch {...props} rev={9} canGoBack={false} /></StrictMode>);
    expect(screen.queryByText('Reload the page to see what is in use.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Go back' })).toBeNull();
  });

  it('row 6: if the card is not read again, Go back stays disabled and the message says reload the page', async () => {
    const back = vi.fn<BackFn>(() => applied(9));
    const onChanged = vi.fn();
    renderSwitch({ back, onChanged });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Go back' })); await Promise.resolve(); });
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Reload the page to see what is in use.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Go back' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    await act(async () => { await Promise.resolve(); });
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('row 7: 1e3, 0x10, 1,000, -1, 0 or empty is refused with today\'s message and nothing is sent', async () => {
    const bads = ['1e3', '0x10', '1,000', '-1', '0', ''];
    for (const bad of bads) {
      const test = vi.fn<TestFn>(() => passed());
      const view = renderSwitch({ test });
      openForm();
      fireEvent.change(screen.getByLabelText('Input price per million tokens (USD)'), { target: { value: bad } });
      fireEvent.click(screen.getByRole('button', { name: 'Run the test' }));
      expect(screen.getByRole('alert').textContent).toBe('Type all prices as numbers above zero.');
      expect(test).not.toHaveBeenCalled();
      view.unmount();
    }
    const testCache = vi.fn<TestFn>(() => passed());
    const viewCache = renderSwitch({ test: testCache });
    openForm();
    fireEvent.change(screen.getByLabelText('Cache read price per million tokens (USD)'), { target: { value: '0x10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run the test' }));
    expect(screen.getByRole('alert').textContent).toBe('Type all prices as numbers above zero.');
    expect(testCache).not.toHaveBeenCalled();
    viewCache.unmount();
  });

  it('row 7: 1, 2.5 and 0.1 are accepted', async () => {
    for (const [inText, outText, inNum, outNum] of [['1', '15', 1, 15], ['2.5', '15', 2.5, 15], ['3', '0.1', 3, 0.1]] as const) {
      const test = vi.fn<TestFn>(() => passed());
      const view = renderSwitch({ test, prices: null });
      openForm();
      fireEvent.change(screen.getByLabelText('Input price per million tokens (USD)'), { target: { value: inText } });
      fireEvent.change(screen.getByLabelText('Output price per million tokens (USD)'), { target: { value: outText } });
      await runTest();
      expect(test).toHaveBeenCalledTimes(1);
      expect(test.mock.calls[0]![0].prices.inputPerMillionUsd).toBe(inNum);
      expect(test.mock.calls[0]![0].prices.outputPerMillionUsd).toBe(outNum);
      view.unmount();
    }
  });

  it('row 8: a failed test with no answer still says Failed: no answer came back. Nothing was changed.', async () => {
    const test = vi.fn<TestFn>(() => failed('no_answer'));
    const onChanged = vi.fn();
    renderSwitch({ test, onChanged });
    openForm();
    await runTest();
    expect(screen.getByText('Failed: no answer came back. Nothing was changed.')).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe('adminLaterClient: the three switch calls with strict parsers', () => {
  const deps = (body: unknown, status = 200): AdminClientDeps => ({
    relayUrl: 'https://relay.example',
    getToken: () => 'token-1',
    fetchImpl: vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status }))),
    onGone: vi.fn(),
  });
  const req: ModelSwitchSwitchRequest = { group: 'draft', model: 'model-b-2', level: 'high', prices: PRICES, reason: 'A long enough reason.', rev: 5 };

  it('posts the switch body and reads an applied answer', async () => {
    const d = deps({ applied: true, rev: 6 });
    const client = createAdminLaterClient(d);
    expect(await client.modelsSwitch!(req)).toEqual({ ok: true, value: { applied: true, rev: 6 } });
    const call = (d.fetchImpl as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(call[0]).toBe('https://relay.example/v1/admin/models/switch');
    expect(JSON.parse(String(call[1].body))).toEqual(req);
  });

  it('reads a refusal, a failed test and a passed test; a damaged answer is 503 upstream_error', async () => {
    expect(await createAdminLaterClient(deps({ refused: 'changed' })).modelsBack!({ group: 'facts', rev: 1 }))
      .toEqual({ ok: true, value: { refused: 'changed' } });
    expect(await createAdminLaterClient(deps({ passed: false, reason: 'format', costUsd: 0.01, testedAtMs: NOW }))
      .modelsTest!(req)).toEqual({ ok: true, value: { passed: false, reason: 'format', costUsd: 0.01, testedAtMs: NOW } });
    const damaged = await createAdminLaterClient(deps({ applied: true })).modelsSwitch!(req);
    expect(damaged).toEqual({ ok: false, kind: 'refused', status: 503, code: 'upstream_error' });
    const badRefusal = await createAdminLaterClient(deps({ refused: 'other' })).modelsTest!(req);
    expect(badRefusal).toEqual({ ok: false, kind: 'refused', status: 503, code: 'upstream_error' });
    const badVerdict = await createAdminLaterClient(deps({ passed: true, reason: 'format', costUsd: 0.01, testedAtMs: NOW }))
      .modelsTest!(req);
    expect(badVerdict).toEqual({ ok: false, kind: 'refused', status: 503, code: 'upstream_error' });
  });

  it('a 404 is gone without calling onGone', async () => {
    const d = deps({}, 404);
    expect(await createAdminLaterClient(d).modelsBack!({ group: 'draft', rev: 1 })).toEqual({ ok: false, kind: 'gone' });
    expect(d.onGone).not.toHaveBeenCalled();
  });
});
