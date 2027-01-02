// Contract between the plumbing and the screen of the full final Word check (1.64.0). Lead-owned: no piece edits it.
// Everything runs in this browser: nothing is sent, logged or kept, except the download record (no text, this page
// only) described below.
import type { PackageParts, WordCompare } from '@arzi/core/wordFull/types';

/** Why a picked file was not read. */
export type FileRefusal =
  | 'too_large'   // over the import limit (the present 20 MB)
  | 'password'    // a locked file
  | 'old_doc'     // a Word 97-2003 .doc
  | 'pdf'         // a PDF: the check needs the .docx
  | 'damaged'     // not a zip, a zip whose directory cannot be read, or a main document that is not well-formed
  | 'no_document' // a zip without a Word document in it
  | 'empty'       // a Word file with no text in any part
  | 'not_read';   // the browser could not read the file at all

/** The edited file as the web side unzipped it, or why it was not read. */
export type EditedPackage = { parts: PackageParts } | { refusal: FileRefusal };

/** The draft's own file, written in memory now by the app's own export, or why it could not be written. */
export type DraftPackage = { parts: PackageParts } | { refusal: 'no_template' | 'not_read' | 'hidden_name' };

/** What the download record says about the draft since its last download in this page. */
export type SinceDownload =
  | { kind: 'same'; at: string }       // the draft would write the same file as the one downloaded at `at`
  | { kind: 'changed'; at: string }    // the draft changed in the app after the download at `at`
  | { kind: 'no_record' };             // no download of this draft in this page

/**
 * The outcome of one check. 'result' holds the comparison; 'could_not' is an internal error (never an empty result);
 * 'too_long' when the two files together pass the measured limit; 'stopped' when the advocate pressed Stop.
 */
export type FullCheckOutcome =
  | { kind: 'result'; result: WordCompare; ms: number }
  | { kind: 'could_not' }
  | { kind: 'too_long' }
  | { kind: 'stopped' };

export interface FullCheckProgress {
  /** 'reading_draft' | 'reading_file' | 'comparing' */
  step: 'reading_draft' | 'reading_file' | 'comparing';
}

/** Runs both readings and the comparison off the page's own thread when a Worker can be made, else in slices. */
export type RunFullCheck = (
  draft: PackageParts,
  file: PackageParts,
  options: { signal: AbortSignal; onProgress?: (progress: FullCheckProgress) => void },
) => Promise<FullCheckOutcome>;

/** The panel's inputs, handed over by DraftTools. */
export interface FullCheckPanelProps {
  readFile(file: File): Promise<EditedPackage>;
  readDraft(): Promise<DraftPackage>;
  /** The download record's word on this draft, asked when a check starts. */
  sinceDownload(draft: PackageParts): Promise<SinceDownload>;
  run: RunFullCheck;
  /** The document of the draft the file is set beside, when the draft has more than one. */
  comparedWith?: string;
  /** A stable key for the draft text: the draft is written again only when it changes. */
  draftKey?: string;
  onClose(): void;
}

/** The sum of both files' bytes above which the check says "too long to compare here". Set after measuring. */
export const TOO_LONG_BYTES = 12 * 1024 * 1024;
