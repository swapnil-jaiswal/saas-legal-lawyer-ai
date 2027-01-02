// The small tools beside an open draft: the hearing sheet, the check of the final Word file, the questions for the
// client, the scans for filing and the vakalatnama. Each has a switch of its own, off by default, and then neither its
// button nor its panel is drawn. All of them read the draft in this browser and write nothing, except the vakalatnama,
// which keeps its own typed particulars in the draft.
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import type { DocumentId, MatterBodyV1 } from '@arzi/core/matter';
import type { DocTypeId } from '@arzi/core/doctype';
import { definitionFor } from '@arzi/core/buildDocument';
import { buildPart } from '@arzi/core/parts';
import type { IsoDate } from '@arzi/core/types';
import { buildVakalatnama } from '@arzi/core/vakalatnama/build';
import { readVakalatnamaFields, vakalatnamaClients, vakalatnamaGaps, vakalatnamaRoleNotChosen, writeVakalatnamaField } from '@arzi/core/vakalatnama/fields';
import type { RunExport } from '../contract45';
import type { T } from '../contractNext';
import { runExport } from '../export/runExport';
import { readHindiLinesSetting } from './hindiLinesSetting';
import { ClientQuestionsPanel } from '../features/clientQuestions/ClientQuestionsPanel';
import { readClientQuestionsSetting } from '../features/clientQuestions/clientQuestionsSetting';
import { FinalWordPanel } from '../features/finalWord/FinalWordPanel';
import { downloadKey, sinceDownload } from '../features/finalWord/downloadRecord';
import { runFullCheck } from '../features/finalWord/fullCheck';
import { readDraftPackage, readEditedPackage } from '../features/finalWord/packages';
import { readFinalWordSetting } from '../features/finalWord/finalWordSetting';
import { HearingSheetPanel } from '../features/hearingSheet/HearingSheetPanel';
import { readHearingSheetSetting } from '../features/hearingSheet/hearingSheetSetting';
import { readScansSetting } from '../features/scans/scansSetting';
import { VakalatnamaPanel } from '../features/vakalatnama/VakalatnamaPanel';
import type { VakalatnamaCore, VakalatnamaSaveResult } from '../features/vakalatnama/VakalatnamaPanel';
import { readNewPapersSetting, readReadyPapersSetting, readTryPapersSetting } from '../features/vakalatnama/vakalatnamaSetting';
import type { ScansPanelProps } from '../scans/contractScans';

// The scans tool is large and seldom used, so it is fetched when it is opened. A failed fetch says so in its place and
// never takes the draft down with it.
const ScansNotLoaded: FC<ScansPanelProps> = ({ t, onClose, leaveAsked }) => {
  // A tool chosen while the failed chunk was still loading is honoured too: the close is asked for on mount.
  const left = useRef(false);
  useEffect(() => {
    if (left.current || (leaveAsked ?? 0) <= 0) return;
    left.current = true;
    onClose();
  }, [leaveAsked, onClose]);
  return (
    <section>
      <p role="alert">{t('scans.not_loaded')}</p>
      <button type="button" className="btn-quiet" onClick={onClose}>{t('scans.close')}</button>
    </section>
  );
};
const ScansPanel = lazy(() => import('../features/scans/ScansPanel').then((m) => ({ default: m.ScansPanel }), () => ({ default: ScansNotLoaded })));

export type DraftTool = 'hearing_sheet' | 'final_word' | 'client_questions' | 'scans' | 'vakalatnama';

/**
 * One vakalatnama as a Word file: the draft's own steps, with the paper built in place of the draft. The draft's gate is
 * not asked, because a half-written petition must not stop the client's signature; runExport still refuses a file that
 * would print a hidden name's token.
 */
export const saveVakalatnama = async (matter: MatterBodyV1, input: Parameters<RunExport>[0] | null,
  steps: Parameters<RunExport>[1]): Promise<VakalatnamaSaveResult> => {
  if (vakalatnamaRoleNotChosen(matter) !== null) return 'failed';
  if (input === null) return 'no_template';
  const answer = await runExport({ ...input, fileName: `${input.fileName.replace(/\.docx$/i, '')} vakalatnama.docx` }, { ...steps,
    gate: () => ({ canExport: true, items: [], blockedBy: [] }),
    buildDocument: (build) => buildVakalatnama({ ...build, matter, hindiLines: readHindiLinesSetting().enabled },
      readVakalatnamaFields(matter), buildPart) });
  if (answer.ok) return 'saved';
  // The refusal the ordinary export gives for a name that was never put back: said in its own words, not as "failed".
  return answer.reason === 'gate_blocked' && answer.blockedBy.includes('token_unknown') ? 'hidden_name' : 'failed';
};

