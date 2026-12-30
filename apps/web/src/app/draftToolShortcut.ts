// The small tools of an open draft, offered as links under the download receipt. The header menu registers the
// opener and the tools it holds, so the receipt can open the same panel without knowing the workspace.
export type ReceiptTool = 'hearing_sheet' | 'final_word' | 'client_questions';

interface Registration {
  open(tool: ReceiptTool): void;
  tools: readonly ReceiptTool[];
}

const RECEIPT_TOOLS: readonly ReceiptTool[] = ['hearing_sheet', 'final_word', 'client_questions'];

const isReceiptTool = (tool: string): tool is ReceiptTool =>
  RECEIPT_TOOLS.includes(tool as ReceiptTool);

let current: Registration | null = null;

/** Keeps the open-tool entry and the tools on offer; the returned cleanup clears only this entry. */
export const registerDraftToolShortcut = (
  open: (tool: ReceiptTool) => void,
  tools: readonly string[],
): (() => void) => {
  const entry: Registration = { open, tools: tools.filter(isReceiptTool) };
  current = entry;
  return () => {
    if (current === entry) current = null;
  };
};

/** Opens a small tool from a link under the receipt; does nothing when the workspace has none. */
export const openDraftToolShortcut = (tool: ReceiptTool): void => {
  current?.open(tool);
};

/** The receipt tools the open workspace holds, or null when no workspace registered them. */
export const registeredReceiptTools = (): readonly ReceiptTool[] | null => current?.tools ?? null;
