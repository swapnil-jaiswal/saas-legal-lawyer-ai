// The Brief stage as steps (decision 6.1): on a laptop a rail and one pane, every pane kept mounted so nothing typed
// is lost; on a phone every step is a fold, all open at first. The foot bar names the next step and the last step
// finishes. A change of step moves focus to the new heading.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EntryStep, StepStatus } from '../../app/stages';
import { ENTRY_STEPS } from '../../app/stages';
import { useWide } from '../../ui/useWide';
import { EntrySteps } from './EntrySteps';
import type { EntryStepPane } from './EntrySteps';

const statusOf = (id: EntryStep): StepStatus => {
  if (id === 'overview') return { kind: 'done' };
  if (id === 'facts') return { kind: 'attention', messageKey: 'stagesix_brief.status.facts_need_check' };
  if (id === 'order') return { kind: 'started' };
  return { kind: 'not_started' };
};

// Built once, outside any render: every pane holds an uncontrolled input of its own.
const STEPS: readonly EntryStepPane[] = ENTRY_STEPS.map((entry) => ({
  id: entry.id,
  content: <input aria-label={`Note for ${entry.id}`} />,
  status: statusOf(entry.id),
}));

function Harness({ wide, onFinish, initial = 'overview', steps = STEPS }: {
  wide: boolean;
  onFinish(): void;
  initial?: EntryStep;
  steps?: readonly EntryStepPane[];
}) {
  const [step, setStep] = useState<EntryStep>(initial);
  return <EntrySteps steps={steps} step={step} onStep={setStep} wide={wide} onFinish={onFinish} finishLabel="Next: Draft" />;
}

const pane = (id: EntryStep): HTMLElement => {
  const element = document.getElementById(`step-${id}`);
  if (element === null) throw new Error(`pane ${id} not found`);
  return element;
};

let scrollIntoView: ReturnType<typeof vi.fn>;

beforeEach(() => {
  scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView as unknown as Element['scrollIntoView'];
});

