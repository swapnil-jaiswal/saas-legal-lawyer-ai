// The small tools beside an open draft: the hearing sheet, the check of the final Word file, the questions for the
// client, the scans for filing and the vakalatnama. Each has a switch of its own, off by default, and then neither its
// button nor its panel is drawn. All of them read the draft in this browser and write nothing, except the vakalatnama,
// which keeps its own typed particulars in the draft.
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import type { DocumentId, MatterBodyV1, SectionId } from '@arzi/core/matter';
import type { DocTypeId } from '@arzi/core/doctype';
import { definitionFor } from '@arzi/core/buildDocument';
import { revisionInForce } from '@arzi/core/sections';
import { effectivePageValues, readDraftPageSettings } from '@arzi/core/pageSets';
import { buildPart } from '@arzi/core/parts';
import type { IsoDate } from '@arzi/core/types';
import { buildVakalatnama } from '@arzi/core/vakalatnama/build';
import { readVakalatnamaFields, vakalatnamaClients, vakalatnamaGaps, vakalatnamaRoleNotChosen, writeVakalatnamaField } from '@arzi/core/vakalatnama/fields';
import type { RunExport } from '../contract45';
import type { T } from '../contractNext';
import { runExport } from '../export/runExport';
import { ClientQuestionsPanel } from '../features/clientQuestions/ClientQuestionsPanel';
import { readClientQuestionsSetting } from '../features/clientQuestions/clientQuestionsSetting';
import { FinalWordPanel } from '../features/finalWord/FinalWordPanel';
import { readDraftAsFile, readEditedFile } from '../features/finalWord/finalWordReaders';
import { readFinalWordSetting } from '../features/finalWord/finalWordSetting';
import { HearingSheetPanel } from '../features/hearingSheet/HearingSheetPanel';
import { readHearingSheetSetting } from '../features/hearingSheet/hearingSheetSetting';
import { readScansSetting } from '../features/scans/scansSetting';
import { VakalatnamaPanel } from '../features/vakalatnama/VakalatnamaPanel';
import type { VakalatnamaCore, VakalatnamaSaveResult } from '../features/vakalatnama/VakalatnamaPanel';
import { readNewPapersSetting } from '../features/vakalatnama/vakalatnamaSetting';
import type { ScansPanelProps } from '../scans/contractScans';

// The scans tool is large and seldom used, so it is fetched when it is opened. A failed fetch says so in its place and
// never takes the draft down with it.
const ScansNotLoaded: FC<ScansPanelProps> = ({ t, onClose }) => (
  <section>
    <p role="alert">{t('scans.not_loaded')}</p>
    <button type="button" className="btn-quiet" onClick={onClose}>{t('scans.close')}</button>
  </section>
);
const ScansPanel = lazy(() => import('../features/scans/ScansPanel').then((m) => ({ default: m.ScansPanel }), () => ({ default: ScansNotLoaded })));

export type DraftTool = 'hearing_sheet' | 'final_word' | 'client_questions' | 'scans' | 'vakalatnama';

const VAKALATNAMA_CORE: VakalatnamaCore = { read: readVakalatnamaFields, write: writeVakalatnamaField, gaps: vakalatnamaGaps,
  clients: vakalatnamaClients };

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
    buildDocument: (build) => buildVakalatnama({ ...build, matter }, readVakalatnamaFields(matter), buildPart) });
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
  return <VakalatnamaPanel t={tForPanel} matter={matter} core={VAKALATNAMA_CORE} onFields={onFieldValues} onClose={onClose} save={save} />;
};

/** The tools a draft of this type is offered. A legal notice is no petition or application: it gets no vakalatnama. */
export const draftToolsFor = (tools: readonly DraftTool[], docTypeId: DocTypeId | undefined): readonly DraftTool[] =>
  definitionFor(docTypeId ?? 'petition')?.family === 'notice' ? tools.filter((tool) => tool !== 'vakalatnama') : tools;

/** The tools that are switched on, in the order of the menu. */
export const readDraftTools = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): readonly DraftTool[] => [
  ...(readHearingSheetSetting(env).enabled ? ['hearing_sheet' as const] : []),
  ...(readFinalWordSetting(env).enabled ? ['final_word' as const] : []),
  ...(readClientQuestionsSetting(env).enabled ? ['client_questions' as const] : []),
  ...(readScansSetting(env).enabled ? ['scans' as const] : []),
  ...(readNewPapersSetting(env).enabled ? ['vakalatnama' as const] : []),
];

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
  /** Save one made PDF: the same browser download the Word file uses. */
  savePdf(fileName: string, bytes: Uint8Array): void;
  /** Keep the vakalatnama's typed particulars in the draft: the whole of its new fieldValues. */
  onFieldValues(next: Record<string, string>): void;
  onClose(): void;
}

// A short, stable fingerprint of the inputs the paper prints. It reads the printed sections' text, the parties and
// case details, the page values and the template settings through plain strings, so an edit the paper does not print
// (bare facts, questions, ticks, answers) leaves the key as it was and the draft is not prepared again.
const hashParts = (parts: readonly string[]): string => {
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (const part of parts) {
    for (let i = 0; i < part.length; i += 1) {
      const code = part.charCodeAt(i);
      a = Math.imul(a ^ code, 0x01000193);
      b = Math.imul(b ^ code, 0x85ebca6b);
    }
    a = Math.imul(a ^ 0x1f, 0x01000193);
    b = Math.imul(b ^ 0x1f, 0x85ebca6b);
  }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
};

