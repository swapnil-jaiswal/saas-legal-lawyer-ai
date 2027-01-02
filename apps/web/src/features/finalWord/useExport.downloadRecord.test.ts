// useExport's one Download notes the download record before the file reaches the browser, using the same test
// setup its existing tests use.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ExportGate } from '@arzi/core/export';
import type { CaseDocument } from '@arzi/core/document';
import { emptyMatter } from '@arzi/core/matterOps';
import type { RunExport } from '../../contract45';
import { writeZipStore } from '../../export/zip';
import { useExport } from '../../app/useExport';
import { downloadKey, forgetDownloads, sinceDownload } from './downloadRecord';

const NOW = '2026-12-12T10:00:00.000Z';
const passGate: ExportGate = { canExport: true, blockedBy: [], items: [] };
const encoder = new TextEncoder();
const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
  + '<w:p><w:r><w:t>Invented words.</w:t></w:r></w:p></w:body></w:document>';
const documentXml = encoder.encode(xml);
const zip = writeZipStore([{ name: 'word/document.xml', data: documentXml }]);

const stepsWith = (): Parameters<RunExport>[1] => ({
  gate: () => passGate,
  buildDocument: () => ({ kind: 'case-document', sections: [], warnings: [] } as unknown as CaseDocument),
  parts: () => new Map(),
  write: () => Uint8Array.from(zip),
  save: vi.fn(),
});

describe('useExport download record', () => {
  beforeEach(() => { forgetDownloads(); });

  it('notes the record on the Download and still saves the file', async () => {
    const steps = stepsWith();
    const { result } = renderHook(() => useExport({
      matter: emptyMatter(), title: 'Invented writ', draftId: 'draft-7', labels: new Map(),
      documentId: 'petition', onDocument: () => undefined, paperSize: 'A4', onPaperSize: () => undefined,
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
      now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps,
    }));
    await act(async () => { result.current.onExport(); });
    await waitFor(() => { expect(steps.save).toHaveBeenCalled(); });
    const parts = new Map<string, Uint8Array>([['word/document.xml', documentXml]]);
    expect(await sinceDownload(downloadKey('draft-7', 'petition'), parts)).toEqual({ kind: 'same', at: NOW });
  });

  it('keeps no record without the draft id, so two drafts of one title never share one', async () => {
    const steps = stepsWith();
    const { result } = renderHook(() => useExport({
      matter: emptyMatter(), title: 'Invented writ', labels: new Map(),
      documentId: 'petition', onDocument: () => undefined, paperSize: 'A4', onPaperSize: () => undefined,
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
      now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps,
    }));
    await act(async () => { result.current.onExport(); });
    await waitFor(() => { expect(steps.save).toHaveBeenCalled(); });
    const parts = new Map<string, Uint8Array>([['word/document.xml', documentXml]]);
    expect(await sinceDownload(downloadKey('Invented writ', 'petition'), parts)).toEqual({ kind: 'no_record' });
  });
});
