// The Brief stage as steps (decision 6.1): on a laptop a rail and one pane, every pane kept mounted so nothing typed
// is lost; on a phone every step is a fold, with only Overview and the first step still to be done open at first
// (phone rules, item 7). Each open step on a phone ends with "Next: <step>" and the last needed step ends with
// "Next: Draft"; a press on Next opens the next fold with its head focused, and a reveal still focuses its field.
// A change of step moves focus to the new heading.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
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

// A phone viewport for the phone rules (item 7): matchMedia answers the phone query (max-width: 639.98px) true.
const PHONE_QUERY = '(max-width: 639.98px)';
const phoneMedia = ((query: string): MediaQueryList => ({
  matches: query === PHONE_QUERY, media: query, onchange: null,
  addListener: () => undefined, removeListener: () => undefined,
  addEventListener: () => undefined, removeEventListener: () => undefined,
  dispatchEvent: () => false,
}) as unknown as MediaQueryList) as typeof window.matchMedia;
let restorePhoneMedia: (() => void) | null = null;

beforeEach(() => {
  scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView as unknown as Element['scrollIntoView'];
  const own = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: phoneMedia });
  restorePhoneMedia = () => {
    if (own === undefined) Reflect.deleteProperty(window, 'matchMedia');
    else Object.defineProperty(window, 'matchMedia', own);
  };
});

afterEach(() => {
  restorePhoneMedia?.();
  restorePhoneMedia = null;
});

