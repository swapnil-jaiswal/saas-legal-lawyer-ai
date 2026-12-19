// Taking the advocate to the fact he must confirm (decision 6.8): a request with a nonce scrolls the fact's row into
// view, focuses it, marks it with the brass rule and names Confirm "Confirm this fact"; confirming never happens on
// its own, and after the focused fact is confirmed "Go to drafting" appears when the screen can take him there.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCallback, useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChronologyEntry, Fact } from '@arzi/core/matter';
import { FactsAndDates } from './FactsAndDates';
import type { FactsAndDatesProps, FocusFact } from './FactsAndDates';

const at = '2026-01-05T09:00:00.000Z';
const FACT_ONE: Fact = { id: 'f1', text: 'Zorvan Quillfeather was transferred.', source: 'impugned_order',
  status: 'proposed', quote: 'the petitioner is hereby transferred', createdAt: at };
const FACT_TWO: Fact = { id: 'f2', text: 'Mirel Tandakar signed the order.', source: 'bare_facts',
  status: 'confirmed', quote: 'signed by the officer', createdAt: at };
const FACT_THREE: Fact = { id: 'f3', text: 'A third fact was proposed.', source: 'interview',
  status: 'proposed', quote: null, createdAt: at };
const CHRONOLOGY: ChronologyEntry[] = [{ id: 'c1', date: '2025-04-10', dateText: '10 April 2025',
  event: 'Transfer order', factIds: ['f1'], annexureId: null, quote: null, status: 'proposed' }];
const FACTS: Fact[] = [FACT_ONE, FACT_TWO];

const factRows = () => within(screen.getByRole('list', { name: 'Facts' })).getAllByRole('listitem');

/** A parent that owns the facts, as the workspace does, so confirming a fact flows back in as new props. */
function Harness({ focusFact, onGoToDrafting }: { focusFact?: FocusFact | null; onGoToDrafting?: () => void }) {
  const [facts, setFacts] = useState<Fact[]>(FACTS);
  const change = useCallback((patch: { facts?: Fact[]; chronology?: ChronologyEntry[] }) => {
    if (patch.facts !== undefined) setFacts(patch.facts);
  }, []);
  return (
    <FactsAndDates facts={facts} chronology={CHRONOLOGY} contradictions={[]} onChange={change}
      focusFact={focusFact} onGoToDrafting={onGoToDrafting} />
  );
}

const plainProps: FactsAndDatesProps = {
  facts: FACTS, chronology: CHRONOLOGY, contradictions: [], onChange: vi.fn(),
};

let scrollIntoView: ReturnType<typeof vi.fn>;

beforeEach(() => {
  scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView as unknown as Element['scrollIntoView'];
});

