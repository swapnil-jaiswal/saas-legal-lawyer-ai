// A sheet at the side of the screen (480 px for a party, 640 px for the confirmation); full width on a phone.
// It is fixed to the inline-end edge and runs the full height under the app bar, scrolling inside. On open the heading
// takes the focus, Escape closes while focus is inside the sheet and not during IME composition, and on close the
// focus goes back to the element that had it before opening.
// Below 1024 px the sheet is modal: aria-modal is true, everything behind it is inert, Tab stays inside, and a sheet
// whose opener becomes hidden closes. On a wide screen it is not modal and the page behind stays reachable.
// Below 1024 px the sheet also covers the whole screen, so it adds one history entry: the phone's Back closes it as its
// Close button does, and the page behind stays as it was.
// A sheet has a foot outside its scrolling body: content that must stay in reach (the send sheet's buttons) is drawn
// there through SheetFootContext, so it never covers what scrolls above it.
import { createContext, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { pushSheetEntry } from '../app/navHistory';
import { useWide } from './useWide';
import './sideSheet.css';

/** The element at the foot of the open sheet, outside its scrolling body; null outside a sheet. */
export const SheetFootContext = createContext<HTMLElement | null>(null);

export interface SideSheetProps {
  open: boolean;
  title: ReactNode;
  onClose(): void;
  /** Width on a wide screen, in px. Default 480. */
  width?: number;
  /** The id of the sheet itself, so a trigger can point at it with aria-controls. */
  id?: string;
  closeLabel: string;
  children: ReactNode;
}

const closeStyle: CSSProperties = { flex: '0 0 auto', minHeight: 44, minWidth: 44, padding: '8px 12px' };
// The foot holds nothing of its own: empty, it takes no room; what is drawn into it brings its own border and padding.
const footStyle: CSSProperties = { flex: '0 0 auto', minWidth: 0, maxWidth: '100%' };

const FOCUSABLE = 'a[href], area[href], button, input, select, textarea, [tabindex], [contenteditable="true"]';

const isHiddenElement = (element: HTMLElement): boolean => {
  if (element.hidden || element.closest('[hidden]') !== null) return true;
  const style = window.getComputedStyle(element);
  return style.display === 'none' || style.visibility === 'hidden';
};

const focusableIn = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) =>
    element.tabIndex >= 0 && !element.hasAttribute('disabled') && element.getAttribute('aria-hidden') !== 'true' &&
    !isHiddenElement(element));

/**
 * Gives the focus back to the opener. An opener that went off while the sheet was open (Confirm and send turns the
 * button that opened the preview off until the answer is in) cannot take it: the nearest heading above it does.
 */
const returnFocus = (opener: HTMLElement): void => {
  if (!opener.matches(':disabled')) {
    opener.focus();
    return;
  }
  for (let node = opener.parentElement; node !== null && node !== document.body; node = node.parentElement) {
    const heading = node.querySelector<HTMLElement>('h1, h2, h3');
    if (heading === null) continue;
    heading.tabIndex = -1;
    heading.focus();
    return;
  }
};

/** Whether the opener has gone: removed, marked hidden, styled out, or laid out with no box at all. */
const openerIsHidden = (opener: HTMLElement): boolean => {
  if (!document.contains(opener) || isHiddenElement(opener)) return true;
  // jsdom has no layout (every box is empty), so only a real browser can be asked whether the box is gone.
  const layoutExists = document.documentElement.getClientRects().length > 0;
  return layoutExists && opener.getClientRects().length === 0;
};