describe('turning a tablet from the stacked folds to the wide layout', () => {
  it('shows the step last touched, with the box, its words and the focus as they were', async () => {
    const { rerender } = render(<Harness wide={false} initial="facts" onFinish={vi.fn()} />);
    const box = screen.getByLabelText('Note for order');
    const fold = document.getElementById('step-order-fold-button')!;
    if (fold.getAttribute('aria-expanded') !== 'true') fireEvent.click(fold);
    await userEvent.type(box, 'made-up words');
    scrollIntoView.mockClear();
    rerender(<Harness wide initial="facts" onFinish={vi.fn()} />);
    expect(pane('order')).toBeVisible();
    expect(pane('facts')).not.toBeVisible();
    expect(box).toHaveValue('made-up words');
    expect(box).toHaveFocus();
    expect(scrollIntoView).not.toHaveBeenCalled();
    // The next step chosen on the rail is shown and focused as always.
    await userEvent.click(within(screen.getByRole('navigation')).getAllByRole('button')[0]!);
    expect(document.getElementById('step-overview-heading')).toHaveFocus();
  });

  it('does not take a finger that starts a scroll on another step for its use', async () => {
    const { rerender } = render(<Harness wide={false} initial="order" onFinish={vi.fn()} />);
    const box = screen.getByLabelText('Note for facts');
    const fold = document.getElementById('step-facts-fold-button')!;
    if (fold.getAttribute('aria-expanded') !== 'true') fireEvent.click(fold);
    act(() => { box.focus(); });
    fireEvent.pointerDown(pane('annexures'));
    rerender(<Harness wide initial="order" onFinish={vi.fn()} />);
    expect(pane('facts')).toBeVisible();
    expect(box).toHaveFocus();
  });

  it('gives the focus to the heading when the last press was on a fold head, which the wide layout does not have', () => {
    const { rerender } = render(<Harness wide={false} onFinish={vi.fn()} />);
    const head = document.getElementById('step-annexures-fold-button')!;
    head.focus();
    fireEvent.click(head);
    expect(head).toHaveAttribute('aria-expanded', 'true');
    rerender(<Harness wide onFinish={vi.fn()} />);
    expect(document.getElementById('step-annexures-heading')).toHaveFocus();
  });

  it('leaves the focus in an open sheet or anywhere else outside the steps', () => {
    const at = (wide: boolean) => (<><Harness wide={wide} onFinish={vi.fn()} /><input aria-label="In the sheet" /></>);
    const { rerender } = render(at(false));
    fireEvent.click(pane('order'));
    const box = screen.getByLabelText('In the sheet');
    act(() => { box.focus(); });
    rerender(at(true));
    expect(pane('order')).toBeVisible();
    expect(box).toHaveFocus();
  });

  it('changes no step while the Brief is not on the screen', () => {
    const onStep = vi.fn();
    const at = (wide: boolean, hidden = true) => (
      <div role="tabpanel" hidden={hidden}>
        <EntrySteps steps={STEPS} step="overview" onStep={onStep} wide={wide} onFinish={vi.fn()} finishLabel="Next: Draft" />
      </div>);
    const { rerender } = render(at(false));
    fireEvent.click(pane('facts'));
    rerender(at(true));
    expect(onStep).not.toHaveBeenCalled();
    // Back on the Brief, the step touched before is not asked for by a later turn either.
    rerender(at(true, false));
    rerender(at(false, false));
    rerender(at(true, false));
    expect(onStep).not.toHaveBeenCalled();
  });

  it('forgets the step in use when the draft is opened again from the list', () => {
    const at = (wide: boolean, openNonce: number) => (
      <EntrySteps steps={STEPS} step="overview" onStep={onStep} wide={wide} onFinish={vi.fn()} finishLabel="Next: Draft"
        openNonce={openNonce} />);
    const onStep = vi.fn();
    const { rerender } = render(at(false, 1));
    fireEvent.click(pane('order'));
    rerender(at(false, 2));
    rerender(at(true, 2));
    expect(onStep).not.toHaveBeenCalled();
  });

  it('keeps the chosen step when nothing was touched', () => {
    const { rerender } = render(<Harness wide={false} initial="facts" onFinish={vi.fn()} />);
    rerender(<Harness wide initial="facts" onFinish={vi.fn()} />);
    expect(pane('facts')).toBeVisible();
  });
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
    expect(within(rail).getByRole('button', { name: /Court and counsel/ })).toHaveAccessibleName(/Needed for the Word file/);
    expect(within(rail).getByRole('button', { name: /Annexures/ })).toHaveAccessibleName(/Optional/);
    expect(within(rail).getByRole('button', { name: /Hearing diary/ })).toHaveAccessibleName(/Optional/);
    expect(within(rail).getByRole('button', { name: /Check facts and dates/ })).toHaveAccessibleName(/Facts need checking/);
    // The needed mark is a brass dot beside the words, never colour alone.
    const parties = within(rail).getByRole('button', { name: /Parties/ });
    expect(parties.querySelector('.entry-steps__dot')).not.toBeNull();
    expect(within(rail).getByRole('button', { name: /Questions about the case/ }).querySelector('svg')).not.toBeNull();
  });

  it('stands Parties above The order and the facts, and the screen reader meets the steps in the order shown', () => {
    const { rerender } = render(<Harness wide onFinish={vi.fn()} />);
    const rail = screen.getByRole('navigation', { name: 'Steps of the brief' });
    const names = within(rail).getAllByRole('button')
      .map((row) => row.querySelector('.entry-steps__rail-name')?.textContent ?? '');
    expect(names.indexOf('Parties')).toBeLessThan(names.indexOf('The order and the facts'));
    const panes = [...document.querySelectorAll('.entry-steps__pane')].map((element) => element.id);
    expect(panes).toEqual(ENTRY_STEPS.map((entry) => `step-${entry.id}`));
    // The stacked folds on a phone are in the same order as the rail.
    rerender(<Harness wide={false} onFinish={vi.fn()} />);
    const folds = [...document.querySelectorAll('section.fold .fold__body')].map((element) => element.id);
    expect(folds).toEqual(ENTRY_STEPS.map((entry) => `step-${entry.id}`));
  });

  it('marks Questions about the case as to check before filing and Court and counsel Needed for the Word file, on the heading too', () => {
    render(<Harness wide onFinish={vi.fn()} initial="questions" />);
    const rail = screen.getByRole('navigation', { name: 'Steps of the brief' });
    expect(within(rail).getByRole('button', { name: /Questions about the case/ }))
      .toHaveAccessibleName(/Not needed to draft; check before filing/);
    expect(within(rail).getByRole('button', { name: /Questions about the case/ })).not.toHaveAccessibleName(/Optional/);
    expect(within(rail).getByRole('button', { name: /Court and counsel/ })).toHaveAccessibleName(/Needed for the Word file/);
    // The heading over each pane carries the same word, so a reader hears it where the eyes see it.
    expect(document.getElementById('step-questions-heading')).toHaveTextContent('Questions about the case');
    expect(document.getElementById('step-questions-heading')).toHaveTextContent('Not needed to draft; check before filing');
    expect(document.getElementById('step-court-heading')).toHaveTextContent('Needed for the Word file');
  });

  it('has no Back on the first step and goes back with an outline button on a later one', async () => {
    const user = userEvent.setup();
    render(<Harness wide onFinish={vi.fn()} initial="overview" />);
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    const rail = screen.getByRole('navigation', { name: 'Steps of the brief' });
    await user.click(within(rail).getByRole('button', { name: /The order and the facts/ }));
    const back = screen.getByRole('button', { name: 'Back' });
    expect(back).not.toHaveClass('btn-primary');
    await user.click(back);
    // Back steps one place: The order and the facts -> Parties -> Overview.
    expect(pane('parties')).toBeVisible();
    expect(pane('order')).toHaveAttribute('hidden');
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
    const next = screen.getByRole('button', { name: 'Continue to Questions about the case' });
    expect(next).not.toHaveClass('btn-primary');
    await user.click(next);
    expect(pane('questions')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Next: Court and counsel' })).toHaveClass('btn-primary');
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

  it('the facts step (last needed) ends with Next: Draft on a laptop too, never Next: Hearing diary', () => {
    render(<Harness wide onFinish={vi.fn()} initial="facts" />);
    expect(screen.queryByRole('button', { name: 'Next: Hearing diary' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next: Draft' })).toHaveClass('btn-primary');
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
    const foldButton = (): HTMLElement => {
      const fold = (document.getElementById('step-facts') as HTMLElement).closest('section.fold');
      const button = fold?.querySelector('button.fold__button');
      if (!(button instanceof HTMLElement)) throw new Error('fold button not found');
      return button;
    };
    // Phone rules (item 7): only Overview and the first step still needed start open, so the facts fold is closed.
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
      // Parties done, so the first step still needed is the order step (started) and Parties starts closed.
      status: entry.id === 'parties' ? { kind: 'done' } : statusOf(entry.id),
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
    // Only Overview and the first step still needed (here order, started) start open; Parties starts closed.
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
    const partiesButton = (): HTMLElement => {
      const fold = (document.getElementById('step-parties') as HTMLElement).closest('section.fold');
      const button = fold?.querySelector('button.fold__button');
      if (!(button instanceof HTMLElement)) throw new Error('fold button not found');
      return button;
    };
    fireEvent.click(partiesButton());
    expect(partiesButton()).toHaveAttribute('aria-expanded', 'false');
    rerender(view('parties'));
    expect(partiesButton()).toHaveAttribute('aria-expanded', 'true');
    expect(document.activeElement).toBe(screen.getByLabelText('Note for parties'));
  });
});

describe('EntrySteps reveal with a field target (finding 3)', () => {
  const fieldSteps: readonly EntryStepPane[] = ENTRY_STEPS.map((entry) => ({
    id: entry.id,
    content: entry.id === 'questions'
      ? <><input aria-label="First control in the pane" /><textarea id="repair-answer-box" aria-label="Repaired answer" /></>
      : <input aria-label={`Note for ${entry.id}`} />,
    status: statusOf(entry.id),
  }));

  it('on a wide screen focuses the named field, not the step heading', () => {
    const onFinish = vi.fn();
    const view = (nonce: number) => (
      <EntrySteps steps={fieldSteps} step="questions" onStep={vi.fn()} wide onFinish={onFinish}
        finishLabel="Next: Draft" revealNonce={nonce} revealField="repair-answer-box" />
    );
    const { rerender } = render(view(0));
    rerender(view(1));
    const field = document.getElementById('repair-answer-box') as HTMLElement;
    expect(document.activeElement).toBe(field);
    expect(document.activeElement).not.toBe(document.getElementById('step-questions-heading'));
  });

  it('on a phone opens the fold and focuses the named field, not the heading or first control', () => {
    const onFinish = vi.fn();
    const view = (nonce: number) => (
      <EntrySteps steps={fieldSteps} step="questions" onStep={vi.fn()} wide={false} onFinish={onFinish}
        finishLabel="Next: Draft" revealNonce={nonce} revealField="repair-answer-box" />
    );
    const { rerender } = render(view(0));
    rerender(view(1));
    const field = document.getElementById('repair-answer-box') as HTMLElement;
    expect(field.closest('[hidden]')).toBeNull();
    expect(document.activeElement).toBe(field);
  });
});

describe('EntrySteps on a phone', () => {
  const foldButtonOf = (id: EntryStep): HTMLElement => {
    const fold = (document.getElementById(`step-${id}`) as HTMLElement).closest('section.fold');
    const button = fold?.querySelector('button.fold__button');
    if (!(button instanceof HTMLElement)) throw new Error(`fold button for ${id} not found`);
    return button;
  };

  it('shows every step as a fold in order, with no rail, and opens only Overview and the first step still needed', () => {
    render(<Harness wide={false} onFinish={vi.fn()} />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    const headings = screen.getAllByRole('heading', { level: 2 });
    expect(headings.map((heading) => heading.textContent)).toHaveLength(ENTRY_STEPS.length);
    // Every step stays mounted, so nothing typed is lost while its fold is closed.
    for (const entry of ENTRY_STEPS) {
      expect(document.getElementById(`step-${entry.id}`)).toBeInTheDocument();
      expect(screen.getByLabelText(`Note for ${entry.id}`)).toBeInTheDocument();
    }
    // Item 7: Overview and the first step still to be done (Parties, not started here) are open; the rest start closed.
    expect(foldButtonOf('overview')).toHaveAttribute('aria-expanded', 'true');
    expect(foldButtonOf('parties')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Note for parties')).toBeVisible();
    for (const id of ['order', 'questions', 'court', 'annexures', 'facts', 'diary'] as const) {
      expect(foldButtonOf(id), id).toHaveAttribute('aria-expanded', 'false');
      const input = screen.getByLabelText(`Note for ${id}`);
      expect(input).toBeInTheDocument();
      expect(input).not.toBeVisible();
    }
    expect(screen.getAllByRole('button', { expanded: true })).toHaveLength(2);
  });

  it('opens the first step still needed when the earlier one is done', () => {
    // Parties done: the first step still needed is the order step, so Overview and Order open and Parties starts closed.
    const partiesDone: readonly EntryStepPane[] = STEPS.map((pane) =>
      (pane.id === 'parties' ? { ...pane, status: { kind: 'done' } } : pane));
    render(<Harness wide={false} onFinish={vi.fn()} steps={partiesDone} />);
    expect(foldButtonOf('overview')).toHaveAttribute('aria-expanded', 'true');
    expect(foldButtonOf('parties')).toHaveAttribute('aria-expanded', 'false');
    expect(foldButtonOf('order')).toHaveAttribute('aria-expanded', 'true');
    expect(foldButtonOf('facts')).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens only Overview when the needed steps are done, even with optional steps still to do', () => {
    const neededDone: readonly EntryStepPane[] = STEPS.map((pane) =>
      (pane.id === 'order' || pane.id === 'parties' || pane.id === 'facts'
        ? { ...pane, status: { kind: 'done' } } : pane));
    render(<Harness wide={false} onFinish={vi.fn()} steps={neededDone} />);
    expect(screen.getAllByRole('button', { expanded: true })).toHaveLength(1);
    expect(foldButtonOf('overview')).toHaveAttribute('aria-expanded', 'true');
    expect(foldButtonOf('annexures')).toHaveAttribute('aria-expanded', 'false');
    expect(foldButtonOf('diary')).toHaveAttribute('aria-expanded', 'false');
  });

  it('ends each open step with Next: <step>, and shows Next: Draft once after the last needed step, not the optional diary', async () => {
    const user = userEvent.setup();
    const onFinish = vi.fn();
    render(<Harness wide={false} onFinish={onFinish} />);
    // No Back on a phone, and Overview carries its own Continue button, not a foot bar.
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    // The open parties step ends with a filled Next: The order and the facts.
    const nextOrder = screen.getByRole('button', { name: 'Next: The order and the facts' });
    expect(nextOrder).toHaveClass('btn-primary');
    // One Next: Draft in the page, in the facts fold (the last needed step); the optional diary has no finish.
    const finishes = screen.getAllByRole('button', { name: 'Next: Draft', hidden: true });
    expect(finishes).toHaveLength(1);
    expect(finishes[0]!.closest('section')).toBe(
      (document.getElementById('step-facts') as HTMLElement).closest('section'));
    expect(foldButtonOf('diary').closest('section')).not.toContainElement(finishes[0]!);
    // The diary is the last step: it carries no Next and no finish at all.
    const diarySection = foldButtonOf('diary').closest('section') as HTMLElement;
    expect(within(diarySection).queryByRole('button', { name: /^Next: /, hidden: true })).toBeNull();

    // Open every other fold: each step's foot names the step after it, the order step outlined, the rest filled.
    for (const id of ['order', 'questions', 'court', 'annexures', 'facts'] as const) {
      await user.click(foldButtonOf(id));
    }
    expect(screen.getByRole('button', { name: 'Next: Questions about the case' })).not.toHaveClass('btn-primary');
    expect(screen.getByRole('button', { name: 'Next: Court and counsel' })).toHaveClass('btn-primary');
    expect(screen.getByRole('button', { name: 'Next: Annexures' })).toHaveClass('btn-primary');
    expect(screen.getByRole('button', { name: 'Next: Check facts and dates' })).toHaveClass('btn-primary');
    const finish = screen.getByRole('button', { name: 'Next: Draft' });
    expect(finish).toHaveClass('btn-primary');
    await user.click(finish);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it("a press on a phone's Next opens the next fold with its head button focused and the keyboard down", async () => {
    const user = userEvent.setup();
    render(<Harness wide={false} onFinish={vi.fn()} />);
    const orderButton = foldButtonOf('order');
    expect(orderButton).toHaveAttribute('aria-expanded', 'false');
    await user.click(screen.getByRole('button', { name: 'Next: The order and the facts' }));
    expect(foldButtonOf('order')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Note for order')).toBeVisible();
    expect(document.activeElement).toBe(foldButtonOf('order'));
    expect(document.activeElement).not.toBe(screen.getByLabelText('Note for order'));
  });

  it('a second press of Next opens the fold again and focuses its head after the fold was closed by hand', async () => {
    const user = userEvent.setup();
    render(<Harness wide={false} onFinish={vi.fn()} />);
    const nextOrder = screen.getByRole('button', { name: 'Next: The order and the facts' });
    await user.click(nextOrder);
    expect(foldButtonOf('order')).toHaveAttribute('aria-expanded', 'true');
    // Close Order with its own head: the step stays selected.
    await user.click(foldButtonOf('order'));
    expect(foldButtonOf('order')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('Note for order')).not.toBeVisible();
    // Move the focus away, then press the same Next again: it opens Order and focuses its head once more.
    nextOrder.focus();
    expect(document.activeElement).toBe(nextOrder);
    await user.click(nextOrder);
    expect(foldButtonOf('order')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Note for order')).toBeVisible();
    expect(document.activeElement).toBe(foldButtonOf('order'));
    // And a third time, after another close by hand.
    await user.click(foldButtonOf('order'));
    expect(foldButtonOf('order')).toHaveAttribute('aria-expanded', 'false');
    nextOrder.focus();
    await user.click(nextOrder);
    expect(foldButtonOf('order')).toHaveAttribute('aria-expanded', 'true');
    expect(document.activeElement).toBe(foldButtonOf('order'));
  });

  it('shows the status word on every fold', () => {
    render(<Harness wide={false} onFinish={vi.fn()} />);
    const factsFold = document.getElementById('step-facts')?.closest('section');
    expect(factsFold).not.toBeNull();
    expect(within(factsFold as HTMLElement).getByText('Facts need checking')).toBeInTheDocument();
  });

  it('puts the step status under the step name on a phone, so the name has the whole row (final design check, item 6)', () => {
    render(<Harness wide={false} onFinish={vi.fn()} />);
    const factsButton = foldButtonOf('facts');
    const name = factsButton.querySelector('.entry-steps__fold-name');
    const status = factsButton.querySelector('.entry-steps__fold-status');
    expect(name).not.toBeNull();
    expect(status).not.toBeNull();
    // Name and status share one column: the status sits under the name, not beside it.
    expect(name?.parentElement).toBe(status?.parentElement);
    expect((name?.parentElement as HTMLElement).style.flexDirection).toBe('column');
    expect(name?.textContent).toBe('Check facts and dates');
    expect(status?.textContent).toContain('Facts need checking');
    // Review 28: the phone status span keeps the quiet ink class the laptop span carries, and both phone head
    // classes have rules of their own in entry.css (they were dead names before).
    expect(status?.classList.contains('muted')).toBe(true);
    expect(status?.classList.contains('fold__status')).toBe(true);
    const css = fs.readFileSync(`${process.cwd()}/apps/web/src/features/entry/entry.css`, 'utf8');
    const rule = (selector: string): string => {
      const start = css.indexOf(`${selector} {`);
      if (start < 0) throw new Error(`no rule ${selector}`);
      return css.slice(start, css.indexOf('}', start));
    };
    expect(rule('.entry-steps__fold-name')).toMatch(/max-width: 100%;/);
    expect(rule('.entry-steps__fold-name')).toMatch(/overflow-wrap: anywhere;/);
    expect(rule('.entry-steps__fold-status')).toMatch(/font-size: 0\.875rem;/);
    expect(rule('.entry-steps__fold-status')).toMatch(/color: var\(--ink-soft\);/);
    expect(rule('.entry-steps__fold-status')).toMatch(/text-align: start;/);
    // The body of every step fold starts 12px under its header (the same padding as ui/Fold).
    const body = document.getElementById('step-order');
    expect(body?.style.paddingTop).toBe('12px');
    expect(body?.style.paddingLeft).toBe('16px');
    expect(body?.style.paddingBottom).toBe('16px');
    // The fold head matches ui/Fold's 12px 16px inline padding too.
    const head = foldButtonOf('overview');
    expect(head.style.paddingTop).toBe('12px');
    expect(head.style.paddingBottom).toBe('12px');
    expect(head.style.paddingLeft).toBe('16px');
    expect(head.style.paddingRight).toBe('16px');
  });

  it('keeps the status beside the name on a tablet with stacked folds (640 px and wider)', () => {
    const own = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    const media = (query: string): MediaQueryList => ({
      matches: query === '(min-width: 640px)', media: query, onchange: null,
      addListener: () => undefined, removeListener: () => undefined,
      addEventListener: () => undefined, removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: media });
    try {
      render(<Harness wide={false} onFinish={vi.fn()} />);
      const factsButton = foldButtonOf('facts');
      expect(factsButton.querySelector('.entry-steps__fold-name')).toBeNull();
      expect(factsButton.querySelector('.fold__status')).not.toBeNull();
    } finally {
      if (own === undefined) Reflect.deleteProperty(window, 'matchMedia');
      else Object.defineProperty(window, 'matchMedia', own);
    }
  });
});

describe('EntrySteps on a wider screen with stacked folds (a tablet, 640 to 1023 px)', () => {
  it('keeps every fold open at first, with no Next on each step and only the last step finishing', () => {
    const own = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    const media = (query: string): MediaQueryList => ({
      matches: query === '(min-width: 640px)', media: query, onchange: null,
      addListener: () => undefined, removeListener: () => undefined,
      addEventListener: () => undefined, removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: media });
    try {
      render(<Harness wide={false} onFinish={vi.fn()} />);
      // The phone rules apply below 640 px only: every fold is open and only the last step (the diary) finishes.
      expect(screen.getAllByRole('button', { expanded: true })).toHaveLength(ENTRY_STEPS.length);
      expect(screen.queryByRole('button', { name: 'Next: The order and the facts' })).not.toBeInTheDocument();
      const finish = screen.getByRole('button', { name: 'Next: Draft' });
      expect(finish.closest('section')).toBe(
        (document.getElementById('step-diary') as HTMLElement).closest('section'));
    } finally {
      if (own === undefined) Reflect.deleteProperty(window, 'matchMedia');
      else Object.defineProperty(window, 'matchMedia', own);
    }
  });
});

// A viewport whose width can cross 1024 px during a test: matchMedia answers from `wideNow` and tells its listeners.
// Below 1024 px it is a phone (< 640 px), so the phone query answers true there too.
let wideNow = true;
const mediaListeners = new Set<() => void>();
const matchMediaStub = ((query: string): MediaQueryList => ({
  get matches() { return query.startsWith('(max-width') ? !wideNow : wideNow; },
  media: query,
  onchange: null,
  addListener: () => undefined,
  removeListener: () => undefined,
  addEventListener: (_type: string, listener: () => void) => { mediaListeners.add(listener); },
  removeEventListener: (_type: string, listener: () => void) => { mediaListeners.delete(listener); },
  dispatchEvent: () => false,
}) as unknown as MediaQueryList) as typeof window.matchMedia;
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
    ENTRY_STEPS.forEach((entry, index) => expect(screen.getByLabelText(`Note for ${entry.id}`)).toBe(inputs[index]));
    // Phone rules (item 7): Overview, the first step still needed (parties, not started) and the step in use are open.
    expect(screen.getAllByRole('button', { expanded: true })).toHaveLength(3);
    // The questions step stays open: its own state (Question 2) and its typed value are still there.
    expect(input).toBeVisible();
    const questionsButton = (): HTMLElement => {
      const button = section.querySelector('button.fold__button');
      if (!(button instanceof HTMLElement)) throw new Error('fold button not found');
      return button;
    };
    expect(questionsButton()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Question 3' })).toBeVisible();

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
    // Item 7: facts is not the first step still needed on a fresh draft, so it starts closed.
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
    await user.keyboard('{Enter}');
    expect(factsButton()).toHaveAttribute('aria-expanded', 'false');
    expect(input).not.toBeVisible();
  });
});