interface VakalatnamaToolProps {
  t: T;
  matter: MatterBodyV1;
  draftInput: () => Parameters<RunExport>[0] | null;
  steps: Parameters<RunExport>[1];
  onFieldValues(next: Record<string, string>): void;
  onClose(): void;
}

// A party whose role is not chosen stops the paper before it is made, and the panel's own status line says which party.
const VakalatnamaTool: FC<VakalatnamaToolProps> = ({ t, matter, draftInput, steps, onFieldValues, onClose }) => {
  const [blockedParty, setBlockedParty] = useState<string | null>(null);
  const save = async (): Promise<VakalatnamaSaveResult> => {
    const waiting = vakalatnamaRoleNotChosen(matter);
    if (waiting !== null) {
      setBlockedParty(waiting);
      return 'failed';
    }
    setBlockedParty(null);
    return saveVakalatnama(matter, draftInput(), steps);
  };
  const tForPanel: T = (key, params) =>
    blockedParty !== null && key === 'vakalatnama.failed'
      ? t('vakalatnama.role_not_chosen', { party: blockedParty })
      : t(key, params);
  const core: VakalatnamaCore = {
    read: readVakalatnamaFields,
    write: writeVakalatnamaField,
    clients: vakalatnamaClients,
    // The panel's blank lines are for the paper this download would build: its document and its resolved template.
    gaps: (m, f) => {
      const input = draftInput();
      return vakalatnamaGaps(m, f, input === null ? undefined
        : { document: input.build.document, template: input.build.template });
    },
  };
  return <VakalatnamaPanel t={tForPanel} matter={matter} core={core} onFields={onFieldValues} onClose={onClose} save={save} />;
};

/** The tools a draft of this type is offered. A legal notice is no petition or application: it gets no vakalatnama. */
export const draftToolsFor = (tools: readonly DraftTool[], docTypeId: DocTypeId | undefined): readonly DraftTool[] =>
  definitionFor(docTypeId ?? 'petition')?.family === 'notice' ? tools.filter((tool) => tool !== 'vakalatnama') : tools;

/** The tools that are switched on, in the order of the menu. */
export const readDraftTools = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): readonly DraftTool[] => {
  const ready = readReadyPapersSetting(env).enabled;
  const tryPapers = readTryPapersSetting(env).enabled;
  const vakalatnama = readNewPapersSetting(env).enabled || ready.has('vakalatnama') || tryPapers.has('vakalatnama');
  return [
    ...(readHearingSheetSetting(env).enabled ? ['hearing_sheet' as const] : []),
    ...(readFinalWordSetting(env).enabled ? ['final_word' as const] : []),
    ...(readClientQuestionsSetting(env).enabled ? ['client_questions' as const] : []),
    ...(readScansSetting(env).enabled ? ['scans' as const] : []),
    ...(vakalatnama ? ['vakalatnama' as const] : []),
  ];
};

export const DraftToolButtons: FC<{ t: T; tools: readonly DraftTool[]; onOpen(tool: DraftTool): void }> = ({ t, tools, onOpen }) => (
  <>
    {tools.map((tool) => (
      <button key={tool} type="button" className="btn-quiet" data-closes-menu="" onClick={() => onOpen(tool)}>{t(`${tool}.open`)}</button>
    ))}
  </>
);

export interface DraftToolPanelProps {
  t: T;
  tool: DraftTool;
  matter: MatterBodyV1;
  title: string;
  /** The draft's own id, for the final Word check's download record. Without it the check says it has no record. */
  draftId?: string;
  court: string;
  nextDate: IsoDate | null;
  orderNote: string;
  annexureLabelOf(n: number): string;
  /** The paper open in the workspace: whose prayer the hearing sheet shows when the draft holds more than one. */
  document?: DocumentId;
  /** The text of the draft as the paper prints it, for the hearing sheet's prayer and its marks. */
  renderText?: (text: string) => string;
  /** What a download would be made from now, or null while the draft has no valid court template. */
  draftInput(): Parameters<RunExport>[0] | null;
  /** The steps that write this draft's file, with its own language settings. */
  steps: Parameters<RunExport>[1];
  /** The document of the draft the check compares with, when the draft has more than one. */
  documentLabel?: string;
  /** Counts the times the tool was asked for: asked for again while it is open, the reader is taken back to it. */
  asked?: number;
  /** Counts the times another tool was chosen while the scans are open: the scans ask before losing unsaved pages. */
  leaveScansAsked?: number;
  /** The answer "Stay here" to that ask: the tool that was chosen is not opened. */
  onScansStay?: () => void;
  /** Save one made PDF: the same browser download the Word file uses. */
  savePdf(fileName: string, bytes: Uint8Array): void;
  /** Keep the vakalatnama's typed particulars in the draft: the whole of its new fieldValues. */
  onFieldValues(next: Record<string, string>): void;
  /** The client question list's typed line and ticks for this open draft, kept in memory only. */
  clientQuestionsMemo?: { ticks: Record<string, boolean>; opening: string | null };
  onClientQuestionsMemo?: (next: { ticks: Record<string, boolean>; opening: string | null }) => void;
  onClose(): void;
}

