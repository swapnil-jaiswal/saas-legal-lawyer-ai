// The New draft panel (Opus M2, DeepSeek M1/M2, Sol 6): the shell owns its open flag. With drafts it is a modal
// panel: a dialog, the page behind inert, Tab kept inside, Cancel and Escape close it through the shell (never during
// IME composition). With no drafts it is the screen itself: no dialog, no dim, no Cancel.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { NewDraftForm } from './NewDraftForm';

const onCreate = vi.fn();
const onClose = vi.fn();

afterEach(() => {
  onClose.mockClear();
});

const renderPanel = (open: boolean) => render(
  <div>
    <nav id="bar" aria-label="Main"><button type="button">Due</button></nav>
    <button type="button" id="behind">+ New draft</button>
    <ul id="list"><li><button type="button">Invented writ petition</button></li></ul>
    <div id="new-draft-form" hidden={!open}>
      <NewDraftForm onCreate={onCreate} onClose={onClose} open={open} />
    </div>
    <p id="app-announcer" aria-live="polite" />
  </div>,
);

describe('NewDraftForm as a panel', () => {
  it('with no drafts is the screen itself: no dialog, no dim, no Cancel, and Escape does nothing', () => {
    const { container } = render(<NewDraftForm onCreate={onCreate} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(container.querySelector('[aria-modal]')).toBeNull();
    expect(container.querySelector('.new-draft-sheet')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Create and open draft' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('with drafts is a modal dialog while open, and the page behind it is inert', () => {
    renderPanel(true);
    const dialog = screen.getByRole('dialog', { name: 'New draft' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(document.getElementById('behind')).toHaveAttribute('inert');
    expect(document.getElementById('list')).toHaveAttribute('inert');
    expect(document.getElementById('new-draft-form')).not.toHaveAttribute('inert');
    // aria-modal is true to its word: the navigation bar is inert too, while the live region keeps speaking.
    expect(document.getElementById('bar')).toHaveAttribute('inert');
    expect(document.getElementById('app-announcer')).not.toHaveAttribute('inert');
  });

  it('lifts the inert from the navigation bar when it closes', () => {
    const { rerender } = renderPanel(true);
    expect(document.getElementById('bar')).toHaveAttribute('inert');
    rerender(
      <div>
        <nav id="bar" aria-label="Main"><button type="button">Due</button></nav>
        <div id="new-draft-form" hidden>
          <NewDraftForm onCreate={onCreate} onClose={onClose} open={false} />
        </div>
      </div>,
    );
    expect(document.getElementById('bar')).not.toHaveAttribute('inert');
  });

  it('is no dialog while closed, and lifts the inert background when it closes', () => {
    const { rerender } = renderPanel(true);
    rerender(
      <div>
        <button type="button" id="behind">+ New draft</button>
        <ul id="list"><li><button type="button">Invented writ petition</button></li></ul>
        <div id="new-draft-form" hidden>
          <NewDraftForm onCreate={onCreate} onClose={onClose} open={false} />
        </div>
      </div>,
    );
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0);
    expect(document.getElementById('behind')).not.toHaveAttribute('inert');
    expect(document.getElementById('list')).not.toHaveAttribute('inert');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes through the shell on Cancel and on Escape, but not on an Escape that ends an IME composition', () => {
    renderPanel(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    const title = screen.getByLabelText('Case title');
    fireEvent.keyDown(title, { key: 'Escape', isComposing: true });
    fireEvent.keyDown(title, { key: 'Escape', keyCode: 229 });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(title, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('keeps Tab inside the panel: from the last control to the first, and Shift+Tab back', () => {
    renderPanel(true);
    const dialog = screen.getByRole('dialog');
    const title = screen.getByLabelText('Case title');
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    cancel.focus();
    fireEvent.keyDown(cancel, { key: 'Tab' });
    expect(document.activeElement).toBe(title);
    fireEvent.keyDown(title, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(cancel);
    // A focus left behind the panel is brought into it.
    document.getElementById('behind')!.focus();
    fireEvent.keyDown(document.body, { key: 'Tab' });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
});
