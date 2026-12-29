// One stack of open modal layers (a modal side sheet, the name questions card, the first-use dictation notice).
// Only the top layer is reachable: everything outside it is inert, it takes the focus to its heading, and Escape and
// Tab belong to it alone. Closing it makes the layer below reachable with its own inert background and gives that
// layer its focus back; when the last layer closes, the focus returns to the element that had it before it opened.

export interface ModalLayer {
  /** The root element of the layer, the one that stays reachable while it is on top. */
  element: HTMLElement;
  /** The heading that takes the focus when the layer opens or comes back to the top. */
  heading(): HTMLElement | null;
  /**
   * Open behind the layer that already stands in front (a sheet that appears under a dialog outside this stack),
   * without taking the focus from it; it comes to the top when that layer closes.
   */
  behindTop?: boolean;
  /**
   * The layer stays in front of any layer opened while it is open (the name questions card): a sheet that opens then
   * goes below it, takes no focus and comes to the top when this layer closes.
   */
  staysInFront?: boolean;
  /** Where the focus goes when the last layer closes; by default the element that had it before opening. */
  restoreFocus?(opener: HTMLElement | null): void;
}

interface Entry extends ModalLayer {
  opener: HTMLElement | null;
}

export interface ModalHandle {
  /** Pops the layer; calling it again changes nothing. */
  close(): void;
  /** The element that had the focus when the layer opened. */
  opener(): HTMLElement | null;
}

const stack: Entry[] = [];
let inerted: HTMLElement[] = [];

const applyInert = (): void => {
  for (const element of inerted) element.removeAttribute('inert');
  inerted = [];
  const top = stack[stack.length - 1];
  if (top === undefined) return;
  let node: HTMLElement | null = top.element;
  while (node !== null && node !== document.body && node.parentElement !== null) {
    const parent: HTMLElement = node.parentElement;
    for (const sibling of Array.from(parent.children)) {
      if (sibling === node || !(sibling instanceof HTMLElement)) continue;
      if (sibling.hasAttribute('aria-live')) continue;
      if (!sibling.hasAttribute('inert')) {
        sibling.setAttribute('inert', '');
        inerted.push(sibling);
      }
    }
    node = parent;
  }
};

export function pushModalLayer(layer: ModalLayer): ModalHandle {
  const active = document.activeElement;
  let opener = active instanceof HTMLElement && active !== document.body ? active : null;
  // A layer opened while one that stays in front is open goes just below it, whatever holds the focus.
  let cardAt = -1;
  for (let at = stack.length - 1; at >= 0; at -= 1) {
    if (stack[at]!.staysInFront === true) {
      cardAt = at;
      break;
    }
  }
  const behindCard = layer.staysInFront !== true && cardAt >= 0;
  const behindTop = layer.behindTop === true && stack.length > 0;
  const behind = behindCard || behindTop;
  const frontAt = behindCard ? cardAt : behindTop ? stack.length - 1 : -1;
  // Its opener is the one before the front layer opened: what had the focus inside that layer goes away with it.
  if (frontAt >= 0) opener = stack[frontAt]!.opener;
  const entry: Entry = { ...layer, opener };
  if (behind) stack.splice(frontAt, 0, entry);
  else stack.push(entry);
  applyInert();
  if (!behind) entry.heading()?.focus();
  let closed = false;
  return {
    opener: () => entry.opener,
    close: () => {
      if (closed) return;
      closed = true;
      const at = stack.indexOf(entry);
      if (at < 0) return;
      const wasTop = at === stack.length - 1;
      stack.splice(at, 1);
      applyInert();
      if (!wasTop) return;
      const next = stack[stack.length - 1];
      if (next !== undefined) {
        next.heading()?.focus();
        return;
      }
      if (entry.restoreFocus !== undefined) entry.restoreFocus(entry.opener);
      else if (entry.opener !== null && entry.opener.isConnected) entry.opener.focus();
    },
  };
}

/** Whether this layer is the top one; only the top layer handles Escape and Tab. */
export const isTopModalLayer = (element: HTMLElement | null): boolean =>
  element !== null && stack.length > 0 && stack[stack.length - 1]!.element === element;
