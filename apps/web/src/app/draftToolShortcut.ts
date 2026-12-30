// The small tools of an open draft, offered as links under the download receipt. The header menu registers the
// opener and the tools it holds, so the receipt can open the same panel without knowing the workspace. A receipt
// that is already on screen follows the registration as it changes.
export type ReceiptTool = 'hearing_sheet' | 'final_word' | 'client_questions';

interface Registration {
  open(tool: ReceiptTool): void;
  tools: readonly ReceiptTool[];
  /** The header the menu belongs to, when it lies inside one: a detached header means the workspace has closed. */
  host: Element | null;
}

const RECEIPT_TOOLS: readonly ReceiptTool[] = ['hearing_sheet', 'final_word', 'client_questions'];

const isReceiptTool = (tool: string): tool is ReceiptTool =>
  RECEIPT_TOOLS.includes(tool as ReceiptTool);

let current: Registration | null = null;
let snapshot: readonly ReceiptTool[] | null = null;
const listeners = new Set<() => void>();

const sameTools = (a: readonly ReceiptTool[] | null, b: readonly ReceiptTool[] | null): boolean =>
  a === b || (a !== null && b !== null && a.length === b.length && a.every((tool, i) => tool === b[i]));

// A registration made inside a header stays valid while that header is in the page; once the workspace closes the
// header is gone with it and the old opener is dropped rather than called on a draft that is no longer open.
const live = (): Registration | null => {
  if (current !== null && current.host !== null && !current.host.isConnected) current = null;
  return current;
};

const publish = (): void => {
  const next = live()?.tools ?? null;
  if (sameTools(snapshot, next)) return;
  snapshot = next;
  for (const listener of [...listeners]) listener();
};

/** Tells a mounted receipt to read the tools again; returns the cleanup. */
export const subscribeDraftToolShortcuts = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** Keeps the open-tool entry and the tools on offer; the returned cleanup clears only this entry. */
export const registerDraftToolShortcut = (
  open: (tool: ReceiptTool) => void,
  tools: readonly string[],
  host: Element | null = null,
): (() => void) => {
  const entry: Registration = { open, tools: tools.filter(isReceiptTool), host };
  current = entry;
  publish();
  return () => {
    if (current === entry) {
      current = null;
      publish();
    }
  };
};

/** Opens a small tool from a link under the receipt; does nothing when the workspace has none. */
export const openDraftToolShortcut = (tool: ReceiptTool): void => {
  live()?.open(tool);
};

/** The receipt tools the open workspace holds, or null when no workspace registered them. */
export const registeredReceiptTools = (): readonly ReceiptTool[] | null => {
  const next = live()?.tools ?? null;
  if (!sameTools(snapshot, next)) snapshot = next;
  return snapshot;
};