export function SideSheet({ open, title, onClose, width = 480, id, closeLabel, children }: SideSheetProps) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const inertedRef = useRef<HTMLElement[]>([]);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const wide = useWide();
  // Top of the sheet in the viewport: the bottom of the app bar, measured when the sheet opens. Without an app bar
  // (or without layout, as in jsdom) it starts at the top of the window.
  const [top, setTop] = useState(0);
  const [foot, setFoot] = useState<HTMLDivElement | null>(null);

  // Below 1024 px the open sheet has its own history entry: Back closes it and goes nowhere else. Closed any other way,
  // the entry is stepped back over, so the trail keeps no dead step.
  useEffect(() => {
    if (!open || wide) return undefined;
    return pushSheetEntry(() => onCloseRef.current());
  }, [open, wide]);

  // The element that held the focus before the sheet opened gets it back when the sheet closes or unmounts.
  // This runs before the inert effect below: a browser blurs the focused element when its ancestor turns inert, so
  // the opener must be read while it still holds the focus. A dialog already standing in front of the sheet keeps the
  // focus: the sheet takes no opener from it and does not pull the focus away.
  useEffect(() => {
    if (!open) return undefined;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const inFront = active !== null && active !== document.body
      && sheetRef.current?.contains(active) !== true
      && active.closest('[role="dialog"][aria-modal="true"]') !== null;
    const opener = inFront ? null : active;
    openerRef.current = opener;
    const bar = document.querySelector('.app-layout__header');
    const bottom = bar === null ? 0 : Math.round(bar.getBoundingClientRect().bottom);
    setTop(Math.max(0, bottom));
    if (!inFront) headingRef.current?.focus();
    return () => {
      // The background must be focusable again before the focus returns to the opener.
      for (const element of inertedRef.current) element.removeAttribute('inert');
      inertedRef.current = [];
      if (opener !== null && document.contains(opener)) returnFocus(opener);
      openerRef.current = null;
    };
  }, [open]);

  // Below 1024 px everything behind the modal sheet is inert: every sibling branch from the sheet up to <body>.
  // A branch that was already inert is left alone, and a modal dialog standing beside the sheet (a card in front of
  // it) is not behind the sheet and stays as it is.
  useEffect(() => {
    if (!open || wide) return undefined;
    const sheet = sheetRef.current;
    if (sheet === null) return undefined;
    const changed: HTMLElement[] = [];
    let node: HTMLElement | null = sheet;
    while (node !== null && node !== document.body && node.parentElement !== null) {
      const parent: HTMLElement = node.parentElement;
      for (const sibling of Array.from(parent.children)) {
        if (sibling === node || !(sibling instanceof HTMLElement)) continue;
        if (sibling.matches('[role="dialog"][aria-modal="true"]')) continue;
        if (!sibling.hasAttribute('inert')) {
          sibling.setAttribute('inert', '');
          changed.push(sibling);
        }
      }
      node = parent;
    }
    inertedRef.current = changed;
    return () => {
      for (const element of changed) element.removeAttribute('inert');
      inertedRef.current = [];
    };
  }, [open, wide]);

  // A sheet whose opener becomes hidden closes: the anchor on the page is gone, so the sheet cannot return to it.
  useEffect(() => {
    if (!open) return undefined;
    const check = (): void => {
      const opener = openerRef.current;
      if (opener !== null && openerIsHidden(opener)) onCloseRef.current();
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['hidden', 'style', 'class', 'inert', 'aria-hidden'],
    });
    window.addEventListener('resize', check);
    check();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', check);
    };
  }, [open]);

  // Escape closes only while focus is inside the sheet, and never during IME composition. Below 1024 px Tab stays
  // inside the sheet. The listener is on the document in the bubble phase, so a control inside the sheet that
  // handles Escape itself (the send preview's Cancel) can stop the event and closes only once.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      const sheet = sheetRef.current;
      if (sheet === null) return;
      const active = document.activeElement;
      const inside = active instanceof HTMLElement && sheet.contains(active);
      if (event.key === 'Escape') {
        if (event.isComposing || event.keyCode === 229 || !inside) return;
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab' && !wide) {
        const items = focusableIn(sheet);
        if (items.length === 0) {
          event.preventDefault();
          sheet.focus();
          return;
        }
        const first = items[0]!;
        const last = items[items.length - 1]!;
        if (!inside) {
          event.preventDefault();
          first.focus();
        } else if (event.shiftKey && (active === first || items.indexOf(active as HTMLElement) === -1)) {
          // Focus on the heading or the sheet itself (inside, but not in the tab order) counts as the first item.
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, wide]);

  if (!open) return null;
  return (
    <div
      ref={sheetRef}
      id={id}
      role="dialog"
      aria-modal={wide ? 'false' : 'true'}
      aria-labelledby={headingId}
      tabIndex={-1}
      className="side-sheet"
      style={{ top, width: wide ? `min(${width}px, 100vw)` : '100%', maxWidth: '100vw' }}
    >
      <div className="side-sheet__bar">
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className="side-sheet__title">{title}</h2>
        <button type="button" className="side-sheet__close" style={closeStyle} onClick={onClose}>{closeLabel}</button>
      </div>
      <SheetFootContext.Provider value={foot}>
        <div className="side-sheet__body">{children}</div>
      </SheetFootContext.Provider>
      <div ref={setFoot} className="side-sheet__foot" style={footStyle} />
    </div>
  );
}
