import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Fold } from './Fold';
import { Icon } from './Icon';

describe('Fold', () => {
  it('starts closed: the button says so, points at the part, and the part stays mounted but hidden', () => {
    const { container } = render(
      <Fold title="Entry groups" summary="2 groups" status={<><Icon name="circle-check" size={16} /> Done</>}>
        <p>Inside the fold</p>
      </Fold>,
    );
    const button = screen.getByRole('button', { name: /Entry groups/ });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    const controls = button.getAttribute('aria-controls');
    expect(controls).toBeTruthy();
    // The body stays in the document, hidden with the hidden attribute, so typed text and errors inside it survive.
    const body = document.getElementById(controls!);
    expect(body).not.toBeNull();
    expect(body).toHaveAttribute('hidden');
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.getByText('Inside the fold')).not.toBeVisible();
    expect(screen.getByText('2 groups')).toBeInTheDocument();
    expect(button).toHaveTextContent('Done');
    expect(button.querySelector('svg')).not.toBeNull();
    expect(container.querySelector('h3')).not.toBeNull();
    expect(container.querySelector('.fold')).not.toBeNull();
  });

  it('opens on a press: the region appears with the controls id and the button name', async () => {
    const user = userEvent.setup();
    render(
      <Fold title="Dates">
        <p>Inside the fold</p>
      </Fold>,
    );
    const button = screen.getByRole('button', { name: 'Dates' });
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const region = screen.getByRole('region', { name: 'Dates' });
    expect(region).toHaveAttribute('id', button.getAttribute('aria-controls'));
    expect(region).toHaveTextContent('Inside the fold');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region')).toBeNull();
    // Closed again: the body is hidden, not unmounted.
    const body = document.getElementById(button.getAttribute('aria-controls')!);
    expect(body).toHaveAttribute('hidden');
    expect(screen.getByText('Inside the fold')).not.toBeVisible();
  });

  it('opens on Enter and Space and stays a keyboard button', async () => {
    const user = userEvent.setup();
    render(
      <Fold title="Typing options">
        <p>Options body</p>
      </Fold>,
    );
    await user.tab();
    const button = screen.getByRole('button', { name: 'Typing options' });
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('region', { name: 'Typing options' })).toBeInTheDocument();
    await user.keyboard(' ');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region')).toBeNull();
    expect(document.getElementById(button.getAttribute('aria-controls')!)).toHaveAttribute('hidden');
  });

  it('is open at first when asked', () => {
    render(
      <Fold title="Filters" defaultOpen>
        <p>Filter fields</p>
      </Fold>,
    );
    const button = screen.getByRole('button', { name: 'Filters' });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('region', { name: 'Filters' })).toHaveTextContent('Filter fields');
  });

  it('follows its owner when controlled', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    const { rerender } = render(
      <Fold title="Budget" open={false} onToggle={onToggle}>
        <p>Budget body</p>
      </Fold>,
    );
    const button = screen.getByRole('button', { name: 'Budget' });
    await user.click(button);
    expect(onToggle).toHaveBeenCalledWith(true);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Budget body')).not.toBeVisible();
    rerender(
      <Fold title="Budget" open onToggle={onToggle}>
        <p>Budget body</p>
      </Fold>,
    );
    expect(screen.getByRole('button', { name: 'Budget' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('region', { name: 'Budget' })).toHaveTextContent('Budget body');
    await user.click(screen.getByRole('button', { name: 'Budget' }));
    expect(onToggle).toHaveBeenLastCalledWith(false);
  });

  it('uses the id a link asks for and the heading level asked for', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Fold title="Party details" level={2} id="entry-party">
        <p>Party body</p>
      </Fold>,
    );
    expect(container.querySelector('h2')).not.toBeNull();
    expect(container.querySelector('h3')).toBeNull();
    const button = screen.getByRole('button', { name: 'Party details' });
    expect(button).toHaveAttribute('aria-controls', 'entry-party');
    await user.click(button);
    expect(document.getElementById('entry-party')).toHaveAttribute('role', 'region');
  });

  it('keeps typed text in a closed fold and shows it again when the fold opens', async () => {
    const user = userEvent.setup();
    render(
      <Fold title="Import" defaultOpen>
        <p>Paste text</p>
        <label htmlFor="paste-box">Paste</label>
        <textarea id="paste-box" defaultValue="" />
      </Fold>,
    );
    const button = screen.getByRole('button', { name: 'Import' });
    await user.type(screen.getByLabelText('Paste'), 'words pasted and not imported');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    // Closed: the box is hidden but still mounted with the typed words.
    expect(screen.getByLabelText('Paste')).not.toBeVisible();
    expect((screen.getByLabelText('Paste') as HTMLTextAreaElement).value).toBe('words pasted and not imported');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Paste')).toBeVisible();
    expect((screen.getByLabelText('Paste') as HTMLTextAreaElement).value).toBe('words pasted and not imported');
  });

  it('gives every fold body 12px at the top, so its first line does not touch the header rule (final design check, item 6)', () => {
    render(
      <Fold title="Dates" defaultOpen>
        <p>Inside the fold</p>
      </Fold>,
    );
    const button = screen.getByRole('button', { name: 'Dates' });
    const body = document.getElementById(button.getAttribute('aria-controls')!);
    expect(body).not.toBeNull();
    expect(body?.style.paddingTop).toBe('12px');
    expect(body?.style.paddingRight).toBe('16px');
    expect(body?.style.paddingBottom).toBe('16px');
    expect(body?.style.paddingLeft).toBe('16px');
  });

  it('does not take the focus from a control outside the fold when the fold closes', () => {
    const { rerender } = render(
      <>
        <Fold title="Filters" open onToggle={() => {}}>
          <button type="button">Inside the fold</button>
        </Fold>
        <button type="button">Outside the fold</button>
      </>,
    );
    const inner = screen.getByRole('button', { name: 'Inside the fold' });
    inner.focus();
    expect(inner).toHaveFocus();
    // The focus leaves the fold without a related target (a scripted move, a child taken away): nothing may stick.
    inner.blur();
    const outside = screen.getByRole('button', { name: 'Outside the fold' });
    outside.focus();
    expect(outside).toHaveFocus();
    rerender(
      <>
        <Fold title="Filters" open={false} onToggle={() => {}}>
          <button type="button">Inside the fold</button>
        </Fold>
        <button type="button">Outside the fold</button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Filters' })).toHaveAttribute('aria-expanded', 'false');
    expect(outside).toHaveFocus();
  });

  it('returns the focus to its button when the fold closes with the focus inside its body', () => {
    const { rerender } = render(
      <Fold title="Filters" open onToggle={() => {}}>
        <button type="button">Inside the fold</button>
      </Fold>,
    );
    const inner = screen.getByRole('button', { name: 'Inside the fold' });
    inner.focus();
    expect(inner).toHaveFocus();
    rerender(
      <Fold title="Filters" open={false} onToggle={() => {}}>
        <button type="button">Inside the fold</button>
      </Fold>,
    );
    expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus();
  });
});
