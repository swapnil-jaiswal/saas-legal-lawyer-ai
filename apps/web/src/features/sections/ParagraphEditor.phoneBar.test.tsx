// On a phone the paragraph box stops above the sticky bottom bar as well as above the keyboard:
// its last line must never sit under the bar (both with the keyboard closed and open).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ParagraphEditor, PHONE_QUERY, resetPendingParagraphEdits } from './ParagraphEditor';

const noop = (): void => undefined;
const paragraph = { id: 'f1', text: 'An invented fact.', factIds: [], basis: null };

interface Box { top: number }

describe('ParagraphEditor on a phone: the box stops above the bottom bar', () => {
  const had = window.matchMedia;
  const hadViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  const hadRect = HTMLTextAreaElement.prototype.getBoundingClientRect;
  const hadScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
  const viewport = { height: 844, offsetTop: 0, addEventListener: noop, removeEventListener: noop };
  const phoneMedia = (query: string): MediaQueryList => ({
    matches: query === PHONE_QUERY, media: query, onchange: null,
    addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop,
    dispatchEvent: () => false,
  });
  const boxRect: Box = { top: 107.5 };
  let nav: HTMLElement;

  const replaceRect = (el: HTMLElement, top: number): void => {
    el.getBoundingClientRect = () => ({
      top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}),
    });
  };

  const openBox = async (): Promise<HTMLTextAreaElement> => {
    const user = userEvent.setup();
    render(<ParagraphEditor sectionId="facts" paragraph={paragraph} label={undefined}
      render={(text: string) => text} disabled={false} onSave={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    return screen.getByRole('textbox');
  };

  const setup = (height: number, navTop: number, position = 'sticky'): void => {
    viewport.height = height;
    nav.style.position = position;
    replaceRect(nav, navTop);
  };

  beforeEach(() => {
    resetPendingParagraphEdits();
    window.matchMedia = phoneMedia;
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
    HTMLTextAreaElement.prototype.getBoundingClientRect = function rect(): DOMRect {
      const top = boxRect.top;
      return { top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) };
    };
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => 2000 });
    nav = document.createElement('nav');
    nav.className = 'app-layout__nav';
    document.body.appendChild(nav);
  });

  afterEach(() => {
    window.matchMedia = had;
    if (hadViewport === undefined) delete (window as unknown as { visualViewport?: unknown }).visualViewport;
    else Object.defineProperty(window, 'visualViewport', hadViewport);
    HTMLTextAreaElement.prototype.getBoundingClientRect = hadRect;
    if (hadScroll === undefined) delete (HTMLElement.prototype as unknown as { scrollHeight?: unknown }).scrollHeight;
    else Object.defineProperty(HTMLElement.prototype, 'scrollHeight', hadScroll);
    nav.remove();
  });

  it('keeps the box above the sticky bar at 390x844 (bar top 787, box top 107.5)', async () => {
    setup(844, 787);
    const box = await openBox();
    // Room is bar top 787 - box top 107.5 - 24 = 655.5, not 844 - 107.5 - 24 = 712.5.
    expect(box.style.height).toBe('655.5px');
  });

  it('keeps the box above the sticky bar with the keyboard open at 390x520 (bar top 463)', async () => {
    setup(520, 463);
    const box = await openBox();
    // Room is bar top 463 - box top 107.5 - 24 = 331.5, not 520 - 107.5 - 24 = 388.5.
    expect(box.style.height).toBe('331.5px');
  });

  it('does not shorten the box for a bar that is not stuck to the foot', async () => {
    setup(844, 787, 'static');
    const box = await openBox();
    expect(box.style.height).toBe('712.5px');
  });
});