const seenTemplates = new WeakMap<object, string>();
const templateKey = (template: object | null | undefined): string => {
  if (template === null || template === undefined) return 'none';
  let key = seenTemplates.get(template);
  if (key === undefined) {
    try {
      key = hashParts([JSON.stringify(template)]);
    } catch {
      key = 'unreadable';
    }
    seenTemplates.set(template, key);
  }
  return key;
};

const CASE_DETAIL_KEYS = ['court', 'bench', 'caseNumber', 'advocateName', 'advocateEnrolment', 'counselFor',
  'deponent', 'place', 'date', 'applicationNumber', 'earlierPetition'] as const;

// A zero-width mark of the draft key. The check compares the words it shows, so a printed change that leaves the
// words the same (paper, margins, title) still retires the old report when the mark changes; the comparison drops
// format characters, so no mark ever reads as text.
const MARK_CHARS = ['\u200B', '\u200C', '\u200D', '\u200E', '\u200F', '\u2060', '\uFEFF'] as const;
const MARK_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz-';
const draftMark = (key: string): string => {
  let mark = '';
  for (let i = 0; i < key.length; i += 1) {
    const at = Math.max(0, MARK_ALPHABET.indexOf(key[i]!));
    mark += MARK_CHARS[Math.floor(at / 7)]! + MARK_CHARS[at % 7]!;
  }
  return mark;
};

const printedDraftKey = (p: DraftToolPanelProps, input: Parameters<RunExport>[0] | null): string => {
  const m = p.matter;
  const definition = definitionFor(p.document ?? 'petition');
  const printed = definition === null ? null : new Set(definition.sections.map((section) => section.key));
  const sectionKeys = Object.keys(m.sections).sort()
    .filter((key) => printed === null || printed.has(key as never));
  const sections = sectionKeys.map((key) => {
    const revision = revisionInForce(m.sections[key as SectionId]);
    const paragraphs = revision === null ? ''
      : revision.paragraphs.map((one) => `${one.text}\u0002${one.basis ?? ''}`).join('\u0003');
    return `${key}\u0004${paragraphs}`;
  });
  const parties = m.parties.map((party) => [party.id, party.role, String(party.order), party.name,
    party.aliases.join('\u0002'), party.description, party.age ?? '', party.parentage ?? '', party.address ?? '',
    party.roleChosen === false ? '0' : '1'].join('\u0001'));
  const details = m.caseDetails as Record<string, unknown> | undefined;
  const caseDetails = CASE_DETAIL_KEYS.map((key) => `${key}=${String(details?.[key] ?? '')}`);
  const pageValues = effectivePageValues(readDraftPageSettings(m)) as Record<string, unknown>;
  const pages = Object.keys(pageValues).sort().map((key) => `${key}=${JSON.stringify(pageValues[key] ?? null)}`);
  const template = input?.build.template ?? null;
  return hashParts([
    p.document ?? '',
    p.title,
    input?.build.paperSize ?? '',
    m.templateId ?? '',
    template === null ? '' : `${template.id}/${template.name}/${template.revision}`,
    templateKey(template),
    m.draftLanguage ?? '',
    m.draftNumerals ?? '',
    sections.join('\u0005'),
    parties.join('\u0003'),
    JSON.stringify([m.chronology ?? null, m.annexures ?? null]),
    caseDetails.join('\u0001'),
    pages.join('\u0001'),
  ]);
};

export const DraftToolPanel: FC<DraftToolPanelProps> = (p) => {
  const place = useRef<HTMLDivElement | null>(null);
  // The panel stands under the header, away from the menu that opened it, so the reader is taken to it.
  useEffect(() => {
    place.current?.focus();
    place.current?.scrollIntoView?.({ block: 'start' });
  }, [p.asked]);
  const panel = () => {
    switch (p.tool) {
      case 'hearing_sheet':
        return <HearingSheetPanel t={p.t} matter={p.matter} title={p.title} nextDate={p.nextDate} orderNote={p.orderNote}
          courtName={p.court} labelOf={p.annexureLabelOf} {...(p.document === undefined ? {} : { document: p.document })}
          {...(p.renderText === undefined ? {} : { renderText: p.renderText })} onClose={p.onClose} />;
      case 'final_word': {
        const input = p.draftInput();
        // Only what the paper prints decides when the draft is read again: the printed sections and their text, the
        // parties and case details, the page values, the title, the paper size, the template and the language.
        const draftKey = printedDraftKey(p, input);
        return <FinalWordPanel readFile={readEditedFile} comparedWith={p.documentLabel} draftKey={draftKey} onClose={p.onClose}
          readDraft={async () => {
            const now = p.draftInput();
            if (now === null) return { refusal: 'no_template' as const };
            const text = await readDraftAsFile(now, p.steps);
            return text === null ? { refusal: 'not_read' as const } : { text: `${text}${draftMark(draftKey)}` };
          }} />;
      }
      case 'client_questions':
        return <ClientQuestionsPanel questions={p.matter.questions} onClose={p.onClose} />;
      case 'scans':
        return <Suspense fallback={null}><ScansPanel t={p.t} title={p.title} save={p.savePdf} onClose={p.onClose} /></Suspense>;
      case 'vakalatnama':
        return <VakalatnamaTool t={p.t} matter={p.matter} draftInput={p.draftInput} steps={p.steps}
          onFieldValues={p.onFieldValues} onClose={p.onClose} />;
    }
  };
  return <div ref={place} tabIndex={-1} data-testid="draft-tool" style={{ outline: 'none', margin: '0 0 16px' }}>{panel()}</div>;
};
