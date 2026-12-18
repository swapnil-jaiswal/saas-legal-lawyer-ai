// The export file name, in the preview and on the downloaded file, carries the Indian calendar day whatever time
// zone the computer keeps. Between 00:00 and 05:30 IST the UTC day is still yesterday.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ExportGate } from '@arzi/core/export';
import type { CaseDocument } from '@arzi/core/document';
import { emptyMatter } from '@arzi/core/matterOps';
import type { RunExport } from '../contract45';
import { exportFileName } from '../export/download';
import { useExport } from './useExport';

const inZone = <T,>(zone: string, run: () => T): T => {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    return run();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
};

afterEach(cleanup);

const passGate: ExportGate = { canExport: true, blockedBy: [], items: [] };

const stepsFor = (): { steps: Parameters<RunExport>[1]; save: ReturnType<typeof vi.fn> } => {
  const save = vi.fn();
  const steps: Parameters<RunExport>[1] = {
    gate: () => passGate,
    buildDocument: () => ({ kind: 'case-document', sections: [], warnings: [] } as unknown as CaseDocument),
    parts: () => new Map(),
    write: () => new Uint8Array([1, 2, 3]),
    save,
  };
  return { steps, save };
};

const mount = (now: () => string, steps: Parameters<RunExport>[1]) => renderHook(() => useExport({
  matter: emptyMatter(), title: 'Invented writ', labels: new Map(), documentId: 'petition',
  onDocument: () => undefined, paperSize: 'A4', onPaperSize: () => undefined,
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
  now, newId: () => 'n1', onBackup: () => undefined, steps,
}));

describe.each(['UTC', 'America/New_York'])('useExport file date in machine zone %s', (zone) => {
  it('shows the Indian day in the file name preview across Indian midnight', () => {
    inZone(zone, () => {
      const { steps } = stepsFor();
      const before = mount(() => '2026-12-14T18:29:59.000Z', steps);
      expect(before.result.current.fileNamePreview).toBe(exportFileName('Invented writ', 'petition', '2026-12-14'));
      before.unmount();

      const after = mount(() => '2026-12-14T18:30:00.000Z', steps);
      expect(after.result.current.fileNamePreview).toBe(exportFileName('Invented writ', 'petition', '2026-12-15'));
    });
  });

  it('gives the downloaded file the Indian day, not the UTC day', async () => {
    await inZone(zone, async () => {
      const { steps, save } = stepsFor();
      const { result } = mount(() => '2026-12-14T18:30:00.000Z', steps);
      await act(async () => { result.current.onExport(); });
      await waitFor(() => { expect(save).toHaveBeenCalledTimes(1); });
      expect(save.mock.calls[0]?.[0]).toMatchObject({
        fileName: exportFileName('Invented writ', 'petition', '2026-12-15'),
      });
    });
  });
});