describe('FactsAndDates focusFact', () => {
  it('marks the named fact row with the brass rule, scrolls it into view and focuses it', () => {
    render(<FactsAndDates {...plainProps} focusFact={{ factId: 'f1', nonce: 1 }} />);
    const rows = factRows();
    expect(rows[0]).toHaveClass('fact-row--focus');
    expect(rows[1]).not.toHaveClass('fact-row--focus');
    expect(rows[0]).toHaveFocus();
    expect(rows[1]).not.toHaveFocus();
    expect(rows[0]).toHaveAttribute('tabindex', '-1');
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(rows[0]);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
  });

  it('names the focused fact confirm button Confirm this fact, leaving every other Confirm as it was', () => {
    render(<FactsAndDates {...plainProps} focusFact={{ factId: 'f1', nonce: 1 }} />);
    const rows = factRows();
    expect(within(rows[0]!).getByRole('button', { name: 'Confirm this fact' })).toBeInTheDocument();
    expect(within(rows[0]!).queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'List of dates' })).toBeInTheDocument();
    const dates = within(screen.getByRole('list', { name: 'List of dates' })).getAllByRole('listitem');
    expect(within(dates[0]!).getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
    // Only one fact row is focused here; a second proposed fact keeps the plain Confirm.
    expect(within(rows[1]!).queryByRole('button', { name: 'Confirm this fact' })).not.toBeInTheDocument();
  });

  it('a second nonce moves focus to the row again after it was lost', () => {
    const props = { ...plainProps };
    const view = render(<FactsAndDates {...props} focusFact={{ factId: 'f1', nonce: 1 }} />);
    const row = factRows()[0]!;
    expect(row).toHaveFocus();
    scrollIntoView.mockClear();
    row.blur();
    expect(row).not.toHaveFocus();
    view.rerender(<FactsAndDates {...props} focusFact={{ factId: 'f1', nonce: 2 }} />);
    expect(factRows()[0]!).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('the same nonce given again in a new object neither refocuses nor scrolls again', () => {
    const view = render(<FactsAndDates {...plainProps} focusFact={{ factId: 'f1', nonce: 1 }} />);
    const row = factRows()[0]!;
    row.blur();
    scrollIntoView.mockClear();
    view.rerender(<FactsAndDates {...plainProps} focusFact={{ factId: 'f1', nonce: 1 }} />);
    expect(row).not.toHaveFocus();
    expect(scrollIntoView).not.toHaveBeenCalled();
    // The mark stays on the row it was given for.
    expect(row).toHaveClass('fact-row--focus');
  });

  it('focuses a different fact when a new nonce names it', () => {
    const withThird = { ...plainProps, facts: [FACT_ONE, FACT_TWO, FACT_THREE] };
    const view = render(<FactsAndDates {...withThird} focusFact={{ factId: 'f1', nonce: 1 }} />);
    expect(factRows()[0]).toHaveFocus();
    view.rerender(<FactsAndDates {...withThird} focusFact={{ factId: 'f3', nonce: 2 }} />);
    const rows = factRows();
    expect(rows[2]).toHaveFocus();
    expect(rows[2]).toHaveClass('fact-row--focus');
    expect(rows[0]).not.toHaveClass('fact-row--focus');
    expect(within(rows[2]!).getByRole('button', { name: 'Confirm this fact' })).toBeInTheDocument();
    expect(within(rows[0]!).getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
  });

  it('never confirms a fact on its own', () => {
    const onChange = vi.fn();
    render(<FactsAndDates {...plainProps} onChange={onChange} focusFact={{ factId: 'f1', nonce: 1 }}
      onGoToDrafting={vi.fn()} />);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Go to drafting' })).not.toBeInTheDocument();
    expect(within(factRows()[0]!).getByRole('button', { name: 'Confirm this fact' })).toBeInTheDocument();
  });
});

describe('FactsAndDates Go to drafting', () => {
  it('after the focused fact is confirmed, Go to drafting appears and calls onGoToDrafting', async () => {
    const user = userEvent.setup();
    const onGoToDrafting = vi.fn();
    render(<Harness focusFact={{ factId: 'f1', nonce: 1 }} onGoToDrafting={onGoToDrafting} />);
    expect(screen.queryByRole('button', { name: 'Go to drafting' })).not.toBeInTheDocument();
    await user.click(within(factRows()[0]!).getByRole('button', { name: 'Confirm this fact' }));
    const go = screen.getByRole('button', { name: 'Go to drafting' });
    expect(go).toBeInTheDocument();
    await user.click(go);
    expect(onGoToDrafting).toHaveBeenCalledTimes(1);
  });

  it('does not show Go to drafting when no onGoToDrafting was given', async () => {
    const user = userEvent.setup();
    render(<Harness focusFact={{ factId: 'f1', nonce: 1 }} />);
    await user.click(within(factRows()[0]!).getByRole('button', { name: 'Confirm this fact' }));
    expect(screen.queryByRole('button', { name: 'Go to drafting' })).not.toBeInTheDocument();
  });
});

describe('FactsAndDates without the new props', () => {
  it('behaves as before: plain Confirm buttons, no marked row, no Go to drafting', () => {
    render(<FactsAndDates {...plainProps} />);
    const rows = factRows();
    for (const row of rows) expect(row).not.toHaveClass('fact-row--focus');
    expect(screen.getAllByRole('button', { name: 'Confirm' })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Confirm this fact' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Go to drafting' })).not.toBeInTheDocument();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
