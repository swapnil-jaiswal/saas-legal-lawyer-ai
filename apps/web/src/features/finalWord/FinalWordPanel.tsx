import type { FC } from 'react';

export interface FinalWordPanelProps {
  /** The text of the edited file, one paragraph a line, or null when it can't be read. */
  readFile(file: File): Promise<string | null>;
  /** The text of the open draft as its Word file would hold it, read by the same reader, or null when it failed. */
  readDraft(): Promise<string | null>;
  onClose(): void;
}

export const FinalWordPanel: FC<FinalWordPanelProps> = () => null;
