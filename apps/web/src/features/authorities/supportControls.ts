// The paid checks are pressed, never automatic: the panel offers one button for a single citation,
// one for all of them, and a plain view of the exact masked text that would be sent.
// These fields are optional so the panel still renders with CitationCheckPanelProps alone; the
// workspace (MatterWorkspace.tsx) passes them from useAuthorities.
export type SupportPreview = { ok: true; text: string } | { ok: false; message: string };

export interface SupportControls {
  /** Ask the model whether this passage supports the claim. Only this occurrence is checked. */
  onCheckSupport?(key: string): void;
  /** Ask for every occurrence at once. */
  onCheckAll?(): void;
  /** The exact body that a support check would send, already masked; shown by "See what is sent". */
  supportPreview?(key: string): SupportPreview;
  /** True while a paid check runs. */
  supportBusy?: boolean;
}
