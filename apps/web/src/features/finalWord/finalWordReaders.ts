// The two readers of the final Word file check. Both texts come out of the same reader of .docx files, so the draft
// and the edited file are read the same way. Everything stays in this browser: nothing is saved, sent or logged.
import type { RunExport } from '../../contract45';
import { createExportDeps, readFinalWordText, readPickedFile } from '../../app/exportDeps';
import { runExport } from '../../export/runExport';

type ExportInput = Parameters<RunExport>[0];

const textOf = async (bytes: Uint8Array): Promise<string | null> => {
  const read = await readFinalWordText({ fileName: 'file.docx', mime: null, bytes, pasted: null });
  // A valid Word file with an empty body is read as empty text, so the comparison can say it does not look like the draft.
  return read.messageKey === 'imported' || read.messageKey === 'empty' ? read.text : null;
};

const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];
const startsWithOle = (bytes: Uint8Array): boolean =>
  bytes.length >= OLE_MAGIC.length && OLE_MAGIC.every((byte, i) => bytes[i] === byte);

/** Why the picked file was not read: over the import limit, locked by a password, or no words came out of it. */
export type EditedRead = { text: string } | { refusal: 'too_large' | 'password' | 'not_read' };

/** The words of the file the advocate picked, or the reason it was not read. */
export const readEditedFile = async (file: File): Promise<EditedRead> => {
  const picked = await readPickedFile(file);
  if ('tooLarge' in picked) return { refusal: 'too_large' };
  if (picked.bytes === null) return { refusal: 'not_read' };
  if (startsWithOle(picked.bytes)) return { refusal: 'password' };
  const text = await textOf(picked.bytes);
  return text === null ? { refusal: 'not_read' } : { text };
};

/**
 * The words the draft's own Word file would hold now. The file is written in memory only: the download checks do not
 * stop it, because nothing leaves the draft here, and no download is offered.
 */
export const readDraftAsFile = async (
  input: ExportInput,
  steps: Parameters<RunExport>[1] = createExportDeps({ createUrl: () => '', click: () => undefined, revokeUrl: () => undefined }),
): Promise<string | null> => {
  const made: { bytes: Uint8Array | null } = { bytes: null };
  const outcome = await runExport(input, {
    ...steps,
    gate: () => ({ canExport: true, items: [], blockedBy: [] }),
    save: (file) => { made.bytes = file.bytes; },
  });
  return outcome.ok && made.bytes !== null ? textOf(made.bytes) : null;
};
