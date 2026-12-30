// Returning to a draft keeps the Brief step and scroll place saved on this device: it is taken up only while the
// Brief panel is shown, another stage's scroll does not overwrite it, an offset beyond the page falls back, and a
// pending scroll save is not lost when the draft closes.
import { useState } from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntryStep, StepStatus } from '../../app/stages';
import { ENTRY_STEPS } from '../../app/stages';
import { EntrySteps, type EntryStepPane } from './EntrySteps';

const done: StepStatus = { kind: 'done' };
const STEPS: readonly EntryStepPane[] = ENTRY_STEPS.map((entry) => ({
  id: entry.id,
  content: <input aria-label={`Note for ${entry.id}`} />,
  status: done,
}));

function Harness({ initial = 'overview' }: { initial?: EntryStep }) {
  const [step, setStep] = useState<EntryStep>(initial);
  return <EntrySteps steps={STEPS} step={step} onStep={setStep} wide onFinish={vi.fn()} finishLabel="Next: Draft" />;
}

const pane = (id: EntryStep): HTMLElement => document.getElementById(`step-${id}`)!;

let scrollTo: ReturnType<typeof vi.spyOn>;
let scrolledInto: HTMLElement[];

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '#/draft/d1/draft');
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: ((query: string) => ({
      matches: true, media: query, onchange: null,
      addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia,
  });
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  scrolledInto = [];
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: function (this: HTMLElement) { scrolledInto.push(this); },
  });
  Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });
  Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 0 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 768 });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const settle = async (ms: number): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
};

describe('the Brief place when the Brief panel is hidden', () => {
  it('does not take up or record the Brief place while hidden, and takes it up when Brief comes to the front', async () => {
    localStorage.setItem('arzi.place.d1', JSON.stringify({ step: 'facts', scrollY: 640, scrollTarget: 'step-facts' }));
    const tree = (hidden: boolean) => (
      <div hidden={hidden}><Harness /></div>
    );
    const view = render(tree(true));
    await settle(150);
    // The Brief step is not changed and nothing is scrolled while the panel is hidden.
    expect(pane('overview')).not.toHaveAttribute('hidden');
    expect(pane('facts')).toHaveAttribute('hidden');
    expect(scrollTo).not.toHaveBeenCalled();
    // A scroll on the Draft stage does not overwrite the stored Brief place.
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 900 });
    act(() => { fireEvent.scroll(window); });
    await settle(150);
    expect(JSON.parse(localStorage.getItem('arzi.place.d1') ?? '{}').scrollY).toBe(640);
    // When the Brief panel comes to the front the stored place is taken up.
    view.rerender(tree(false));
    await waitFor(() => expect(pane('facts')).not.toHaveAttribute('hidden'));
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 640));
  });
});

describe('the Brief place kept while scrolling and closing', () => {
  it('saves a scroll offset still waiting on its timer when the draft closes', async () => {
    localStorage.setItem('arzi.place.d1', JSON.stringify({ step: 'overview' }));
    const view = render(<Harness />);
    await settle(50);
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 500 });
    act(() => { fireEvent.scroll(window); });
    view.unmount();
    expect(JSON.parse(localStorage.getItem('arzi.place.d1') ?? '{}').scrollY).toBe(500);
  });
});

describe('the Brief place beyond the page height', () => {
  it('falls back to the stored scroll target when the stored offset is beyond the page', async () => {
    localStorage.setItem('arzi.place.d1', JSON.stringify({ step: 'overview', scrollY: 1000000000, scrollTarget: 'step-overview' }));
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2000 });
    render(<Harness />);
    await waitFor(() => expect(scrolledInto.map((el) => el.id)).toContain('step-overview'));
    expect(scrollTo).not.toHaveBeenCalledWith(0, 1000000000);
  });

  it('clamps an offset beyond the page when no target is stored', async () => {
    localStorage.setItem('arzi.place.d1', JSON.stringify({ step: 'overview', scrollY: 1000000000 }));
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2000 });
    render(<Harness />);
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 1232));
  });
});