// Objects the paper prints from (the matter, the court template) are told apart by reference, so the key changes only
// when the object itself is new and the draft is never serialised on each redraw.
const seenObjects = new WeakMap<object, number>();
let nextObjectId = 1;
const objectKey = (value: object | null | undefined): string => {
  if (value === null || value === undefined) return 'none';
  let id = seenObjects.get(value);
  if (id === undefined) {
    id = nextObjectId;
    nextObjectId += 1;
    seenObjects.set(value, id);
  }
  return `#${id}`;
};

export const DraftToolPanel: FC<DraftToolPanelProps> = (p) => {
  const place = useRef<HTMLDivElement | null>(null);
  // The panel stands under the header, away from the menu that opened it, so the reader is taken to it and its heading
  // takes the focus. Until the scans tool has loaded there is no heading yet: it takes the focus on its own mount.
  useEffect(() => {
    place.current?.scrollIntoView?.({ block: 'start' });
    const heading = place.current?.querySelector<HTMLElement>('h2');
    if (heading !== null && heading !== undefined) heading.focus();
    else place.current?.focus();
  }, [p.asked]);
  const panel = () => {
    switch (p.tool) {
      case 'hearing_sheet':
        return <HearingSheetPanel t={p.t} matter={p.matter} title={p.title} nextDate={p.nextDate} orderNote={p.orderNote}
          courtName={p.court} labelOf={p.annexureLabelOf} {...(p.document === undefined ? {} : { document: p.document })}
          {...(p.renderText === undefined ? {} : { renderText: p.renderText })} onClose={p.onClose} />;
      case 'final_word': {
        const input = p.draftInput();
        // Only what the paper prints decides when the draft is read again: the matter, the open document, the title,
        // the template and the format. Redraws that change none of them keep the report without reading the draft.
        const draftKey = [
          objectKey(p.matter),
          p.document ?? '',
          p.title,
          objectKey(input?.build.template),
          input?.build.paperSize ?? '',
        ].join('\u0000');
        // The download record is kept for this page under the draft's own id and this document's id, as the export
        // writes it (useExport.ts). A title can name two drafts, so without the id the check says it has no record.
        const draftId = p.draftId;
        const recordKey = draftId === undefined ? null : downloadKey(draftId, p.document ?? '');
        return <FinalWordPanel
          readFile={readEditedPackage}
          readDraft={async () => {
            const now = p.draftInput();
            if (now === null) return { refusal: 'no_template' as const };
            return readDraftPackage(now, p.steps);
          }}
          sinceDownload={(parts) => (recordKey === null
            ? Promise.resolve({ kind: 'no_record' as const }) : sinceDownload(recordKey, parts))}
          run={runFullCheck}
          comparedWith={p.documentLabel}
          draftKey={draftKey}
          onClose={p.onClose} />;
      }
      case 'client_questions':
        return <ClientQuestionsPanel questions={p.matter.questions}
          {...(p.clientQuestionsMemo === undefined ? {} : { saved: p.clientQuestionsMemo })}
          {...(p.onClientQuestionsMemo === undefined ? {} : { onSaved: p.onClientQuestionsMemo })}
          onClose={p.onClose} />;
      case 'scans':
        return (
          <Suspense fallback={null}>
            <ScansPanel t={p.t} title={p.title} save={p.savePdf} onClose={p.onClose}
              {...(p.asked === undefined ? {} : { focusAsked: p.asked })}
              {...(p.leaveScansAsked === undefined ? {} : { leaveAsked: p.leaveScansAsked })}
              {...(p.onScansStay === undefined ? {} : { onStay: p.onScansStay })} />
          </Suspense>
        );
      case 'vakalatnama':
        return <VakalatnamaTool t={p.t} matter={p.matter} draftInput={p.draftInput} steps={p.steps}
          onFieldValues={p.onFieldValues} onClose={p.onClose} />;
    }
  };
  return <div ref={place} tabIndex={-1} data-testid="draft-tool" style={{ outline: 'none', margin: '0 0 16px' }}>{panel()}</div>;
};
