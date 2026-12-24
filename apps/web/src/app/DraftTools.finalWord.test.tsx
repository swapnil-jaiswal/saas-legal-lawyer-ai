// The final Word check opened inside the tools panel. Every name and number is invented.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MatterBodyV1, Paragraph } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { parseCourtTemplate, unconfirmedPaths } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { translate } from '@arzi/core/i18n';
import type { RunExport } from '../contract45';
import { createExportDeps } from './exportDeps';
import { runExport } from '../export/runExport';
import { UiLangProvider } from '../i18n/language';
import { DraftToolPanel } from './DraftTools';

const NOW = '2030-12-12T10:00:00.000Z';
const parsed = parseCourtTemplate(COURT_TEMPLATE_DATA[0]);
if (!parsed.ok) throw new Error('template');
const TEMPLATE = parsed.template;
const matter = (amount: string): MatterBodyV1 => ({ ...emptyMatter(), sections: { facts: {
  sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs: [
    { id: 'f1', text: 'The shop stands in an invented lane.', factIds: [], basis: 'records' },
    { id: 'f2', text: `The fee paid was ${amount}.`, factIds: [], basis: 'records' },
  ].map((p): Paragraph => ({ ...p, factIds: [], basis: 'records' })) }] } } });
const unconfirmed = unconfirmedPaths(TEMPLATE);
const inputFor = (m: MatterBodyV1): Parameters<RunExport>[0] => {
  let n = 0;
  return {
    gateInput: { matter: m, template: TEMPLATE, unconfirmed, citationGate: { allowed: false, blocking: [], unlisted: 1 },
      annexures: { items: [], complete: true }, importPending: true, defects: [] },
    fileName: 'invented.docx',
    build: { matter: m, document: 'petition', template: TEMPLATE, usedFallback: false, unconfirmed, paperSize: 'legal',
      title: 'Invented writ', labels: new Map([['f1', '1'], ['f2', '2']]),
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
      now: NOW, newId: () => `n${(n += 1)}` },
  };
};
const editedFile = async (): Promise<File> => {
  let bytes: Uint8Array | null = null;
  await runExport(inputFor(matter('Rs. 7,000/-')), {
    ...createExportDeps({ createUrl: () => '', click: () => undefined, revokeUrl: () => undefined }),
    gate: () => ({ canExport: true, items: [], blockedBy: [] }),
    save: (file) => { bytes = file.bytes; },
  });
  if (bytes === null) throw new Error('no file');
  return new File([bytes as Uint8Array<ArrayBuffer>], 'edited.docx');
};
const steps = () => createExportDeps({ createUrl: () => '', click: () => undefined, revokeUrl: () => undefined });
const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);

const panel = (m: MatterBodyV1) => (
  <UiLangProvider value="en">
    <DraftToolPanel t={t} tool="final_word" matter={m} title="Invented writ" court="Invented Court" nextDate={null}
      orderNote="" annexureLabelOf={(k) => `Annexure ${k}`} draftInput={() => inputFor(m)} steps={steps()}
      savePdf={vi.fn()} onFieldValues={vi.fn()} onClose={vi.fn()} />
  </UiLangProvider>
);

afterEach(cleanup);

describe('the final Word check in the tools panel', () => {
  it('keeps the report on a redraw that changes nothing, and clears it when the draft text really changes', async () => {
    const file = await editedFile();
    const first = panel(matter('Rs. 5,000/-'));
    const { rerender } = render(first);
    fireEvent.change(screen.getByLabelText('Word file (.docx)'), { target: { files: [file] } });
    const host = screen.getByTestId('draft-tool');
    await waitFor(() => expect(host).toHaveTextContent('Amount not in the draft: Rs. 7,000'), { timeout: 10_000 });

    // A redraw that changes nothing: the panel makes its reader anew, but the draft is the same.
    rerender(panel(matter('Rs. 5,000/-')));
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    expect(screen.getByTestId('draft-tool')).toHaveTextContent('Amount not in the draft: Rs. 7,000');
    expect(screen.getByTestId('draft-tool')).not.toHaveTextContent('The draft changed');

    // A real change of the draft text clears the report and asks to check again.
    rerender(panel(matter('Rs. 6,000/-')));
    await waitFor(() => {
      expect(screen.getByTestId('draft-tool')).not.toHaveTextContent('Amount not in the draft: Rs. 7,000');
      expect(screen.getByTestId('draft-tool')).toHaveTextContent('The draft changed. Check the file again.');
    }, { timeout: 10_000 });
  });
});
