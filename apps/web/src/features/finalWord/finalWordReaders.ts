// The two readers of the final Word file check. Both texts come out of the same reader of .docx files, so the draft
// and the edited file are read the same way. Everything stays in this browser: nothing is saved, sent or logged.
import type { RunExport } from '../../contract45';
import { createExportDeps, readImportText, readPickedFile } from '../../app/exportDeps';
import { runExport } from '../../export/runExport';

type ExportInput = Parameters<RunExport>[0];

const textOf = async (bytes: Uint8Array): Promise<string | null> => {
  const read = await readImportText({ fileName: 'file.docx', mime: null, bytes, pasted: null });
  return read.messageKey === 'imported' ? read.text : null;
};

/** The words of the file the advocate picked, or null when it is too large or can't be read. */
export const readEditedFile = async (file: File): Promise<string | null> => {
  const picked = await readPickedFile(file);
  return 'tooLarge' in picked || picked.bytes === null ? null : textOf(picked.bytes);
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
