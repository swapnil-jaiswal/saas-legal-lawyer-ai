// The sample case through the real export path: the file name starts with SAMPLE, every page's header carries the
// sample line in the draft's own language, and an ordinary draft carries neither.
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, renderHook, waitFor } from '@testing-library/react';
import { ExportVerdict } from '../features/export/ExportChecks';
import { buildSampleBody } from '@arzi/core/sampleCase';
import { setParagraphBasis } from '@arzi/core/paragraphEdit';
import { paragraphLabels } from '@arzi/core/paragraphLabels';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { emptyMatter } from '@arzi/core/matterOps';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import { readZipEntry } from '../export/zip';
import { createExportDeps } from './exportDeps';
import { useExport } from './useExport';

afterEach(cleanup);

const AT = '2031-03-01T10:00:00.000Z';
const NOW = '2031-03-01T10:30:00.000Z';
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;

const runOf = (matter: ReturnType<typeof buildSampleBody> | ReturnType<typeof emptyMatter>, title: string) => {
  const saved: { bytes: Uint8Array; fileName: string }[] = [];
  const real = createExportDeps({ createUrl: () => 'blob:made-up', click: () => undefined, revokeUrl: () => undefined });
  const steps = { ...real, save: (file: { bytes: Uint8Array; fileName: string }) => { saved.push(file); } };
  const labels = paragraphLabels(matter, 'petition', template().numbering);
  const hook = renderHook(() => useExport({
    matter, title, labels, documentId: 'petition', onDocument: () => undefined, paperSize: 'legal',
    onPaperSize: () => undefined, citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
    now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps,
  }));
  return { hook, saved };
};

const textOf = async (bytes: Uint8Array, name: string): Promise<string> => {
  const raw = await readZipEntry(bytes, name, async () => new Uint8Array());
  return raw === null ? '' : new TextDecoder().decode(raw);
};

describe('the sample case through the real download', () => {
  it('is ready after its one sworn section gets a basis, and the download is named SAMPLE', async () => {
    const matter = setParagraphBasis(buildSampleBody('en', AT), 'verification', null, 'personal_knowledge');
    const { hook, saved } = runOf(matter, 'Sample: writ petition');
    expect(hook.result.current.gate.canExport).toBe(true);
    expect(hook.result.current.gate.items.filter((item) => item.status !== 'pass')).toEqual([]);
    const verdict = render(<ExportVerdict gate={hook.result.current.gate} notesCount={0} />);
    expect(verdict.getByText('Ready to download.')).toBeInTheDocument();
    verdict.unmount();
    expect(hook.result.current.fileNamePreview).toMatch(/^SAMPLE-/);
    await act(async () => { hook.result.current.onExport(); });
    await waitFor(() => { expect(saved).toHaveLength(1); });
    expect(saved[0]?.fileName).toMatch(/^SAMPLE-/);
    const bytes = saved[0]!.bytes;
    for (const part of ['word/header1.xml', 'word/header2.xml']) {
      const xml = await textOf(bytes, part);
      if (xml !== '') {
        expect(xml, part).toContain('SAMPLE, NOT FOR FILING');
        expect(xml, part).toContain('w:color w:val="808080"');
        expect(xml, part).toContain('w:sz w:val="40"');
      }
    }
    const documentXml = await textOf(bytes, 'word/document.xml');
    // Every section names a header, no first-page switch exists, and the mark is the first line of the body too.
    expect(documentXml).not.toContain('w:titlePg');
    expect(documentXml.match(/<w:sectPr>/g)?.length).toBeGreaterThan(0);
    expect(documentXml.match(/<w:headerReference /g)?.length).toBe(documentXml.match(/<w:sectPr>/g)?.length);
    expect(documentXml).toMatch(/^<\?xml[^>]*\?><w:document [^>]*><w:body><w:p>(?:(?!<\/w:p>).)*SAMPLE, NOT FOR FILING/);
  });

  it('writes the Hindi sample line in the header of a Hindi sample', async () => {
    const matter = setParagraphBasis(buildSampleBody('hi', AT), 'verification', null, 'personal_knowledge');
    const { hook, saved } = runOf(matter, 'नमूना: रिट याचिका');
    await act(async () => { hook.result.current.onExport(); });
    await waitFor(() => { expect(saved).toHaveLength(1); });
    const xml = await textOf(saved[0]!.bytes, 'word/header1.xml');
    expect(xml).toContain('नमूना, दाखिल करने के लिए नहीं');
  });

  it('is never in another paper: an ordinary draft has no sample line and no SAMPLE file name', async () => {
    const { hook, saved } = runOf(emptyMatter(), 'Ordinary draft');
    expect(hook.result.current.fileNamePreview).not.toMatch(/^SAMPLE/);
    const templateNow = hook.result.current.draftInput()?.build.template;
    expect(templateNow?.header?.lines ?? []).not.toContain('SAMPLE, NOT FOR FILING');
    // The ordinary template itself is untouched by the sample's own mark.
    expect(template().header?.lines ?? []).not.toContain('SAMPLE, NOT FOR FILING');
    void saved;
  });
});
