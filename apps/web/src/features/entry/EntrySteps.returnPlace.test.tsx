// Return visit: on a reopened draft EntrySteps starts on the step last used on this device, read with the draft in
// the useState initialiser before the first paint. Nothing scrolls, nothing is focused, no timer moves the step
// later. A missing, unknown or broken stored value shows the step exactly as today.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { EntryStep, StepStatus } from '../../app/stages';
import { ENTRY_STEPS } from '../../app/stages';
import { renderHindi } from '../../i18n/testing';
import { EntrySteps } from './EntrySteps';
import type { EntryStepPane } from './EntrySteps';

const statusOf = (id: EntryStep): StepStatus =>
  id === 'overview' ? { kind: 'done' } : { kind: 'not_started' };

const STEPS: readonly EntryStepPane[] = ENTRY_STEPS.map((entry) => ({
  id: entry.id,
  content: <input aria-label={`Note for ${entry.id}`} />,
  status: statusOf(entry.id),
}));

function Harness({ wide, initial = 'overview', onStep }: {
  wide: boolean;
  initial?: EntryStep;
  onStep?: (next: EntryStep) => void;
}) {
  const [step, setStep] = useState<EntryStep>(initial);
  return <EntrySteps steps={STEPS} step={step} wide={wide}
    onStep={(next) => { onStep?.(next); setStep(next); }} />;
}

const pane = (id: EntryStep): HTMLElement => {
  const element = document.getElementById(`step-${id}`);
  if (element === null) throw new Error(`pane ${id} not found`);
  return element;
};

let scrollIntoView: ReturnType<typeof vi.fn>;
let scrollTo: ReturnType<typeof vi.fn>;
const originalScrollTo = window.scrollTo;

const PHONE_QUERY = '(max-width: 639.98px)';
const phoneMedia = ((query: string): MediaQueryList => ({
  matches: query === PHONE_QUERY, media: query, onchange: null,
  addListener: () => undefined, removeListener: () => undefined,
  addEventListener: () => undefined, removeEventListener: () => undefined,
  dispatchEvent: () => false,
}) as unknown as MediaQueryList) as typeof window.matchMedia;

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/#/draft/draft-one/brief');
  scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView as unknown as Element['scrollIntoView'];
  scrollTo = vi.fn();
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: phoneMedia });
});