describe('EntrySteps on a wide screen', () => {
  it('shows one pane and keeps every other pane mounted but hidden', () => {
    render(<Harness wide onFinish={vi.fn()} />);
    for (const entry of ENTRY_STEPS) {
      const section = pane(entry.id);
      expect(section).toHaveClass('entry-steps__pane');
      expect(section).toHaveClass('form-pane');
      if (entry.id === 'overview') {
        expect(section).not.toHaveAttribute('hidden');
        expect(section).toBeVisible();
      } else {
        expect(section).toHaveAttribute('hidden');
        expect(section).not.toBeVisible();
      }
    }
    expect(screen.getByRole('heading', { level: 2, name: 'Overview' })).toBeInTheDocument();
  });

  it('keeps the value typed in a pane after switching away and back', async () => {
    const user = userEvent.setup();
    render(<Harness wide onFinish={vi.fn()} />);
    const rail = screen.getByRole('navigation', { name: 'Steps of the brief' });
    await user.click(within(rail).getByRole('button', { name: /The order and the facts/ }));
    expect(pane('order')).toBeVisible();
    await user.type(screen.getByLabelText('Note for order'), 'kept words');
    await user.click(within(rail).getByRole('button', { name: /Parties/ }));
    expect(pane('order')).toHaveAttribute('hidden');
    expect(pane('parties')).toBeVisible();
    await user.click(within(rail).getByRole('button', { name: /The order and the facts/ }));
    expect(screen.getByLabelText('Note for order')).toHaveValue('kept words');
  });

  it('marks the current rail row with aria-current=step, one row per step, and no numbers', async () => {
    const user = userEvent.setup();
    render(<Harness wide onFinish={vi.fn()} />);
    const rail = screen.getByRole('navigation', { name: 'Steps of the brief' });
    const rows = within(rail).getAllByRole('button');
    expect(rows).toHaveLength(ENTRY_STEPS.length);
    const current = rows.filter((row) => row.getAttribute('aria-current') === 'step');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAccessibleName(/Overview/);
    for (const row of rows) expect(row.textContent).not.toMatch(/\d/);
    await user.click(within(rail).getByRole('button', { name: /Hearing diary/ }));
    const now = within(rail).getAllByRole('button').filter((row) => row.getAttribute('aria-current') === 'step');
    expect(now).toHaveLength(1);
    expect(now[0]).toHaveAccessibleName(/Hearing diary/);
    expect(within(rail).getByRole('button', { name: /Hearing diary/ })).toHaveAttribute('aria-current', 'step');
  });

  it('shows only Done, attention, "Needed for drafting" and "Optional" in the rail, and nothing under Overview', () => {
    const doneSteps: readonly EntryStepPane[] = STEPS.map((pane) =>
      (pane.id === 'questions' ? { ...pane, status: { kind: 'done' } } : pane));
    render(<Harness wide onFinish={vi.fn()} steps={doneSteps} />);
    const rail = screen.getByRole('navigation', { name: 'Steps of the brief' });
    // Final polish: no "Not started" or "Started" anywhere; Overview carries no status at all.
    expect(rail).not.toHaveTextContent(/Not started|Started/);
    expect(within(rail).getByRole('button', { name: 'Overview' })).toBeInTheDocument();
    expect(within(rail).getByRole('button', { name: /The order and the facts/ })).toHaveAccessibleName(/Needed for drafting/);
    expect(within(rail).getByRole('button', { name: /Parties/ })).toHaveAccessibleName(/Needed for drafting/);
    expect(within(rail).getByRole('button', { name: /Questions about the case/ })).toHaveAccessibleName(/Done/);
    expect(within(rail).getByRole('button', { name: 'Court and counsel' })).toBeInTheDocument();
    expect(within(rail).getByRole('button', { name: /Annexures/ })).toHaveAccessibleName(/Optional/);
    expect(within(rail).getByRole('button', { name: /Hearing diary/ })).toHaveAccessibleName(/Optional/);
    expect(within(rail).getByRole('button', { name: /Check facts and dates/ })).toHaveAccessibleName(/Facts need checking/);
    // The needed mark is a brass dot beside the words, never colour alone.
    const parties = within(rail).getByRole('button', { name: /Parties/ });
    expect(parties.querySelector('.entry-steps__dot')).not.toBeNull();
    expect(within(rail).getByRole('button', { name: /Questions about the case/ }).querySelector('svg')).not.toBeNull();
  });

  it('has no Back on the first step and goes back with an outline button on a later one', async () => {
    const user = userEvent.setup();
    render(<Harness wide onFinish={vi.fn()} initial="overview" />);
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    const rail = screen.getByRole('navigation', { name: 'Steps of the brief' });
    await user.click(within(rail).getByRole('button', { name: /Parties/ }));
    const back = screen.getByRole('button', { name: 'Back' });
    expect(back).not.toHaveClass('btn-primary');
    await user.click(back);
    // Back steps one place: Parties -> The order and the facts -> Overview.
    expect(pane('order')).toBeVisible();
    expect(pane('parties')).toHaveAttribute('hidden');
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(pane('overview')).toBeVisible();
  });

  it('has no foot button and no visible heading on Overview, an outlined Continue on the order, a filled Next after', async () => {
    const user = userEvent.setup();
    render(<Harness wide onFinish={vi.fn()} />);
    // Overview has one decision, its own button: no footer Next, and its heading is for screen readers only.
    expect(screen.queryByRole('button', { name: 'Next: The order and the facts' })).not.toBeInTheDocument();
    expect(document.getElementById('step-overview-heading')).toHaveClass('visually-hidden');
    const rail = screen.getByRole('navigation', { name: 'Steps of the brief' });
    await user.click(within(rail).getByRole('button', { name: /The order and the facts/ }));
    expect(pane('order')).toBeVisible();
    expect(document.getElementById('step-order-heading')).not.toHaveClass('visually-hidden');
    const next = screen.getByRole('button', { name: 'Continue to Parties' });
    expect(next).not.toHaveClass('btn-primary');
    await user.click(next);
    expect(pane('parties')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Next: Questions about the case' })).toHaveClass('btn-primary');
  });

  it('on the last step the filled foot button reads finishLabel and calls onFinish', async () => {
    const user = userEvent.setup();
    const onFinish = vi.fn();
    render(<Harness wide onFinish={onFinish} initial="diary" />);
    expect(screen.queryByRole('button', { name: 'Next: Hearing diary' })).not.toBeInTheDocument();
    const finish = screen.getByRole('button', { name: 'Next: Draft' });
    expect(finish).toHaveClass('btn-primary');
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
    await user.click(finish);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('a change of step moves focus to the new pane heading and scrolls it to the top of the pane', async () => {
    const user = userEvent.setup();
    render(<Harness wide onFinish={vi.fn()} />);
    expect(document.activeElement).not.toBe(screen.getByRole('heading', { level: 2, name: 'Overview' }));
    const rail = screen.getByRole('navigation', { name: 'Steps of the brief' });
    scrollIntoView.mockClear();
    await user.click(within(rail).getByRole('button', { name: /Parties/ }));
    const heading = document.getElementById('step-parties-heading');
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(heading).toHaveTextContent('Parties');
    expect(document.activeElement).toBe(heading);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  });

  it('draws only the steps it is given, and the last of them finishes', async () => {
    const user = userEvent.setup();
    const onFinish = vi.fn();
    const subset = STEPS.filter((entry) => entry.id === 'overview' || entry.id === 'order');
    render(<Harness wide onFinish={onFinish} steps={subset} />);
    const rail = screen.getByRole('navigation', { name: 'Steps of the brief' });
    expect(within(rail).getAllByRole('button')).toHaveLength(2);
    await user.click(within(rail).getByRole('button', { name: /The order and the facts/ }));
    await user.click(screen.getByRole('button', { name: 'Next: Draft' }));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });
});

describe('EntrySteps reveal on a nonce', () => {
  it('on a wide screen focuses the heading on a nonce even when the step did not change', () => {
    const onFinish = vi.fn();
    const view = (nonce: number) => (
      <EntrySteps steps={STEPS} step="facts" onStep={vi.fn()} wide onFinish={onFinish}
        finishLabel="Next: Draft" revealNonce={nonce} />
    );
    const { rerender } = render(view(0));
    const heading = document.getElementById('step-facts-heading') as HTMLElement;
    expect(document.activeElement).not.toBe(heading);
    scrollIntoView.mockClear();
    rerender(view(1));
    expect(document.activeElement).toBe(heading);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  });

  it('on a phone opens the closed fold of the revealed step and focuses its first control', () => {
    const onFinish = vi.fn();
    const view = (nonce: number) => (
      <EntrySteps steps={STEPS} step="facts" onStep={vi.fn()} wide={false} onFinish={onFinish}
        finishLabel="Next: Draft" revealNonce={nonce} />
    );
    const { rerender } = render(view(0));
    // Close the fold the reveal will ask for.
    const foldButton = (): HTMLElement => {
      const fold = (document.getElementById('step-facts') as HTMLElement).closest('section.fold');
      const button = fold?.querySelector('button.fold__button');
      if (!(button instanceof HTMLElement)) throw new Error('fold button not found');
      return button;
    };
    fireEvent.click(foldButton());
    expect(foldButton()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('Note for facts')).not.toBeVisible();
    scrollIntoView.mockClear();
    rerender(view(1));
    expect(foldButton()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Note for facts')).toBeVisible();
    expect(document.activeElement).toBe(screen.getByLabelText('Note for facts'));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  });

  it('on a phone a reveal asked by Continue inside Brief focuses the target fold head button, not a field', () => {
    const onFinish = vi.fn();
    const onContinue = vi.fn();
    const stepsWithContinue: readonly EntryStepPane[] = ENTRY_STEPS.map((entry) => ({
      id: entry.id,
      content: entry.id === 'overview'
        ? <button type="button" onClick={onContinue}>Continue: Parties</button>
        : <input aria-label={`Note for ${entry.id}`} />,
      status: statusOf(entry.id),
    }));
    const view = (step: EntryStep, nonce: number) => (
      <EntrySteps steps={stepsWithContinue} step={step} onStep={vi.fn()} wide={false} onFinish={onFinish}
        finishLabel="Next: Draft" revealNonce={nonce} revealFocus="head" />
    );
    const { rerender } = render(view('overview', 0));
    const partiesButton = (): HTMLElement => {
      const fold = (document.getElementById('step-parties') as HTMLElement).closest('section.fold');
      const button = fold?.querySelector('button.fold__button');
      if (!(button instanceof HTMLElement)) throw new Error('fold button not found');
      return button;
    };
    fireEvent.click(partiesButton());
    expect(partiesButton()).toHaveAttribute('aria-expanded', 'false');
    // Press Overview's Continue: the step and the nonce change together, with revealFocus 'head', as the workspace
    // asks it for Continue alone.
    fireEvent.click(screen.getByRole('button', { name: 'Continue: Parties' }));
    expect(onContinue).toHaveBeenCalledTimes(1);
    rerender(view('parties', 1));
    expect(partiesButton()).toHaveAttribute('aria-expanded', 'true');
    expect(document.activeElement).toBe(partiesButton());
    expect(document.activeElement).not.toBe(screen.getByLabelText('Note for parties'));
  });

  it('on a phone a repair from outside Brief focuses the first visible field, skipping a control in a closed fold', () => {
    const onFinish = vi.fn();
    const stepsWithHidden: readonly EntryStepPane[] = ENTRY_STEPS.map((entry) => ({
      id: entry.id,
      content: entry.id === 'facts'
        ? (
          <>
            <div hidden><input aria-label="Hidden in closed nested fold" /></div>
            <input aria-label="Visible repaired field" />
          </>
        )
        : <input aria-label={`Note for ${entry.id}`} />,
      status: statusOf(entry.id),
    }));
    const view = (step: EntryStep, nonce: number) => (
      <EntrySteps steps={stepsWithHidden} step={step} onStep={vi.fn()} wide={false} onFinish={onFinish}
        finishLabel="Next: Draft" revealNonce={nonce} />
    );
    const { rerender } = render(view('overview', 0));
    // A repair link lives outside EntrySteps (on the Check stage); only the step and the nonce change here.
    rerender(view('facts', 1));
    expect(document.activeElement).toBe(screen.getByLabelText('Visible repaired field'));
    expect(document.activeElement).not.toBe(screen.getByLabelText('Hidden in closed nested fold'));
  });

  it('on a phone a change of step by onStep opens, scrolls to and focuses the step', () => {
    const onFinish = vi.fn();
    const view = (step: EntryStep) => (
      <EntrySteps steps={STEPS} step={step} onStep={vi.fn()} wide={false} onFinish={onFinish} finishLabel="Next: Draft" />
    );
    const { rerender } = render(view('overview'));
    const orderButton = (): HTMLElement => {
      const fold = (document.getElementById('step-order') as HTMLElement).closest('section.fold');
      const button = fold?.querySelector('button.fold__button');
      if (!(button instanceof HTMLElement)) throw new Error('fold button not found');
      return button;
    };
    fireEvent.click(orderButton());
    expect(orderButton()).toHaveAttribute('aria-expanded', 'false');
    rerender(view('order'));
    expect(orderButton()).toHaveAttribute('aria-expanded', 'true');
    expect(document.activeElement).toBe(screen.getByLabelText('Note for order'));
  });
});

describe('EntrySteps on a phone', () => {
  it('shows every step as an open fold, in order, with no rail', () => {
    render(<Harness wide={false} onFinish={vi.fn()} />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    const headings = screen.getAllByRole('heading', { level: 2 });
    expect(headings.map((heading) => heading.textContent)).toHaveLength(ENTRY_STEPS.length);
    for (const entry of ENTRY_STEPS) {
      expect(document.getElementById(`step-${entry.id}`)).toBeInTheDocument();
      expect(screen.getByLabelText(`Note for ${entry.id}`)).toBeVisible();
    }
    expect(screen.getAllByRole('button', { expanded: true })).toHaveLength(ENTRY_STEPS.length);
  });

  it('shows the status word on every fold', () => {
    render(<Harness wide={false} onFinish={vi.fn()} />);
    const factsFold = document.getElementById('step-facts')?.closest('section');
    expect(factsFold).not.toBeNull();
    expect(within(factsFold as HTMLElement).getByText('Facts need checking')).toBeInTheDocument();
  });

  it('has no foot bar except the last step finish button, which calls onFinish', async () => {
    const user = userEvent.setup();
    const onFinish = vi.fn();
    render(<Harness wide={false} onFinish={onFinish} />);
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next: The order and the facts' })).not.toBeInTheDocument();
    const finish = screen.getByRole('button', { name: 'Next: Draft' });
    expect(finish).toHaveClass('btn-primary');
    expect(screen.getAllByRole('button', { name: 'Next: Draft' })).toHaveLength(1);
    await user.click(finish);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });
});

// A viewport whose width can cross 1024 px during a test: matchMedia answers from `wideNow` and tells its listeners.
let wideNow = true;
const mediaListeners = new Set<() => void>();
const mediaList = {
  get matches() { return wideNow; },
  media: '(min-width: 1024px)',
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: (_type: string, listener: () => void) => { mediaListeners.add(listener); },
  removeEventListener: (_type: string, listener: () => void) => { mediaListeners.delete(listener); },
  dispatchEvent: () => false,
} as unknown as MediaQueryList;
const matchMediaStub = ((): MediaQueryList => mediaList) as typeof window.matchMedia;
const resizeTo = (wide: boolean): void => {
  wideNow = wide;
  act(() => { for (const listener of [...mediaListeners]) listener(); });
};

// A step with state of its own, like the Interview's question number: it must not go back to 1 on a resize.
function Counter() {
  const [count, setCount] = useState(1);
  return <button type="button" onClick={() => setCount(count + 1)}>Question {count}</button>;
}

const RESIZE_STEPS: readonly EntryStepPane[] = ENTRY_STEPS.map((entry) => ({
  id: entry.id,
  content: entry.id === 'questions'
    ? <><input aria-label={`Note for ${entry.id}`} /><Counter /></>
    : <input aria-label={`Note for ${entry.id}`} />,
  status: statusOf(entry.id),
}));

function ResizingHarness({ onFinish }: { onFinish(): void }) {
  const wide = useWide();
  const [step, setStep] = useState<EntryStep>('overview');
  return <EntrySteps steps={RESIZE_STEPS} step={step} onStep={setStep} wide={wide} onFinish={onFinish} finishLabel="Next: Draft" />;
}

describe('EntrySteps across 1024 px', () => {
  let restore: (() => void) | null = null;
  beforeEach(() => {
    wideNow = true;
    mediaListeners.clear();
    const own = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: matchMediaStub });
    restore = () => {
      if (own === undefined) Reflect.deleteProperty(window, 'matchMedia');
      else Object.defineProperty(window, 'matchMedia', own);
    };
  });
  afterEach(() => { restore?.(); restore = null; });

  it('keeps every pane node, a typed value and the own state of a step when the width crosses 1024 px and back', async () => {
    const user = userEvent.setup();
    render(<ResizingHarness onFinish={vi.fn()} />);
    expect(document.querySelector('.entry-steps')).toHaveAttribute('data-wide', 'true');
    const rail = screen.getByRole('navigation', { name: 'Steps of the brief' });
    await user.click(within(rail).getByRole('button', { name: /Questions about the case/ }));
    const input = screen.getByLabelText('Note for questions') as HTMLInputElement;
    await user.type(input, 'typed before the resize');
    await user.click(screen.getByRole('button', { name: 'Question 1' }));
    await user.click(screen.getByRole('button', { name: 'Question 2' }));
    const section = input.closest('section') as HTMLElement;
    const inputs = ENTRY_STEPS.map((entry) => screen.getByLabelText(`Note for ${entry.id}`));

    // Narrower than 1024 px: the folds come, the rail goes, and nothing is remounted.
    resizeTo(false);
    expect(document.querySelector('.entry-steps')).toHaveAttribute('data-wide', 'false');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(input.isConnected).toBe(true);
    expect(screen.getByLabelText('Note for questions')).toBe(input);
    expect(input).toHaveValue('typed before the resize');
    expect(input.closest('section')).toBe(section);
    expect(section).toHaveClass('fold');
    expect(screen.getByRole('button', { name: 'Question 3' })).toBeVisible();
    ENTRY_STEPS.forEach((entry, index) => expect(screen.getByLabelText(`Note for ${entry.id}`)).toBe(inputs[index]));
    expect(screen.getAllByRole('button', { expanded: true })).toHaveLength(ENTRY_STEPS.length);

    // Typed on the phone layout, then back over 1024 px: the same nodes again, on the same step.
    await user.type(input, ' and after');
    resizeTo(true);
    expect(document.querySelector('.entry-steps')).toHaveAttribute('data-wide', 'true');
    expect(screen.getByRole('navigation', { name: 'Steps of the brief' })).toBeInTheDocument();
    expect(screen.getByLabelText('Note for questions')).toBe(input);
    expect(input).toHaveValue('typed before the resize and after');
    expect(input.closest('section')).toBe(section);
    expect(section).toHaveClass('entry-steps__pane');
    expect(section).toBe(document.getElementById('step-questions'));
    expect(section).toBeVisible();
    expect(screen.getByRole('button', { name: 'Question 3' })).toBeVisible();
    ENTRY_STEPS.forEach((entry, index) => expect(screen.getByLabelText(`Note for ${entry.id}`)).toBe(inputs[index]));
  });

  it('a fold closed on the phone layout stays closed after a trip to the wide layout, and keyboard toggles work', async () => {
    const user = userEvent.setup();
    wideNow = false;
    render(<ResizingHarness onFinish={vi.fn()} />);
    const factsButton = (): HTMLElement => {
      const fold = (document.getElementById('step-facts') as HTMLElement).closest('section.fold');
      const button = fold?.querySelector('button.fold__button');
      if (!(button instanceof HTMLElement)) throw new Error('fold button not found');
      return button;
    };
    factsButton().focus();
    await user.keyboard('{Enter}');
    expect(factsButton()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('Note for facts')).not.toBeVisible();
    const input = screen.getByLabelText('Note for facts');
    resizeTo(true);
    expect(screen.getByLabelText('Note for facts')).toBe(input);
    resizeTo(false);
    expect(screen.getByLabelText('Note for facts')).toBe(input);
    expect(factsButton()).toHaveAttribute('aria-expanded', 'false');
    factsButton().focus();
    await user.keyboard(' ');
    expect(factsButton()).toHaveAttribute('aria-expanded', 'true');
    expect(input).toBeVisible();
  });
});
