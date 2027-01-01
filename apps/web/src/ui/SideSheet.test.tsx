// The side sheet (decision 7/10, contract 4.12): closed it draws nothing; open it is a dialog named by its heading,
// the heading takes the focus, Escape closes only while focus is inside the sheet and not during IME composition,
// and the focus goes back to where it was before the sheet opened. Below 1024 px it is modal: aria-modal is true,
// the page behind is inert, Tab stays inside, and a sheet whose opener becomes hidden closes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useContext } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SheetFootContext, SideSheet } from './SideSheet';

const body = <p>Sheet body</p>;
const renderSheet = (open: boolean, onClose = vi.fn()) => {
  const view = render(
    <SideSheet open={open} title="Party" onClose={onClose} closeLabel="Close">{body}</SideSheet>,
  );
  return { view, onClose };
};

// jsdom's matchMedia answers true to every query; these stable lists make the tests narrow unless set wide.
const matchMediaFor = (wide: boolean) => {
  const lists = new Map<string, MediaQueryList>();
  const media = ((query: string): MediaQueryList => {
    const seen = lists.get(query);
    if (seen !== undefined) return seen;
    const list = {
      matches: wide && query === '(min-width: 1024px)',
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
    lists.set(query, list);
    return list;
  }) as typeof window.matchMedia;
  return media;
};
const NARROW_MATCH_MEDIA = matchMediaFor(false);
const WIDE_MATCH_MEDIA = matchMediaFor(true);
const ORIGINAL_MATCH_MEDIA = (window as unknown as Record<string, unknown>).matchMedia;
const stubWide = (wide: boolean): void => {
  (window as unknown as Record<string, unknown>).matchMedia = wide ? WIDE_MATCH_MEDIA : NARROW_MATCH_MEDIA;
};

beforeEach(() => {
  stubWide(false);
});

afterEach(() => {
  cleanup();
  (window as unknown as Record<string, unknown>).matchMedia = ORIGINAL_MATCH_MEDIA;
});

describe('SideSheet', () => {
  it('draws nothing while closed', () => {
    const { view } = renderSheet(false);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(view.container).toBeEmptyDOMElement();
  });

  it('gives children the foot element on the very first render, so content stands there from the first frame', () => {
    const seen: (HTMLElement | null)[] = [];
    const Probe = () => {
      const foot = useContext(SheetFootContext);
      seen.push(foot);
      return null;
    };
    render(
      <SideSheet open title="Party" onClose={vi.fn()} closeLabel="Close"><Probe /></SideSheet>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Party' });
    const foot = dialog.querySelector('.side-sheet__foot');
    expect(foot).not.toBeNull();
    expect(seen[0]).toBe(foot);
  });

  it('is a dialog named by its heading, which takes the focus; the Close button is at the top', () => {
    const { onClose } = renderSheet(true);
    const dialog = screen.getByRole('dialog', { name: 'Party' });
    // Below 1024 px (the default with no matchMedia) the sheet is modal: aria-modal is true and the page behind inert.
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const heading = screen.getByRole('heading', { level: 2, name: 'Party' });
    expect(dialog).toHaveAttribute('aria-labelledby', heading.id);
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(document.activeElement).toBe(heading);
    expect(screen.getByText('Sheet body')).toBeInTheDocument();
    const close = screen.getByRole('button', { name: 'Close' });
    expect(close).toHaveTextContent('Close');
    expect(close).toHaveStyle({ minHeight: '44px', minWidth: '44px' });
    // The Close button comes before the body in the sheet's own order: it sits at the top.
    const headingSection = heading.parentElement as HTMLElement;
    expect(headingSection.contains(close)).toBe(true);
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape while focus is inside the sheet, and does nothing on Escape while closed', () => {
    const closed = renderSheet(false);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(closed.onClose).not.toHaveBeenCalled();
    closed.view.unmount();

    const { onClose } = renderSheet(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ignores Escape when focus is outside the sheet, at either width', () => {
    const outside = document.createElement('button');
    outside.textContent = 'Outside';
    document.body.appendChild(outside);
    const narrow = renderSheet(true);
    outside.focus();
    fireEvent.keyDown(outside, { key: 'Escape' });
    expect(narrow.onClose).not.toHaveBeenCalled();
    narrow.view.unmount();

    stubWide(true);
    const wide = renderSheet(true);
    outside.focus();
    fireEvent.keyDown(outside, { key: 'Escape' });
    expect(wide.onClose).not.toHaveBeenCalled();
    wide.view.unmount();
    outside.remove();
  });

  it('never closes on Escape during IME composition', () => {
    const { onClose } = renderSheet(true);
    const heading = screen.getByRole('heading', { name: 'Party' });
    fireEvent.keyDown(heading, { key: 'Escape', isComposing: true });
    fireEvent.keyDown(heading, { key: 'Escape', keyCode: 229 });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(heading, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('makes the page behind inert below 1024 px and keeps Tab inside the sheet', () => {
    const onClose = vi.fn();
    const view = render(
      <>
        <main><button type="button">Behind</button></main>
        <SideSheet open title="Party" onClose={onClose} closeLabel="Close">
          <button type="button">First</button>
          <button type="button">Last</button>
        </SideSheet>
      </>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Party' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('inert');
    const close = screen.getByRole('button', { name: 'Close' });
    const first = screen.getByRole('button', { name: 'First' });
    const last = screen.getByRole('button', { name: 'Last' });
    // Last wraps to the first focusable control in the sheet (Close, at the top).
    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    // Shift+Tab at the first control wraps to the last.
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
    // Tab from outside the sheet enters at its first control.
    screen.getByRole('button', { name: 'Behind' }).focus();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    expect(first).toBeInTheDocument();

    view.rerender(<><main><button type="button">Behind</button></main></>);
    expect(main).not.toHaveAttribute('inert');
  });

  it('wraps Shift+Tab from the heading or the sheet itself to the last control', () => {
    render(
      <SideSheet open title="Party" onClose={vi.fn()} closeLabel="Close">
        <button type="button">First</button>
        <button type="button">Last</button>
      </SideSheet>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Party' });
    const heading = screen.getByRole('heading', { level: 2, name: 'Party' });
    const last = screen.getByRole('button', { name: 'Last' });
    heading.focus();
    expect(document.activeElement).toBe(heading);
    fireEvent.keyDown(heading, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
    dialog.focus();
    expect(document.activeElement).toBe(dialog);
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('is not modal on a wide screen: aria-modal is false and the page behind stays reachable', () => {
    stubWide(true);
    const view = render(
      <>
        <main><button type="button">Behind</button></main>
        <SideSheet open title="Party" onClose={vi.fn()} closeLabel="Close">{body}</SideSheet>
      </>,
    );
    expect(screen.getByRole('dialog', { name: 'Party' })).toHaveAttribute('aria-modal', 'false');
    expect(screen.getByRole('main')).not.toHaveAttribute('inert');
    view.unmount();
  });

  it('closes when its opener becomes hidden', async () => {
    const opener = document.createElement('button');
    opener.textContent = 'Open';
    document.body.appendChild(opener);
    opener.focus();
    const { view, onClose } = renderSheet(true);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Party' }));
    opener.hidden = true;
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    view.unmount();
    opener.remove();
  });

  it('gives the focus back to the element that had it before opening', async () => {
    const opener = document.createElement('button');
    opener.textContent = 'Open';
    document.body.appendChild(opener);
    opener.focus();
    const { view } = renderSheet(true);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Party' }));
    // The opener sits in the inert background while the modal sheet is open.
    expect(opener).toHaveAttribute('inert');
    view.rerender(
      <SideSheet open={false} title="Party" onClose={vi.fn()} closeLabel="Close">{body}</SideSheet>,
    );
    expect(opener).not.toHaveAttribute('inert');
    expect(document.activeElement).toBe(opener);
    opener.remove();
    cleanup();
  });

  it('returns focus to the opener after the inert blur a browser performs', () => {
    const realSet = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name: string, value: string) {
      if (name === 'inert') {
        const active = document.activeElement;
        if (active instanceof HTMLElement && active !== document.body && this.contains(active)) active.blur();
      }
      return realSet.call(this, name, value);
    };
    const opener = document.createElement('button');
    opener.textContent = 'Open';
    document.body.appendChild(opener);
    opener.focus();
    try {
      const view = render(
        <SideSheet open title="Party" onClose={vi.fn()} closeLabel="Close">
          <button type="button">First</button>
        </SideSheet>,
      );
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Party' }));
      view.rerender(
        <SideSheet open={false} title="Party" onClose={vi.fn()} closeLabel="Close">
          <button type="button">First</button>
        </SideSheet>,
      );
      expect(document.activeElement).toBe(opener);
    } finally {
      Element.prototype.setAttribute = realSet;
      opener.remove();
    }
  });

  it('gives the focus back when it is unmounted while open', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const { view } = renderSheet(true);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Party' }));
    view.unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('opens a second sheet over the first: only the top one is reachable, focused and closed by Escape', () => {
    const onCloseOne = vi.fn();
    const onCloseTwo = vi.fn();
    const one = (
      <SideSheet open title="One" closeLabel="Close" onClose={onCloseOne}>
        <button type="button">OneBtn</button>
      </SideSheet>
    );
    const two = (
      <SideSheet open title="Two" closeLabel="Close" onClose={onCloseTwo}>
        <button type="button">TwoBtn</button>
      </SideSheet>
    );
    const view = render(one);
    screen.getByRole('button', { name: 'OneBtn' }).focus();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'OneBtn' }));

    view.rerender(<>{one}{two}</>);
    const oneDialog = screen.getByRole('dialog', { name: 'One' });
    const oneBtn = within(oneDialog).getByRole('button', { name: 'OneBtn' });
    const twoDialog = screen.getByRole('dialog', { name: 'Two' });
    const twoBtn = within(twoDialog).getByRole('button', { name: 'TwoBtn' });
    expect(twoDialog).toHaveAttribute('aria-modal', 'true');
    expect(within(twoDialog).getByRole('heading', { level: 2, name: 'Two' })).toHaveFocus();
    expect(oneDialog.closest('[inert]')).not.toBeNull();
    expect(oneBtn.closest('[inert]')).not.toBeNull();
    // Tab belongs to the top sheet.
    twoBtn.focus();
    fireEvent.keyDown(twoBtn, { key: 'Tab' });
    expect(within(twoDialog).getByRole('button', { name: 'Close' })).toHaveFocus();
    // Escape closes only the top sheet.
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });
    expect(onCloseTwo).toHaveBeenCalledTimes(1);
    expect(onCloseOne).not.toHaveBeenCalled();

    view.rerender(one);
    expect(screen.getByRole('dialog', { name: 'One' }).closest('[inert]')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'One' })).toHaveFocus();
  });

  it('closes only once when a control inside handles Escape itself', () => {
    const onClose = vi.fn();
    render(
      <SideSheet open title="Party" onClose={onClose} closeLabel="Close">
        <button type="button" onKeyDown={(event) => {
          if (event.key === 'Escape') event.stopPropagation();
        }}>Inner</button>
      </SideSheet>,
    );
    const inner = screen.getByRole('button', { name: 'Inner' });
    fireEvent.keyDown(inner, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });
});

// The sheet's looks that the brief fixes: fixed to the inline-end edge on --card with a --line border, full width
// under 1024 px, and a 120-160 ms opening that is switched off under prefers-reduced-motion.
describe('sideSheet.css', () => {
  it('keeps the edge, colours, breakpoint and reduced motion the brief names', async () => {
    const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as { readFileSync(path: string): Uint8Array };
    const css = new TextDecoder('utf-8').decode(fs.readFileSync(`${process.cwd()}/apps/web/src/ui/sideSheet.css`));
    expect(css).toMatch(/\.side-sheet\s*\{[^}]*position:\s*fixed/);
    expect(css).toMatch(/\.side-sheet\s*\{[^}]*inset-inline-end:\s*0/);
    expect(css).toMatch(/\.side-sheet\s*\{[^}]*background:\s*var\(--card\)/);
    expect(css).toMatch(/\.side-sheet\s*\{[^}]*border-inline-start:\s*1px solid var\(--line\)/);
    expect(css).toMatch(/animation:\s*side-sheet-shadow-in 140ms/);
    // Nothing of the sheet moves while it opens, so a press in the first moments stays on its button.
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/translate|transform|clip-path|opacity/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.side-sheet\s*\{\s*animation:\s*none;/);
    expect(css).toMatch(/@media \(max-width: 1023\.98px\)\s*\{[\s\S]*?\.side-sheet/);
    // The Close button keeps a 44 px target.
    expect(css).toMatch(/\.side-sheet__close\s*\{[^}]*min-height:\s*44px/);
  });
});

describe('SideSheet closing onto a button that went off', () => {
  it('gives the focus to the heading above the button, never to nothing', () => {
    const Page = ({ open, busy }: { open: boolean; busy: boolean }) => (
      <>
        <div>
          <h2>The order and the facts</h2>
          <button type="button" disabled={busy}>Check what will be sent</button>
        </div>
        <SideSheet open={open} title="Preview" onClose={() => undefined} closeLabel="Close">{body}</SideSheet>
      </>
    );
    const view = render(<Page open={false} busy={false} />);
    screen.getByRole('button', { name: 'Check what will be sent' }).focus();
    view.rerender(<Page open busy={false} />);
    view.rerender(<Page open={false} busy />);
    expect(screen.getByRole('heading', { name: 'The order and the facts' })).toHaveFocus();
  });
});