afterEach(() => {
  vi.useRealTimers();
  window.scrollTo = originalScrollTo;
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

const KEY = 'arzi.place.draft-one';

describe('a draft reopened on this device', () => {
  it('shows the stored step at the first render, with no scroll and no focus', () => {
    window.localStorage.setItem(KEY, 'facts');
    render(<Harness wide />);
    expect(pane('facts')).toBeVisible();
    expect(pane('overview')).not.toBeVisible();
    expect(within(screen.getByRole('navigation')).getByRole('button',
      { name: new RegExp(translate('en', 'polish_entry.step.facts')) })).toHaveAttribute('aria-current', 'step');
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(document.body);
  });

  it('shows the stored step on a 390 px phone fold too, without scrolling', () => {
    window.localStorage.setItem(KEY, 'diary');
    render(<Harness wide={false} />);
    expect(pane('diary')).toBeVisible();
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(document.body);
  });

  it('shows the stored step in Hindi', () => {
    window.localStorage.setItem(KEY, 'facts');
    renderHindi(<Harness wide />);
    const heading = document.getElementById('step-facts-heading');
    expect(heading?.textContent).toContain(translate('hi', 'polish_entry.step.facts'));
    expect(pane('facts')).toBeVisible();
    expect(within(screen.getByRole('navigation')).getByRole('button',
      { name: new RegExp(translate('hi', 'polish_entry.step.facts')) })).toHaveAttribute('aria-current', 'step');
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(document.body);
  });

  it('shows today\'s step when the stored value is missing, unknown or broken', () => {
    for (const bad of [null, 'constructor', '{', '{"step":"facts"}', '', 'Facts']) {
      window.localStorage.clear();
      if (bad !== null) window.localStorage.setItem(KEY, bad);
      const view = render(<Harness wide initial="order" />);
      expect(pane('order')).toBeVisible();
      expect(pane('facts')).not.toBeVisible();
      expect(scrollIntoView).not.toHaveBeenCalled();
      view.unmount();
    }
  });

  it('shows the stored step when the draft is opened again from a list, not the parent reset to Overview', () => {
    window.localStorage.setItem(KEY, 'facts');
    function ListReopenHarness() {
      const [step, setStep] = useState<EntryStep>('facts');
      const [openNonce, setOpenNonce] = useState(0);
      return (
        <>
          <button type="button" onClick={() => { setStep('overview'); setOpenNonce((n) => n + 1); }}>
            Open from list
          </button>
          <EntrySteps steps={STEPS} step={step} onStep={setStep} wide openNonce={openNonce} />
        </>
      );
    }
    render(<ListReopenHarness />);
    expect(pane('facts')).toBeVisible();
    // The Drafts view has the address while the draft is hidden behind it.
    window.history.replaceState(null, '', '/#/drafts');
    fireEvent.click(screen.getByRole('button', { name: 'Open from list' }));
    expect(pane('facts')).toBeVisible();
    expect(pane('overview')).not.toBeVisible();
    expect(window.localStorage.getItem(KEY)).toBe('facts');
  });

  it('writes the step when the advocate opens its fold on a phone', () => {
    render(<Harness wide={false} />);
    expect(window.localStorage.getItem(KEY)).toBeNull();
    fireEvent.click(document.getElementById('step-facts-fold-button')!);
    expect(document.getElementById('step-facts-fold-button')).toHaveAttribute('aria-expanded', 'true');
    expect(window.localStorage.getItem(KEY)).toBe('facts');
  });

  it('does not write the stored place when the parent moves the step', () => {
    function ParentMoveHarness() {
      const [step, setStep] = useState<EntryStep>('overview');
      return (
        <>
          <button type="button" onClick={() => setStep('parties')}>Move from parent</button>
          <EntrySteps steps={STEPS} step={step} onStep={setStep} wide />
        </>
      );
    }
    render(<ParentMoveHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Move from parent' }));
    expect(pane('parties')).toBeVisible();
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it('keeps the step unchanged after one second with fake timers', () => {
    vi.useFakeTimers();
    window.localStorage.setItem(KEY, 'facts');
    render(<Harness wide />);
    expect(pane('facts')).toBeVisible();
    act(() => { vi.advanceTimersByTime(1000); });
    expect(pane('facts')).toBeVisible();
    expect(pane('overview')).not.toBeVisible();
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(document.body);
  });

  it('writes the step id when the advocate changes step, and the same choice twice is one value', () => {
    window.localStorage.setItem(KEY, 'facts');
    const onStep = vi.fn();
    render(<Harness wide onStep={onStep} />);
    const rail = within(screen.getByRole('navigation'));
    const parties = rail.getByRole('button', { name: new RegExp(translate('en', 'stagesix_brief.step.parties')) });
    fireEvent.click(parties);
    expect(window.localStorage.getItem(KEY)).toBe('parties');
    expect(window.localStorage.length).toBe(1);
    fireEvent.click(parties);
    expect(window.localStorage.getItem(KEY)).toBe('parties');
    expect(window.localStorage.length).toBe(1);
    expect(onStep).toHaveBeenLastCalledWith('parties');
  });

  it('shows the stored step\'s fold on a phone at first paint and shows a step the parent moves to without writing it', () => {
    window.localStorage.setItem(KEY, 'facts');
    function PhoneHarness() {
      const [step, setStep] = useState<EntryStep>('overview');
      return (
        <>
          <button type="button" onClick={() => setStep('diary')}>Move on</button>
          <EntrySteps steps={STEPS} step={step} onStep={setStep} wide={false} />
        </>
      );
    }
    render(<PhoneHarness />);
    expect(document.getElementById('step-facts-fold-button')).toHaveAttribute('aria-expanded', 'true');
    expect(pane('facts')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Move on' }));
    expect(window.localStorage.getItem(KEY)).toBe('facts');
    expect(within(pane('diary')).getByLabelText('Note for diary')).toBeVisible();
  });

  it('keeps nothing and shows today\'s step when no draft is in the address', () => {
    window.history.replaceState(null, '', '/');
    window.localStorage.setItem(KEY, 'facts');
    render(<Harness wide initial="order" />);
    expect(pane('order')).toBeVisible();
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button',
      { name: new RegExp(translate('en', 'stagesix_brief.step.parties')) }));
    expect(window.localStorage.getItem(KEY)).toBe('facts');
    expect(window.localStorage.getItem('arzi.place.null')).toBeNull();
  });
});
