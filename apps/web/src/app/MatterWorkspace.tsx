// Workspace props (chosen here; the contract owns only the comment above PasteEntryProps).
//   export function MatterWorkspace(p: MatterWorkspaceProps)
//   interface MatterWorkspaceProps {
//     draftId: string;                 // the DraftMeta.id opened from the drafts list; also the matterId sent to the relay
//     store: DraftStore;               // the signed-in account's store (MatterBodyV1 in record.body)
//     deviceId: DeviceId;              // versions are bumped on this device (bumpVersion) before every replaceIf
//     templates: readonly CourtTemplate[]; // template data; body.templateId selects one, absent selects DEFAULT_TEMPLATE
//     relayBaseUrl: string; getIdToken(): string | null; accountKey: string;
//     fetchImpl: typeof fetch;         // the ONLY way out: model and ik clients are built on it, every body via buildOutgoing
//     now(): IsoDateTime; newId(): string;
//     onRelayCall(): void;             // after every finished /v1/model or /v1/ik call: App refreshes /v1/me
//     onClose(): void;                 // the "Close" button; pending edits are flushed first
//   }
// accountKey is the session's sub. The workspace binds it with the token when it opens and gets no token back once
// the account has changed, so no request of this workspace can go out under another account. One AbortController
// stops every request on close or account change, and no answer is applied after that.
// Autosave: an edit waits about one second of quiet, and no longer than five seconds, then writes with
// replaceIf against the versions of base (the record this editor loaded or last wrote). A body equal to base
// is skipped. A successful write makes the written record the new base, so this editor's own saves never
// refuse each other. A refused save follows the three-body rule in apps/web/src/contract.ts. Flush runs on
// blur, on visibilitychange to hidden, on leaving and on unmount.
// Close waits for the flush. If the hook answers false, the workspace stays open with a plain message and the
// choices "Try again" and "Close without saving the last change".
// Judgment text lives only in this workspace's memory cache, never in the matter, the store or a backup.
import { UiLangProvider, showInLang, useMessage, useT, useUiLang } from '../i18n/language';
import { noticeOpeningChoices, withNoticeOpeningChoice, NOTICE_OPENING_PARTS } from '@arzi/core/noticeParties';
import type { NoticeOpeningPart } from '@arzi/core/noticeParties';
import { partyRowPersonsQuestion, withPartyRowChoice } from '@arzi/core/partyRowPersons';
import { readHindiLinesSetting } from './hindiLinesSetting';
import { chequeAmountShown, chequeDemandCheck, chequeDemandConfirmed, withChequeDemandConfirmed } from '@arzi/core/chequeSum';
import { indiaDateText } from '../i18n/indiaDate';
// N5: a failed relay call, in the advocate's words, with Try again only where a press can help.
import { RelayFaultNotice } from '../ui/RelayFaultNotice';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode, Ref, RefObject } from 'react';
import { SaveBadge } from '../ui/SaveBadge';
import type { SaveState } from '../ui/SaveBadge';
import { Icon } from '../ui/Icon';
import { announce } from '../ui/announce';
import type { IsoDate, DeviceId, DraftMeta, DraftRecord, IsoDateTime, PaperSize } from '@arzi/core/types';
import { nextStep, type NextStep } from '@arzi/core/nextStep';
import { hasApplicantSideLabels } from '@arzi/core/causeLabels';
import type { MarginOverride } from '@arzi/core/margins';
import type { MarginStore } from '@arzi/core/margins';
import { marginsForDocument, marginRangeProblem, mmToInches, overrideToMm, storedMarginsOutOfRange, withDocumentMargins } from '@arzi/core/margins';
import type { SectionDraft, Basis, Contradiction, DocumentId, MatterBodyV1, ModelSectionId, Paragraph, Party, SectionId, SectionSpec } from '@arzi/core/matter';
import type { DictationStatus } from '@arzi/core/apiDictation';
import { DEFAULT_TEMPLATE, type CourtTemplate } from '@arzi/core/template';
import { appendRevision, buildSectionRequest, factsLeftOut, petitionGroundsRoman, revisionInForce } from '@arzi/core/sections';
import { editParagraph, setParagraphBasis, undoEdit } from '@arzi/core/paragraphEdit';
import { demandDayParagraphIndex, insertDemandParagraph, needsAppDemand } from '@arzi/core/noticeDemand';
import type { ParagraphSnapshot } from '@arzi/core/paragraphEdit';
import { takeParagraphIntoSection } from '@arzi/core/conflictCopies';
import { byRegisterOrder, printedChronology, printedRolesFor, sectionsOf, unconfirmedChronology } from '@arzi/core/printedTexts';
import { isNewPaperLayout } from '@arzi/core/paperLayout';
import { printsDeponentParticulars } from '@arzi/core/deponentParticulars';
import type { ContradictionCoverage } from '../features/sections/SectionsScreen';
import type { SectionNotice } from '../features/sections/SectionCard';
import { formatNumber, resolveCrossRefLabels } from '@arzi/core/numbering';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { catalogueOf } from '@arzi/core/doctypeRegistry';
import { definitionFor, sectionAsksBasis, verificationRefIdsFor } from '@arzi/core/buildDocument';
import { deponentEntry, deponentOnRegister, earlierPetitionPlainNoAnswer, earlierPetitionQuestion } from '@arzi/core/filingChoices';
import { hasVisibleText } from '@arzi/core/visibleText';
import type { DocTypeDefinition, DocTypeId } from '@arzi/core/doctype';
import { dateFieldsView } from '@arzi/core/dateFields';
import { indiaDay } from '@arzi/core/indiaTime';
import { dateOffersFromFacts, withDateFacts } from '@arzi/core/dateFacts';
import { translate } from '@arzi/core/i18n';
import { paperStateOf, standsInCase } from '@arzi/core/caseMembership';
import { readCaseLink } from '@arzi/core/newPaperCase';
import { readCaseRegisterSetting } from './caseRegisterSetting';
import { citesForScreen } from '@arzi/core/screenCites';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import type { UiLang } from '@arzi/core/signaturesNext';
import { createUiLanguageStore } from '../lib/uiLanguage';
import type { T } from '../contractNext';
import { paragraphLabels } from '@arzi/core/paragraphLabels';
import { docLabels } from '@arzi/core/contextLabels';
import { CONTRADICTION_SECTIONS, findContradictions } from '@arzi/core/consistency';
import { listOfDates, markStale } from '@arzi/core/matterOps';
import { withDraftCourt, withoutShownDraftCourt } from '@arzi/core/draftCourt';
import { annexureLabelMaker, annexureReferences, annexuresToRead, highestNumber, numberAnnexures } from '@arzi/core/annexures';
import { textOfBody } from '../drafting/bodyText';
import { buildMaskMap, buildMaskMapFromParties, compareForm, findUnmasked, mask, maskDeep, previewMask, suggestNames, unmaskDeep, visibleNameParts } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import { paragraphPrints } from '@arzi/core/paragraphPrints';
import { hasPreliminaryToAnswer, leftOutParagraphs, preliminaryMentionedInFacts, unansweredCounterParas } from '@arzi/core/rejoinderCoverage';
import { hiddenPartyMarks } from '@arzi/core/partyMarks';
import { addHiddenWord, hiddenWordsOf, realParties, removeHiddenWord, suggestPlaces, withoutGuardMarks, withRealParties } from '@arzi/core/hiddenWords';
import type { HideProblem } from '@arzi/core/hiddenWords';
import type { ImportResult } from '@arzi/core/export';
import { enforceGrounding, groundExtraction, parseExtractOutput, parseSectionOutput, parseSupportOutput } from '@arzi/core/grounding';
import { compareQuotation, stripUnlisted, validateCiteMarkers } from '@arzi/core/citations';
import { citeOccurrences, identityFromMeta, overallStatus, propositionFor } from '@arzi/core/checks';
import { extractQuotations } from '@arzi/core/quotation';
import { bumpVersion } from '@arzi/core/drafts';
import { isSampleMatter } from '@arzi/core/sampleCase';
import type { BuildOutgoing, CallResult, DraftStore, ModelClient } from '../contract';
import { createModelClient } from '../drafting/modelClient';
import { buildOutgoing } from '../drafting/outgoing';
import { extractMaskMap, extractText, runExtract } from '../drafting/runExtract';
import { runSection } from '../drafting/runSection';
import { guardLinkedRequest, withLeaveSkip } from '../drafting/caseGuardRequest';
import type { NameChoicesPort } from '../drafting/nameChoicesPort';
import { NameQuestionsCard } from '../features/caseNames/NameQuestionsCard';
import { useNameQuestions } from './useNameQuestions';
import { createIkClient } from '../authorities/ikClient';
import { createJudgmentCache } from '../authorities/judgmentCache';
import { runChecks } from '../authorities/runChecks';
import { PasteEntry } from '../features/matter/PasteEntry';
import { Interview } from '../features/matter/Interview';
import { PartyRegister } from '../features/matter/PartyRegister';
import { CaseDetails } from '../features/matter/CaseDetails';
import { AnnexureList } from '../features/matter/AnnexureList';
import { FactsAndDates } from '../features/matter/FactsAndDates';
import { MaskPreview } from '../features/matter/MaskPreview';
import { SectionsScreen } from '../features/sections/SectionsScreen';
import { FactsLeftOutNote } from '../features/sections/FactsLeftOutNote';
import { DetailGaps, keepInstruction, withKeepInstruction } from '../features/sections/DetailGaps';
import { readClientQuestionsMemo, saveClientQuestionsMemo, type ClientQuestionsMemo } from '../features/clientQuestions/clientQuestionsMemo';
import { detailGaps, leftOutEntry } from '@arzi/core/factDetails';
import type { DetailGap } from '@arzi/core/factDetails';
import { stayTitlePreview as stayTitlePreviewOf } from '@arzi/core/parts';
import { ComparePanel } from '../features/compare/ComparePanel';
import type { DocumentChoice, OpenParagraphEditor } from '../features/sections/SectionsScreen';
import { hasPendingParagraphEdit } from '../features/sections/ParagraphEditor';
import { DateFieldsPanel } from '../features/doctype/DateFieldsPanel';
import { ChequeDatesBox } from '../features/chequeDates/ChequeDatesBox';
import { readChequeDatesSetting } from '../features/chequeDates/chequeDatesSetting';
import { chequeDates } from '@arzi/core/cheque/rules';
import { noticeTimeIssue } from '@arzi/core/cheque/noticeTime';
import { DocTypeLabels } from '../features/doctype/DocTypeLabels';
import { partiesLineOf } from '../features/entry/partiesLine';
import { AppealParticularsPanel } from '../features/doctype/AppealParticularsPanel';
import { docTypeName, docTypeDisplayTitle } from '../features/doctype/docTypeName';
import { docAnswerHints } from '@arzi/core/doctypeAnswerHints';
import { DocSuggestions } from '../features/doctype/DocSuggestions';
import { DocQuestionsPanel } from '../features/doctype/DocQuestionsPanel';
import { FilingChecklistPanel } from '../features/doctype/FilingChecklistPanel';
import { SendPreview } from '../features/sections/SendPreview';
import { sectionName } from '../features/questions/questionGroups';
import { QuestionsPanel } from '../features/questions/QuestionsPanel';
import { answerQuestionGroup, dismissQuestionGroup, firstGroups, groupQuestions, restGroups, restoreQuestions, visibleOpenGroups }
  from '../features/questions/questionGroups';
import { AuthoritiesPanel } from '../features/authorities/AuthoritiesPanel';
import { JudgmentViewer } from '../features/authorities/JudgmentViewer';
import { CitationCheckPanel } from '../features/authorities/CitationCheckPanel';
import { IkCredit, IkNotConnected } from '../features/authorities/IkNotice';
import { SelfCheckForm } from '../features/authorities/SelfCheckForm';
import { ExportPanel } from '../features/export/ExportPanel';
import { draftedNotApproved } from '../features/export/unapprovedSections';
import { openPoints } from '../features/export/notReady';
import type { OpenPoint } from '../features/export/notReady';
import { exportTimeText } from '../features/export/exportTimeText';
import { NextLine } from '../features/next/NextLine';
import { buildNextState, nextSummaryOf, useNextGo } from '../features/next/useNextState';
import { AnnexureWarningsPanel } from '../features/export/AnnexureWarningsPanel';
import { SAID_IN_VERDICT, DownloadAction, ExportChecks, ExportLayoutNote, MarginFields, PaperField, lackingSentence, openPointSentences, unapprovedSentence, unconfirmedSentence } from '../features/export/ExportChecks';
import { NotesBeforeDownloadPanel, NotesFramingContext, IMPUGNED_ORDER_BOX, MOVED_LINE_ID, noteAnchor } from '../features/export/NotesBeforeDownloadPanel';
import type { NotesFraming } from '../features/export/NotesBeforeDownloadPanel';
import { moveRowToItsPlace, IMPUGNED_ORDER_PLACE, PARTY_REGISTER_PLACE, noteIsLeft, notesBeforeDownload, readLeftNotes,
  setLeftNote } from '@arzi/core/notesBeforeDownload';
import type { DownloadNote } from '@arzi/core/notesBeforeDownload';
import { AnnexureCheckPanel } from '../features/export/AnnexureCheckPanel';
import { ImportPanel } from '../features/matter/ImportPanel';
import { CaseDiaryPanel } from '../features/diary/CaseDiaryPanel';
import { BoxDictationProvider } from '../features/dictation/BoxDictation';
import { DictationToolbar } from '../features/dictation/DictationToolbar';
import { DictationReviewBar } from '../features/dictation/DictationReviewBar';
import type { DictationDraftGuard } from '../features/dictation/BoxDictation';
import { CalendarFilePanel } from '../features/calendar/CalendarFilePanel';
import type { CalendarPanelCase } from '../features/calendar/CalendarFilePanel';
import {
  calendarCasesOfOpenDraft, calendarItemsOfOpenDraft, mergeCalendarDiary, mergeCalendarMeta,
} from '../features/calendar/openDraftCalendar';
import type { CalendarDateItem } from '@arzi/core/calendarFile';
import { addEntry, changeEntry, lastRemoved, readDiary, removeEntry, undoRemove } from '@arzi/core/caseDiary';
import type { DiaryEntry, DiaryEntryInput, DiaryEntryPatch } from '@arzi/core/caseDiary';
import { mergeDiary } from '@arzi/core/caseDiaryMerge';
import { nextDatePatch } from '@arzi/core/caseDiaryTracker';
import { ReadingPanel, ReadingToggleButton } from '../features/reading/ReadingPanel';
import { ReadingResultView } from '../features/reading/ReadingResultView';
import { useReading } from './useReading';
import { useReferencePapers } from './useReferencePapers';
import { readReferencePapersSetting } from './referencePapersSetting';
import { readPaperFile, REFERENCE_PAPERS_LIMITS } from '../referencePapers/paperFile';
import { PapersPanel } from '../features/referencePapers/PapersPanel';
import { CoveragePanel } from '../features/referencePapers/CoveragePanel';
import { papersGate } from './referencePapersGate';
import { paperEntriesOf, withPaperEntries } from '@arzi/core/referencePapers/paperStore';
import { applySetAside, decide, deleteSetAside, undecide } from '@arzi/core/referencePapers/paperDecisions';
import { blockLine } from '@arzi/core/referencePapers/coverageText';
import { CostNotice } from './CostNotice';
import { REQUEST_MORE_PATH } from '@arzi/core/limits';
import { readingsOf, withReadings } from '@arzi/core/drafts';
import { allParagraphs } from './matterBody';
import { clearAnswerOnWay, markAnswerOnWay, useMatterAutosave } from './useMatterAutosave';
import { registerBlocks as registerBlocksOf } from '@arzi/core/caseFlags';
import { CaseMenuButton, CasePanel } from './caseHost/CasePanel';
import type { HostPaper } from './caseHost/contract';
import { UNREAD_CASE, type OpenCaseHost } from './caseHost/useCaseHost';
import { readMatter } from './matterBody';
import { LOOKUP_WAIT_MS, STOP_WAITING_AFTER_MS, useDrafting } from './useDrafting';
import { askMoreRequest } from './moreRequestWait';
import { messageIn } from '@arzi/core/messages';
import { createKeptInstructionStore } from '../storage/keptInstructions';
import { safeStorage } from '../auth/safeStorage';
import { useAuthorities } from './useAuthorities';
import { DraftToolButtons, DraftToolPanel, draftToolsFor, readDraftTools } from './DraftTools';
import type { DraftTool } from './DraftTools';
import { useSettled } from './useSettled';
import { undoneFactDelete } from './undoFactDelete';
import type { FactDelete } from './undoFactDelete';
import { useAnswerMarks } from './answerMarks';
import { usePartyMarks } from './partyMarks';
import { withOldNamesHeld, withPartyMarkEnded } from '../drafting/partyNames';
import { namesParty } from '@arzi/core/staleReasons';
import { useExport } from './useExport';
import { createMarginWriter } from './marginWriter';
import type { ExportState } from './useExport';
import { useAnnexureWarnings } from './useAnnexureWarnings';
import { useImport } from './useImport';
import type { Authorities } from './useAuthorities';
import { createAccountBinding } from './accountBinding';
import { createIkSessionScope } from '../authorities/ikSession';
import { useWide } from '../ui/useWide';
import { pushSheetEntry } from './navHistory';
import { StageStepper } from './workspace/StageStepper';
import './workspace/draftHeader.css';
import { FirstDraftNote } from '../ui/FirstDraftNote';
import { useUnsavedGuard, UnsavedEditsContext } from './unsavedEdits';
import type { UnsavedEdits, UnsavedEntry, UnsavedGuardHandle } from './unsavedEdits';
import { SideSheet } from '../ui/SideSheet';
import { EntrySteps } from '../features/entry/EntrySteps';
import { stepStatusOf } from '../features/entry/stepStatus';
import { DraftOverview } from '../features/entry/DraftOverview';
import type { ContinueTarget } from '../features/entry/DraftOverview';
import { firstUnconfirmedFact } from '../features/entry/factFocus';
import { hasNamedParty as hasNamedPartyRule } from '../features/matter/partyNames';
import { QuestionsInDraft } from '../features/questions/QuestionsInDraft';
import { titleInLang, PaperSheet, DraftViewSwitch, paperListOfDates, citedAt } from '../features/sections/PaperSheet';
import type { DraftView, EntryStep, LegacyTab, Stage } from './stages';
import { ENTRY_STEPS,  STAGES, stageOfTab } from './stages';
import { browserDownload, createExportDeps } from './exportDeps';
import { saveFile } from '../export/download';
import { PdfJoinPanel } from '../features/export/PdfJoinPanel';
import { readFilingSettings, withFilingSettings } from '@arzi/core/pdfJoinPlan';
import { buildDocxParts } from '../export/docxXml';
import { HindiSoundToggle } from '../features/hindi/HindiSoundToggle';
import { HindiShushaToggle } from '../features/hindi/HindiShushaToggle';
import { HindiTypingGroup } from '../features/hindi/HindiTypingGroup';
import { suggestHindiNames } from '../features/hindi/hindiNames';
import { outgoingFreeTexts, outgoingNamesNotInRegister, requestFreeTexts, withOutgoingHidden } from '../drafting/docAnswerNames';
import { findPossibleNamesIn, readNameAnswers, withNotNames } from '@arzi/core/possibleNames';
import type { HindiSoundTyping } from './useHindiSound';
import type { HindiShushaTyping } from './useHindiShusha';
import { HINDI_SOUND_SCHEME } from '@arzi/core/hindiSound';
import { applyNumeralScript } from '@arzi/core/devanagari';
import { draftNumerals, languageSettingsFor } from '@arzi/core/draftLanguage';
import type { DraftPageSettings, PageSetLibrary } from '@arzi/core/pageFormat';
import { EMPTY_PAGE_SET_LIBRARY } from '@arzi/core/pageFormat';
import { PAGE_VALUE_KEYS } from '@arzi/core/pageFormat';
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate';
import { DEFAULT_COURT_TEMPLATE_ID, COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import {
  effectivePageValues, readDraftPageSettings, setOwnPageValue, withDraftPageSettings,
} from '@arzi/core/pageSets';
import { standardPageValues } from '@arzi/core/pageSettings';
import {
  defaultStayTitleLines, readStayTitleOverride, stayTitlePlaceholdersFor, withStayTitleOverride,
} from '@arzi/core/stayTitle';
import { DraftPagePanel } from '../features/pages/DraftPagePanel';
import { MarginRangeContext } from '../features/pages/PageValuesForm';
import type { CaseDocument } from '@arzi/core/document';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';

/**
 * The same entries, whatever order a list holds them in: the merge sorts by id, so a merge that adds no hearing is
 * never turned into a save. Every field an entry stores is compared, a tombstone's stamp included.
 */
const sameDiary = (a: readonly DiaryEntry[], b: readonly DiaryEntry[]): boolean => {
  const key = (entries: readonly DiaryEntry[]): string => entries
    .map((entry) => JSON.stringify([entry.id, entry.hearingDate, entry.orderNote, entry.nextDate, entry.courtOrJudge,
      entry.toDo, entry.createdAt, entry.updatedAt, entry.removedAt]))
    .sort()
    .join('\n');
  return a.length === b.length && key(a) === key(b);
};

export type WorkspaceTab = LegacyTab;

/**
 * A word the advocate hid is never a party: the real parties keep their own order numbers, which decide their tokens,
 * and the hidden words come after them with numbers of their own.
 */
/** Every name the mask map of a register hides, in the form names are compared in. */
const maskedNames = (parties: readonly Party[]): string[] =>
  buildMaskMapFromParties([...parties]).entries.map((entry) => compareForm(entry.original));
const highestOrder = (parties: readonly Party[]): number =>
  parties.reduce((highest, party) => Math.max(highest, party.order), 0);
const realFirstThenHidden = (real: readonly Party[], hidden: readonly Party[]): Party[] =>
  [...real, ...hidden.map((party, index) => ({ ...party, order: highestOrder(real) + index + 1 }))];

/** The draft's id and the versions a record of it was stored with, as this workspace last stored them. */
export interface OwnSavedVersions { id: string; versions: Record<string, number> }
const sameVersions = (a: Record<string, number>, b: Record<string, number>): boolean =>
  Object.keys({ ...a, ...b }).every((key) => a[key] !== undefined && a[key] === b[key]);

export interface MatterWorkspaceProps {
  draftId: string;
  store: DraftStore;
  /** The versions of this draft as the drafts list last read them. A change means a sync stored another record. */
  storedVersions?: string;
  deviceId: DeviceId;
  templates: readonly CourtTemplate[];
  relayBaseUrl: string;
  getIdToken(): string | null;
  /** The account this workspace may send for: the session's sub. */
  accountKey: string;
  /** The named page sets this device holds. Absent: no set to choose from, and the standard values only. */
  pageLibrary?: PageSetLibrary;
  fetchImpl: typeof fetch;
  now(): IsoDateTime;
  /** The app's live Indian day, read again at midnight and when the window comes back. Absent: read from `now` when
   *  the workspace is drawn, so a workspace opened on its own still knows today. */
  today?: IsoDate;
  newId(): string;
  onRelayCall(): void;
  onClose(): void;
  /** The place the Continue card names (gf77 point 1): opened and focused once when the draft is shown. */
  goStep?: { step: NextStep; nonce: number };
  /** Called when a save of this draft, and the fields of the lists it changes, are stored. Absent: nobody listens. */
  onStored?: () => void;
  /** Opens the settings area for one court: the panel's own "open the settings" button. Absent: nothing to open. */
  onOpenSettings?: () => void;
  /**
   * What /v1/me said about Indian Kanoon: true when the owner has it set up, false when not, absent when this relay is
   * older than the field. Absent is "not known", so the Authorities tab keeps its own way of learning it. Nothing of the
   * answer is shown: only whether a search can be offered at all.
   */
  ikConnected?: boolean;
  /** /v1/me's dictation block. Absent (an older relay) means off. */
  dictation?: DictationStatus;
  /** True while this draft view is the one in front. Absent: in front (a workspace opened on its own). */
  inFront?: boolean;
  /** True while a draft switch's save is pending: the still-mounted draft is treated as in front by dictation. */
  switchSaving?: () => boolean;
  /** Tells the dictation provider when a switch save ends, so it re-renders without the app's state. */
  subscribeSwitchSaving?: (listener: () => void) => () => void;
  /** The admin's reference papers switch for this account. Absent means off. The build switch must be on too
   *  (docs/REFERENCE_PAPERS.md); piece P1-6 joins the two. */
  referencePapers?: boolean;
  /**
   * The interface language the app is showing at this moment. A change of it reaches every screen of the open draft
   * at once, without closing and reopening the draft. Absent: the language this browser kept when the draft opened.
   */
  uiLang?: UiLang;
  /**
   * The Hindi by sound switch of the app: its state, the press of the shortcut and the setter. The app mounts it once,
   * so this screen and the settings screen always show the same state. Absent: the workspace draws no switch beside the
   * fields that hold Hindi, and every field keeps its text.
   */
  hindiSound?: HindiSoundTyping;
  /**
   * The Shusha keys switch of the app, mounted beside the by-sound switch. Absent: the workspace draws no
   * Shusha switch beside the fields.
   */
  hindiShusha?: HindiShushaTyping;
  /** The stage shown, when the app keeps it (the address bar). Absent: the workspace keeps its own stage. */
  stage?: Stage;
  /** Called when the advocate chooses another stage. Given with `stage`, the app keeps the chosen stage. */
  onStage?(stage: Stage): void;
  /**
   * Bumped by the app every time the advocate explicitly opens this draft (a list press, Continue, Back to it):
   * the workspace goes back to the Overview step even when the draft is already mounted on another step.
   */
  openNonce?: number;
  /** Controls drawn in the "Draft actions" menu of the draft header. */
  headerActions?: ReactNode;
  /** The small tools of the open draft that are switched on. Absent: read from the build's switches, all off by default. */
  draftTools?: readonly DraftTool[];
  /** F1: starts a new paper from this case, opening the form on the suggestion's type. Absent: plain suggestions. */
  onStartPaper?(id: DocTypeId): void;
  /** After the download of the sample case: opens the new draft form so the advocate starts his own draft. */
  onStartOwnDraft?(): void;
  /** Called whenever the "Draft actions" menu closes: a press outside, Escape or the menu button. */
  onMenuClosed?(): void;
  /** The list the draft was opened from, where its Back returns (Due or Drafts). Absent: Drafts, as before. */
  backTo?: 'due' | 'drafts';
  /**
   * Hands the autosave flush of this open draft to the app, so Connect Google Drive and Sign in again can write any
   * pending text before the page leaves for Google. Called with null when the workspace goes away.
   */
  registerFlush?: (flush: (() => Promise<boolean>) | null, saved?: () => OwnSavedVersions | null) => void;
  /**
   * The app's own ref for this draft's dictation guard: the provider fills it and the app asks it before
   * replacing the open draft, as this screen's Close does. Absent: the workspace keeps its own ref.
   */
  dictationGuardRef?: RefObject<DictationDraftGuard | null>;
  /**
   * The app's own ref for this draft's unsaved-edits guard: the workspace fills it while mounted, and the app asks it
   * before anything that abandons the workspace (a list press, Continue, Back or Forward to another draft).
   */
  unsavedGuardRef?: RefObject<UnsavedGuardHandle | null>;
  /** The case register of this draft. Absent: the switch is off and nothing of it is drawn. */
  caseHost?: OpenCaseHost;
  /** True while the case register's switch is on, also before the host exists (still loading). */
  caseRegisterOn?: boolean;
  /** Told the open paper as the register sees it, again after each change, while the app asks for it. */
  onCasePaper?: (paper: HostPaper | null) => void;
  /** The case's saved name choices. Absent: this paper behaves as one that has none. */
  nameChoices?: NameChoicesPort;
}

const barStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12, alignItems: 'center' };
// How a document type screen frames the notes before a download: that screen has no fold, so the heading always
// stays on the card and changes only with the blocked state of its gate.
const NOTES_OPEN_FRAMING: NotesFraming = { blocked: false, headingInFold: false, countInVerdict: true };
const NOTES_BLOCKED_FRAMING: NotesFraming = { blocked: true, headingInFold: false, countInVerdict: false };
// The view that is not shown holds no open paragraph editor: one stable empty list for it.
const NO_OPEN_EDITORS: readonly OpenParagraphEditor[] = [];
// A paragraph the checks left out leaves its words and its reason in a question; the card reads both back.
const LEFT_OUT_REASON_KEYS: Readonly<Record<string, string>> = {
  no_fact: 'sections.left_out_reason.no_fact',
  unknown_fact: 'sections.left_out_reason.unknown_fact',
  unsupported_date: 'sections.left_out_reason.unsupported_date',
  unsupported_amount: 'sections.left_out_reason.unsupported_amount',
  unknown_token: 'sections.left_out_reason.unknown_token',
  citation_not_listed: 'sections.left_out_reason.citation_not_listed',
  citation_marker: 'sections.left_out_reason.citation_marker',
};
// One paragraph of one section: paragraph ids repeat across sections, so both are in every per-paragraph key.
const paragraphKey = (sectionId: string, paragraphId: string): string => `${sectionId}\u0000${paragraphId}`;
// The unsaved paragraph edits of one section, as ParagraphEditor reports them (paragraph:<sectionId>:<paragraphId>).
const sectionEdits = (sectionId: string) => (id: string): boolean => id.startsWith(`paragraph:${sectionId}:`);
const noticeStyle: CSSProperties = { margin: '0 0 12px', color: 'var(--danger)', overflowWrap: 'anywhere' };
const statusStyle: CSSProperties = { margin: '0 0 12px', overflowWrap: 'anywhere' };
const statusEmptyStyle: CSSProperties = { margin: 0, height: 0 };
const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, overflowWrap: 'anywhere' };
// "View citations" in the Draft stage: a quiet navy link with a 44 px target.
const citationsLinkStyle: CSSProperties = { boxSizing: 'border-box', minHeight: 44, padding: '8px 0', fontSize: '0.9375rem', color: 'var(--accent)', background: 'transparent', border: 0, textDecoration: 'underline', textUnderlineOffset: '0.15em', cursor: 'pointer' };
const pageToggleStyle: CSSProperties = { boxSizing: 'border-box', display: 'inline-block', maxWidth: '100%', minHeight: 44, padding: '8px 0', fontSize: '0.9375rem', color: 'var(--accent)', background: 'transparent', border: 0, textDecoration: 'underline', textUnderlineOffset: '0.15em', textAlign: 'start', overflowWrap: 'anywhere' };
// A title with no space to break at must not widen the page on a phone.
const titleStyle: CSSProperties = { margin: 0, maxWidth: '100%', minWidth: 0, overflowWrap: 'anywhere', wordBreak: 'break-word' };
// The draft header: "‹ Drafts" above, title and the small type and court on the left, saved words and More on the right.
const draftHeaderStyle: CSSProperties = { marginBottom: 12, minWidth: 0 };
const draftHeaderRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, minWidth: 0 };
const draftHeaderMainStyle: CSSProperties = { flex: '1 1 12rem', minWidth: 0 };
const draftHeaderToolsStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, minWidth: 0, maxWidth: '100%' };
// The type line: the type and court in small words, with the creation badge (when the type is unconfirmed) on the same
// line, wrapping under them when the line is full.
const draftMetaStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 8px', margin: 0, fontSize: '0.875rem', minWidth: 0 };
const draftMetaTextStyle: CSSProperties = { minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere' };
const draftMenuStyle: CSSProperties = { position: 'absolute', insetInlineEnd: 0, top: '100%', zIndex: 20, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8, minWidth: 180, maxWidth: 'min(280px, calc(100vw - 32px))', padding: 8, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 'var(--radius-card)', overflowWrap: 'anywhere' };
// Decision 19: the page settings and the e-filing PDF triggers sit in one row, wrapping on phones.
const exportToolsRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-start', marginBottom: 0, minWidth: 0 };
// Decision 3: the parts beside Download (back up) and Download itself share one row, wrapping on phones.
const downloadRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-start', margin: '0 0 12px', minWidth: 0 };
const downloadButtonStyle: CSSProperties = { minHeight: 44, padding: '10px 16px', fontSize: '1rem', maxWidth: '100%' };
const returnChecksStyle: CSSProperties = { minHeight: 44, padding: '8px 12px', maxWidth: '100%' };

/** The time of a stored change on the clock in India, written for the reader; null when the stamp cannot be read. */
const indianTime = (value: string | null, lang: UiLang): string | null => {
  if (value === null) return null;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN',
      { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(at);
  } catch {
    return null;
  }
};

/** 10:58 pm on the clock in India: a time with the widest hour, for the room the save words keep (DraftHeader). */
const SAVE_ROOM_TIME = '2000-01-01T17:28:00Z';

/**
 * The header of an open draft (decisions 10, F-B, A-29): "‹ Drafts" above its title, its type and court in small words,
 * the quiet saved words and the "More" panel that holds the draft's own actions (Delete). On a
 * laptop it stays at the top of the screen and on a phone title and Close share one row; both come from the shared
 * stylesheet.
 */
function DraftHeader({ headerRef, title, typeName, court, metaBadge, saveState, savedAt, onWhy, actions, onClose, onMenuClosed, backTo = 'drafts', t,
  children }: {
  headerRef?: Ref<HTMLDivElement>;
  title: string;
  typeName: string;
  court: string;
  /** Shown on the type line beside the type and court, e.g. the "Not yet confirmed" badge of an unconfirmed type. */
  metaBadge?: ReactNode;
  saveState: SaveState;
  savedAt: string | null;
  onWhy?: () => void;
  actions?: ReactNode;
  onClose(): void;
  onMenuClosed?(): void;
  /** The list Back returns to: the one the draft was opened from. Absent: Drafts, as before. */
  backTo?: 'due' | 'drafts';
  t: T;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const ownRef = useRef<HTMLDivElement | null>(null);
  const setHeaderNode = useCallback((node: HTMLDivElement | null): void => {
    ownRef.current = node;
    if (typeof headerRef === 'function') headerRef(node);
    else if (headerRef !== undefined && headerRef !== null) headerRef.current = node;
  }, [headerRef]);
  // The header's height, kept on the root as --draft-header-h: the Brief rail sticks below it and a focused field
  // scrolled to clears it (the header stays at the top on a laptop). When the header is taller than 40% of the
  // window, or the window is under 600 px tall, the root takes data-draft-header-tall so CSS lets the header and
  // the rail flow and drops scroll padding. Written in a layout effect so the first paint is already right.
  useLayoutEffect(() => {
    const node = ownRef.current;
    const root = document.documentElement;
    if (node === null) return undefined;
    const write = (): void => {
      const height = node.getBoundingClientRect().height;
      root.style.setProperty('--draft-header-h', `${Math.ceil(height)}px`);
      if (height > window.innerHeight * 0.4 || window.innerHeight < 600) {
        root.setAttribute('data-draft-header-tall', '');
      } else {
        root.removeAttribute('data-draft-header-tall');
      }
    };
    write();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(write);
    if (observer !== null) observer.observe(node);
    // A window resize can cross the tall-header thresholds even when the header's own box does not change.
    window.addEventListener('resize', write);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', write);
      root.style.removeProperty('--draft-header-h');
      root.removeAttribute('data-draft-header-tall');
    };
  }, []);
  // The save words change on every typing pause (Saving, then Saved and the time). On a phone they share the title's
  // row, so the room they take is held at the width of the longer of the two (with a two-digit hour): the title keeps
  // its width, the header its height, and the page below never moves while the advocate types or reads. The words are
  // only sizes in draftHeader.css (hidden, no height), never read out.
  const uiLang = useUiLang();
  const roomSaving = t('design_u.save.saving');
  const roomSaved = t('design_u.save.saved_at', { time: indianTime(SAVE_ROOM_TIME, uiLang) ?? '' });
  // Every way the menu closes tells its owner, so a question asked inside the menu is never left standing alone.
  const closeMenu = useCallback((): void => {
    setOpen(false);
    onMenuClosed?.();
  }, [onMenuClosed]);
  // Below 1024 px the open menu has its own history entry, as a side sheet has: the phone's Back closes the menu and
  // the draft stays open.
  const wide = useWide();
  const closeMenuRef = useRef(closeMenu);
  closeMenuRef.current = closeMenu;
  useEffect(() => {
    if (!open || wide) return undefined;
    return pushSheetEntry(() => closeMenuRef.current());
  }, [open, wide]);
  // A press outside the panel closes it. Escape inside the panel closes it and puts the focus back on More; an
  // Escape inside the delete question is the question's own (App.tsx) and closes only the question, so the second
  // press then closes the panel.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event: MouseEvent): void => {
      if (menuRef.current !== null && event.target instanceof Node && menuRef.current.contains(event.target)) return;
      closeMenu();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, closeMenu]);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Escape' || !open) return;
    // Only a press inside the panel (its button or the panel's body) closes it: the stage strip and the rest of the
    // header sit inside this header too now, and an Escape there belongs to that place (a delete question stays
    // asked).
    const inside = menuRef.current !== null && event.target instanceof Node && menuRef.current.contains(event.target);
    if (!inside) return;
    event.preventDefault();
    event.stopPropagation();
    closeMenu();
    buttonRef.current?.focus();
  };
  return (
    <div className="draft-header" ref={setHeaderNode} style={draftHeaderStyle} onKeyDown={onKeyDown}>
      {/* "‹ Drafts": a quiet 13 px link above the title. Its name says where it goes; on a phone only the mirrored
          chevron is shown, in its 48 px box. */}
      <button type="button" className="draft-header__back" onClick={onClose}
        aria-label={t(backTo === 'due' ? 'design_m.back_due_label' : 'polish_shell.back_drafts_label')}>
        <span aria-hidden="true" className="draft-header__back-glyph">‹</span>
        <span aria-hidden="true" className="draft-header__back-icon"><Icon name="chevron-right" size={20} /></span>
        <span aria-hidden="true" className="draft-header__back-word">
          {t(backTo === 'due' ? 'design_m.back_due' : 'polish_shell.back_drafts')}
        </span>
      </button>
      {/* On a phone draftHeader.css lays Back, the title and More out as one row, the save status on a line under the
          title (item 8, title width fix). */}
      <div className="draft-header__row" style={draftHeaderRowStyle}>
        <div className="draft-header__main" style={draftHeaderMainStyle}>
          <h1 id="workspace-heading" className="view-heading draft-header__title" style={titleStyle}>{title}</h1>
          <p className="muted" style={draftMetaStyle}>
            <span style={draftMetaTextStyle}>{typeName}{court === '' ? null : <> · {court}</>}</span>
            {metaBadge}
          </p>
          {children}
        </div>
        <div className="draft-header__tools" style={draftHeaderToolsStyle}>
          {/* Saved reads as quiet grey words with a tick, not a pill (the look lives in theme.css .draft-header__saved). */}
          <span className="draft-header__saved" data-room-saving={roomSaving} data-room-saved={roomSaved}>
            <SaveBadge state={saveState} savedAt={savedAt} {...(onWhy === undefined ? {} : { onWhy })} />
          </span>
          <div ref={menuRef} className="draft-header__more" style={{ position: 'relative', minWidth: 0 }}>
            {/* A plain disclosure of buttons, not a menu: it holds plain buttons and the delete question group, so
                it says aria-expanded and aria-controls and carries no aria-haspopup or menu roles. */}
            <button type="button" ref={buttonRef} aria-expanded={open} aria-controls={menuId}
              onClick={() => { if (open) closeMenu(); else setOpen(true); }}>
              {t('polish_shell.more')}
            </button>
            {open ? (
              // The panel stays open while a button of it is pressed: "Delete this draft" turns into its confirmation
              // inside it, and the answer "Keep it" must be in sight and take the focus. Escape closes the delete
              // question first if it is asked, then the panel; a press outside and a press on More close it too,
              // and the owner hears of every close.
              // A button that opens something on the page itself is marked, and closes the panel that would cover it.
              <div id={menuId} className="draft-header__menu" style={draftMenuStyle}
                onClick={(event) => {
                  if (event.target instanceof Element && event.target.closest('[data-closes-menu]') !== null) closeMenu();
                }}>
                {actions}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The template of a draft: its own templateId, else the one whose id is the default, else the default template. */
const templateOf = (templates: readonly CourtTemplate[], templateId: string | undefined): CourtTemplate => {
  if (templateId !== undefined) {
    const found = templates.find((template) => template.id === templateId);
    if (found !== undefined) return found;
  }
  return templates.find((template) => template.id === DEFAULT_TEMPLATE.id) ?? DEFAULT_TEMPLATE;
};

// Every shipped section, in definition order. The workspace shows one document's rows, chosen by the draft's type.
const ALL_CATALOGUE = catalogueOf(ALL_DEFINITIONS);

// The two version 1 documents, worded exactly as version 1 worded them: a petition keeps its stay application. Their
// names are the workspace's own words, so they are read from the catalogue; the name of any other type is the word its
// definition carries, which is the type's own and not this screen's.
const V1_DOCUMENT_KEYS: readonly { id: DocumentId; labelKey: string }[] = [
  { id: 'petition', labelKey: 'workspace.document.petition' },
  { id: 'stay', labelKey: 'workspace.document.stay' },
];

/** The document tabs of one draft: a petition keeps both version 1 documents, any other type has only itself. */
const documentsFor = (docType: DocumentId, t: T, answers?: Readonly<Record<string, string | boolean>>):
  readonly DocumentChoice[] => {
  if (docType === 'petition') return V1_DOCUMENT_KEYS.map((entry) => ({ id: entry.id, label: t(entry.labelKey) }));
  const definition = definitionFor(docType);
  return definition === null ? [] : [{ id: definition.id, label: docTypeDisplayTitle(definition, answers, t) }];
};

/** The stored interface language, read once when the workspace opens. A browser that refuses storage reads English. */
const storedUiLang = (): UiLang => {
  if (typeof window === 'undefined') return 'en';
  try {
    return createUiLanguageStore(window.localStorage).load();
  } catch {
    return 'en';
  }
};

/**
 * One tab's panel. While the tab is shown the panel holds that screen; while it is not, the panel is an empty hidden
 * element, so every tab points at something and no tab is left without a panel to open. The Entry panel is not made
 * this way: it is mounted for as long as the workspace is open, so the paste box keeps what was typed into it.
 */
function StagePanel({ id, shown, children, foot }: { id: Stage; shown: boolean; children: ReactNode;
  foot?: ReactNode }) {
  // While the panel is hidden the children keep the element of the last time it was shown: React bails out of the
  // unchanged element, so a letter typed in another stage does not draw this stage's paper or cards again. On the
  // render it is shown the newest element is used at once, so the stage is right the moment it appears; its state,
  // open boxes, focus and unsaved words stay because it was never unmounted.
  const kept = useRef<{ children: ReactNode; foot?: ReactNode }>({ children, foot });
  if (shown) kept.current = { children, foot };
  return (
    <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} hidden={!shown}>
      {kept.current.children}{kept.current.foot}
    </div>
  );
}

/**
 * True when this file's citations row warns because the advocate's own check, rather than the app's, let a citation
 * through. That is the one moment the download checks must say so: on the screen where the file actually opens. The
 * gate's own words decide it, so the line can never appear beside a file nothing was checked on.
 */
const freedBySelfCheck = (gate: ExportState['gate']): boolean =>
  gate.items.some((item) => item.id === 'citations' && item.status === 'warn' && item.detail.length > 0);

// Two page values are the same when every field of the one is the field of the other. A paper choice is an object.
const samePageValue = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => samePageValue(left[key], right[key]));
};

/**
 * The Export screen of a draft whose type is not a version 1 document. It is the same set of steps as the version 1
 * panel, without the document switch (the type is fixed when the draft is made): the gate of that type's own required
 * sections, the paper choice, the file name preview and the one Download. The checks, the paper control, the note on a
 * layout nobody has confirmed and Download are the parts both panels draw, so the two screens read alike.
 */
function DocTypeExport({ t, definition, answers, newDraft, exporter, selfChecked, checklist, onRepair, onAddDemand,
  onOpenDemandParagraph, onOpenParagraph, openQuestionId, onOpenQuestion, marginError, marginNotes, notesCount,
  unapprovedSections, onOpenSection, unconfirmedFacts, unconfirmedDates, openPoints, noticeTimeWarning,
  linePrimary }: { t: T;
  definition: DocTypeDefinition; answers?: Readonly<Record<string, string | boolean>>; linePrimary?: boolean;
  exporter: ExportState; selfChecked: boolean; checklist?: ReactNode; notesCount?: number;
  onRepair?(target: string, fold?: string, fieldId?: string): void; onAddDemand?(): void;
  onOpenDemandParagraph?(): void; onOpenParagraph?(sectionId: string, paragraphId: string): void;
  openQuestionId?: string; onOpenQuestion?(questionId: string): void;
  marginError?: boolean; marginNotes?: readonly number[];
  unapprovedSections?: readonly string[]; onOpenSection?(sectionId: string): void;
  unconfirmedFacts?: number; unconfirmedDates?: number; openPoints?: readonly OpenPoint[];
  noticeTimeWarning?: boolean; newDraft: boolean }) {
  const lang = useUiLang();
  const openTexts = [
    ...openPointSentences(t, openPoints ?? []).map((one) => one.text),
    ...((unapprovedSections ?? []).length > 0 ? [unapprovedSentence(t, unapprovedSections ?? [])] : []),
    ...(exporter.gate.canExport && lackingSentence(t, exporter.gate) !== null ? [lackingSentence(t, exporter.gate)!] : []),
    ...((openPoints ?? []).length === 0
      ? [unconfirmedSentence(t, unconfirmedFacts ?? 0, unconfirmedDates ?? 0)].filter((one) => one !== '') : []),
  ];
  return (
    <div style={sectionStyle}>
      <h2 style={{ fontSize: '1rem', margin: '0 0 6px' }}>{t('workspace.export.heading')}</h2>
      <p style={{ margin: '0 0 12px', overflowWrap: 'anywhere' }}>
        {t('doctype.label')}: <strong>{docTypeDisplayTitle(definition, answers, t)}</strong>
        {definition.confirmed ? null : ` — ${t('doctype.unconfirmed')}`}
      </p>
      <DocTypeLabels definition={definition} answers={answers} newDraft={newDraft} />

      <PaperField
        id="doctype-paper"
        label={t('workspace.export.paper_size')}
        value={exporter.paperSize}
        options={exporter.paperOptions}
        customPaper={exporter.customPaper}
        disabled={exporter.busy}
        onPaperSize={exporter.onPaperSize}
      />
      {exporter.marginDefaults === null ? null : (
        <MarginFields
          value={exporter.margins}
          defaults={exporter.marginDefaults}
          outOfRange={marginNotes}
          disabled={exporter.busy}
          onMargins={exporter.onMargins}
        />
      )}
      {marginError === true ? <p role="alert" style={noticeStyle}>{t('export_panel.margin_not_saved')}</p> : null}

      <section aria-labelledby="doctype-checks-heading" style={{ marginBottom: 20 }}>
        <h2 id="doctype-checks-heading" style={{ fontSize: '1rem', margin: '0 0 6px' }}>
          {t('workspace.export.checks_heading')}
        </h2>
        <ExportChecks gate={exporter.gate} gateText={exporter.gateText} definition={definition}
          blocksDetail={exporter.blocksDetail} selfChecked={selfChecked} notesCount={notesCount} onRepair={onRepair} onAddDemand={onAddDemand}
          onOpenParagraph={onOpenParagraph}
          onOpenDemandParagraph={onOpenDemandParagraph} openQuestionId={openQuestionId}
          onOpenQuestion={onOpenQuestion}
          unapproved={unapprovedSections} onOpenSection={onOpenSection}
          unconfirmedFacts={unconfirmedFacts} unconfirmedDates={unconfirmedDates} openPoints={openPoints}
          noticeTimeWarning={noticeTimeWarning} alreadySaid={SAID_IN_VERDICT} />
        {exporter.gate.canExport ? null : (
          <p style={{ margin: '6px 0 0' }}>
            {t('workspace.export.blocked_note')}
          </p>
        )}
      </section>

      {checklist}

      {exporter.unconfirmed.length === 0 ? null : (
        <div style={{ marginBottom: 20 }}>
          <ExportLayoutNote
            templateName={exporter.templateName}
            templateRevision={exporter.templateRevision}
          />
        </div>
      )}

      {exporter.indexNote === '' ? null : (
        <p style={{ margin: '0 0 6px', overflowWrap: 'anywhere' }}>{exporter.indexNote}</p>
      )}
      <p style={{ margin: '0 0 12px', overflowWrap: 'anywhere' }}>
        {t('workspace.export.file_name')} {exporter.fileNamePreview}
      </p>
      <div style={downloadRowStyle}>
        <button type="button" onClick={exporter.onBackup} style={downloadButtonStyle}>
          {t('workspace.export.backup_first')}
        </button>
        <DownloadAction canExport={exporter.gate.canExport} busy={exporter.busy} onExport={exporter.onExport}
          points={openTexts} linePrimary={linePrimary === true} />
      </div>
      {exporter.lastExportAt === null ? null : (
        <p style={{ margin: '0 0 6px' }}>{t('workspace.export.last_export', { when: exportTimeText(exporter.lastExportAt, lang) })}</p>
      )}
      {exporter.exportWarnings.length === 0 ? null : (
        <div role="status">
          <p style={{ margin: '0 0 6px' }}>{t('workspace.export.warnings_heading')}</p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} aria-label={t('workspace.export.warnings_label')}>
            {exporter.exportWarnings.map((warning) => (
              <li key={warning.code} style={{ overflowWrap: 'anywhere' }}>
                {t(warning.count === 1 ? 'workspace.export.warned_once' : 'workspace.export.warned_many',
                  { text: warning.text, count: warning.count })}
              </li>
            ))}
          </ul>
        </div>
      )}
      {exporter.error === null ? null : <p role="alert" style={noticeStyle}>{exporter.error}</p>}
    </div>
  );
}

// The Indian day of this instant, as the tracker reads it: just after midnight in India the UTC day is still the day
// before, and a date typed for today must not read as a later one. The machine's own time zone never moves it.
export const localDay = (at: IsoDateTime): IsoDate => indiaDay(new Date(at));

// The number a printed paragraph label stands for: arabic digits, a bijective alphabetic label or a lower-case
// roman numeral. A label of another style gives null and the caller falls back to the place in the section.
const numberOfLabel = (label: string, style: string | undefined): number | null => {
  if (/^\d+$/.test(label)) return Number.parseInt(label, 10)
  if (style === 'lower_roman') {
    if (!/^[ivxlcdm]+$/.test(label)) return null
    const values: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 }
    let total = 0
    for (let at = 0; at < label.length; at += 1) {
      const value = values[label.charAt(at)] ?? 0
      const next = values[label.charAt(at + 1)] ?? 0
      total += value < next ? -value : value
    }
    return total > 0 ? total : null
  }
  if (style === 'upper_alpha' || style === 'lower_alpha') {
    if (!/^[A-Za-z]+$/.test(label)) return null
    let total = 0
    for (let at = 0; at < label.length; at += 1) {
      const code = label.charCodeAt(at)
      const digit = style === 'upper_alpha' ? code - 65 : code - 97
      if (digit < 0 || digit > 25) return null
      total = total * 26 + digit + 1
    }
    return total
  }
  return null
}

// The brief's steps in the order the stage draws them, the one list the panes, the rail, the folds and the screen
// reader all follow (Parties stands above The order and the facts).
const STEP_ORDER: ReadonlyMap<string, number> = new Map(ENTRY_STEPS.map((entry, index) => [entry.id, index]));

export function MatterWorkspace(p: MatterWorkspaceProps) {
  // The app's language arrives as a prop, so a change of it while this draft is open reaches every screen at once; the
  // language this browser kept is only the fallback for a workspace opened on its own.
  const [kept] = useState<UiLang>(storedUiLang);
  const uiLang = p.uiLang ?? kept;
  return (
    <UiLangProvider value={uiLang}>
      <WorkspaceScreen {...p} uiLang={uiLang} />
    </UiLangProvider>
  );
}

function WorkspaceScreen(p: MatterWorkspaceProps) {
  const t = useT();
  const [initial, setInitial] = useState<DraftRecord | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  // Every draft opens on stage Brief. The app may keep the stage itself (the address bar); when it does, `stage` is
  // its and `onStage` is told every change.
  const [ownStage, setOwnStage] = useState<Stage>('brief');
  const stage = p.stage ?? ownStage;
  const onStageChange = p.onStage;
  const controlled = p.stage !== undefined;
  const setStage = useCallback((next: Stage): void => {
    if (!controlled) setOwnStage(next);
    onStageChange?.(next);
  }, [controlled, onStageChange]);

  // Decision 2: a new stage's name is said in the polite live region; the focus stays where the advocate put it.
  const announcedStage = useRef<Stage | null>(null);
  useEffect(() => {
    if (announcedStage.current === stage) return;
    const first = announcedStage.current === null;
    announcedStage.current = stage;
    if (first) return;
    const entry = STAGES.find((one) => one.id === stage);
    if (entry !== undefined) announce(t(entry.labelKey));
  }, [stage, t]);

  useEffect(() => {
    let cancelled = false;
    setInitial(null);
    setLoadFailed(false);
    void p.store
      .get(p.draftId)
      .then((record) => {
        if (cancelled) return;
        if (record === null) setLoadFailed(true);
        else setInitial(record);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [p.store, p.draftId]);

  return (
    <section style={sectionStyle}>
      {initial === null ? (
        <StageStepper stage={stage} done={{}} onStage={setStage} />
      ) : null}
      {loadFailed ? (
        <>
          <p role="alert">{t('workspace.load_failed')}</p>
          <button type="button" onClick={p.onClose}>{t('workspace.close')}</button>
        </>
      ) : null}
      {loadFailed || initial !== null ? null : <p role="status">{t('workspace.opening')}</p>}
      {initial === null ? null : (
        <WorkspaceBody key={initial.meta.id} props={p} initial={initial} stage={stage} onStage={setStage} />
      )}
    </section>
  );
}

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
/** Whether at least half of the words of `part` stand in `whole`, whatever their capitals and punctuation. */
const mostlyFrom = (part: string, whole: string): boolean => {
  const held = new Set(wordsOf(whole));
  const words = wordsOf(part);
  return whole.includes(part) || words.filter((word) => held.has(word)).length * 2 >= words.length;
};

// What a saved draft keeps for the "what to do next" line on the first screen. One fixed function outside the
// component: a new one on every draw renews the save handler, and the effects that hold it then never stop running.
const withNextSummary: NonNullable<Parameters<typeof useMatterAutosave>[0]['onSaveMeta']> = (meta, body) =>
  ({ ...meta, nextSummary: nextSummaryOf(meta.docType ?? (body.docTypeId ?? 'petition'), body) });

const WorkspaceBody = ({ props: p, initial, stage, onStage }: { props: MatterWorkspaceProps;
  initial: DraftRecord; stage: Stage; onStage(next: Stage): void }) => {
  const { draftId, store, deviceId, templates, relayBaseUrl, getIdToken, accountKey, fetchImpl, now, newId, onRelayCall, onClose,
    inFront = true, switchSaving, subscribeSwitchSaving }
    = p;
  // The one Indian day this workspace reads: the app's live day when it is passed (it moves at midnight even while
  // the draft stays open), else the day of `now`. Every "after today" check and every today's date follows it.
  const liveDay = p.today ?? localDay(now());
  // A tab opened by a press on a tab, on Send, on "Open annexures" or on "Continue to" takes the focus, so a keyboard
  // user is never thrown back to the top of the document. Nothing is focused when a draft is first drawn, so opening
  // one leaves the focus where the advocate put it.
  const headerRef = useRef<HTMLDivElement | null>(null);
  const wide = useWide();
  // Set from drafting.busy further down, where the drafting hook is made.
  const [answerDue, setAnswerDue] = useState(false);
  const [factsDue, setFactsDue] = useState(false);
  // A document reading on its way (a question, a summary or a review) is paid as a section is: only the Reload of a
  // new version asks about it, so it has its own flag, apart from the answer due above.
  const [readingDue, setReadingDue] = useState(false);
  const { edits, guard, leave, isAsking, choice } = useUnsavedGuard(p.unsavedGuardRef, answerDue, factsDue, readingDue);
  const [step, setStep] = useState<EntryStep>('overview');
  const [draftView, setDraftView] = useState<DraftView>(wide ? 'sheet' : 'cards');
  const [questionsOpen, setQuestionsOpen] = useState(false);
  // A question a link led to (a status line, a check of Check and download): its panel opens and its group opens
  // with it, and the nonce focuses the question again when a link leads to it a second time.
  const [revealQuestion, setRevealQuestion] = useState<{ id: string; nonce: number } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  // A word typed into the send sheet's "Word or name to hide" and not yet hidden outlives the sheet: system Back,
  // Cancel and Close shut it, and reopening it for this matter brings the word back with Confirm and send still off.
  // Held in memory only, for the account it was typed under: never sent, never hidden by itself. It goes when the box
  // is cleared, when the word is hidden, after a send, or when the account changes.
  const [heldSendWord, setHeldSendWord] = useState<{ account: string; word: string }>({ account: accountKey, word: '' });
  const sendWordHeld = heldSendWord.account === accountKey ? heldSendWord.word : '';
  const [factNonce, setFactNonce] = useState(0);
  // The fact the notice above the cards asked to confirm (null: the first unconfirmed fact, as before).
  const [factToConfirm, setFactToConfirm] = useState<string | null>(null);
  // The "Tell Arzi what to change" box the notice above the cards asked to focus, bumped for each request.
  const [instructionFocus, setInstructionFocus] = useState<{ sectionId: string; nonce: number } | null>(null);
  const instructionFocusNonce = useRef(0);
  const [partyFocusNonce, setPartyFocusNonce] = useState(0);
  // A missing party detail named by a note or a repair: the party register opens that party's sheet with the details
  // unfolded and the keyboard in the box, keyed by a nonce so the same box asked for twice is focused again.
  const [partyDetail, setPartyDetail] = useState<{ partyId: string; field: string; nonce: number } | null>(null);
  const partyDetailNonce = useRef(0);
  const requestPartyDetail = useCallback((partyId: string, field: string): void => {
    partyDetailNonce.current += 1;
    setPartyDetail({ partyId, field, nonce: partyDetailNonce.current });
  }, []);
  // Bumped whenever a link (a repair, Continue, a status-line jump) asks for a step to be revealed, even when that
  // step is already the one shown: EntrySteps opens, scrolls to and focuses it on the nonce, wide or narrow.
  const [revealNonce, setRevealNonce] = useState(0);
  // Only Overview's Continue names no target of its own: on a phone its reveal puts the focus on the fold head so the
  // keyboard stays down. Every other reveal (a repair, the party register's Add button) keeps the focus on its target.
  const [revealFocus, setRevealFocus] = useState<'head' | 'target'>('target');
  // The exact field a repair asked for, handed to EntrySteps with the nonce so it focuses that box after its reveal.
  const [revealField, setRevealField] = useState<string | null>(null);
  // The stage whose place a link asked for (a repair to its step or answer box, a note to its paragraph): a change
  // to that stage keeps the place the link goes to and does not open the stage at its top.
  const askedStage = useRef<Stage | null>(null);
  // Set while a popstate is in hand: a stage the browser's Back or Forward brings keeps the place the browser saved.
  const byHistory = useRef(false);
  const requestReveal = useCallback((focus: 'head' | 'target' = 'target', field: string | null = null): void => {
    askedStage.current = 'brief';
    setRevealFocus(focus);
    setRevealField(field);
    setRevealNonce((nonce) => nonce + 1);
  }, []);
  // A draft opened again from a list or Continue starts on its Overview, even when its workspace never unmounted.
  const openedAt = useRef(p.openNonce);
  useEffect(() => {
    if (p.openNonce === undefined || p.openNonce === openedAt.current) return;
    openedAt.current = p.openNonce;
    setStep('overview');
  }, [p.openNonce]);
  const setStage = useCallback((next: Stage): void => {
    onStage(next);
  }, [onStage]);
  const goStage = useCallback((next: Stage): void => {
    guard(() => {
      setStage(next);
      // The new stage's tab takes the focus, so it never falls to the page (e.g. after Next: Draft).
      globalThis.document.getElementById(`tab-${next}`)?.focus();
    });
  }, [guard, setStage]);

  // Decision 8: a tab other than Entry opens at its top, so the advocate starts at the title and the tab strip. The
  // stage's own panel is scrolled to, not the header (which sticks to the window and so cannot scroll), and the page's
  // scroll padding keeps the panel's top clear under the header. Entry keeps its place, and the Entry panel keeps the
  // text typed into it. A link that asked for a place on the stage it opens keeps that place, and a stage brought by
  // the browser's Back or Forward keeps the place the browser saved. Declared before the place-and-focus effect below
  // so a link that opens one paragraph scrolls to that paragraph last.
  const openedStage = useRef<Stage>(stage);
  useEffect(() => {
    const mark = (): void => { byHistory.current = true; };
    const own = (): void => { byHistory.current = false; };
    window.addEventListener('popstate', mark);
    window.addEventListener('pointerdown', own, true);
    window.addEventListener('keydown', own, true);
    return () => {
      window.removeEventListener('popstate', mark);
      window.removeEventListener('pointerdown', own, true);
      window.removeEventListener('keydown', own, true);
    };
  }, []);
  useEffect(() => {
    if (openedStage.current === stage) return;
    openedStage.current = stage;
    const asked = askedStage.current === stage;
    askedStage.current = null;
    const history = byHistory.current;
    byHistory.current = false;
    if (stage === 'brief' || asked || history) return;
    const panel = globalThis.document.getElementById(`panel-${stage}`);
    if (panel !== null && typeof panel.scrollIntoView === 'function') panel.scrollIntoView({ block: 'start' });
  }, [stage]);

  // Whether the advocate pressed the check: the result itself is always read from the matter as it stands now.
  const [contradictionsAsked, setContradictionsAsked] = useState(false);
  const [previewStale, setPreviewStale] = useState(false);
  const [casePreviewNote, setCasePreviewNote] = useState<string | null>(null);
  const [casePreviewBlocked, setCasePreviewBlocked] = useState(false);
  const [closeUnsaved, setCloseUnsaved] = useState(false);
  // Set when Close is pressed while dictation is still recording or its text is not yet inserted.
  const [closeDictation, setCloseDictation] = useState(false);
  // Set when that question was opened by "Close without saving", so its "Close anyway" drops the unsaved change.
  const dropOnClose = useRef(false);
  const ownDictationGuard = useRef<DictationDraftGuard | null>(null);
  const dictationGuard = p.dictationGuardRef ?? ownDictationGuard;
  // "Show <box>" in the single Dictate button's header: open the stage, and on the Brief the step, the target box
  // lives on; the provider then scrolls to and focuses the box once it is mounted. A box names its old tab id when
  // it gives one; its key says which Brief step holds it. A paragraph or section box lives in the Edit sections
  // cards, which the Reading view hides, so Show returns the Draft stage to those cards (Opus M2). A paragraph's box
  // opens where the advocate is: on the paper in the Reading view, on its card in Edit sections (the card's revealer
  // asks the workspace, which keeps the view as it is).
  const showDictationTarget = useCallback((targetTab: string | undefined, boxKey: string): void => {
    const kind = boxKey.split(':')[0] ?? '';
    const briefStep: EntryStep | null = kind === 'paste' ? 'order'
      : kind === 'interview' ? 'questions'
        : kind === 'fact' || kind === 'event' ? 'facts'
          : kind === 'diary' ? 'diary' : null;
    const target = targetTab === undefined ? null : stageOfTab(targetTab);
    const next: Stage | null = target ?? (briefStep !== null ? 'brief'
      : kind === 'paragraph' || kind === 'section' || kind === 'question' ? 'draft' : null);
    if (next === null) return;
    askedStage.current = next;
    setStage(next);
    if (next === 'draft' && kind === 'section') setDraftView('cards');
    if (next === 'draft' && kind === 'question') setQuestionsOpen(true);
    if (next !== 'brief' || briefStep === null) return;
    setStep(briefStep);
    requestReveal();
  }, [requestReveal, setDraftView, setStage]);

  // One memory-only cache for this workspace: judgment text never reaches the store.
  const cacheRef = useRef(createJudgmentCache({ maxEntries: 8 }));
  // The judgment cache belongs to one account: a sign-out or another account empties it, so no judgment one advocate
  // read is ever shown or reused under the next. The call sits here because the cache lives here, not in App.
  const ikScope = useMemo(() => createIkSessionScope(cacheRef.current), []);
  useEffect(() => {
    ikScope.accountChanged(accountKey);
  }, [ikScope, accountKey]);

  // The one citation whose own check is being recorded. null: the form is closed. Never more than one at a time.
  const [selfCheckKey, setSelfCheckKey] = useState<string | null>(null);

  const onRelayCallRef = useRef(onRelayCall);
  onRelayCallRef.current = onRelayCall;
  const tokenRef = useRef(getIdToken);
  tokenRef.current = getIdToken;

  // The screens of this workspace read in the interface language the app is showing; the language of the interface
  // comes from the provider around this screen.
  const uiLang = useUiLang();
  // One controller and one account binding for this workspace, made once, when it opens.
  const abortRef = useRef<AbortController | null>(null);
  if (abortRef.current === null) abortRef.current = new AbortController();
  const signal = abortRef.current.signal;
  const bindingRef = useRef<ReturnType<typeof createAccountBinding> | null>(null);
  if (bindingRef.current === null) {
    bindingRef.current = createAccountBinding({ account: accountKey, openToken: getIdToken(),
      getToken: () => tokenRef.current() });
  }
  const binding = bindingRef.current;

  // Every request carries the workspace's signal, so Close or an account change stops it where it stands.
  const guardedFetch = useMemo<typeof fetch>(() => (input, init) =>
    fetchImpl(input, { ...init, signal }), [fetchImpl, signal]);

  // A reading request may carry an abort of its own ("Stop waiting") besides the workspace's: either one stops it.
  const readingFetch = useMemo<typeof fetch>(() => (input, init) => {
    const own = init?.signal;
    if (!own) return fetchImpl(input, { ...init, signal });
    const either = new AbortController();
    const stop = (): void => { either.abort(); };
    own.addEventListener('abort', stop);
    signal.addEventListener('abort', stop);
    if (own.aborted || signal.aborted) stop();
    return fetchImpl(input, { ...init, signal: either.signal });
  }, [fetchImpl, signal]);

  useEffect(() => () => {
    abortRef.current?.abort();
    bindingRef.current?.close();
  }, []);

  // Each body is kept with the names it was masked with, so a body made a while ago (a long run of citation checks) is
  // held against its own names and never against the ones on screen when it is sent.
  const madeWith = useRef(new WeakMap<object, ReadonlySet<string>>());
  const build = useCallback<BuildOutgoing>((op, request, map) => {
    const built = buildOutgoing(op, request, map);
    if (built.ok) madeWith.current.set(built.body, new Set(map.entries.map((entry) => compareForm(entry.original))));
    return built;
  }, []);
  // Set once the draft is read, further down. A refused request says why in the interface language.
  const registerIsCurrent = useRef<(names: ReadonlySet<string>) => Promise<boolean>>(async () => false);
  // Holds the paper for one request that leaves, a lookup too: no other version of it is taken up until the reply is in.
  const holdForCall = useRef<() => () => void>(() => () => undefined);
  const langRef = useRef(uiLang);
  langRef.current = uiLang;
  const ifCurrent = useCallback(async <T,>(body: object, send: () => Promise<CallResult<T>>): Promise<CallResult<T>> => {
    const names = madeWith.current.get(body);
    if (names !== undefined && await registerIsCurrent.current(names)) {
      const landed = holdForCall.current();
      try {
        const result = await send();
        onRelayCallRef.current();
        return result;
      } finally {
        landed();
      }
    }
    return { ok: false, status: 0, code: 'unmasked_name', message: translate(langRef.current, 'workspace.msg.register_moved'),
      retryable: true };
  }, []);

  // A citation check whose answer never comes is given up after the same wait as a section, a lookup sooner: only that
  // request is aborted, what arrives later is dropped, and the screen says the service took too long. Nothing is sent
  // again by itself.
  const within = useCallback(async <T,>(send: (own: typeof fetch) => Promise<CallResult<T>>,
    waitMs: number): Promise<CallResult<T>> => {
    const own = new AbortController();
    const close = (): void => { own.abort(); };
    signal.addEventListener('abort', close);
    if (signal.aborted) close();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<CallResult<T>>((resolve) => {
      timer = setTimeout(() => {
        own.abort();
        resolve({ ok: false, status: 0, code: 'upstream_timeout', retryable: true,
          message: messageIn(langRef.current, 'upstream_timeout') });
      }, waitMs);
    });
    try {
      return await Promise.race([send((input, init) => fetchImpl(input, { ...init, signal: own.signal })), late]);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', close);
    }
  }, [fetchImpl, signal]);

  const model = useMemo(() => {
    const inner = (own: typeof fetch) =>
      createModelClient({ baseUrl: relayBaseUrl, getIdToken: () => binding.token(), fetchImpl: own });
    return { call: (body: Parameters<ModelClient['call']>[0]) =>
      ifCurrent(body, () => within((own) => inner(own).call(body), STOP_WAITING_AFTER_MS)) };
  }, [relayBaseUrl, within, binding, ifCurrent]);

  // The drafting calls have an abort of their own, so "Stop waiting" stops that request and no other. The signal is
  // made before the call is held for the register, so a call stopped meanwhile never goes out.
  const draftingAbort = useRef<AbortController | null>(null);
  const draftingModel = useMemo(() => ({ call: (body: Parameters<ModelClient['call']>[0]) => {
    const own = new AbortController();
    draftingAbort.current = own;
    const close = (): void => { own.abort(); };
    signal.addEventListener('abort', close);
    if (signal.aborted) close();
    const inner = createModelClient({ baseUrl: relayBaseUrl, getIdToken: () => binding.token(),
      fetchImpl: (input, init) => fetchImpl(input, { ...init, signal: own.signal }) });
    return ifCurrent(body, () => inner.call(body)).finally(() => { signal.removeEventListener('abort', close); });
  } }), [relayBaseUrl, fetchImpl, signal, binding, ifCurrent]);
  const abortDrafting = useCallback((): void => { draftingAbort.current?.abort(); }, []);

  const ik = useMemo(() => {
    const inner = (own: typeof fetch) =>
      createIkClient({ baseUrl: relayBaseUrl, getIdToken: () => binding.token(), fetchImpl: own });
    type Ik = ReturnType<typeof inner>;
    const wrap = async <T,>(call: () => Promise<T>): Promise<T> => {
      const landed = holdForCall.current();
      try {
        const result = await call();
        onRelayCallRef.current();
        return result;
      } finally {
        landed();
      }
    };
    return {
      search: (body: Parameters<Ik['search']>[0]) => ifCurrent(body, () => within((own) => inner(own).search(body), LOOKUP_WAIT_MS)),
      meta: (body: Parameters<Ik['meta']>[0]) => wrap(() => within((own) => inner(own).meta(body), LOOKUP_WAIT_MS)),
      doc: (body: Parameters<Ik['doc']>[0]) => wrap(() => within((own) => inner(own).doc(body), LOOKUP_WAIT_MS)),
      fragment: (body: Parameters<Ik['fragment']>[0]) => ifCurrent(body, () => within((own) => inner(own).fragment(body), LOOKUP_WAIT_MS)),
    };
  }, [relayBaseUrl, within, binding, ifCurrent]);

  const draftingCore = useMemo(() => ({
    buildMaskMapFromParties, maskDeep, unmaskDeep, findUnmasked, buildSectionRequest,
    parseSectionOutput, parseExtractOutput, enforceGrounding, groundExtraction,
    validateCiteMarkers, stripUnlisted, appendRevision, catalogue: ALL_CATALOGUE,
  }), []);

  const checksCore = useMemo(() => ({
    citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
    parseSupportOutput, maskDeep, buildMaskMapFromParties, findUnmasked,
  }), []);

  // The tracker filters a draft by its type and its court, so both are written to DraftMeta on save. The type is the
  // one chosen when the draft was made (else the one stored in the matter); the court is the case detail the advocate
  // typed. A version 1 draft with neither is written exactly as before.
  const metaWanted = useRef<{ docType: string | null; court: string }>({ docType: null, court: '' });
  const metaWriting = useRef(false);
  // Set when a save asks for a patch while one is already running: the running loop reads the wanted fields again
  // when its write lands, so a value typed meanwhile is never left for another edit.
  const metaAgain = useRef(false);
  const { onStored } = p;
  const onStoredRef = useRef(onStored);
  useEffect(() => { onStoredRef.current = onStored; }, [onStored]);
  // The versions of the last record this workspace stored for this draft, body or meta. Read by the drafts list before a
  // delete, so this tab's own save is not taken for another change.
  const ownSaved = useRef<OwnSavedVersions | null>(null);
  // The entries of the list a stored body holds, read by the module that owns their shape. Any body, of any build, is
  // safe here: a damaged field reads as no diary, and nothing is written for one that holds none.
  const diaryOf = (body: Record<string, unknown>): readonly DiaryEntry[] => readDiary(body.diary);
  const patchMeta = useCallback((written: DraftRecord): void => {
    if (metaWriting.current) {
      metaAgain.current = true;
      return;
    }
    const wanted = metaWanted.current;
    // The next date the diary names for the record just written. A null patch writes nothing, so a draft that keeps no
    // diary, and one whose advocate set the date by hand, keep the value the tracker and the due list already read.
    const diaryPatch = nextDatePatch(
      { nextDate: written.meta.nextDate, nextDateFrom: written.meta.nextDateFrom }, diaryOf(written.body));
    if ((wanted.docType === null || written.meta.docType === wanted.docType)
      && (written.meta.court ?? '') === wanted.court && diaryPatch === null) {
      onStoredRef.current?.();
      return;
    }
    metaWriting.current = true;
    const targetId = written.meta.id;
    void (async () => {
      try {
        // Three rounds at most: one read and one write per round, and a further round only when a change landed while
        // that write ran. A refused write ends the loop; the next save writes the fields again, as before.
        for (let round = 0; round < 3; round += 1) {
          metaAgain.current = false;
          const fresh = await store.get(targetId);
          if (fresh === null || fresh.meta.deleted) return;
          const want = metaWanted.current;
          const patch: Partial<DraftMeta> = {};
          if (want.docType !== null && fresh.meta.docType !== want.docType) patch.docType = want.docType;
          if ((fresh.meta.court ?? '') !== want.court) patch.court = want.court;
          // The diary is read against the record just read, so the date written is the one its own entries name. It
          // never writes a due date, and it never writes at all over a date the advocate set.
          const diary = nextDatePatch(
            { nextDate: fresh.meta.nextDate, nextDateFrom: fresh.meta.nextDateFrom }, diaryOf(fresh.body));
          if (diary !== null) {
            patch.nextDate = diary.nextDate;
            patch.nextDateFrom = diary.nextDateFrom;
          }
          if (Object.keys(patch).length === 0) return;
          const next: DraftRecord = { ...fresh, meta: bumpVersion({ ...fresh.meta, ...patch }, deviceId, now()) };
          const held = ownSaved.current;
          const stored = await store.replaceIf(targetId, { ...fresh.meta.versions }, next);
          // Only a write over the versions this tab last stored is its own. A record another tab saved meanwhile is
          // not vouched for here, so the next delete is checked against the older versions and refused.
          if (stored && held !== null && held.id === targetId && sameVersions(held.versions, fresh.meta.versions)) {
            ownSaved.current = { id: targetId, versions: { ...next.meta.versions } };
          }
          // A refused write means the record moved on under us: the next round reads it again and patches that one.
          // Otherwise a round follows only when a change landed while this write ran.
          if (stored && !metaAgain.current) return;
        }
      } catch {
        // The draft body is what matters; the tracker's fields are written again at the next save.
      } finally {
        metaWriting.current = false;
        onStoredRef.current?.();
      }
    })();
  }, [store, deviceId, now]);

  // The time of the last stored change, shown by the save badge on the clock in India. The record's own stamp
  // covers a draft opened after an earlier save; every write this workspace makes moves it through onSaved.
  const [storedAt, setStoredAt] = useState<string | null>(initial.meta.updatedAt ?? null);
  const noteSaved = useCallback((written: DraftRecord): void => {
    setStoredAt(written.meta.updatedAt ?? null);
    ownSaved.current = { id: written.meta.id, versions: { ...written.meta.versions } };
    patchMeta(written);
  }, [patchMeta]);
  const autosave = useMatterAutosave({ store, deviceId, draftId, initial, now, newId, onSaved: noteSaved, onSaveMeta: withNextSummary });
  // The switch is on also while the host itself is still loading (caseHost undefined): the app says so with
  // caseRegisterOn, because a host that is not there yet must not be taken for a switch that is off.
  const caseSwitchOn = p.caseRegisterOn === true || p.caseHost !== undefined || readCaseRegisterSetting().enabled;
  const stored = autosave.matter;
  // The case register: absent while its switch is off, and then nothing below is drawn, read or handed on.
  const { caseHost, onCasePaper } = p;
  const caseRecord = caseHost === undefined || caseHost.caseId === null ? undefined : caseHost.state.record;
  // A paper that others of its case were made from can hold nothing of the case itself, while the case host knows it as
  // a paper of the case. It is guarded like the others, and its state is written with the first name the guard adds:
  // opening it writes nothing. With no record there is no case yet, only papers made from one another.
  const caseBody = stored as unknown as Record<string, unknown>;
  const holdsNoCase = readCaseLink(caseBody.caseLink) === null && paperStateOf(caseBody) === null;
  // While the drafts are still being read, or can't be, nobody knows whether others were made from it: nothing goes.
  const hostUnread = holdsNoCase && (caseHost === undefined ? p.caseRegisterOn === true : caseHost.caseId === UNREAD_CASE);
  // A record that isn't here yet frees only a paper that nobody put in a case. One that says it is in a case waits.
  const saysInCase = caseHost?.saysInCase === true;
  const hostRoot = holdsNoCase && caseHost !== undefined && caseHost.caseId === (caseHost.rootId ?? draftId)
    && (caseRecord !== 'missing' || saysInCase)
    && !(typeof caseRecord === 'object' && caseRecord !== null && caseRecord.deleted);
  // A second copy of a paper of a case holds words of that case, also when it says nothing of it: nothing goes from it.
  const copiedRecord = caseHost?.copiedCase?.record;
  const hostCopy = holdsNoCase && copiedRecord !== undefined
    && (copiedRecord === 'missing' ? saysInCase : copiedRecord === null || !copiedRecord.deleted);
  // The marks of the name guard count only while the paper stands in a case and the switch is on.
  const storedMatter = useMemo(() => {
    if (caseSwitchOn && (hostRoot || standsInCase(stored as unknown as Record<string, unknown>))) return stored;
    return stored.parties.some((party) => (party as { guard?: unknown }).guard !== undefined)
      ? { ...stored, parties: withoutGuardMarks(stored.parties) } : stored;
  }, [stored, caseSwitchOn, hostRoot]);
  // The court and bench chosen when the draft was made (its court template) stand in the Court and Bench fields of
  // the Brief's Court and counsel step from the moment it opens, also on a draft saved before this rule. A field
  // the advocate typed is never replaced (draftCourt.ts); nothing is written until the draft is saved.
  const matter = useMemo(() => withDraftCourt(storedMatter), [storedMatter]);
  // The stored paper this draw's matter was made from: a preview made from it compares equal to the saved paper.
  const storedForMatter = useRef(storedMatter);
  storedForMatter.current = storedMatter;
  // The body as drawn (a template court and bench standing in) and the body as stored. An edit made on the drawn
  // body leaves out a court or bench only shown, so it never reaches the saved draft (draftCourt.ts).
  const shownCourt = useRef({ shown: storedMatter, stored: storedMatter });
  shownCourt.current = { shown: matter, stored: storedMatter };

  const [caseOpen, setCaseOpen] = useState(false);
  // The small tools of the open draft (hearing sheet, final Word check, client questions): one open at a time.
  const draftTools = useMemo(() => draftToolsFor(p.draftTools ?? readDraftTools(), matter.docTypeId), [p.draftTools, matter.docTypeId]);
  const [draftTool, setDraftTool] = useState<DraftTool | null>(null);
  // Counts the times a tool was asked for, so choosing the same tool again from the menu takes the reader back to it.
  const [draftToolAsked, setDraftToolAsked] = useState(0);
  // The tool chosen while the scans were open: the pages in the scans tool live only there, so the scans are asked
  // first, and the chosen tool opens only after the answer that loses them, never on "Stay here".
  const [toolAfterScans, setToolAfterScans] = useState<DraftTool | null>(null);
  const [scansLeaveAsked, setScansLeaveAsked] = useState(0);
  // The draft's own Close pressed while the scans are open: the scans ask before their pages are lost, and the draft
  // closes only after the answer that lets them go; "Stay here" keeps both the draft and the scans.
  const [closeAfterScans, setCloseAfterScans] = useState(false);
  // The client question list's typed line and ticks, kept with this draft on this device (never synced).
  const [clientQuestionsMemo, setClientQuestionsMemo] = useState<ClientQuestionsMemo>(
    () => readClientQuestionsMemo(accountKey, draftId) ?? { ticks: {}, opening: null });
  const openDraftTool = (tool: DraftTool) => {
    if (draftTool === 'scans' && tool !== 'scans') {
      setToolAfterScans(tool);
      // A tool chosen from the menu replaces a draft Close still waiting on the scans' answer.
      setCloseAfterScans(false);
      setScansLeaveAsked((n) => n + 1);
      return;
    }
    setToolAfterScans(null);
    setDraftTool(tool);
    setDraftToolAsked((n) => n + 1);
  };
  const caseFiled = caseHost?.filed ?? false;
  const caseOn = caseHost !== undefined;
  const { editWith: editCasePaper, flush: flushCasePaper } = autosave;
  const casePaper = useMemo<HostPaper | null>(() => (caseOn ? { draftId, title: initial.meta.title, filed: caseFiled, matter,
    edit: editCasePaper, flush: flushCasePaper } : null),
  [caseOn, caseFiled, draftId, initial.meta.title, matter, editCasePaper, flushCasePaper]);
  useEffect(() => { onCasePaper?.(casePaper); }, [onCasePaper, casePaper]);
  useEffect(() => () => { onCasePaper?.(null); }, [onCasePaper]);
  // People of the open case record for a paper linked to a case (caseLink). A paper with no link behaves as today.
  // The paper a case began with carries no link of its own, only its state in the case, so either one counts.
  const caseLink = readCaseLink((matter as unknown as Record<string, unknown>).caseLink);
  const inCase = hostUnread || hostRoot || hostCopy || standsInCase(matter as unknown as Record<string, unknown>);
  const caseRecordReady = caseRecord !== undefined && caseRecord !== null && caseRecord !== 'missing'
    && typeof caseRecord === 'object';
  const casePeople = caseSwitchOn && inCase && caseRecordReady ? caseRecord.people : null;
  // The case's saved name choices for this paper. Without the port, or with the switch off or no case link, the
  // paper is guarded exactly as before.
  const namePort = p.nameChoices;
  const namesOn = caseSwitchOn && inCase && namePort !== undefined;
  const namesWaiting = namesOn && namePort !== undefined && !namePort.ready;
  const nameCaseId = caseRecordReady ? caseRecord.id : (caseLink?.root ?? draftId);
  const nameQuestions = useNameQuestions({
    ...(namePort === undefined ? {} : { port: namePort }),
    active: namesOn,
    caseId: nameCaseId,
    paperId: draftId,
    people: casePeople,
    now,
    saveFailedText: () => translate(uiLang, 'case_register.error.not_saved'),
  });
  // Linked to a case whose host or record is loading, missing or unreadable, or whose saved name choices are still
  // being read: nothing is sent.
  const caseBlockedMessage = caseSwitchOn && inCase && !caseRecordReady
    ? translate(uiLang, caseHost?.copy === true ? 'case_names.copy_not_in_case'
      : caseRecord === 'missing' && !hostUnread ? 'case_register.missing' : 'case_register.send_unread')
    : namesWaiting ? translate(uiLang, 'case_register.send_unread')
    : null;
  // The name guard is handed on only for a linked paper whose record is ready or whose refusal must be shown:
  // any other paper sends exactly what it sent before the guard existed.
  const guardOn = casePeople !== null || caseBlockedMessage !== null;
  const applyGuardedMatter = useCallback((guarded: MatterBodyV1, base: MatterBodyV1): boolean =>
    editCasePaper((current) => {
      // The matter a preview is built from is the stored paper with the draft court's blank fields standing in
      // (withDraftCourt), so the stored paper behind that matter is the same paper and takes the guard's matter as
      // it stands: a preview made from it then compares equal to the saved paper.
      if (current === base || current === storedForMatter.current) return guarded;
      const known = new Set(current.parties.map((party) => party.id));
      // A hidden word the paper already holds under that very name is never added twice: two roads may guard the same
      // press before the first save has drawn again. Another spelling is its own word, so each comes back as typed.
      const hiddenNames = new Set(current.parties.filter((party) => party.hidden === true)
        .flatMap((party) => [party.name, ...(Array.isArray(party.aliases) ? party.aliases : [])])
        .map((name) => (typeof name === 'string' ? name.trim() : '')));
      const added = guarded.parties.filter((party) => party.hidden === true && !known.has(party.id)
        && !hiddenNames.has(party.name.trim()));
      // The first name of a paper that held nothing of its case brings the case's state with it.
      const now = current as unknown as Record<string, unknown>;
      const state = (guarded as unknown as Record<string, unknown>).caseRegister;
      const withState = now.caseLink === undefined && now.caseRegister === undefined && state !== undefined
        ? { ...current, caseRegister: state } as unknown as MatterBodyV1 : current;
      if (added.length === 0) return withState;
      return { ...withState, parties: [...current.parties, ...added] };
    }), [editCasePaper]);
  // Handed to the download checks only for a paper in a case, so every other draft keeps the list it has. The record's
  // own state is passed as it is, so an unread or missing record holds the download back with the reason.
  // Papers made from one another with no record are in no case yet, so nothing holds their download.
  const noCaseYet = holdsNoCase && !hostUnread && caseRecord === 'missing' && !saysInCase;
  const registerBlocks = useMemo(() => (caseRecord === undefined || noCaseYet ? undefined
    : registerBlocksOf(matter, caseRecord, caseFiled)), [matter, caseRecord, caseFiled, noCaseYet]);

  // The app's Connect Google Drive and Sign in again write the open draft through this flush before leaving the page.
  const registerFlush = p.registerFlush;
  const flushAutosave = autosave.flush;
  // Handed over in a layout effect: a passive one runs a moment after the draft shows, and a Sign out pressed in that
  // moment would find no flush, take it for "no draft to save" and leave.
  useLayoutEffect(() => {
    if (registerFlush === undefined) return undefined;
    registerFlush(() => flushAutosave(), () => ownSaved.current);
    return () => registerFlush(null);
  }, [registerFlush, flushAutosave]);

  // A sync can store a newer record of the draft that is open here: a note beside a party's name, a name or a hidden
  // word. It is taken up as soon as nothing typed here waits to be written; while words do wait, autosave writes
  // nothing, says so, and joins the two at the next save (useMatterAutosave). Names and hidden words added on the
  // other device are then masked in the next request of this one.
  const { reload: takeUpStored, flush: writeTyped, recordId } = autosave;
  const { storedVersions } = p;
  // The entries on screen, and the ones this device held when it last took up another device's body: the merge of two
  // devices (caseDiaryMerge.ts) needs both. A ref, so typing never reruns the take up above.
  const diaryOnScreen = useRef<readonly DiaryEntry[]>([]);
  const mergeWaiting = useRef<readonly DiaryEntry[] | null>(null);
  const [mergeDue, setMergeDue] = useState(false);
  /** False when the stored register masks a name or a hidden word that is not among `names`, or cannot be read. */
  const holdsStoredNames = useCallback(async (names: ReadonlySet<string>): Promise<boolean> => {
    const record = await store.get(recordId());
    // A draft that is gone has no register of its own any more: this editor holds the only one.
    if (record === null || record.meta.deleted) return true;
    const read = readMatter(record.body);
    return read.ok && maskedNames(read.matter.parties).every((name) => names.has(name));
  }, [store, recordId]);
  useEffect(() => {
    if (storedVersions === undefined) return undefined;
    // The entries this device holds before it takes up a body another device wrote, so a hearing added here is never
    // dropped by that take up. Read from a ref, so a keystroke never reruns this take up.
    mergeWaiting.current = diaryOnScreen.current;
    void takeUpStored().catch(() => {
      // A store that cannot be read is met again before anything is sent (registerIsCurrent).
    }).finally(() => {
      setMergeDue(true);
    });
    return undefined;
  }, [storedVersions, takeUpStored]);
  // The entries the panel draws, and the autosave keeps in the matter body.
  const diaryEntries = useMemo(() => matter.diary ?? [], [matter.diary]);
  diaryOnScreen.current = diaryEntries;
  // Two devices, one diary: a body taken up from another device carries the hearings it added, and the entries this
  // device holds are merged in by the rule of caseDiaryMerge.ts, so neither device loses a hearing. Never while a save
  // is pending: that save would write this device's list over the one just taken up.
  useEffect(() => {
    if (!mergeDue || autosave.saving) return;
    const held = mergeWaiting.current;
    mergeWaiting.current = null;
    setMergeDue(false);
    if (held === null) return;
    const merged = mergeDiary(diaryEntries, held);
    if (sameDiary(merged, diaryEntries)) return;
    autosave.editWith((current) => ({ ...current, diary: merged }));
  }, [mergeDue, diaryEntries, autosave]);

  // The diary panel's four presses. Each one changes only the list in the matter body, through the autosave this
  // workspace already has, so an entry is saved by the same rule as every other word typed here. A press for an entry
  // this list no longer holds, and one past the cap, changes nothing rather than dropping a hearing.
  const changeDiary = useCallback((change: (entries: readonly DiaryEntry[]) => DiaryEntry[]): void => {
    try {
      autosave.editWith((current) => ({ ...current, diary: change(current.diary ?? []) }));
    } catch {
      // A stale row or a full diary: nothing is written, and the next read of the list shows why.
    }
  }, [autosave]);
  const onDiaryAdd = useCallback((input: DiaryEntryInput): void => {
    changeDiary((entries) => addEntry(entries, input, now(), newId));
  }, [changeDiary, now, newId]);
  const onDiaryChange = useCallback((id: string, patch: DiaryEntryPatch): void => {
    changeDiary((entries) => changeEntry(entries, id, patch, now()));
  }, [changeDiary, now]);
  const onDiaryRemove = useCallback((id: string): void => {
    changeDiary((entries) => removeEntry(entries, id, now()));
  }, [changeDiary, now]);
  const onDiaryUndo = useCallback((id: string): void => {
    changeDiary((entries) => undoRemove(entries, id, now()));
  }, [changeDiary, now]);

  // The calendar file of this draft: one case (the matter is open, so both the case reference and the party names are
  // known), and the dates the live diary holds beside the two the meta holds. The default reference is the safe case
  // number part, else the kind of paper and the court; the free title and the party names stand only when the
  // advocate chooses them, and a court that carries a party name is left out. A removed entry and a repeated day make
  // no second event. When the file is made, the stored record is read once more for metadata saved by another tab or
  // device while the draft stayed open (a next date, a due date), while the diary edits still on screen are kept.
  // The calendar block also takes up metadata another device saved (a court, a type, a next date, a due date) when the
  // drafts list reports the newer versions, so the panel shows the draft's own metadata; a store read at file time
  // below covers a change this editor was not told about at all.
  const [calendarMeta, setCalendarMeta] = useState<DraftMeta>(initial.meta);
  // The workspace's own reader: the same catalogue words as useT, kept so every screen here reads in uiLang.
  const t = useMemo<T>((): T => (key, params) => translate(uiLang, key, params), [uiLang]);
  useEffect(() => {
    if (p.storedVersions === undefined) return undefined;
    let cancelled = false;
    void store.get(initial.meta.id).then((record) => {
      if (!cancelled && record !== null && !record.meta.deleted) setCalendarMeta(record.meta);
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [store, initial.meta.id, p.storedVersions]);
  const calendarCases = useMemo<CalendarPanelCase[]>(
    () => calendarCasesOfOpenDraft(calendarMeta, matter, t),
    [calendarMeta, matter, t],
  );
  const calendarItems = useMemo<CalendarDateItem[]>(
    () => calendarItemsOfOpenDraft(calendarMeta, diaryEntries, matter),
    [calendarMeta, diaryEntries, matter],
  );
  const loadCalendarLatest = async (): Promise<{ cases: readonly CalendarPanelCase[];
    items: readonly CalendarDateItem[] } | null> => {
    // The base of the diary merge: what this tab last saved or took up. Read before the wait, so it is never newer
    // than the entries on screen that are compared with it.
    const saved = autosave.savedRecord();
    let record: DraftRecord | null;
    try {
      record = await store.get(initial.meta.id);
    } catch {
      return null;
    }
    if (record === null || record.meta.deleted) return null;
    const latestMeta = record.meta;
    const initialMatter = readMatter(initial.body);
    const savedDiary = readDiary(saved.body.diary);
    const storedRead = readMatter(record.body);
    const storedDiary = readDiary(record.body.diary);
    // Entry by entry and field by field: a note changed here never drops a date saved elsewhere, and a hand-set
    // next date follows the same rule.
    const diaryForLatest = storedRead.ok
      ? mergeCalendarDiary(savedDiary, diaryEntries, storedDiary)
      : diaryEntries;
    // calendarMeta is the stored record this tab last heard of, never an edit made here: it must not beat the newer
    // stored record read just now, so it is its own base and the newest stored value wins every field.
    const metaForLatest = mergeCalendarMeta(calendarMeta, calendarMeta, latestMeta);
    // The metadata is the stored record's own. The body stays the one on screen so a word just typed here, such as
    // a Case number, is not lost; only a court changed elsewhere and not edited here is taken from that metadata.
    const liveCourt = (matter.caseDetails?.court ?? '').trim();
    const initialCourt = initialMatter.ok ? (initialMatter.matter.caseDetails?.court ?? '').trim() : liveCourt;
    const metaCourt = (metaForLatest.court ?? '').trim();
    const initialMetaCourt = (initial.meta.court ?? '').trim();
    const court = liveCourt !== initialCourt ? liveCourt : (metaCourt !== initialMetaCourt ? metaCourt : liveCourt);
    const matterForLatest = { ...matter, caseDetails: { ...(matter.caseDetails ?? {}), court } };
    return {
      cases: calendarCasesOfOpenDraft(metaForLatest, matterForLatest, t),
      items: calendarItemsOfOpenDraft(metaForLatest, diaryForLatest, matterForLatest),
    };
  };

  // Asked before every request that carries text: a body that was not masked with a name or hidden word the stored
  // register holds is not sent.
  const holdForAnswer = useRef<() => void>(() => undefined);
  registerIsCurrent.current = async (names): Promise<boolean> => {
    try {
      // A name changed here a moment ago is stored first, so the stored register is the newest one.
      await writeTyped();
      if (await holdsStoredNames(names)) {
        // Only now does the request leave. Held any sooner, the reload just below would be put off with it.
        holdForAnswer.current();
        return true;
      }
      await takeUpStored();
      return false;
    } catch {
      return false;
    }
  };
  const template = useMemo(() => templateOf(templates, matter.templateId), [templates, matter.templateId]);
  // The named page sets of this device, and the shipped template the page values are laid over: the standard the panel
  // shows and checks against, whatever this draft has chosen.
  const pageLibrary = p.pageLibrary ?? EMPTY_PAGE_SET_LIBRARY;
  const pageStandard = useMemo(() => {
    try {
      const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
      return resolveTemplate(matter.templateId, catalogue, DEFAULT_COURT_TEMPLATE_ID)?.template ?? null;
    } catch {
      return null;
    }
  }, [matter.templateId]);
  // The stay title as the stay paper prints it: the draft's own lines (or the court default) with every placeholder
  // filled from the draft's case details and party register, and the placeholders that could not be filled named.
  const stayTitleLines = useMemo(() => {
    if (pageStandard === null) return null;
    const lines = readStayTitleOverride(matter)?.lines ?? defaultStayTitleLines(pageStandard);
    return stayTitlePreviewOf(matter, pageStandard, 'stay', lines);
  }, [pageStandard, matter]);
  const onAddPartyFromPaste = useCallback((): void => {
    guard(() => {
      setStep('parties');
      setPartyFocusNonce((nonce) => nonce + 1);
      requestReveal();
    });
  }, [guard, requestReveal]);
  useEffect(() => {
    if (partyFocusNonce === 0) return;
    const add = globalThis.document.getElementById('party-register-add');
    if (add instanceof HTMLElement) add.focus();
  }, [partyFocusNonce]);

  // A-33: an Export repair link followed leaves a quiet way back on the stage it opened, until it is used or the
  // Check stage is shown again.
  const [repairFrom, setRepairFrom] = useState(false);
  // A role pressed on the download checks: the party register opens with that role chosen or given to the named party.
  const [partyAddRequest, setPartyAddRequest] = useState<{ role: Party['role']; name?: string; nonce: number } | undefined>(undefined);
  const partyAddNonce = useRef(0);
  useEffect(() => {
    if (stage === 'check') setRepairFrom(false);
  }, [stage]);
  const returnChecksNonce = useRef(0);
  const [checksFocus, setChecksFocus] = useState(0);
  const returnToChecks = useCallback((): void => {
    setRepairFrom(false);
    askedStage.current = 'check';
    setStage('check');
    returnChecksNonce.current += 1;
    setChecksFocus(returnChecksNonce.current);
  }, [setStage]);
  // A-33: the way back lands on the checks of Export and puts the keyboard there; the gate is derived from the
  // matter, so the checks have already run again. The checks of the export panel sit in a fold: a target inside a
  // closed fold is reached by opening that fold first and putting the keyboard on the fold's own button, which is
  // the heading the reader hears.
  useEffect(() => {
    if (checksFocus === 0 || stage !== 'check') return;
    const panel = globalThis.document.getElementById('panel-check');
    if (panel === null) return;
    const heading = globalThis.document.getElementById('doctype-checks-heading')
      ?? [...panel.querySelectorAll('h2')].find((one) => one.textContent?.trim() === t('workspace.export.checks_heading'))
      ?? null;
    if (!(heading instanceof HTMLElement)) return;
    const closed = heading.closest('[hidden]');
    const foldButton = closed === null ? null : closed.closest('section.fold')?.querySelector('button.fold__button') ?? null;
    const target = foldButton instanceof HTMLElement ? foldButton : heading;
    if (target === foldButton && closed !== null) target.click();
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'start' });
    target.focus();
    setChecksFocus(0);
  }, [checksFocus, stage, t]);
  // The type of this draft: the one chosen when it was made, else the one stored in the matter, else the version 1
  // petition. A type this build has no definition for is shown as it is and is never edited here.
  const chosenType = initial.meta.docType === undefined || initial.meta.docType === '' ? undefined : initial.meta.docType;
  const docType: DocumentId = chosenType ?? matter.docTypeId ?? 'petition';
  const definition: DocTypeDefinition | null = definitionFor(docType);
  const [document, setDocument] = useState<DocumentId>(docType);
  // Answers changed in the Questions step mark what was drafted with them, in the same edit.
  const answerMarks = useAnswerMarks(docType);
  const partyMarks = usePartyMarks();

  // Decision 5: a contradiction's "Open the paragraph" opens Sections on the paragraph's own document and asks the
  // screen to scroll that paragraph into view and give it the focus.
  // A request made from the paper (`paper: true`) is kept after the cards carry it out, so the paper can focus that
  // paragraph again on the way back; the paper clears it once used, and the cards clear any other request once used.
  const [focusParagraph, setFocusParagraph] = useState<{ sectionId: string; paragraphId: string; nonce: number;
    paper?: true; basis?: true } | null>(null);
  // One editor per paragraph, app-wide: the workspace holds which paragraphs are open, and where they are open is
  // where the advocate is (the paper in the Reading view, the cards in Edit sections). A switch of view carries an
  // open editor and its typed words across; the other view's editor for that paragraph stays closed.
  const [openEditors, setOpenEditors] = useState<readonly OpenParagraphEditor[]>([]);
  const editorPlace: 'paper' | 'cards' = draftView === 'sheet' ? 'paper' : 'cards';
  const onEditorOpen = useCallback((sectionId: string, paragraphId: string, open: boolean): void => {
    setOpenEditors((list) => {
      const held = list.some((entry) => entry.sectionId === sectionId && entry.paragraphId === paragraphId);
      if (open === held) return list;
      return open ? [...list, { sectionId, paragraphId }]
        : list.filter((entry) => entry.sectionId !== sectionId || entry.paragraphId !== paragraphId);
    });
  }, []);
  const onPaperReturnUsed = useCallback((): void => { setFocusParagraph(null); }, []);
  const onCardsFocusUsed = useCallback((): void => {
    setFocusParagraph((current) => (current === null || current.paper === true ? current : null));
  }, []);
  const focusNonceRef = useRef(0);
  // The repair link of a blocked check opens its stage and lands on the exact place the check names: a sworn
  // paragraph on its basis choice, a section on its heading, a party on its sheet and the empty box.
  const visitRepairSection = useCallback((sectionId: string, documentId: DocumentId, paragraphId: string,
    basis = false): void => {
    setDraftView('cards');
    if (documentId !== document) setDocument(documentId);
    focusNonceRef.current += 1;
    setFocusParagraph({ sectionId, paragraphId, nonce: focusNonceRef.current, ...(basis ? { basis: true as const } : {}) });
  }, [document, setDocument]);
  const onExportRepair = useCallback((target: string, fold?: string, fieldId?: string, anchor?: string): void => {
    const next = stageOfTab(target);
    if (next === null) return;
    const findSpec = (wanted: string): SectionSpec | null => {
      const want = wanted.trim().toLowerCase().replace(/\.$/, '');
      const matches = ALL_CATALOGUE.filter((spec) => spec.id === wanted
        || spec.title.trim().toLowerCase().replace(/\.$/, '') === want);
      return matches.find((spec) => spec.document === document) ?? matches[0] ?? null;
    };
    const kind = anchor === undefined ? null : anchor.slice(0, anchor.indexOf(':'));
    const value = anchor === undefined ? '' : anchor.slice(anchor.indexOf(':') + 1);
    const cleanPlace = value.split(':')[0] ?? '';
    // The party whose sheet holds a party detail named by the case details check, if the register has one already.
    const partyOfDetail = (which: string, field: string): Party | undefined => {
      const parties = realParties(matter.parties);
      if (which === 'unprinted') {
        const printed = printedRolesFor(document, matter);
        return parties.find((one) => one.roleChosen !== false && !printed.includes(one.role));
      }
      if (which === 'deponent') {
        const deponent = deponentOnRegister(matter) ?? undefined;
        if (field === 'name') return deponent;
        const typed = matter.caseDetails?.deponent;
        const typedDeponent = typeof typed === 'string' && hasVisibleText(typed) ? typed : '';
        const printed = typedDeponent !== '' ? typedDeponent : deponent?.name ?? null;
        return deponentEntry(matter, printed) ?? deponent;
      }
      if (field === 'address' && (which === 'petitioner' || which === 'respondent')) {
        return parties
          .filter((one) => one.role === which && one.roleChosen !== false && one.name.trim() !== '')
          .sort(byRegisterOrder)
          .find((one) => !hasVisibleText(one.address ?? ''));
      }
      return undefined;
    };
    guard(() => {
      setStage(next);
      setRepairFrom(next !== 'check');
      if (target === 'entry') {
        // A party check or a party place opens that party's sheet at the detail it names.
        if (kind === 'partyrole') {
          const name = value.replace(/^Choose a role for /, '').trim();
          const party = realParties(matter.parties).find((one) => one.name.trim() === name);
          if (party !== undefined) requestPartyDetail(party.id, 'role');
          setStep('parties');
          requestReveal('target', party === undefined ? null : `party-edit-${party.id}`);
          return;
        }
        if (kind === 'place') {
          const partyPlace = /^Party register, row (\d+)(?:, (name|address|description))?$/.exec(cleanPlace);
          if (partyPlace !== null) {
            const ordered = [...realParties(matter.parties)].sort(byRegisterOrder);
            const party = ordered[Number(partyPlace[1]) - 1];
            const field = partyPlace[2] ?? 'name';
            if (party !== undefined) requestPartyDetail(party.id, field);
            setStep('parties');
            requestReveal('target', party === undefined ? null : `party-edit-${party.id}`);
            return;
          }
        }
        if (fold === 'case') {
          setStep('court');
          // A required date names its own box, so the keyboard lands on the date the check named.
          if (fieldId !== undefined) {
            requestReveal('target', fieldId);
            return;
          }
        }
        else if (fold === 'import') setStep('order');
        else if (fold === 'parties') {
          // A party detail of the case details check: open that party's sheet at the box it names, or add a deponent
          // when the register has none yet.
          const detail = fieldId === undefined ? null : /^party-detail:([a-z]+):([a-z_]+)$/.exec(fieldId);
          if (detail !== null) {
            const field = detail[2] ?? '';
            const party = partyOfDetail(detail[1] ?? '', field);
            if (party !== undefined) {
              requestPartyDetail(party.id, field);
              setStep('parties');
              requestReveal('target', `party-edit-${party.id}`);
              return;
            }
            if (detail[1] === 'deponent') {
              partyAddNonce.current += 1;
              setPartyAddRequest({ role: 'deponent', nonce: partyAddNonce.current });
              setStep('parties');
              requestReveal();
              return;
            }
          }
          const add = fieldId === undefined ? null : /^party-add:([a-z_]+)$/.exec(fieldId);
          const set = fieldId === undefined ? null : /^party-set:([a-z_]+):(.*)$/.exec(fieldId);
          if (add !== null) {
            partyAddNonce.current += 1;
            setPartyAddRequest({ role: add[1] as Party['role'], nonce: partyAddNonce.current });
            setStep('parties');
            // The token names the sheet that opens, never a page element: the sheet keeps the keyboard.
            requestReveal();
            return;
          }
          if (set !== null) {
            partyAddNonce.current += 1;
            setPartyAddRequest({ role: set[1] as Party['role'], name: set[2] ?? '', nonce: partyAddNonce.current });
            setStep('parties');
            requestReveal();
            return;
          }
          setStep('parties');
        }
        else if (fold === 'facts') setStep('facts');
        else if (fold === 'annexures') setStep('annexures');
        else if (fold === 'questions') setStep('questions');
        else if (fieldId !== undefined) {
          // A repair to an empty answer names its own field on the Questions step (finding 3, review 2).
          setStep('questions');
          requestReveal('target', fieldId);
          return;
        }
        else return;
        if (fieldId !== undefined) requestReveal('target', fieldId);
        else requestReveal();
        return;
      }
      if (target !== 'sections' || kind === null) return;
      if (kind === 'sworn') {
        // The very paragraph without a basis, its basis choice focused; the verification card is read too.
        const want = value.trim().toLowerCase().replace(/\.$/, '');
        const titled = ALL_CATALOGUE.filter((spec) => spec.title.trim().toLowerCase().replace(/\.$/, '') === want
          || spec.id === value);
        const orderedSpecs = [...titled.filter((spec) => spec.document === document), ...titled.filter((spec) => spec.document !== document)];
        for (const spec of orderedSpecs) {
          const missing = revisionInForce(matter.sections[spec.id])?.paragraphs.find((p) => !p.basis && paragraphPrints(p));
          if (missing !== undefined) { visitRepairSection(spec.id, spec.document, missing.id, true); return; }
        }
        const any = orderedSpecs[0] ?? null;
        if (any !== null) visitRepairSection(any.id, any.document, '', false);
        return;
      }
      if (kind === 'verification') {
        const own = definition?.sections.find((section) => section.title.trim().toLowerCase() === 'verification'
          || section.key === 'verification');
        const spec = own === undefined ? null : findSpec(own.title);
        if (spec !== null) visitRepairSection(spec.id, spec.document, '');
        return;
      }
      if (kind === 'revision') {
        const spec = ALL_CATALOGUE.find((entry) => entry.id === value) ?? null;
        if (spec !== null) visitRepairSection(spec.id, spec.document, '');
        return;
      }
      if (kind === 'refs' || kind === 'section') {
        const wanted = kind === 'refs' ? value.split(':')[0] ?? '' : value;
        const spec = findSpec(wanted.trim()) ?? ALL_CATALOGUE.find((entry) => entry.id === wanted.trim()) ?? null;
        if (spec !== null) visitRepairSection(spec.id, spec.document, '');
        return;
      }
      if (kind === 'place') {
        const paragraphPlace = /^(.+), paragraph (\d+)$/.exec(cleanPlace);
        if (paragraphPlace !== null) {
          const spec = findSpec(paragraphPlace[1] ?? '');
          if (spec !== null) {
            const paragraph = revisionInForce(matter.sections[spec.id])?.paragraphs[Number(paragraphPlace[2]) - 1];
            visitRepairSection(spec.id, spec.document, paragraph?.id ?? '');
          }
          return;
        }
        const headingPlace = /^Section heading, (.+)$/.exec(cleanPlace);
        if (headingPlace !== null) {
          const id = (headingPlace[1] ?? '').trim();
          const spec = ALL_CATALOGUE.find((entry) => entry.id === id) ?? findSpec(id);
          if (spec !== null) visitRepairSection(spec.id, spec.document, '');
        }
      }
    });
  }, [definition, document, guard, matter, requestPartyDetail, requestReveal, setStage, visitRepairSection]);
  const onOpenContradictionParagraph = useCallback((sectionId: string, paragraphId: string): void => {
    // A question already open refuses this press before it changes the document or the view (review 20).
    if (isAsking()) {
      guard(() => { setStage('draft'); });
      return;
    }
    const spec = ALL_CATALOGUE.find((entry) => entry.id === sectionId);
    if (spec !== undefined && spec.document !== document) setDocument(spec.document);
    setDraftView('cards');
    guard(() => { setStage('draft'); });
    focusNonceRef.current += 1;
    setFocusParagraph({ sectionId, paragraphId, nonce: focusNonceRef.current });
  }, [document, guard, isAsking, setStage]);
  // The fixed messages of the core (messages.ts), in the interface language: the annexure checks and the fallback note.
  const message = useMessage();
  const documentChoices = useMemo(() => documentsFor(docType, t, matter.docAnswers),
    [docType, t, matter.docAnswers]);
  // The stay application of a petition draft is the one other file of the same draft: it keeps its own before-filing
  // ticks. Any other type's one document, including a draft filed as a stay application, keeps them in filingChecks.
  const stayDocument = document === 'stay' && docType === 'petition';
  // The court written to DraftMeta is one the advocate's own body holds: a court only shown from the template is
  // not a change to the draft and does not patch the stored meta.
  const writtenCourt = withoutShownDraftCourt(matter, matter, storedMatter).caseDetails?.court ?? '';
  metaWanted.current = { docType: chosenType ?? matter.docTypeId ?? null, court: writtenCourt.trim() };
  // The paper choice lives in DraftMeta, so it follows the draft and is never lost by a tab change. A document
  // stored before paper size was kept has no stored size: it stays on A4, never the new legal default.
  const [paperSize, setPaperSize] = useState<PaperSize>(initial.meta.paperSize ?? 'A4');
  // The paper writes are numbered and counted like the margin writes, so a stored size read that began before or during
  // a paper write cannot put the older size back. Paper and margins never hold each other up.
  const paperWriteSeq = useRef(0);
  const paperPending = useRef(0);
  // The margin overrides live in DraftMeta beside the paper, in inches, one per document (petition and stay each have
  // their own); a draft saved with the one shared value reads it for both. No entry means the court default.
  const initialMargins = (): MarginStore => ({
    ...(initial.meta.margins === undefined ? {} : { margins: initial.meta.margins }),
    ...(initial.meta.marginsByDoc === undefined ? {} : { marginsByDoc: initial.meta.marginsByDoc }),
  });
  // The field store keeps the typed margins, including a change whose save failed, while savedMarginStore holds only
  // the margins that a stored record holds: the download and its PDF page read the saved store alone.
  const [marginStore, setMarginStore] = useState<MarginStore>(initialMargins);
  const [savedMarginStore, setSavedMarginStore] = useState<MarginStore>(initialMargins);
  const marginOverride = useMemo(() => marginsForDocument(marginStore, document), [marginStore, document]);
  const savedMarginOverride = useMemo(() => marginsForDocument(savedMarginStore, document),
    [savedMarginStore, document]);
  // The panel reads the page settings of the body; the per-document margins kept in DraftMeta are laid over them just
  // before the file is built, so when they are set for the document shown the panel gets them as this draft's own
  // margins too. Without them the panel sees the stored page settings alone.
  const draftPages = readDraftPageSettings(matter);
  const panelPages: DraftPageSettings | null = marginOverride === null
    ? draftPages
    : (() => {
        const mm = overrideToMm(marginOverride);
        const base: DraftPageSettings = draftPages ?? { kind: 'arzi-draft-page', version: 1, setId: null, setName: null,
          fromSet: {}, own: {} };
        return { ...base, own: { ...base.own, topMm: mm.topMm, bottomMm: mm.bottomMm, leftMm: mm.leftMm,
          rightMm: mm.rightMm } };
      })();
  // Every draft can change its page values. The panel stays folded on a device that holds no set while the draft prints
  // with the standard values, so the Export tab is as short as it was for an advocate who needs none of it.
  // Once the advocate folds or unfolds it, that stands until the draft is closed.
  const panelAtStandard = useMemo(() => {
    if (panelPages === null || pageStandard === null) return false;
    const standardValues = standardPageValues(pageStandard, paperSize);
    const shown = effectivePageValues(panelPages);
    return PAGE_VALUE_KEYS.every((key) => samePageValue(shown[key] ?? standardValues[key], standardValues[key]));
  }, [panelPages, pageStandard, paperSize]);
  const panelOpenByDefault = pageLibrary.sets.length > 0 || (panelPages !== null && !panelAtStandard);
  const [pagePanelChoice, setPagePanelChoice] = useState<boolean | null>(
    () => (panelOpenByDefault ? true : null),
  );
  const pagePanelOpen = pagePanelChoice ?? panelOpenByDefault;
  // The local margin edits, serialized: each write takes a number, and a pending count says a write is in flight.
  // A reload raced by a margin write (the write flushes the body first, and that save moves storedVersions) must not
  // put the older stored margins back over the optimizer value the advocate just typed.
  const marginWriteSeq = useRef(0);
  const marginPending = useRef(0);
  // Per-document write numbers: the newest write for a document alone decides its alert, and a success on one
  // document never hides a real failure on the other.
  const marginSeqByDoc = useRef<Record<string, number>>({});
  // Per-document numbers for the last stored record taken up, so an older write that lands late never overwrites the
  // saved margins of a newer one. The pending promise per document lets Download wait for a running save.
  const marginSavedSeqByDoc = useRef<Record<string, number>>({});
  const pendingMarginByDoc = useRef<Record<string, Promise<void> | undefined>>({});
  const mountedRef = useRef(true);
  const marginErrorByDocRef = useRef<Partial<Record<string, boolean>>>({});
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  // A margin stored by another device (a sync) is taken up here, the same way the calendar reads the stored meta again.
  useEffect(() => {
    if (p.storedVersions === undefined) return undefined;
    let cancelled = false;
    const seqAtStart = marginWriteSeq.current;
    void store.get(initial.meta.id).then((record) => {
      if (cancelled || record === null || record.meta.deleted) return;
      // A margin write started or is still running after this read began: that edit is newer than this record, so
      // the write itself republishes the stored margins when it lands.
      if (marginPending.current > 0 || marginWriteSeq.current !== seqAtStart) return;
      const stored: MarginStore = {
        ...(record.meta.margins === undefined ? {} : { margins: record.meta.margins }),
        ...(record.meta.marginsByDoc === undefined ? {} : { marginsByDoc: record.meta.marginsByDoc }),
      };
      setSavedMarginStore(stored);
      setMarginStore((current) => {
        // A document whose newest save failed keeps its typed number on the screen, never the older stored value.
        let next = stored;
        for (const [docId, failed] of Object.entries(marginErrorByDocRef.current)) {
          if (failed === true) next = withDocumentMargins(next, docId, marginsForDocument(current, docId));
        }
        return next;
      });
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [store, initial.meta.id, p.storedVersions]);
  // A paper size stored by another tab or device is taken up here, as the margins are. A record with no stored size
  // stays on A4. Taking up only shows the store, so it never writes.
  useEffect(() => {
    if (p.storedVersions === undefined) return undefined;
    let cancelled = false;
    const seqAtStart = paperWriteSeq.current;
    void store.get(initial.meta.id).then((record) => {
      if (cancelled || record === null || record.meta.deleted) return;
      // A paper choice made or still being written after this read began is newer than this record.
      if (paperPending.current > 0 || paperWriteSeq.current !== seqAtStart) return;
      setPaperSize(record.meta.paperSize ?? 'A4');
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [store, initial.meta.id, p.storedVersions]);
  // Stored sides outside 0.25 to 3 inches: the settings name them, since the court default is used for them.
  const marginNotes = useMemo(() => storedMarginsOutOfRange(savedMarginStore, document).map((side) => side.inches),
    [savedMarginStore, document]);
  // True for a document when its newest margin write could not be stored; the fields keep the typed value and the
  // panel says so.
  const [marginErrorByDoc, setMarginErrorByDoc] = useState<Partial<Record<string, boolean>>>({});
  marginErrorByDocRef.current = marginErrorByDoc;
  const [backupNote, setBackupNote] = useState(false);
  const { unreadable } = autosave;

  // A model answer changes the body only while this workspace is still open and still on its own account: the drafting
  // hook writes through editLine below, which is the same rule for the same reason.

  // The type chosen when the draft was made is written into the matter on the first save after that choice, and it is
  // never written again: once the matter names a type, this leaves it alone.
  const typePending = chosenType !== undefined && definition !== null && matter.docTypeId === undefined;
  const editMatter = useRef(autosave.editWith);
  editMatter.current = autosave.editWith;
  useEffect(() => {
    if (!typePending || chosenType === undefined) return;
    // A workspace that is no longer bound to its own account writes nothing of its own.
    if (binding.token() === null) return;
    editMatter.current((current) => (current.docTypeId === undefined ? { ...current, docTypeId: chosenType } : current));
  }, [typePending, chosenType, binding]);

  // The drafting hook reads passage text from the authorities hook and the authorities hook
  // needs none of the drafting state, so a ref carries the lookup without a second fetch.
  const passageLookup = useRef<Authorities | null>(null);
  // The reading register for the guard's own reading of the newest matter: a callback handed out earlier still sees
  // the draft as it is now.
  const readingMatterRef = useRef(matter);
  readingMatterRef.current = matter;
  /** Guards texts about to leave for reading (the caller that gives a retry), checks or dictation with the case's names. Null: nothing may go.
   *  An open word opens the card; retry runs the same action once the card is answered. */
  const guardReadingTexts = useCallback((texts: readonly string[], retry?: () => void): MaskMap | null => {
    if (caseBlockedMessage !== null || casePeople === null) return null;
    const current = readingMatterRef.current;
    const guarded = guardLinkedRequest({ matter: current, people: casePeople,
      build: () => (retry === undefined ? texts : { pages: texts }), newId,
      names: nameQuestions.gate.names() });
    if (guarded.open.length > 0 && nameQuestions.gate.ask(guarded.open, retry ?? (() => undefined))) return null;
    if (guarded.open.length > 0) return null;
    if (guarded.added.length > 0 && !applyGuardedMatter(guarded.matter, current)) return null;
    return withLeaveSkip(buildMaskMapFromParties(guarded.matter.parties), guarded.leave);
    // The party register is a dependency: a change of parties renews the preview, while the newest matter is read
    // from the ref at call time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseBlockedMessage, casePeople, matter.parties, newId, applyGuardedMatter, nameQuestions.gate]);

  // Save changes on a revision instruction keeps it with this draft, in this account's part of this browser only.
  const keptInstructionStore = useMemo(() => createKeptInstructionStore(accountKey, safeStorage('local')), [accountKey]);
  // The register as this draft was opened. A reload forgets it; nothing of it is stored.
  const [openedParties] = useState(() => realParties(matter.parties));
  // Sections already marked for a name when the draft was opened: what they were marked for is not known any more.
  const [heldAtOpen] = useState(() => new Set(Object.entries(matter.sections)
    .filter(([, section]) => section?.status === 'stale' && namesParty(section.staleBecause)).map(([id]) => id)));
  // The register as the draft opened, with the names it stood at in earlier openings of the party sheet: the typed
  // text and a landed draft are handed the same names. `seen()` changes in place, so the memo renews with the matter.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const knownParties = useMemo(() => [...openedParties, ...partyMarks.seen()], [openedParties, partyMarks, matter]);
  const drafting = useDrafting({
    openedParties: knownParties,
    matterId: draftId,
    matter,
    docType,
    template,
    runSectionFn: runSection,
    runExtractFn: runExtract,
    core: draftingCore,
    client: draftingModel,
    abortRequest: abortDrafting,
    deps: { build, now, newId },
    passageText: (authorityId, passageId) => passageLookup.current?.passageFor(authorityId, passageId) ?? null,
    passageState: (authorityId, passageId) => passageLookup.current?.passageStateOf(authorityId, passageId) ?? 'unread',
    // The version whose words are on screen is the one an answer is written into, and a body for this workspace may
    // only be written while its own account still holds the token.
    currentLine: () => autosave.currentLine(),
    editLine: async (line, change) => (binding.token() === null ? 'gone' : autosave.editLine(line, change)),
    refreshMe: onRelayCall,
    signal,
    unsaved: edits,
    keptStore: keptInstructionStore,
    people: casePeople,
    caseBlockedMessage,
    applyGuardedMatter,
    nameGate: nameQuestions.gate,
    papersBlocks: () => papersBlocks,
    openExtractPreview: () => { setPreviewOpen(true); },
  });
  // The reading of facts is a paid call like a section, and leaving loses its answer the same way.
  const paidDue = drafting.busy !== null || drafting.extracting;
  useEffect(() => { setAnswerDue(paidDue); }, [paidDue]);
  useEffect(() => { setFactsDue(drafting.extracting); }, [drafting.extracting]);

  const authorities = useAuthorities({
    matterId: draftId,
    matter,
    ik,
    model,
    build,
    core: checksCore,
    runChecksFn: runChecks,
    cache: cacheRef.current,
    now,
    newId,
    editWith: autosave.editWith,
    refreshMe: onRelayCall,
    ikConnected: p.ikConnected,
    // The local checks run when the tab opens; the paid one only on a press. Close or an account change stops both.
    active: stage === 'authorities',
    signal,
    people: casePeople,
    caseBlockedMessage,
    ...(guardOn ? { guardTexts: guardReadingTexts } : {}),
    applyGuardedMatter,
    nameGate: nameQuestions.gate,
  });
  // A marked passage is resolved by authority and passage id: a first draft has no citation to look it up by.
  passageLookup.current = authorities;
  // How many citations the advocate checked himself, of those the file on the screen holds: one per row whose outcome
  // is his own check, plain text and marker alike, and only where the paragraph prints in the document the Export tab
  // has chosen (the petition's checklist never counts a citation that stands only in the stay application). It is a
  // reminder on the checklist, never a count the file prints.
  const selfCheckedCount = ((): number => {
    const printed = new Set<string>(sectionsOf(document));
    const holds = new Set<string>();
    for (const [sectionId, draft] of Object.entries(matter.sections)) {
      if (!printed.has(sectionId)) continue;
      for (const paragraph of revisionInForce(draft)?.paragraphs ?? []) holds.add(paragraph.id);
    }
    return authorities.checks.filter((row) => holds.has(row.occurrence.paragraphId)
      && authorities.outcomeOf(row.occurrence.key).status === 'self_checked').length;
  })();

  const edit = useCallback((next: MatterBodyV1): void => {
    autosave.edit(withoutShownDraftCourt(next, shownCourt.current.shown, shownCourt.current.stored));
  }, [autosave]);
  // Made on the newest body, not the one last drawn, so fast typing loses neither a letter nor a mark.
  const editAnswer = (change: (current: MatterBodyV1) => MatterBodyV1): void => {
    autosave.editWith((current) => answerMarks.mark(current, change(current)));
  };

  // Every name the register holds, hidden words included: a name or a place already there is never offered again.
  const registerNames = useMemo(() => matter.parties.flatMap((party) => [party.name, ...party.aliases]),
    [matter.parties]);
  const maskMap = useMemo(() => buildMaskMapFromParties(matter.parties), [matter.parties]);
  // The rule the body builder refuses a search with, read here so the screen can say it: a register with no name in it
  // cannot mask a query, so no search is offered at all and the advocate is told what to do first.
  const registerHasParty = useMemo(() => hasNamedPartyRule(realParties(matter.parties)), [matter.parties]);

  // Stream S1: the reading panel and the readings kept on the draft. The panel is closed until the advocate opens it,
  // so nothing about a draft's screen changes for anyone who never reads a document. A stored readings list is read
  // through sanitizeReadings, so a damaged entry is dropped and never stops the draft opening.
  const storedReadings = useMemo(() => readingsOf(matter), [matter]);
  const reading = useReading({
    relayBaseUrl,
    getIdToken: () => binding.token(),
    fetchImpl: readingFetch,
    maskMap,
    ...(guardOn ? { guardTexts: guardReadingTexts } : {}),
    caseBlockedMessage,
    registerIsCurrent: (names) => registerIsCurrent.current(names),
    readings: storedReadings,
    onReadings: (change) => editMatter.current((current) =>
      withReadings(current, change(readingsOf(current)))),
    onRelayCall: () => onRelayCallRef.current(),
    ...(matter.draftLanguage === 'hi' ? { language: 'hi' as const } : {}),
    now,
    newUuid: newId,
  });
  // The reading of a document is a paid call like a section: only Reload (and the new-version line it guards) waits
  // for it; the other ways of leaving keep asking what they asked before.
  useEffect(() => { setReadingDue(reading.busy); }, [reading.busy]);
  // While an answer for this paper is on its way (a section drafted or revised, the facts read, a document read,
  // a check), the paper is held: Drive's read of it waits and another version of it is not taken up, so the paid
  // reply is written into the words it was asked from (syncSession.ts, useMatterAutosave.ts). Other papers sync as
  // ever. The hold begins when a request really leaves (registerIsCurrent above) and ends with the work it belongs to;
  // closing the paper or signing out lets it go too.
  const answerOnWay = drafting.busy !== null || drafting.extracting || reading.busy
    || authorities.checksBusy || authorities.supportBusy;
  const callsHeld = useRef(0);
  holdForCall.current = () => {
    const id = recordId();
    const holder = `call-${callsHeld.current += 1}`;
    markAnswerOnWay(id, holder);
    // Let go in a turn of its own, once the reply has been written into the paper.
    return () => { setTimeout(() => { clearAnswerOnWay(id, holder); }, 0); };
  };
  const heldPapers = useRef(new Set<string>());
  holdForAnswer.current = () => {
    if (!answerOnWay) return;
    const id = recordId();
    heldPapers.current.add(id);
    markAnswerOnWay(id, 'workspace');
  };
  useEffect(() => {
    if (!answerOnWay) return undefined;
    const held = heldPapers.current;
    return () => {
      for (const id of held) clearAnswerOnWay(id, 'workspace');
      held.clear();
    };
  }, [answerOnWay]);
  // Reference papers (docs/REFERENCE_PAPERS.md): on only when the build switch and the admin's switch are both on. Off,
  // the hook returns an empty view, reads nothing and writes nothing, and the list panel is not drawn.
  const papersOn = readReferencePapersSetting().enabled && p.referencePapers === true;
  const papers = useReferencePapers({
    enabled: papersOn,
    draftId,
    stored: matter.referencePapers,
    onEntries: (change) => editMatter.current((current) =>
      withPaperEntries(current, change(paperEntriesOf(current)))),
    limits: REFERENCE_PAPERS_LIMITS,
    readPaperFile,
    now,
    newUuid: newId,
  });
  // Off, the hidden panel still holds the words typed while it was on: it is given the papers of the draft itself.
  // Nothing is written to the field while either switch is off: a decision returns null and the typed words stay in
  // the panel's memory only.
  const offPapers = useMemo(() => paperEntriesOf(matter), [matter]);
  // Once drawn, the panel stays mounted and hidden when the switch goes off, so text typed in it is not lost.
  const [papersDrawn, setPapersDrawn] = useState(papersOn);
  if (papersOn && !papersDrawn) setPapersDrawn(true);
  // PLAN3 3c: Request more from a stopped reading. The relay keeps one open request per advocate and replaces its
  // note, so the reading asks for a note as the banner does; a failed answer says so, and a late answer is dropped.
  const [readingMore, setReadingMore] = useState<{ id: string; state: 'sending' | 'sent' | 'failed'; date: string } | null>(null);
  const readingMoreSeq = useRef(0);
  const readingMoreAsk = useRef<{ stop(): void } | null>(null);
  // A request more still on its way when the workspace goes is aborted quietly: its timer stops and its answer is
  // dropped.
  useEffect(() => () => {
    readingMoreSeq.current += 1;
    readingMoreAsk.current?.stop();
  }, []);
  const requestMoreForReading = useCallback((recordId: string, limit: string, note: string): void => {
    const seq = readingMoreSeq.current + 1;
    readingMoreSeq.current = seq;
    setReadingMore({ id: recordId, state: 'sending', date: '' });
    const token = binding.token();
    if (token === null || token === '') {
      setReadingMore({ id: recordId, state: 'failed', date: '' });
      return;
    }
    const url = `${relayBaseUrl.replace(/\/+$/, '')}${REQUEST_MORE_PATH}`;
    // A request that never answers is given up after the same wait as the app's other short relay calls: only this
    // request is aborted, what answers later is dropped, and the reading offers another try with its note kept.
    readingMoreAsk.current?.stop();
    const ask = askMoreRequest(readingFetch, url, token, limit, note, LOOKUP_WAIT_MS);
    readingMoreAsk.current = ask;
    void ask.done.then((parsed) => {
      if (readingMoreSeq.current !== seq) return;
      if (parsed === null) {
        setReadingMore({ id: recordId, state: 'failed', date: '' });
        return;
      }
      // The day on the clock in India in the interface language: the shared helper the allowance banner uses, so
      // Hindi writes the date with hi-IN.
      const date = indiaDateText(parsed.askedMs, langRef.current) ?? '';
      setReadingMore({ id: recordId, state: 'sent', date });
    });
  }, [binding, readingFetch, relayBaseUrl]);
  // A damaged readings field is dropped once, when the draft opens, so it never comes back in a later save. A draft
  // whose readings are already clean, and one that has none, writes exactly the bytes it wrote before.
  const readingsChecked = useRef(false);
  useEffect(() => {
    if (readingsChecked.current) return;
    readingsChecked.current = true;
    editMatter.current((current) => {
      const raw = (current as { readings?: unknown }).readings;
      const clean = readingsOf(current);
      if (raw === undefined || JSON.stringify(raw) === JSON.stringify(clean)) return current;
      return withReadings(current, clean);
    });
  }, []);
  const orderText = matter.impugnedOrder?.text ?? '';
  // The extraction's own text, put together by the very function the request uses, so the sheet's exact text is the
  // text that is sent (trimmed, an empty part left out).
  const maskSource = useMemo(() => extractText(matter), [matter]);
  // A paper with a case register link: the sheet shows the extraction text masked with the case register's names
  // too, and a name the guard adds is saved through the paper's own autosave, so later drafting agrees with it.
  const guardedMaskMatter = useMemo(() => {
    if (!previewOpen || casePeople === null) return null;
    return guardLinkedRequest({ matter, people: casePeople, build: () => ({ maskedText: maskSource }), newId,
      names: nameQuestions.gate.names() });
  }, [previewOpen, casePeople, matter, maskSource, newId, nameQuestions.gate]);
  useEffect(() => {
    if (!previewOpen) {
      setCasePreviewNote(null);
      setCasePreviewBlocked(false);
      return;
    }
    if (caseBlockedMessage !== null) {
      setCasePreviewBlocked(true);
      setCasePreviewNote(caseBlockedMessage);
      return;
    }
    if (guardedMaskMatter === null || guardedMaskMatter.added.length === 0) {
      setCasePreviewBlocked(false);
      return;
    }
    if (!applyGuardedMatter(guardedMaskMatter.matter, matter)) {
      setCasePreviewBlocked(true);
      setCasePreviewNote(translate(uiLang, 'case_register.name_not_saved'));
      return;
    }
    setCasePreviewBlocked(false);
    setCasePreviewNote(translate(uiLang, 'case_register.name_added', { names: guardedMaskMatter.added.join(', ') }));
  }, [previewOpen, caseBlockedMessage, guardedMaskMatter, matter, applyGuardedMatter, uiLang]);
  // While the sheet is open it masks with the extraction's own map, unregistered names and numbers included; closed,
  // the text is not scanned on every key typed.
  const previewRegisterMatter = guardedMaskMatter?.matter ?? matter;
  const previewRegisterMap = useMemo(() => withLeaveSkip(buildMaskMapFromParties(previewRegisterMatter.parties),
    guardedMaskMatter?.leave ?? []),
    [previewRegisterMatter, guardedMaskMatter]);
  const preview = useMemo(() => previewMask(maskSource,
    previewOpen ? extractMaskMap(previewRegisterMatter, previewRegisterMap, maskDeep) : maskMap),
    [maskSource, previewRegisterMatter, previewRegisterMap, previewOpen, maskMap]);
  const suggestedNotInRegister = useMemo(() => {
    const known = new Set(registerNames.map((name) => name.toLowerCase()));
    // A capitalised run is the name check's own reading; a Devanagari run is read beside it, because a name typed with
    // the Hindi by sound switch has no capitals at all and the check would otherwise never see it.
    const found = [...suggestNames(maskSource), ...suggestHindiNames(maskSource)];
    return [...new Set(found)].filter((name) => !known.has(name.toLowerCase()));
  }, [maskSource, registerNames]);
  // A place or an office the text names is offered for hiding until it is registered or hidden.
  const suggestedPlaces = useMemo(() => {
    const known = new Set(registerNames.map((name) => name.toLowerCase()));
    return suggestPlaces(maskSource).filter((place) => !known.has(place.toLowerCase()));
  }, [maskSource, registerNames]);
  // Single words of the text about to be read that may be a person's name and that neither list above names. Each is
  // asked once: the answer is kept with the draft under its own key, which every save and reopen keeps as it is.
  const nameAnswers = useMemo(
    () => readNameAnswers((matter as MatterBodyV1 & { nameAnswers?: unknown }).nameAnswers), [matter]);
  const possibleNamesInPreview = useMemo(() => (!previewOpen ? []
    : findPossibleNamesIn([preview.masked], {
      exclude: [...registerNames, ...suggestedNotInRegister, ...suggestedPlaces, ...Object.keys(nameAnswers)],
      limit: Number.MAX_SAFE_INTEGER,
      sentenceStarts: true,
    }).names), [previewOpen, preview.masked, registerNames, suggestedNotInRegister, suggestedPlaces, nameAnswers]);
  const onNotNames = useCallback((words: readonly string[]): void => {
    const next = withNotNames(nameAnswers, words);
    if (next !== nameAnswers) edit({ ...matter, nameAnswers: next } as MatterBodyV1);
  }, [edit, matter, nameAnswers]);
  // The words the advocate hid, as the preview's own list names them. They are never parties.
  const hiddenWords = useMemo(() => hiddenWordsOf(matter.parties).map((party) => ({ id: party.id, name: party.name })),
    [matter.parties]);

  // The words of a registered name that each preview still shows, so the advocate can hide one before sending.
  const visibleInPreview = useMemo(() => visibleNameParts(preview.masked, matter.parties),
    [preview.masked, matter.parties]);
  const visibleInSend = useMemo(() => (drafting.preview === null ? []
    : visibleNameParts(textOfBody(drafting.preview.json), matter.parties)), [drafting.preview, matter.parties]);
  // The names in the document-type answers that the register does not hold: the same suggestion the masking preview
  // makes for the facts, read over the answers that are sent with the body.
  // Both lists show in the send preview alone, so they are read only while it is open, never on every key typed.
  const sendPreviewOpen = drafting.preview !== null;
  // From the second section of a draft on, the sheet offers "Confirm and send" at the top as well (gf77 point 4);
  // the first time in a draft it sits at the bottom alone, so the advocate reads it once.
  const previewSeen = useRef(false);
  const [topConfirm, setTopConfirm] = useState(false);
  useEffect(() => {
    if (drafting.preview === null) {
      setTopConfirm(false);
      return;
    }
    setTopConfirm(previewSeen.current);
    previewSeen.current = true;
  }, [drafting.preview]);
  const suggestedInSend = useMemo(() => (sendPreviewOpen
    ? outgoingNamesNotInRegister(definition, matter, registerNames, drafting.preview?.instruction ?? null) : []),
  [sendPreviewOpen, definition, matter, registerNames, drafting.preview]);
  // Possible names left in clear in the outgoing prompt text: single names and words the word list does
  // not hold. Read over those texts alone, and never over a word the register or the request's own map already hides.
  const possibleNamesInSend = useMemo(() => {
    const request = drafting.preview?.request;
    const texts = !sendPreviewOpen ? []
      : request === undefined ? outgoingFreeTexts(definition, matter, drafting.preview?.instruction ?? null)
        : requestFreeTexts(request);
    if (texts.length === 0) return { names: [] as string[], total: 0, more: 0 };
    const registerMap = buildMaskMapFromParties(matter.parties);
    const requestMap = withOutgoingHidden(registerMap, definition, matter,
      drafting.preview?.instruction ?? null, request);
    return findPossibleNamesIn(texts, {
      exclude: [...registerNames, ...requestMap.entries.map((entry) => entry.original)],
    });
  }, [sendPreviewOpen, definition, matter, registerNames, drafting.preview]);

  // Hiding a word takes the path a typed alias takes: the word joins that party's aliases and the register keeps its
  // order. The masked preview is made again on the spot; the send preview is made again once the write has landed.
  const editNamePart = useCallback((partyId: string, word: string): void => {
    edit({
      ...matter,
      parties: matter.parties.map((party) => party.id !== partyId ? party
        : { ...party, aliases: [...party.aliases, word] }),
    });
  }, [edit, matter]);
  const pendingSendRemake = useRef(false);
  const onHideNamePart = useCallback((partyId: string, word: string): void => {
    pendingSendRemake.current = true;
    editNamePart(partyId, word);
  }, [editNamePart]);
  // The body is built from the newest matter, so the word is hidden in it once the alias is in the register.
  const refreshSendPreview = drafting.refreshPreview;
  useEffect(() => {
    if (!pendingSendRemake.current) return;
    pendingSendRemake.current = false;
    refreshSendPreview();
  }, [matter, refreshSendPreview]);

  // A word of the advocate's own joins the register with hidden: true, last, and the one mask map then covers it on
  // every path. A reason it cannot be hidden is answered to the preview, which says it in one sentence.
  const onHideWord = useCallback((text: string): HideProblem | null => {
    const answer = addHiddenWord(matter.parties, text, newId);
    if (!answer.ok) return answer.problem;
    pendingSendRemake.current = true;
    const kept = answer.parties;
    edit({ ...matter, parties: realFirstThenHidden(realParties(kept), hiddenWordsOf(kept)) });
    return null;
  }, [edit, matter, newId]);

  // Showing a word again takes it out of the register, so the text holds it as typed on the next preview; the send
  // preview is made again once that write has landed, as hiding a part of a name does.
  // Read as the masker reads it: whole words, so "Ram" is not found in "Program".
  const holdsWord = useCallback((text: string): boolean => mask(maskSource, buildMaskMap([text])) !== maskSource,
    [maskSource]);
  const onShowWord = useCallback((id: string): void => {
    pendingSendRemake.current = true;
    const kept = removeHiddenWord(matter.parties, id);
    edit({ ...matter, parties: realFirstThenHidden(realParties(kept), hiddenWordsOf(kept)) });
  }, [edit, matter]);

  // An edit of the register never loses a hidden word: they are written back after the real parties, and no order
  // number is shared.
  const { editWith: editRegister } = autosave;
  const writeRegister = useCallback((real: readonly Party[]): void => {
    // The sections that still name a party the old way are marked in this same edit, made on the newest body.
    editRegister((current) => {
      const next = withRealParties(current.parties, real);
      return partyMarks.mark(current,
        { ...current, parties: realFirstThenHidden(realParties(next), hiddenWordsOf(next)) });
    });
  }, [editRegister, partyMarks]);

  // The documents whose Download waits for their own margin save: a wait on one paper never holds another's.
  const exportWaitingRef = useRef(new Set<DocumentId>());
  const exportWakeRef = useRef(false);
  // A panel over the Brief (the vakalatnama, the final Word check) and a download still waiting for its margins write or
  // read a file, so they always get the draft as it stands.
  const fileAtWork = draftTool !== null || exportWaitingRef.current.size > 0 || exportWakeRef.current;
  // The checks that are only a hint on the screen read the draft as it rests while a letter is typed in the Brief,
  // so typing does not wait for them. Nothing the annexure list shows, saves or prints is read from here.
  const settledForChecks = useSettled(matter, stage === 'brief' && !fileAtWork);
  // One rule labels an annexure everywhere: the same function the list uses, over every text the two documents print
  // and every text the advocate typed. While no text refers to a label, the list is numbered in its order; once one
  // does, a label stays with its annexure, so a move changes the order of the list and of the index and never a number.
  const annexureLabelOf = useMemo(
    () => annexureLabelMaker(template.annexure.pattern, formatNumber, template.annexure.style),
    [template],
  );
  // The references are read from the present draft, never held: a sentence typed and a press within 400 ms must
  // number the new annexure past the one that sentence names, and the list saves what it shows.
  const annexureRefs = useMemo(() => annexureReferences(matter, annexureLabelOf),
    [matter, annexureLabelOf]);
  // Every number this matter ever used, also those of annexures that were removed: none is given to another paper.
  const annexureUsed = Math.max(matter.annexureNumberUsed ?? 0, highestNumber(matter.annexures, annexureLabelOf));
  const labelledAnnexures = useMemo(() => annexuresToRead(matter.annexures, annexureRefs, annexureLabelOf, annexureUsed),
    [matter.annexures, annexureRefs, annexureLabelOf, annexureUsed]);
  // The file prints the numbers the list shows, also for an old draft whose labels were never stored.
  const printedMatter = useMemo(() => labelledAnnexures === matter.annexures ? matter
    : { ...matter, annexures: labelledAnnexures }, [matter, labelledAnnexures]);

  const labels = useMemo(() => paragraphLabels(matter, document, template.numbering), [matter, document, template]);
  // A link to a verification paragraph prints as the blank on the paper and the hearing sheet: the screen shows the
  // same blank, old and new drafts alike, never the unresolved mark. The set is the one the note before the download
  // and the export check read.
  const screenBlankIds = useMemo(() => verificationRefIdsFor(matter, document, labels), [matter, document, labels]);
  // The labels a paragraph of any section prints in this document type, for the send preview's context text.
  // Only read while a preview is open: typing in a draft with no preview open numbers no other document.
  const contextLabels = useMemo(() => (drafting.preview === null ? new Map<string, string>() : docLabels(matter, docType)),
    [matter, docType, drafting.preview]);

  // The dates this document type asks for. The advocate types each one; nothing here works out a period or a last day,
  // and the limitation notice is shown only because the definition asks for it. A blank field that a confirmed fact
  // holds the date of is only offered beside the field; the field stays empty until the advocate presses to use it.
  const dateOffers = useMemo(() => dateOffersFromFacts(matter, definition), [matter, definition]);
  // The whole fact stands beside the field, so the advocate sees which cheque (or memo) the offered date belongs to.
  const dateOfferWords = useMemo(() => {
    const words: Record<string, string> = {};
    for (const [key, offer] of Object.entries(dateOffers)) words[key] = offer.fact;
    return words;
  }, [dateOffers]);
  const dateView = useMemo(() => (definition === null ? null
    : dateFieldsView(definition.dateFields, matter.dateValues ?? {}, liveDay, definition.limitationCheck)),
    [definition, matter.dateValues, liveDay]);

  // Dates under section 138: only beside the notice they belong to, and only when the switch is on.
  const chequeBoxOn = definition?.id === 'notice_ni_138' && readChequeDatesSetting().enabled;

  // A date the paper's own table prints marks the sections drafted with the older one, in the very edit that holds it.
  // Every other date is saved as an edit that is no answer.
  const onDateValue = (key: string, value: string): void => {
    const inTable = isNewPaperLayout(matter)
      && (definition?.answersTable?.rows ?? []).some((row) => row.kind === 'date' && row.field === key);
    if (!inTable) { edit({ ...matter, dateValues: { ...(matter.dateValues ?? {}), [key]: value } }); return; }
    editAnswer((current) => ({ ...current, dateValues: { ...(current.dateValues ?? {}), [key]: value } }));
  };
  const onUseDateOffer = (key: string): void => {
    const offer = dateOffers[key];
    if (offer !== undefined) onDateValue(key, offer.date);
  };

  // The typed particulars of an appeal (the court fee and the optional ones), saved with the matter in fieldValues
  // so the export gate sees them. A type that is not an appeal has no fields and shows no panel.
  const onAppealFieldValue = useCallback((key: string, value: string): void => {
    edit({ ...matter, fieldValues: { ...(matter.fieldValues ?? {}), [key]: value } });
  }, [edit, matter]);

  // The vakalatnama's own particulars, which hand back the whole of fieldValues.
  const onFieldValues = useCallback((next: Record<string, string>): void => { edit({ ...matter, fieldValues: next }); }, [edit, matter]);

  // The paper the file is set on, kept in DraftMeta. A pending write is flushed first, so the paper change never races
  // the autosave for the same versions.
  const writePaperSize = useCallback((paper: PaperSize): void => {
    // The write takes its number and counts as pending before it waits, so a stored size read that starts now is held back.
    paperWriteSeq.current += 1;
    const seq = paperWriteSeq.current;
    paperPending.current += 1;
    void (async (): Promise<void> => {
      let landed = false;
      try {
        await autosave.flush();
        const id = autosave.recordId();
        const fresh = await store.get(id);
        if (fresh !== null && !fresh.meta.deleted) {
          const next: DraftRecord = { ...fresh, meta: bumpVersion({ ...fresh.meta, paperSize: paper }, deviceId, now()) };
          landed = await store.replaceIf(id, { ...fresh.meta.versions }, next);
          // This tab's own save: Delete right after a paper change is checked against the versions this tab stored.
          if (landed) ownSaved.current = { id, versions: { ...next.meta.versions } };
        }
      } catch {
        // A refused paper write leaves the draft as it was; autosave rebases the next edit onto fresh.
      } finally {
        paperPending.current -= 1;
      }
      if (landed || paperWriteSeq.current !== seq) return;
      // A refused or failed write ends on the size the store really holds, never on one that was not saved.
      try {
        const stored = await store.get(autosave.recordId());
        if (stored === null || stored.meta.deleted || paperWriteSeq.current !== seq) return;
        setPaperSize(stored.meta.paperSize ?? 'A4');
      } catch {
        // A store that cannot be read keeps the size on the screen; the next take up reads it again.
      }
    })();
  }, [autosave, store, deviceId, now]);

  // The per-document margins, kept in DraftMeta beside paperSize. Reset removes the key so the draft prints with the
  // effective page-settings margins again. Writes are serialized, a refused replaceIf is retried on the newest
  // record, and a write that cannot be stored shows a plain alert instead of losing the typed margins silently.
  const marginWriter = useMemo(
    () => createMarginWriter({
      store, recordId: autosave.recordId, flush: autosave.flush, deviceId, now,
      // A successful margin write is this tab's own save, so Delete right after it is not refused once.
      onSaved: (written) => { ownSaved.current = { id: written.meta.id, versions: { ...written.meta.versions } }; },
    }),
    [store, autosave.recordId, autosave.flush, deviceId, now],
  );
  // Download waits for a margin save that is still running, then uses what really landed. rawOnExport ref always
  // holds the newest export action, whose margins come from the render after the saved store was updated.
  // Each document's newest export action is kept under its own id: a press captures the id shown then, and the
  // wake after a margin save runs that document's action only while it is still the document shown.
  const rawOnExportByDocRef = useRef<Partial<Record<DocumentId, () => void>>>({});
  const documentNowRef = useRef(document);
  documentNowRef.current = document;
  const exportWakeDocRef = useRef<DocumentId | null>(null);
  const [marginExportTick, setMarginExportTick] = useState(0);
  useEffect(() => {
    if (!exportWakeRef.current) return;
    exportWakeRef.current = false;
    const target = exportWakeDocRef.current;
    exportWakeDocRef.current = null;
    if (target === null || documentNowRef.current !== target) return;
    rawOnExportByDocRef.current[target]?.();
  }, [marginExportTick]);
  const writeMargins = useCallback((next: MarginOverride | null): void => {
    // The document is read when the margins are typed, so a later switch of paper cannot move the write.
    const target = document;
    const seqByDoc = marginSeqByDoc.current;
    const seq = (seqByDoc[target] ?? 0) + 1;
    seqByDoc[target] = seq;
    marginWriteSeq.current += 1;
    marginPending.current += 1;
    setMarginStore((current) => withDocumentMargins(current, target, next));
    setMarginErrorByDoc((current) => (current[target] === true ? { ...current, [target]: false } : current));
    const tracked = marginWriter.write(target, next).then(({ saved, record }) => {
      marginPending.current -= 1;
      if (!mountedRef.current) return;
      // An older write's late failure or success changes nothing; the newest write for this document decides its
      // alert, and a success on the other document never hides a real failure here.
      if (seq === marginSeqByDoc.current[target]) {
        setMarginErrorByDoc((current) => {
          if (saved) return current[target] === true ? { ...current, [target]: false } : current;
          return current[target] === true ? current : { ...current, [target]: true };
        });
      }
      if (!saved) return;
      if (record === null) return;
      // The stored margins of this document are updated for every landed success, in write order (the newest success
      // decides what is stored), while only the write still newest for this document changes the field value.
      const targetSaved = marginsForDocument(record.meta, target);
      const savedSeq = marginSavedSeqByDoc.current[target] ?? 0;
      if (seq >= savedSeq) {
        marginSavedSeqByDoc.current[target] = seq;
        setSavedMarginStore((current) => withDocumentMargins(current, target, targetSaved));
      }
      if (seq === marginSeqByDoc.current[target]) {
        setMarginStore((current) => withDocumentMargins(current, target, targetSaved));
      }
      onStoredRef.current?.();
    });
    pendingMarginByDoc.current[target] = tracked;
    void tracked.finally(() => {
      if (pendingMarginByDoc.current[target] === tracked) delete pendingMarginByDoc.current[target];
    });
  }, [marginWriter, document]);
  // A download reads the last saved margins. If a save for this document is running, it waits for that write and any
  // newer write to settle, then starts the export with the outcome.
  const requestExport = useCallback((): void => {
    const documentId = document;
    const run = async (): Promise<void> => {
      if (exportWaitingRef.current.has(documentId)) return;
      const first = pendingMarginByDoc.current[documentId];
      if (first === undefined) {
        rawOnExportByDocRef.current[documentId]?.();
        return;
      }
      exportWaitingRef.current.add(documentId);
      try {
        let pending: Promise<void> | undefined = first;
        while (pending !== undefined) {
          await pending.catch(() => undefined);
          const next = pendingMarginByDoc.current[documentId];
          if (next === pending) break;
          pending = next;
        }
      } finally {
        exportWaitingRef.current.delete(documentId);
      }
      if (!mountedRef.current) return;
      // The document changed while the save ran: drop the request rather than download another document's file
      // (finding 1, review 2). A closed draft downloads nothing as well.
      if (documentNowRef.current !== documentId) return;
      exportWakeDocRef.current = documentId;
      exportWakeRef.current = true;
      setMarginExportTick((count) => count + 1);
    };
    void run();
  }, [document]);

  // With page settings, the paper select and the draft's own paper are kept in step (decision 8): a choice here is
  // written into the body as this draft's own paper too. Without page settings nothing of the body changes.
  const onPaperSize = useCallback((paper: PaperSize): void => {
    setPaperSize(paper);
    writePaperSize(paper);
    const settings = readDraftPageSettings(matter);
    if (settings === null) return;
    edit(withDraftPageSettings(matter, setOwnPageValue(settings, 'paper', { size: paper })));
  }, [edit, matter, writePaperSize]);

  // A change of this draft's page values is a change of layout only: it writes the body through the same save path as
  // every other matter change, and touches nothing else in it (decision 6). A named paper in the values is written to
  // DraftMeta as well, so the export panel's select shows the paper the file is on.
  const onDraftPageSettings = useCallback((next: DraftPageSettings | null): void => {
    if (marginOverride === null) {
      edit(withDraftPageSettings(matter, next));
    } else if (next === null) {
      // Back to standard: the draft's own margins in DraftMeta are cleared with the body page settings, so the panel,
      // the stored draft and the printed file all return to the standard values. The panel stays shown for the choice.
      setPagePanelChoice(true);
      writeMargins(null);
      edit(withDraftPageSettings(matter, null));
    } else {
      // A margin edit while this document has DraftMeta margins updates that document's own override, so the panel,
      // the saved draft and the file all use the typed value. A return to the set's values (no own margin left in the
      // panel settings) clears the override so the set's or standard margins print again.
      const values = effectivePageValues(next);
      const standardMm = pageStandard === null ? null : standardPageValues(pageStandard, paperSize);
      const marginKeys = ['topMm', 'bottomMm', 'leftMm', 'rightMm'] as const;
      const hasOwnMargin = marginKeys.some((key) => Object.prototype.hasOwnProperty.call(next.own, key));
      if (!hasOwnMargin) {
        writeMargins(null);
      } else {
        const side = (key: typeof marginKeys[number]): number => {
          const shown = values[key];
          if (typeof shown === 'number') return mmToInches(shown);
          // An emptied field means the standard value for that side, never the old DraftMeta override.
          if (standardMm !== null) return mmToInches(standardMm[key]);
          const fallback = { topMm: 'topIn', bottomMm: 'bottomIn', leftMm: 'leftIn', rightMm: 'rightIn' } as const;
          return marginOverride[fallback[key]];
        };
        const wanted: MarginOverride = {
          topIn: side('topMm'), bottomIn: side('bottomMm'), leftIn: side('leftMm'), rightIn: side('rightMm'),
        };
        const overrideKeys = ['topIn', 'bottomIn', 'leftIn', 'rightIn'] as const;
        const wantedValid = overrideKeys.every((key) => marginRangeProblem(wanted[key]) === null);
        if (wantedValid && (wanted.topIn !== marginOverride.topIn || wanted.bottomIn !== marginOverride.bottomIn
          || wanted.leftIn !== marginOverride.leftIn || wanted.rightIn !== marginOverride.rightIn)) {
          writeMargins(wanted);
        }
      }
      // The body page settings are shared by the draft's documents, so the margin sides this document keeps in
      // DraftMeta leave the body's own margins as they were: the other document keeps its values.
      const bodyBefore = readDraftPageSettings(matter);
      let bodyNext = next;
      for (const key of marginKeys) {
        bodyNext = setOwnPageValue(bodyNext, key, bodyBefore?.own[key]);
      }
      const hasOwnSettings = bodyNext.setId !== null || Object.keys(bodyNext.fromSet).length > 0
        || Object.keys(bodyNext.own).length > 0;
      edit(withDraftPageSettings(matter, hasOwnSettings ? bodyNext : null));
    }
    const named = next === null ? undefined : effectivePageValues(next).paper;
    if (named === undefined || named.size === 'custom' || named.size === paperSize) return;
    setPaperSize(named.size);
    writePaperSize(named.size);
  }, [edit, matter, paperSize, writePaperSize, marginOverride, writeMargins, pageStandard]);

  // The stay application's title lines are edited for this draft only and stored with the matter body, the same
  // way page settings are; reset removes the key and the court default prints again.
  const onStayTitleOverride = useCallback((lines: readonly string[] | null): void => {
    edit(withStayTitleOverride(matter, lines));
  }, [edit, matter]);

  // An imported text waits until the advocate keeps it: nothing enters the matter before that. Kept text joins the
  // impugned order, and an attached PDF joins the annexure list, labelled by the template like every other annexure.
  const onKeepImport = useCallback((result: ImportResult): void => {
    const order = matter.impugnedOrder;
    edit({
      ...matter,
      ...(result.text === '' ? {} : {
        impugnedOrder: {
          text: order === null || order.text.trim() === '' ? result.text : `${order.text}\n\n${result.text}`,
          date: order?.date ?? null, authority: order?.authority ?? '', reference: order?.reference ?? '',
        },
      }),
      ...(result.annexure === null ? {} : {
        // The imported PDF takes its label from the same rule, so it never takes a number a sentence already names.
        annexures: numberAnnexures([...matter.annexures, {
          id: newId(), label: '', description: result.annexure.description, date: null,
          attached: false, scanned: result.annexure.scanned,
        }], annexureReferences(matter, annexureLabelOf), annexureLabelOf, annexureUsed).annexures,
      }),
    });
  }, [edit, matter, annexureLabelOf, annexureUsed, newId]);

  const importer = useImport({ onKeep: onKeepImport, draftId });
  // An import error or a waiting question is never hidden behind a closed fold.
  useEffect(() => {
    if (importer.error !== null || importer.pending) setStep('order');
  }, [importer.error, importer.pending]);

  // The file follows the draft's own language and numerals: a Hindi draft is written with the Hindi styles and the
  // numerals it chose, an English draft and every version 1 matter exactly as before. The settings screen cannot
  // reach a draft already made, so this never changes under the advocate while the draft is open.
  const draftSettings = useMemo(
    () => languageSettingsFor({ draftLanguage: matter.draftLanguage, draftNumerals: matter.draftNumerals }),
    [matter.draftLanguage, matter.draftNumerals],
  );
  const exportSteps = useMemo((): Parameters<typeof useExport>[0]['steps'] => {
    const real = createExportDeps(browserDownload);
    if (draftSettings === null) return real;
    return { ...real,
      parts: (document: CaseDocument, template: CourtTemplateV1) => buildDocxParts(document, template, draftSettings) };
  }, [draftSettings]);

  // The checks and the notes stand on Check and download, the details on Draft: none is on screen in the Brief. While
  // the Brief is in front they wait for a pause in the typing; on every other tab they read the draft as it stands.
  const { gateFor, selfCheckedCitations } = authorities;
  const toCheck = useMemo(() => ({ settledMatter: matter, checkedMatter: printedMatter, gateFor, selfCheckedCitations }),
    [matter, printedMatter, gateFor, selfCheckedCitations]);
  // A panel over the Brief (the vakalatnama, the final Word check) and a download still waiting for its margins write or
  // read a file, so they always get the draft as it stands.
  const checked = useSettled(toCheck, stage === 'brief' && !fileAtWork);
  const { settledMatter, checkedMatter } = checked;
  const citationGate = useMemo(() => checked.gateFor(document), [checked, document]);
  const rawExporter = useExport({
    matter: checkedMatter, title: initial.meta.title, labels, documentId: document, onDocument: setDocument,
    // The citation result of the file this screen is about, never the whole matter: a citation that stands only in
    // the other document of a petition draft is no reason to stop this download. The tab keeps its own view.
    paperSize, onPaperSize, margins: savedMarginOverride, onMargins: writeMargins,
    citationGate, importPending: importer.open,
    importWaiting: importer.pending,
    // The citations the advocate checked himself, so the download checks say who checked them and the court paper
    // still prints no note at all.
    selfCheckedCitations: checked.selfCheckedCitations,
    now, newId, onBackup: () => setBackupNote(true), steps: exportSteps,
    ...(registerBlocks === undefined ? {} : { registerBlocks }),
  });
  // The fields and the alert follow the typed store; the download and its PDF page read the saved store inside
  // useExport, and Download waits for any margin save still running before it starts.
  rawOnExportByDocRef.current[document] = rawExporter.onExport;
  const exporter: ExportState = { ...rawExporter, margins: marginOverride, onExport: requestExport };

  // The one line "what to do next" under the draft's title, on every stage (gf57 points 2, 7).
  // "Draft without judgments" is remembered for this draft, so the line does not ask again.
  const [draftWithoutJudgments, setDraftWithoutJudgments] = useState(false);
  const nextState = buildNextState({
    docType, matter, definition,
    blockingCount: exporter.gate.items.filter((item) => item.status === 'block').length,
    lastDownloaded: exporter.lastExportAt === null ? null : exportTimeText(exporter.lastExportAt, uiLang),
    draftWithoutJudgments,
    openQuestions: groupQuestions(matter.questions.filter((question) => question.status === 'open')).length,
    lang: uiLang,
  });
  // The Check panel's Download stays filled only while the line has no button of its own (a download step).
  const nextLineStep = nextStep(nextState);
  const lineLive = nextLineStep.button !== null
    && nextLineStep.place !== 'download' && nextLineStep.place !== 'word_check';
  const goNext = useNextGo({ setStage, setStep, requestReveal, setDraftView });

  // The annexure warnings of this draft, and the details the advocate records: the rules are the ones this device
  // holds for the court the file prints for, while the dismissals and the records belong to the draft's own body and
  // are written through the workspace's own autosave, so undo and the Drive sync behave as they do everywhere else.
  const annexureChecks = useAnnexureWarnings({
    matter: settledMatter, update: autosave.editWith, template: exporter.template, format: formatNumber,
  });

  // N13: the notes an advocate reads before the download. Nothing here stops a file that is free today and nothing
  // here changes a word of the text: the notes are gathered from the paper as it stands and put beside the download.
  // A note the advocate leaves is kept on the draft's own body through the same autosave as every other change, with a
  // fingerprint of the words it was read in, so it stays left until that text changes and travels with the draft.
  const notesLeft = useMemo(() => readLeftNotes(matter), [matter]);
  const everyNote = useMemo(() => notesBeforeDownload({
    matter: settledMatter, document: exporter.documentId, template: exporter.template, left: [],
    registerStops: registerBlocks?.redraft ?? [],
  }), [settledMatter, exporter.documentId, exporter.template, registerBlocks]);
  const openNotes = useMemo(() => everyNote.filter((note) => !noteIsLeft(notesLeft, note)), [everyNote, notesLeft]);
  const leftNotesHeld = useMemo(() => everyNote.filter((note) => noteIsLeft(notesLeft, note)), [everyNote, notesLeft]);
  const leaveNote = useCallback((note: DownloadNote): void => {
    autosave.editWith((current) => setLeftNote(current, note.key, note.fingerprint, true));
  }, [autosave]);
  const restoreNote = useCallback((note: DownloadNote): void => {
    autosave.editWith((current) => setLeftNote(current, note.key, note.fingerprint, false));
  }, [autosave]);
  // A row noted as earlier than the row above it moves up on the advocate's press, on the newest body, so a second
  // press finds it in place and does nothing. The line that says so stays until the list changes again.
  const [movedRow, setMovedRow] = useState<{ list: MatterBodyV1['chronology']; row: number; focus: boolean } | null>(null);
  const movedLineFocus = useRef<object | null>(null);
  const moveNotedRow = useCallback((note: DownloadNote, byKeyboard: boolean): void => {
    autosave.editWith((current) => {
      const list = moveRowToItsPlace(current.chronology, note.itemId ?? '');
      if (list === current.chronology) return current;
      setMovedRow({ list, focus: byKeyboard, row: printedChronology({ ...current, chronology: list })
        .findIndex((entry) => entry.id === note.itemId) + 1 });
      return { ...current, chronology: list };
    });
  }, [autosave]);
  // The pressed button goes with its note, so a keyboard goes to the line that says where the row went, once drawn.
  useEffect(() => {
    if (movedRow === null || !movedRow.focus || movedLineFocus.current === movedRow) return;
    const line = globalThis.document.getElementById(MOVED_LINE_ID);
    if (line === null) return;
    movedLineFocus.current = movedRow;
    line.focus();
  });
  // The link of a note: the tab the place is edited at, then the place itself once that tab is drawn, so a note about
  // a paragraph brings the paragraph into sight and puts the keyboard at it.
  const [placeToOpen, setPlaceToOpen] = useState<string | null>(null);
  const openNote = useCallback((note: DownloadNote): void => {
    const entry: EntryStep | null = note.sectionId === PARTY_REGISTER_PLACE ? 'parties'
      : note.sectionId === IMPUGNED_ORDER_PLACE ? 'order'
        : note.sectionId === 'list_of_dates' ? 'facts' : null;
    // A question already open refuses this press before it changes the document, the view or the place (review 20).
    if (isAsking()) {
      guard(() => { setStage(entry === null ? 'draft' : 'brief'); });
      return;
    }
    // A place in the Brief stands on one of its steps: the step is opened and the reveal puts the keyboard on the place.
    if (entry !== null) {
      guard(() => {
        setStage('brief');
        setStep(entry);
        // A missing detail of a party opens that party's sheet with its details unfolded and the box focused.
        const detail = note.kind === 'deponent_particulars' ? note.detail
          : note.kind === 'party_address' ? 'address'
            : note.kind === 'party_unnamed' ? 'name' : null;
        if (detail !== null && note.itemId !== null) requestPartyDetail(note.itemId, detail);
        // The list is missing from the paper while its rows still wait for Confirm: the first of them is the place.
        const waiting = note.sectionId === 'list_of_dates' && note.itemId === null
          ? matter.chronology.find((row) => row.status === 'proposed') : undefined;
        requestReveal('target', noteAnchor(waiting === undefined ? note : { ...note, itemId: waiting.id }));
      });
      return;
    }
    if (note.document !== document) setDocument(note.document);
    askedStage.current = 'draft';
    guard(() => { setStage('draft'); });
    setDraftView('cards');
    setPlaceToOpen(noteAnchor(note));
  }, [document, guard, isAsking, matter.chronology, requestPartyDetail, requestReveal, setDocument, setStage]);
  useEffect(() => {
    if (placeToOpen === null) return;
    // `document` here is the document of the draft, so the page is asked through globalThis.
    const place = globalThis.document.getElementById(placeToOpen);
    // The tab is drawn on the next render: until the place is on screen the note waits, then it is spent.
    if (place === null || place.closest('[hidden]') !== null) return;
    place.scrollIntoView({ block: 'center' });
    const control = place.matches('button, a[href], input, select, textarea') ? place
      : place.querySelector('button, a[href], input, select, textarea');
    if (control instanceof HTMLElement) control.focus();
    else if (place instanceof HTMLElement && place.tabIndex >= 0) place.focus();
    setPlaceToOpen(null);
  }, [placeToOpen, stage]);

  // The advocate reads the case a paragraph cites, never the marker the app stores for it. A party's stand-in mark
  // still in double brackets in a stored paragraph is never put back from the register as it stands now — the
  // numbering moves when parties change — it is shown as the app's words for a hidden name, never raw code.
  const hiddenName = useCallback((number: string): string => t('workspace.hidden_name', { n: number }), [t]);
  const renderText = useCallback((text: string): string =>
    hiddenPartyMarks(citesForScreen(resolveCrossRefLabels(text, labels, screenBlankIds).text, matter.authorities,
      t('workspace.citation_unknown')), hiddenName),
    [labels, screenBlankIds, matter.authorities, hiddenName, t]);
  // The reading view numbers as the file does: a Hindi draft that chose Devanagari numerals shows them on the paper
  // and in its references to paragraphs (buildCaseDocument applies the same rule to the same labels).
  const paperLabels = useMemo(() => {
    const numerals = draftNumerals(matter);
    return numerals === 'latin' ? labels
      : new Map([...labels].map(([id, label]) => [id, applyNumeralScript(label, numerals)]));
  }, [labels, matter]);
  const paperText = useCallback((text: string): string =>
    hiddenPartyMarks(citesForScreen(resolveCrossRefLabels(text, paperLabels, screenBlankIds).text, matter.authorities,
      t('workspace.citation_unknown')), hiddenName),
    [paperLabels, screenBlankIds, matter.authorities, hiddenName, t]);
  // The hearing sheet prints the words the paper prints: resolveExportRefs settles the marks and sweeps the rest,
  // and a party mark still in double brackets is shown as a hidden name there too.
  const sheetRenderText = useCallback((text: string): string =>
    hiddenPartyMarks(resolveExportRefs(text, paperLabels, matter.authorities).text, hiddenName),
    [paperLabels, matter.authorities, hiddenName]);

  const baseParagraphs = useCallback((occurrence: { paragraphId: string }): string[] => {
    const paragraph = allParagraphs(matter).find((entry) => entry.id === occurrence.paragraphId);
    return paragraph === undefined ? [] : [renderText(paragraph.text)];
  }, [matter, renderText]);

  const onAnswerQuestion = useCallback((id: string, answer: string): void => {
    autosave.editWith((current) => answerQuestionGroup(current, id, answer, now(), newId));
  }, [autosave, now, newId]);

  const onDismissQuestion = useCallback((id: string): void => {
    autosave.editWith((current) => dismissQuestionGroup(current, id));
  }, [autosave]);

  const onRestoreQuestion = useCallback((id: string): void => {
    autosave.editWith((current) => restoreQuestions(current, [id]));
  }, [autosave]);

  // Choosing another revision, or taking a paragraph in as a new one, puts another revision in force under the
  // section's open boxes. While a box of that section holds unsaved words the advocate is asked first, with the same
  // choice as a redraft (Save changes, Keep editing, Discard changes), about that section's paragraphs only: Save
  // stores the words in the revision in force and then switches, Discard drops them and then switches, Keep editing
  // changes nothing. Without this the words would stay held for a paragraph no longer on screen, and Back to drafts
  // would ask about them with no way to save them. The change is made on the newest matter, so a Save just made is
  // kept in the revision it was typed in.
  // After a hand change or a chosen version: an old name brought in is marked, and a mark whose old names are all gone
  // ends, where this page still knows them.
  const afterTextChange = useCallback((next: MatterBodyV1, sectionId: SectionId, was: SectionDraft | undefined,
    sides: boolean): MatterBodyV1 => {
    const known = [...openedParties, ...partyMarks.seen()];
    const marked = withOldNamesHeld(next, sectionId, known, was, sides);
    return heldAtOpen.has(sectionId) ? marked : withPartyMarkEnded(marked, sectionId, known);
  }, [openedParties, heldAtOpen, partyMarks]);

  const onSelectRevision = useCallback((sectionId: SectionId, rev: number): void => {
    guard(() => {
      autosave.editWith((current) => {
        const draft = current.sections[sectionId];
        if (draft === undefined) return current;
        // Choosing a version redrafts nothing, so an out-of-date section stays out of date with its reason: the
        // reason is what holds the download after a change in the case register.
        const status: SectionDraft['status'] = draft.status === 'stale' ? 'stale' : 'drafted';
        const chosen = { ...current, sections: { ...current.sections, [sectionId]: { ...draft, currentRev: rev, status } } };
        // An earlier version may bring back a name changed since the draft was opened.
        return afterTextChange(chosen, sectionId, draft, true);
      });
    }, undefined, sectionEdits(sectionId));
  }, [guard, autosave, afterTextChange]);

  // A paragraph of a conflict copy, added to the section as a new revision: one more revision, nothing removed.
  // Asked about first in the same way. The panel is told when the paragraph is taken: at once (true), or later, after
  // the choice, through `onTaken` (false), and never when the advocate keeps editing.
  const onTakeParagraph = useCallback((sectionId: SectionId, paragraph: Paragraph, onTaken?: () => void): boolean => {
    let asked = false;
    let taken = false;
    guard(() => {
      taken = autosave.editWith((current) => takeParagraphIntoSection(current, sectionId, paragraph, { at: now() }, newId));
      if (asked && taken) onTaken?.();
    }, undefined, sectionEdits(sectionId));
    asked = true;
    return taken;
  }, [guard, autosave, newId, now]);

  const onApproveSection = useCallback((sectionId: SectionId): void => {
    const draft = matter.sections[sectionId];
    if (draft === undefined) return;
    edit({ ...matter, sections: { ...matter.sections, [sectionId]: { ...draft, status: 'approved' } } });
  }, [edit, matter]);

  // The advocate's own words in one paragraph: the text of the revision in force, with its marks and its fact links
  // kept, and the approval of the section lapsed as it lapses when any text changes. A refused edit (blank words, or
  // the same words again) writes nothing, so nothing lapses. One step of undo puts the words back.
  // The edit is made on the newest matter, not on the one this render saw: Save all saves several paragraphs one after
  // another before the screen renders again, and each must find the one saved before it.
  // The one step of Undo of each paragraph, by section and paragraph (ids repeat across sections), held here rather
  // than in an editor: a save on the paper closes and unmounts its editor, and the Undo is still offered beside the
  // paragraph's "Edit paragraph" on the paper and on its card. A later save of the paragraph replaces it, Undo uses
  // it, and a redraft (a new revision in force) drops it.
  // `after`: the words that save left in the paragraph. Undo is offered only while they still stand: words stored over
  // them since (another tab, another device) would be replaced by it and could not be had back.
  const [undos, setUndos] = useState<ReadonlyMap<string, { before: ParagraphSnapshot; rev: number; after: string }>>(
    () => new Map());
  const onEditParagraph = useCallback((sectionId: SectionId, paragraphId: string, text: string): ParagraphSnapshot | null => {
    let before: ParagraphSnapshot | null = null;
    let rev = 0;
    let after = '';
    const changed = autosave.editWith((current) => {
      const outcome = editParagraph(current, { sectionId, paragraphId, text, at: now() });
      if (!outcome.ok) return current;
      before = outcome.before;
      rev = revisionInForce(current.sections[sectionId])?.rev ?? 0;
      after = revisionInForce(outcome.matter.sections[sectionId])?.paragraphs
        .find((one) => one.id === paragraphId)?.text ?? '';
      return afterTextChange(outcome.matter, sectionId, current.sections[sectionId], false);
    });
    const kept: ParagraphSnapshot | null = changed ? before : null;
    if (kept !== null) {
      setUndos((map) => new Map(map).set(paragraphKey(sectionId, paragraphId), { before: kept, rev, after }));
    }
    return kept;
  }, [autosave, now, afterTextChange]);

  // Adds the section 138 demand paragraph to the notice body as an ordinary editable paragraph, after the last
  // paragraph that is not a closing one. It goes the way any change of paragraphs goes, with one step of Undo beside
  // the paragraph it stands with, and a stale section keeps its stale mark and reason. Never twice.
  const onAddDemand = useCallback((): void => {
    let hostId: string | null = null;
    let before: ParagraphSnapshot | null = null;
    let rev = 0;
    let after = '';
    const changed = autosave.editWith((current) => {
      const outcome = insertDemandParagraph(current, { id: newId(), at: now() });
      if (outcome === null) return current;
      hostId = outcome.hostId;
      before = outcome.before;
      const inForce = revisionInForce(outcome.matter.sections.notice_body);
      rev = inForce?.rev ?? 0;
      after = inForce?.paragraphs.find((one) => one.id === outcome.hostId)?.text ?? '';
      return outcome.matter;
    });
    if (changed && hostId !== null && before !== null) {
      const host = hostId;
      const snapshot: ParagraphSnapshot = before;
      setUndos((map) => new Map(map).set(paragraphKey('notice_body', host), { before: snapshot, rev, after }));
    }
  }, [autosave, newId, now]);
  // The unclear demand: opens the paragraph that names the 15 days, in the cards, with its focus.
  const onOpenDemandParagraph = useCallback((): void => {
    const paragraphs = revisionInForce(matter.sections.notice_body)?.paragraphs ?? [];
    const at = demandDayParagraphIndex(paragraphs.map((p) => p.text));
    const target = at >= 0 ? paragraphs[at] : undefined;
    guard(() => { setDraftView('cards'); setStage('draft'); });
    if (target !== undefined) {
      focusNonceRef.current += 1;
      setFocusParagraph({ sectionId: 'notice_body', paragraphId: target.id, nonce: focusNonceRef.current });
    }
  }, [matter, guard, setStage]);
  // The notice wording rows: opens the paragraph the gate names, in the cards, with its focus.
  const onOpenGateParagraph = useCallback((sectionId: string, paragraphId: string): void => {
    guard(() => { setDraftView('cards'); setStage('draft'); });
    focusNonceRef.current += 1;
    setFocusParagraph({ sectionId, paragraphId, nonce: focusNonceRef.current });
  }, [guard, setStage]);
  const noticeBodyTexts = (revisionInForce(matter.sections.notice_body)?.paragraphs ?? []).map((p) => p.text);
  const noticeBodyDrafted = noticeBodyTexts.some((p) => p.trim() !== '');
  // The button is offered only when a press adds the demand: a body holding a figure or 15 days takes nothing.
  const canAddDemand = noticeBodyDrafted && needsAppDemand(noticeBodyTexts);

  const onUndoParagraphEdit = useCallback((sectionId: SectionId, paragraphId: string,
    before: ParagraphSnapshot): void => {
    // Undo may bring back a name that was corrected and approved meanwhile.
    autosave.editWith((current) => afterTextChange(undoEdit(current, sectionId, paragraphId, before), sectionId,
      current.sections[sectionId], false));
    setUndos((map) => {
      const next = new Map(map);
      next.delete(paragraphKey(sectionId, paragraphId));
      return next;
    });
  }, [autosave, afterTextChange]);

  const undoOf = useCallback((sectionId: string, paragraphId: string): ParagraphSnapshot | null => {
    const held = undos.get(paragraphKey(sectionId, paragraphId));
    if (held === undefined) return null;
    // Only while the revision the save went into is still in force and still holds the paragraph.
    const current = revisionInForce(matter.sections[sectionId as SectionId]);
    if (current === null || current.rev !== held.rev
      || !current.paragraphs.some((one) => one.id === paragraphId && one.text === held.after)) {
      return null;
    }
    // Not after a split whose new paragraph has since been changed, where the old words held what was moved there:
    // Undo would keep the changed paragraph and put its old words back here as well, printing them twice.
    if ((held.before.added ?? []).some((part) => mostlyFrom(part.text, held.before.text)
      && current.paragraphs.some((one) => one.id === part.id && one.text !== part.text))) {
      return null;
    }
    return held.before;
  }, [undos, matter.sections]);

  // A redraft (another revision in force) or a paragraph gone drops its Undo, so a later return to that revision does
  // not bring back an Undo of words the advocate has since left behind.
  useEffect(() => {
    setUndos((map) => {
      let next: Map<string, { before: ParagraphSnapshot; rev: number; after: string }> | null = null;
      for (const [key, held] of map) {
        const [sectionId = '', paragraphId = ''] = key.split('\u0000');
        const current = revisionInForce(matter.sections[sectionId as SectionId]);
        if (current !== null && current.rev === held.rev && current.paragraphs.some((one) => one.id === paragraphId)) continue;
        next ??= new Map(map);
        next.delete(key);
      }
      return next ?? map;
    });
  }, [matter.sections]);

  // An open editor whose paragraph has left the revision in force (a redraft with new paragraphs, an earlier revision
  // chosen) and that holds no unfinished words is forgotten, so it never reopens if a later revision reuses the id.
  // One with unfinished words stays, so the words come back with their paragraph.
  // The same when another revision comes into force under a paragraph id that stays (a redraft that kept the ids, an
  // earlier revision chosen): an open box with no unfinished words closes, so it never shows the old words in place
  // of the new ones nor offers to save them over the new ones later.
  const revsInForce = useRef<ReadonlyMap<string, number | null>>(new Map());
  useEffect(() => {
    const before = revsInForce.current;
    const now = new Map<string, number | null>();
    for (const [sectionId, draft] of Object.entries(matter.sections)) now.set(sectionId, revisionInForce(draft)?.rev ?? null);
    revsInForce.current = now;
    setOpenEditors((list) => {
      const kept = list.filter((entry) => {
        if (hasPendingParagraphEdit(entry.sectionId, entry.paragraphId)) return true;
        const current = revisionInForce(matter.sections[entry.sectionId as SectionId]);
        if (current === null || !current.paragraphs.some((one) => one.id === entry.paragraphId)) return false;
        return !before.has(entry.sectionId) || before.get(entry.sectionId) === current.rev;
      });
      return kept.length === list.length ? list : kept;
    });
  }, [matter.sections]);

  // A section's draft or redraft replaces its revision in force, and with it the paragraph ids an open editor's words
  // belong to. While that section holds unsaved paragraph words the advocate is asked first, with the same choice as a
  // change of stage (Save changes, Keep editing, Discard changes), about that section's paragraphs only.
  // With nothing to ask the draft starts at once, as before. After the choice it starts once the saved (or
  // discarded) words have rendered, so the body it shows and sends is built from the draft as it now stands.
  const { generate: generateSection, revise: reviseSection } = drafting;
  // Drafting waits while a reference paper has a page not read, a choice to check or a held entry (papersGate). It is asked
  // at every way into drafting, before the unsaved words question, and the notice names each reason.
  const papersBlocks = useMemo(() => papersGate({
    enabled: papersOn, stored: matter.referencePapers, loaded: papers.loaded, reading: papers.reading.length,
  }), [papersOn, matter.referencePapers, papers.loaded, papers.reading.length]);
  const [papersNoticeOn, setPapersNoticeOn] = useState(false);
  // The notice is over once no reason is left (every page resolved, or the switch off). Only a new blocked press shows it again.
  useEffect(() => {
    if (papersBlocks.length === 0) setPapersNoticeOn(false);
  }, [papersBlocks.length]);
  // Show the papers: the papers' heading takes the focus once Brief is shown, also when Brief was already open.
  const [papersFocus, setPapersFocus] = useState(0);
  useEffect(() => {
    if (papersFocus === 0 || stage !== 'brief') return;
    const heading = globalThis.document.querySelector('#reference-papers .papers-panel__heading');
    if (!(heading instanceof HTMLElement)) return;
    heading.tabIndex = -1;
    if (typeof heading.scrollIntoView === 'function') heading.scrollIntoView({ block: 'start' });
    heading.focus();
    setPapersFocus(0);
  }, [papersFocus, stage]);
  // The coverage panel's unsaved words are reported to the guard with or without the switch, so the question and the
  // browser's unload question see them. The provider keeps the papers' entries apart, so removing a paper can drop its own.
  const paperWords = useRef(new Map<string, UnsavedEntry>());
  const papersEdits = useMemo<UnsavedEdits>(() => ({
    report: (id, entry) => {
      if (id.startsWith('reference_paper:')) {
        if (entry === null) paperWords.current.delete(id);
        else paperWords.current.set(id, entry);
      }
      edits.report(id, entry);
    },
    pending: edits.pending,
  }), [edits]);
  // Removing a paper is the advocate's confirmed choice: its unsaved page words go with it, for every file it was read
  // from. Nothing else drops them here, so an entry missing for another reason (the switch, another device) keeps its words.
  const removePaper = (key: string): void => {
    const gone = papers.entries.find((one) => one.key === key);
    papers.remove(key);
    if (gone?.kind !== 'paper') return;
    const prefix = `reference_paper:${gone.paper.id}:`;
    for (const [id, held] of [...paperWords.current]) {
      if (!id.startsWith(prefix)) continue;
      paperWords.current.delete(id);
      held.discard();
      edits.report(id, null);
    }
  };
  // The kind of the last press that could fail: a Try again after a failed section draft waits, one after an extraction does not.
  const lastDraftPress = useRef<'section' | 'extract'>('extract');
  const [queuedDraft, setQueuedDraft] = useState<{ sectionId: ModelSectionId; instruction: string | null } | null>(null);
  // True while the preview on screen was made again because words were saved at Confirm and send (below).
  const [previewRemade, setPreviewRemade] = useState(false);
  const startDraft = useCallback((sectionId: ModelSectionId, instruction: string | null): void => {
    if (papersBlocks.length > 0) {
      setPapersNoticeOn(true);
      return;
    }
    lastDraftPress.current = 'section';
    let asked = false;
    const taken = guard(() => {
      if (asked) setQueuedDraft({ sectionId, instruction });
      else if (instruction === null) generateSection(sectionId);
      else reviseSection(sectionId, instruction);
    }, undefined, sectionEdits(sectionId));
    asked = true;
    // A press refused because a question is already open leaves the line about the preview as it is (review 20).
    if (taken) setPreviewRemade(false);
    if (taken) setPapersNoticeOn(false);
  }, [guard, generateSection, reviseSection, papersBlocks]);
  useEffect(() => {
    if (queuedDraft === null) return;
    setQueuedDraft(null);
    if (papersBlocks.length > 0) {
      setPapersNoticeOn(true);
      return;
    }
    if (queuedDraft.instruction === null) generateSection(queuedDraft.sectionId);
    else reviseSection(queuedDraft.sectionId, queuedDraft.instruction);
  }, [queuedDraft, generateSection, reviseSection, papersBlocks]);
  // Confirm and send goes through the same guard, about the previewed section's paragraphs only: words typed in that
  // section after the preview opened (on the paper or on a card) would otherwise be left in a box whose paragraph the
  // answer replaces. Keep editing keeps the preview. Discard changes sends the previewed body as it is. Save changes
  // changes the draft, so the body shown is no longer what would be sent: the preview is made again from the draft as
  // it now stands, a line says so, and nothing goes out until Confirm and send is pressed again.
  // The answer to the choice is bound to the very preview that was confirmed. While the choice is open the advocate may
  // start another draft (a new preview in its place) or cancel this one: the answer then sends nothing and remakes
  // nothing, so a preview is only ever sent by its own Confirm and send.
  const { confirmSend, refreshPreview } = drafting;
  const sendPreview = drafting.preview;
  const [queuedSend, setQueuedSend] = useState<{ before: MatterBodyV1; preview: NonNullable<typeof sendPreview> } | null>(null);
  // Why the answer to a Confirm-and-send choice sent nothing: its preview was replaced by another, or cancelled,
  // while the choice was open. It remembers the preview on screen when it was set (none, when cancelled), and goes
  // only when the preview changes away from that one, so a change landing in the same commit never swallows it.
  const [sendDropped, setSendDropped] = useState<{ reason: 'replaced' | 'cancelled'; at: typeof sendPreview } | null>(null);
  const onConfirmSend = useCallback((): void => {
    if (papersBlocks.length > 0) {
      setPapersNoticeOn(true);
      return;
    }
    lastDraftPress.current = 'section';
    if (sendPreview === null) return;
    const before = matter;
    const confirmed = sendPreview;
    let asked = false;
    const taken = guard(() => {
      if (asked) setQueuedSend({ before, preview: confirmed });
      else void confirmSend();
    }, undefined, sectionEdits(confirmed.sectionId));
    asked = true;
    // A press refused because a question is already open leaves the line about the preview as it is (review 20).
    if (taken) setPreviewRemade(false);
  }, [sendPreview, matter, guard, confirmSend, papersBlocks]);
  useEffect(() => {
    if (queuedSend === null) return;
    setQueuedSend(null);
    if (papersBlocks.length > 0) {
      setPapersNoticeOn(true);
      return;
    }
    // Replaced by another preview, or cancelled, since its Confirm: dropped, and the line says why.
    if (sendPreview !== queuedSend.preview) {
      setSendDropped({ reason: sendPreview === null ? 'cancelled' : 'replaced', at: sendPreview });
      return;
    }
    if (matter !== queuedSend.before) {
      refreshPreview();
      setPreviewRemade(true);
    } else void confirmSend();
  }, [queuedSend, sendPreview, matter, refreshPreview, confirmSend, papersBlocks]);
  // The line goes with the preview it was about.
  useEffect(() => {
    if (sendPreview === null) setPreviewRemade(false);
  }, [sendPreview]);
  // A dropped-send line goes when the preview changes again (a new preview, or none) away from the one it was set for.
  useEffect(() => {
    setSendDropped((current) => (current === null || current.at === sendPreview ? current : null));
  }, [sendPreview]);
  const { cancelPreview } = drafting;
  const onCancelSend = useCallback((): void => {
    setPreviewRemade(false);
    cancelPreview();
  }, [cancelPreview]);
  const onGenerateSection = useCallback((sectionId: ModelSectionId): void => { startDraft(sectionId, null); },
    [startDraft]);
  const onReviseSection = useCallback((sectionId: ModelSectionId, instruction: string): void => {
    startDraft(sectionId, instruction);
  }, [startDraft]);
  // Revising the Grounds with a marked passage: opens the "What will be sent" sheet for a revision of the Grounds with
  // the instruction already written; the advocate may change it, and nothing goes out without Confirm.
  const reviseGrounds = useCallback((title: string): void => {
    const sentence = t('next_step.revise_grounds_instruction', { title });
    const standing = drafting.instructions.grounds ?? '';
    // Keep the words already typed and add the sentence after them, never twice; the combined words are both what the
    // box shows and what the draft is asked with.
    const instruction = withKeepInstruction(standing, sentence);
    if (instruction !== standing.trim()) drafting.setInstruction('grounds', instruction);
    setStage('draft');
    setDraftView('cards');
    startDraft('grounds', instruction);
  }, [drafting, startDraft, setDraftView, setStage, t]);
  // The next-step line's press: authorities open the Authorities stage; Grounds revises with its marked passage;
  // the first send opens the drafting "What will be sent" sheet for the next section, while typed words with no fact
  // belong on the extraction sheet. Depends on the title as a string, never on the fresh markedUnused object.
  const markedTitle = nextState.markedUnused?.title ?? '';
  const nextSectionKey = nextState.sections.nextKey ?? null;
  const onNextGo = useCallback((step: NextStep): void => {
    if (step.place === 'authorities') { goStage('authorities'); return; }
    if (step.place === 'revise_grounds') { reviseGrounds(markedTitle); return; }
    if (step.place === 'send') {
      if (step.button === 'polish_entry.check_sent') { setStage('brief'); setStep('order'); setPreviewOpen(true); return; }
      setStage('draft');
      setDraftView('cards');
      if (nextSectionKey !== null) startDraft(nextSectionKey as ModelSectionId, null);
      return;
    }
    goNext(step);
  }, [reviseGrounds, goNext, goStage, markedTitle, nextSectionKey, setStage, setStep, setDraftView, startDraft]);
  // A step handed by the Continue card goes through the very function of the next line's own button, with the step as
  // the line reads it now, and starts no request of its own; once per nonce (gf77 point 1).
  const goStepSeen = useRef(0);
  useEffect(() => {
    if (p.goStep === undefined || p.goStep.nonce === goStepSeen.current) return;
    goStepSeen.current = p.goStep.nonce;
    const saved = p.goStep.step;
    const live = nextLineStep.place === saved.place && nextLineStep.key === saved.key ? nextLineStep : saved;
    onNextGo(live);
  }, [p.goStep, nextLineStep, onNextGo]);
  // Draft without judgments: remembered for this draft and starts that draft in the same press, as the send branch
  // does (startDraft opens the normal "What will be sent" preview), so one press carries on.
  const onNextAlt = useCallback((step: NextStep): void => {
    if (step.alt !== 'draft_without_judgments') return;
    setDraftWithoutJudgments(true);
    if (nextSectionKey === null) return;
    setStage('draft');
    setDraftView('cards');
    startDraft(nextSectionKey as ModelSectionId, null);
  }, [nextSectionKey, setStage, setDraftView, startDraft]);

  const onSetBasis = useCallback((sectionId: SectionId, paragraphId: string | null, basis: Basis | null): void => {
    autosave.editWith((current) => setParagraphBasis(current, sectionId, paragraphId, basis));
  }, [autosave]);

  // The details of the approved facts that the drafted Facts section does not say again (core factDetails.ts). The check
  // is pure and runs on the device: nothing here goes to the relay or to a model, nothing here changes a word of the
  // draft, and nothing here holds the download. Only the petition's own facts are compared, since that is the section
  // the list sits above.
  const factDetailGaps = useMemo(() => {
    if (document !== 'petition') return [];
    const inForce = revisionInForce(settledForChecks.sections.facts);
    const drafted = inForce === null ? '' : inForce.paragraphs.map((paragraph) => paragraph.text).join('\n\n');
    return detailGaps({
      facts: settledForChecks.facts,
      notes: settledForChecks.bareFacts,
      draft: drafted,
      listOfDates: listOfDates(settledForChecks).map((row) => `${row.dateText} ${row.event}`),
      heldNames: settledForChecks.parties.map((party) => party.name).filter((name) => name.trim() !== ''),
      leftOut: settledForChecks.leftOutDetails ?? [],
    });
  }, [document, settledForChecks]);

  const onLeaveOutDetail = useCallback((gap: DetailGap): void => {
    edit({ ...matter, leftOutDetails: [...(matter.leftOutDetails ?? []), leftOutEntry(gap)] });
  }, [edit, matter]);

  const onBringBackDetails = useCallback((): void => {
    edit({ ...matter, leftOutDetails: [] });
  }, [edit, matter]);

  // "Keep it" beside a detail writes one sentence naming the detail (as the fact typed it) into the Facts card's
  // "Tell Arzi what to change" box, after what stands there and never twice, then focuses the box. Nothing is sent.
  const onKeepDetail = useCallback((gap: DetailGap): void => {
    const sentence = keepInstruction(t, gap);
    const standing = drafting.instructions.facts ?? '';
    const next = withKeepInstruction(standing, sentence);
    if (next !== standing.trim()) drafting.setInstruction('facts', next);
    setDraftView('cards');
    instructionFocusNonce.current += 1;
    setInstructionFocus({ sectionId: 'facts', nonce: instructionFocusNonce.current });
  }, [drafting, t]);
  const onInstructionFocusUsed = useCallback((): void => { setInstructionFocus(null); }, []);

  const onAnalyzeContradictions = useCallback((): void => {
    setContradictionsAsked(true);
  }, []);

  const onAddName = useCallback((name: string, role: Party['role'] = 'other_person'): void => {
    // A name from the text joins the parties, never the hidden words, with a number past every party's own. The role
    // is the one the advocate pressed beside the name; nothing is filed under Other person unless that was pressed.
    const next: Party = {
      id: newId(), role, order: highestOrder(realParties(matter.parties)) + 1, name, aliases: [], description: '',
    };
    edit({ ...matter, parties: realFirstThenHidden([...realParties(matter.parties), next], hiddenWordsOf(matter.parties)) });
  }, [edit, matter, newId]);

  const runExtraction = useCallback((): void => {
    // A press refused because a call is running leaves the Try again choice as it was.
    if (drafting.busy === null && !drafting.extracting) lastDraftPress.current = 'extract';
    void drafting.extract();
  }, [drafting]);

  // Close waits for the flush. When the newest text is stored, dictation started while the save was pending (the
  // workspace still on screen) stops the microphone and asks the dictation question before leaving, so its speech
  // is never dropped. "Close anyway" already dropped the text it answered for, so only later speech is asked about.
  const flushAndClose = useCallback((): void => {
    setCloseUnsaved(false);
    void autosave.flush().then((stored) => {
      if (stored === false) {
        setCloseUnsaved(true);
        return;
      }
      const guard = dictationGuard.current;
      if (guard !== null && guard.hasPending()) {
        guard.stopRecording();
        setCloseDictation(true);
        return;
      }
      onClose();
    });
  }, [autosave, dictationGuard, onClose]);

  // Dictation still recording or waiting: stop the microphone and ask in the page before leaving.
  const close = useCallback((): void => {
    // A plain Close never drops the unsaved change; a drop left over from an earlier "Close without saving" is cleared.
    dropOnClose.current = false;
    const guard = dictationGuard.current;
    if (guard !== null && guard.hasPending()) {
      guard.stopRecording();
      setCloseDictation(true);
      return;
    }
    flushAndClose();
  }, [flushAndClose, dictationGuard]);

  // "Close without saving the last change" on the close-unsaved notice: the same dictation guard as Close, so
  // speech started while the notice is up stops the microphone and is asked about instead of leaving with the
  // workspace (DeepSeek M5). With nothing pending it closes at once, without saving, as before.
  const closeWithoutSaving = useCallback((): void => {
    const guard = dictationGuard.current;
    if (guard !== null && guard.hasPending()) {
      guard.stopRecording();
      dropOnClose.current = true;
      setCloseDictation(true);
      return;
    }
    autosave.dropPending();
    onClose();
  }, [autosave, dictationGuard, onClose]);

  const closeDictationWords: Record<UiLang, { text: string; goBack: string; closeAnyway: string }> = {
    en: {
      text: 'Dictated text has not been put in the draft.',
      goBack: 'Go back',
      closeAnyway: 'Close anyway',
    },
    hi: {
      text: 'बोलकर लिखा पाठ मसौदे में नहीं डाला गया है।',
      goBack: 'वापस जाएँ',
      closeAnyway: 'फिर भी बंद करें',
    },
  };
  const closeWords = closeDictationWords[uiLang] ?? closeDictationWords.en;

  // A press of "Check citations" here: the count keeps the flag up while any pressed run is still going, so a press
  // the hook refuses (another run holds the slots) leaves the flag of that run alone.
  const presses = useRef(0);
  const [checkBusy, setCheckBusy] = useState(false);
  const runChecksNow = useCallback((): void => {
    presses.current += 1;
    setCheckBusy(true);
    void authorities.runChecksNow().finally(() => {
      presses.current -= 1;
      if (presses.current === 0) setCheckBusy(false);
    });
  }, [authorities]);
  // The check that opening the tab starts is not a press here, so the hook's flag is the one that covers every run.
  const checkRunning = checkBusy || authorities.checksBusy;

  // A refused draft of a section stands once, at its card: not again at the top of the page, and not once the
  // section is drafted or the cause is gone.
  const sectionRefusal = ((): { sectionId: string; text: string } | null => {
    const sectionId = drafting.errorSection;
    const text = drafting.error;
    if (sectionId === null || text === null) return null;
    const current = revisionInForce(matter.sections[sectionId]);
    if (current !== null && current.paragraphs.some((paragraph) => paragraph.text.trim() !== '')) return null;
    const shown = showInLang(t, text);
    if (shown === t('workspace.msg.basis_missing') && current !== null
      && sectionAsksBasis(document, sectionId)
      && current.paragraphs.every((paragraph) => paragraph.basis !== null)) return null;
    if (shown === t('workspace.msg.confirm_fact_first')
      && withDateFacts(matter, definitionFor(docType)).facts.some((fact) => fact.status === 'confirmed')) return null;
    if (shown === caseBlockedMessage) return null;
    if (shown === t('case_names.answer_first') && nameQuestions.open.length === 0) return null;
    return { sectionId, text: shown };
  })();
  const notice = autosave.notice
    ?? (drafting.fault === null && sectionRefusal === null ? drafting.error : null) ?? authorities.checksError;
  // Decisions 11 and F-B: the save badge never says Saved while a save is pending, was refused or went to a conflict
  // copy. Otherwise it gives the time of the last stored change, on the clock in India.
  const saveState: SaveState = autosave.notice !== null || unreadable ? 'not_saved'
    : autosave.saving || autosave.pending ? 'saving' : autosave.copyUnsaved ? 'not_saved' : 'saved';
  const savedAt = indianTime(storedAt, uiLang);
  const noticeRef = useRef<HTMLParagraphElement | null>(null);
  const conflictNoteRef = useRef<HTMLParagraphElement | null>(null);
  const unreadableNoticeRef = useRef<HTMLParagraphElement | null>(null);
  // A refused or failed drafting press is explained up here, and its button can be far down the page: bring the
  // reason into view. 'nearest' leaves the page where it is when the line is already on screen.
  useEffect(() => {
    const line = noticeRef.current;
    if (drafting.error !== null && drafting.errorSection === null && line !== null && typeof line.scrollIntoView === 'function') {
      line.scrollIntoView({ block: 'nearest' });
    }
  }, [drafting.error, drafting.errorSection, drafting.refused]);
  // "Not saved, see why" puts the focus on the notice that says why: the autosave notice, the conflict-copy line, or
  // the unreadable-body alert. A ref with nothing drawn for it is skipped.
  const focusSaveWhy = useCallback((): void => {
    const order = autosave.notice !== null ? [noticeRef.current, conflictNoteRef.current, unreadableNoticeRef.current]
      : autosave.conflictCopyId !== null ? [conflictNoteRef.current, noticeRef.current, unreadableNoticeRef.current]
      : [unreadableNoticeRef.current, noticeRef.current, conflictNoteRef.current];
    const target = order.find((el) => el !== null && el.isConnected && el.closest('[hidden]') === null);
    target?.focus();
  }, [autosave.notice, autosave.conflictCopyId]);
  const headerType = definition === null ? docTypeName(docType, t) : docTypeDisplayTitle(definition, matter.docAnswers, t);
  const headerCourt = (matter.caseDetails?.court ?? initial.meta.court ?? '').trim();
  const saveWhy = saveState === 'not_saved' ? focusSaveWhy : undefined;
  const viewerEntry = authorities.viewer.authorityId === null ? null
    : authorities.entries.find((entry) => entry.authority.id === authorities.viewer.authorityId) ?? null;
  // A citation on the paper opens its authority on the Authorities stage (Fable 14, Astra 10); the link above the
  // judgment then reads "Back to <section> ¶<n>" and returns to the Draft stage. Cleared when another way opens it.
  const [citationBack, setCitationBack] = useState<{ authorityId: string; section: string; paragraph: number | string;
    passageId: string | null; cite: string } | null>(null);
  // Back from the judgment: the citation the advocate pressed takes the focus again on the paper.
  const [citationReturn, setCitationReturn] = useState<string | null>(null);
  const listedAuthorities = useMemo(() => new Set(authorities.entries.map((entry) => entry.authority.id)),
    [authorities.entries]);
  const isListedAuthority = useCallback((authorityId: string): boolean => listedAuthorities.has(authorityId),
    [listedAuthorities]);
  const onOpenCitedAuthority = useCallback((authorityId: string, paragraphId: string, quoteStart: number): void => {
    let back: { section: string; paragraph: number | string; passageId: string | null } | null = null;
    for (const [sectionId, draft] of Object.entries(matter.sections)) {
      const paragraphs = revisionInForce(draft)?.paragraphs ?? [];
      const index = paragraphs.findIndex((entry) => entry.id === paragraphId);
      if (index < 0) continue;
      // The marker at quoteStart names the passage this citation cites.
      const cited = citedAt(paragraphs[index]?.text ?? '', quoteStart);
      const spec = ALL_CATALOGUE.find((entry) => entry.id === sectionId);
      const label = labels.get(paragraphId) ?? '';
      const style = petitionGroundsRoman(matter, document, sectionId) ? 'lower_roman'
        : template.numbering[sectionId as SectionId]?.style;
      const number = numberOfLabel(label, style);
      back = { section: spec === undefined ? sectionId : titleInLang(t, spec.title),
        paragraph: number ?? (label === '' ? index + 1 : label),
        passageId: cited !== null && cited.authorityId === authorityId ? cited.passageId : null };
      break;
    }
    guard(() => {
      setStage('authorities');
      authorities.open(authorityId);
      setCitationBack(back === null ? null : { authorityId, ...back, cite: `${paragraphId}:${String(quoteStart)}` });
    });
  }, [matter, document, labels, t, guard, setStage, authorities, template.numbering]);
  // Opened from a citation: once the judgment's text is in, its marked passage is brought into view when it has one.
  const viewerRef = useRef<HTMLDivElement | null>(null);
  const viewerReady = authorities.viewer.status === 'ready';
  useEffect(() => {
    if (citationBack === null || !viewerReady) return;
    // The viewer draws the passages as a sorted union of spans, one <mark> each: the cited passage is the mark whose
    // span holds its start. Without a passage to match, the first marked passage is shown, as before.
    const marks = viewerRef.current?.querySelectorAll('.mark-passage') ?? [];
    const passages = authorities.entries.find((entry) => entry.authority.id === citationBack.authorityId)?.passages ?? [];
    const cited = passages.find((passage) => passage.id === citationBack.passageId);
    let at = 0;
    if (cited !== undefined) {
      const spans: { start: number; end: number }[] = [];
      for (const passage of [...passages].filter((p) => Number.isInteger(p.start) && Number.isInteger(p.end) && p.start < p.end)
        .sort((a, b) => a.start - b.start || a.end - b.end)) {
        const last = spans[spans.length - 1];
        if (last !== undefined && passage.start <= last.end) last.end = Math.max(last.end, passage.end);
        else spans.push({ start: passage.start, end: passage.end });
      }
      at = Math.max(0, spans.findIndex((span) => cited.start >= span.start && cited.start <= span.end));
    }
    const marked = marks[at] ?? marks[0];
    if (marked instanceof HTMLElement && typeof marked.scrollIntoView === 'function') marked.scrollIntoView({ block: 'center' });
  }, [citationBack, viewerReady, authorities.entries]);
  useEffect(() => {
    if (citationReturn === null || stage !== 'draft' || draftView !== 'sheet') return;
    const target = Array.from(globalThis.document.querySelectorAll<HTMLElement>('[data-cite]'))
      .find((el) => el.dataset.cite === citationReturn);
    setCitationReturn(null);
    if (target === undefined) return;
    if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'center' });
    target.focus();
  }, [citationReturn, stage, draftView]);
  const viewerBack = citationBack !== null && viewerEntry !== null && viewerEntry.authority.id === citationBack.authorityId
    ? { section: citationBack.section, paragraph: citationBack.paragraph,
      onBack: () => { setCitationReturn(citationBack.cite); setCitationBack(null); setDraftView('sheet'); setStage('draft'); } }
    : undefined;
  // The check reads a fixed set of sections; a draft with sections outside it is checked only in part.
  // The check and its count cover the whole draft, every document it prints, so a file with no finding never hides
  // the findings of the other one.
  const contradictionCoverage = useMemo((): ContradictionCoverage => {
    const all = [...new Set(documentChoices.flatMap((choice) => sectionsOf(choice.id)))];
    const read = all.filter((sectionId) => CONTRADICTION_SECTIONS.includes(sectionId)).length;
    return read === 0 ? 'none' : read === all.length ? 'full' : 'partial';
  }, [documentChoices]);
  // The fact deleted last, with the sections as they stood before: Undo gives them back their status.
  const factDeleteRef = useRef<FactDelete | null>(null);
  const matterContradictions = useMemo(() => findContradictions(settledForChecks, template, newId),
    [settledForChecks, template, newId]);
  // Where a contradiction stands: the section and the number its paragraph carries in its own document.
  // Each document is numbered once for a state of the draft, not once for every contradiction on every render.
  // The draft and the template are not read inside: a change of either starts an empty store.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const labelsByHome = useMemo(() => new Map<DocumentId, ReadonlyMap<string, string>>(), [matter, template]);
  const placeOfContradiction = (contradiction: Contradiction): string =>
    contradiction.sectionIds.map((sectionId) => {
      const name = sectionName(t, sectionId, matter.docTypeId ?? undefined);
      const home = ALL_CATALOGUE.find((spec) => spec.id === sectionId)?.document;
      if (home === undefined) return name;
      const numbers = labelsByHome.get(home) ?? paragraphLabels(matter, home, template.numbering);
      labelsByHome.set(home, numbers);
      const own = new Set((revisionInForce(matter.sections[sectionId])?.paragraphs ?? []).map((one) => one.id));
      const found = contradiction.paragraphIds.filter((id) => own.has(id)).map((id) => numbers.get(id))
        .filter((label): label is string => label !== undefined).map((label) => label.replace(/\.$/, ''));
      return found.length === 0 ? name
        : t('interview.contradiction_place', { section: name, paragraph: found.join(', ') });
    }).join('; ');
  // A fact confirmed when it was entered, or a date the advocate typed in this type's own date fields, stands behind
  // a drafted paragraph. Without one, a section its definition marks as needing a fact cannot be generated yet.
  const hasConfirmedFact = useMemo(
    () => withDateFacts(matter, definitionFor(docType)).facts.some((fact) => fact.status === 'confirmed'),
    [matter, docType],
  );
  // The rejoinder affidavit's own lines on its cards: a counter paragraph a confirmed fact answers that the draft
  // leaves unanswered, a preliminary section with nothing to answer, and every paragraph the checks left out, with
  // the reason and a way to draft the section again.
  const sectionNoticesOf = (sectionId: string): SectionNotice[] => {
    const notices: SectionNotice[] = [];
    // The question under the notice text: one choice per part found in the typed opening, none where nothing is found.
    if (sectionId === 'notice_body' && definition?.family === 'notice' && isNewPaperLayout(matter)) {
      const choices = noticeOpeningChoices(matter);
      if (choices.length > 0) {
        const partWord = (part: NoticeOpeningPart): string => t(`sections.notice_opening.part.${part}`);
        notices.push({
          text: t('sections.notice_opening.question', { parts: choices.map((one) => partWord(one.part)).join(', ') }),
          choices: choices.map((one) => ({ part: one.part, label: partWord(one.part),
            keepLabel: t('sections.notice_opening.keep'), printLabel: t('sections.notice_opening.print'),
            choice: one.choice })),
        });
      }
    }
    // Every new cheque notice: the advocate compares the demand with the cheque amount here, beside the notice text.
    const demandCheck = sectionId === 'notice_body' ? chequeDemandCheck(matter) : null;
    if (demandCheck !== null) {
      notices.push({
        text: [...(demandCheck.other === null ? [] : [t('export_panel.message.cheque_demand_other', { cheque: demandCheck.cheque, other: demandCheck.other })]),
          t('sections.cheque_sum.question', { cheque: chequeAmountShown(demandCheck, uiLang) })].join(' '),
        tick: { part: 'cheque_sum', label: t('sections.cheque_sum.yes'), checked: chequeDemandConfirmed(matter, demandCheck) },
      });
    }
    if (matter.docTypeId !== 'writ_rejoinder_affidavit') return notices;
    if (sectionId === 'rejoinder_para_wise') {
      for (const n of unansweredCounterParas(matter)) {
        notices.push({ text: t('sections.counter_para_unanswered', { n }), draftAgain: true });
      }
    }
    if (sectionId === 'rejoinder_preliminary' && revisionInForce(matter.sections.rejoinder_preliminary) === null) {
      // The facts hold no preliminary submissions only when no confirmed fact speaks of them at all; the
      // 'came back with no text' line stands only after a real attempt left an open question on this section.
      if (!hasPreliminaryToAnswer(matter) && !preliminaryMentionedInFacts(matter)) {
        notices.push({ text: t('sections.preliminary_nothing') });
      } else if (matter.questions.some((question) => question.sectionId === 'rejoinder_preliminary' && question.status === 'open')) {
        notices.push({ text: t('sections.section_came_back_empty'), draftAgain: true });
      }
    }
    for (const dropped of leftOutParagraphs(matter, sectionId as Parameters<typeof leftOutParagraphs>[1])) {
      const reasonKey = LEFT_OUT_REASON_KEYS[dropped.reason];
      if (reasonKey === undefined) continue;
      notices.push({ text: dropped.text === '' ? t(reasonKey)
        : t('sections.left_out_paragraph', { text: dropped.text, reason: t(reasonKey) }), draftAgain: true });
    }
    return notices;
  };
  // One choice under the notice text: stored per part, the typed text itself is never changed.
  const onNoticeChoice = useCallback((part: string, choice: 'keep' | 'print'): void => {
    if (part === 'cheque_sum') {
      autosave.editWith((current) => withChequeDemandConfirmed(current, choice === 'print'));
      return;
    }
    const known = NOTICE_OPENING_PARTS.find((one) => one === part);
    if (known === undefined) return;
    autosave.editWith((current) => withNoticeOpeningChoice(current, known, choice));
  }, [autosave]);
  // A line that belongs to the Sections cards ("The section was drafted...") stands only in Draft: never on the
  // Questions panel, on Brief, on Authorities or on Check.
  const statusHidden = drafting.statusSurface === 'sections'
    && (stage !== 'draft' || questionsOpen);
  const statusShown = drafting.status !== null && !statusHidden ? drafting.status : null;
  // While a section is being written the line says so, on every stage: an answer can take a minute, and leaving the
  // draft drops it.
  const draftingSpec = drafting.busy === null ? undefined : ALL_CATALOGUE.find((spec) => spec.id === drafting.busy
    // Two types may name a section with the same id, so only this draft's own documents are read.
    && documentChoices.some((choice) => choice.id === spec.document));
  const lines = [...(statusShown === null ? [] : [showInLang(t, statusShown)]),
    ...(draftingSpec === undefined ? [] : [t('sections.drafting_named', { section: titleInLang(t, draftingSpec.title) })])];
  const statusLine = lines.length === 0 ? null : lines.join(' ');
  // The button goes with the press, so the keyboard is put on the notice that says what happened.
  const faultRef = useRef<HTMLDivElement>(null);
  const [gaveUp, setGaveUp] = useState(0);
  useEffect(() => { if (gaveUp > 0) faultRef.current?.focus(); }, [gaveUp]);
  const stopWaiting = drafting.stopWaiting;
  const onStopWaiting = stopWaiting === null ? undefined : (): void => {
    stopWaiting();
    setGaveUp((n) => n + 1);
  };
  // The line stands until the advocate opens the place it names or acts on the matter it points at: then it is
  // cleared, so a result already read or acted on is never read again as the newest one. The Entry tab is the facts
  // step of Brief now, the Sections and Questions tabs are the Draft stage.
  const statusSeen = useRef<{ status: string; stage: Stage; step: EntryStep; matter: MatterBodyV1 } | null>(null);
  const clearStatus = drafting.clearStatus;
  const statusTab = drafting.statusTab;
  useEffect(() => {
    const status = drafting.status;
    if (status === null) {
      statusSeen.current = null;
      return;
    }
    const seen = statusSeen.current;
    if (seen === null || seen.status !== status) {
      statusSeen.current = { status, stage, step, matter };
      return;
    }
    const moved = stage !== seen.stage || step !== seen.step;
    const arrived = statusTab === 'entry' ? stage === 'brief' && step === 'facts' : stage === 'draft';
    if ((moved && arrived) || matter !== seen.matter) {
      clearStatus();
    } else if (moved) {
      statusSeen.current = { ...seen, stage, step };
    }
  }, [drafting.status, statusTab, stage, step, matter, clearStatus]);

  // Stage 6: what each step and stage says, the Overview's next action, and the count the Draft questions panel shows.
  const extraStatus = useMemo(() => ({ diaryCount: diaryEntries.length }), [diaryEntries.length]);
  const namedParties = useMemo(() => realParties(matter.parties).filter((party) => party.name.trim() !== ''),
    [matter.parties]);
  const partiesLine = partiesLineOf(namedParties, t('stagesix_wiring.parties_versus'),
    definition?.parties.some((party) => party.role === 'other_person') === true);
  const docSections = useMemo(() => ALL_CATALOGUE.filter((spec) => spec.document === document), [document]);
  const sectionsDrafted = docSections.filter((spec) => {
    const inForce = revisionInForce(matter.sections[spec.id]);
    return inForce !== null && inForce.paragraphs.some((paragraph) => paragraph.text.trim() !== '');
  }).length;
  const draftDone = docSections.length > 0 && sectionsDrafted === docSections.length;
  const briefDone = stepStatusOf('order', matter, extraStatus).kind === 'done'
    && stepStatusOf('parties', matter, extraStatus).kind === 'done'
    && stepStatusOf('facts', matter, extraStatus).kind === 'done';
  const authoritiesDone = authorities.checks.length > 0 && authorities.gate.allowed;
  const stageDone = useMemo(() => ({ brief: briefDone, draft: draftDone, authorities: authoritiesDone }),
    [briefDone, draftDone, authoritiesDone]);
  const emptyDraft = orderText.trim() === '' && matter.bareFacts.trim() === '' && matter.facts.length === 0
    && namedParties.length === 0;
  // The next needed step of the brief, order before parties before facts: the overview has no button of its own
  // (gf77 point 3), so only its facts-waiting line reads this.
  const continueTo = useMemo<ContinueTarget>(() => {
    const nextStepId = (['order', 'parties', 'facts'] as const).find((id) =>
      stepStatusOf(id, matter, extraStatus).kind !== 'done');
    return nextStepId === undefined ? { kind: 'stage', stage: 'draft' } : { kind: 'step', step: nextStepId };
  }, [matter, extraStatus]);
  // One question asked for several sections is one card in the panel, so it counts once. The number on the tab counts
  // only the questions that stop the paper being complete; the folded ones still open the panel.
  const visibleGroups = visibleOpenGroups(matter.questions, matter);
  const openQuestionCount = firstGroups(visibleGroups).length + matterContradictions.length;
  const foldedQuestionCount = restGroups(visibleGroups).length;
  // The next court date the overview shows: the newest stored meta, with the live diary applied the same way the save
  // applies it, so a hearing added or removed while the draft is open shows at once. A hand-set date is kept as it is.
  const overviewNextDate = useMemo<string | null>(() => {
    const patch = nextDatePatch(
      { nextDate: calendarMeta.nextDate, nextDateFrom: calendarMeta.nextDateFrom }, diaryEntries);
    return patch === null ? (calendarMeta.nextDate ?? null) : patch.nextDate;
  }, [calendarMeta, diaryEntries]);
  const focusFactId = factToConfirm ?? firstUnconfirmedFact(matter.facts);
  const factFocus = useMemo(() => focusFactId === null ? null : { factId: focusFactId, nonce: factNonce },
    [focusFactId, factNonce]);

  // The drafted sections nobody has approved yet, for the paper this screen would download: one warning under the
  // verdict of Check and download, never a stop.
  const unapprovedSections = draftedNotApproved(definitionFor(document) ?? definition, matter.sections);
  // What the draft leaves out and the advocate has not confirmed yet: facts by the same selection that builds the
  // request, dates from the list's own rule. Said on Draft, on What will be sent and under the verdict; never a stop.
  const unconfirmedFacts = factsLeftOut(matter);
  const unconfirmedDates = unconfirmedChronology(matter).length;
  // What still stands open before the download: a section out of date, a party renamed after a section was drafted,
  // or facts and dates not confirmed. The verdict begins "Not ready" and the button asks once before downloading.
  const baseOpenPoints: readonly OpenPoint[] = openPoints(matter, definitionFor(document) ?? definition, knownParties);
  // The notice under section 138, only with the dates switch on: a late notice or dates that cannot be right make it
  // Not ready; not enough dates only warns that the time could not be checked. The time comes from the rules module.
  const chequeNotice = chequeBoxOn ? noticeTimeIssue(matter.dateValues ?? {}, liveDay) : null;
  const chequePoint: OpenPoint | null = chequeNotice?.kind === 'late' || chequeNotice?.kind === 'maybe_late'
    ? { key: 'cheque_late', kind: 'cheque', sectionIds: [],
      cheque: { issue: chequeNotice.kind, noticeDate: chequeNotice.noticeDate, lastDay: chequeNotice.lastDay } }
    : chequeNotice?.kind === 'date_problem'
      ? { key: 'cheque_dates', kind: 'cheque', sectionIds: [],
        cheque: { issue: 'date_problem', problem: chequeNotice.problem } }
      : null;
  const openPointsNow: readonly OpenPoint[] = chequePoint === null ? baseOpenPoints : [...baseOpenPoints, chequePoint];
  const noticeTimeWarning = chequeNotice?.kind === 'unchecked';

  // Another paper than the writ petition words some interview topics its own way ("How does the deponent know the
  // facts"), and those questions are asked as the paper needs them. The petition's topics have their own questions.
  const askingPaper = stayDocument ? definitionFor('stay') : definition;
  const ownAsks = askingPaper === null || askingPaper.id === 'petition' ? null : Object.fromEntries(
    askingPaper.questions.flatMap((question) => {
      const key = `doctype.question.${askingPaper.id}.${question.key}`;
      const asked = t(key);
      return question.interviewKey === null || asked === key ? [] : [[question.interviewKey, asked]];
    }));
  const stepPanes = [
    {
      id: 'overview' as const,
      status: stepStatusOf('overview', matter, extraStatus),
      content: (
        <DraftOverview
          title={initial.meta.title}
          typeName={headerType}
          court={headerCourt}
          partiesLine={partiesLine}
          nextDate={overviewNextDate}
          sectionsDrafted={sectionsDrafted}
          sectionsTotal={docSections.length}
          empty={emptyDraft}
          factsExist={matter.facts.length > 0}
          continueTo={continueTo}
        />
      ),
    },
    {
      id: 'order' as const,
      status: stepStatusOf('order', matter, extraStatus),
      content: (
        <div>
          <PasteEntry
            linePrimary={nextStep(nextState).button !== null}
            hideSend={nextStep(nextState).button === 'polish_entry.check_sent'}
            paper={docType}
            orderBoxId={IMPUGNED_ORDER_BOX}
            orderText={orderText}
            bareFacts={matter.bareFacts}
            suggestedNames={suggestedNotInRegister}
            registerHasParty={hasNamedPartyRule(realParties(matter.parties))}
            changedSinceSnapshot={false}
            stalePreview={previewStale}
            onChange={(change) => edit({
              ...matter,
              ...(change.orderText === undefined ? {} : {
                impugnedOrder: matter.impugnedOrder === null
                  ? { text: change.orderText, date: null, authority: '', reference: '' }
                  : { ...matter.impugnedOrder, text: change.orderText },
              }),
              ...(change.bareFacts === undefined ? {} : { bareFacts: change.bareFacts }),
            })}
            onAddName={onAddName}
            onAddNameRole={onAddName}
            onAddParty={onAddPartyFromPaste}
            orderFile={(
              <ImportPanel
                accept={importer.accept}
                busy={importer.busy}
                error={importer.error}
                lastResult={importer.lastResult}
                resultText={importer.resultText}
                onPick={importer.onPick}
                onPaste={importer.onPaste}
                pending={importer.pending}
                onResolvePending={importer.onResolvePending}
              />
            )}
            onSubmit={() => { setPreviewStale(false); setPreviewOpen(true); }}
            onRefreshPreview={() => { setPreviewStale(false); setPreviewOpen(true); }}
            busy={drafting.extracting}
            // Final design check, item 8: "Summarise a document" stands in the same column as "Check what will be sent",
            // 8 px under it, while the panel is closed.
            readingButton={reading.open ? undefined : <ReadingToggleButton t={t} onToggle={reading.onToggle} />}
            // Final design check, item 6: the one-line Hindi typing switch sits immediately under the order box,
            // before the bare facts and the buttons, its help behind "How it works" (review 24, Sol 3).
            underOrder={p.hindiSound === undefined && p.hindiShusha === undefined ? undefined : (
              <HindiTypingGroup t={t} draftLanguage={matter.draftLanguage} accountKey={p.accountKey}>
                {p.hindiSound === undefined ? null : (
                  <HindiSoundToggle
                    t={t}
                    on={p.hindiSound.on === true}
                    onToggle={p.hindiSound.setOn}
                    scheme={HINDI_SOUND_SCHEME}
                    onConvert={p.hindiSound.convertLastField}
                    compact
                  />
                )}
                {p.hindiShusha === undefined ? null : (
                  <HindiShushaToggle
                    t={t}
                    on={p.hindiShusha.on === true}
                    onToggle={p.hindiShusha.setOn}
                    onConvert={p.hindiShusha.convertLastField}
                    compact
                  />
                )}
              </HindiTypingGroup>
            )}
          />
          <ReadingPanel
            t={t}
            open={reading.open}
            onToggle={reading.onToggle}
            maxPages={reading.maxPages}
            readFile={reading.readFile}
            preview={reading.preview}
            onHeld={reading.onHeld}
            onRun={reading.onRun}
            busy={reading.busy}
            hideToggle
          />
          {reading.stopWaiting === null ? null : (
            <button type="button" style={{ minHeight: 44 }} onClick={reading.stopWaiting}>{t('sections.stop_waiting')}</button>
          )}
          {reading.costNotice === null ? null : <CostNotice {...reading.costNotice} />}
          {reading.noticeKey === null ? null : (
            <div role="alert" style={noticeStyle}>
              <p style={{ margin: 0 }}>{t(reading.noticeKey, reading.noticeParams ?? undefined)}</p>
              {reading.noticeKey === 'reading.run_failed' ? (
                <button type="button" disabled={reading.busy} onClick={reading.retryNotice}>
                  {t('relay_fault.try_again')}
                </button>
              ) : null}
            </div>
          )}
          {reading.fault === null ? null
            : <RelayFaultNotice fault={reading.fault} onTryAgain={reading.retryNotice} />}
          {storedReadings.map((record) => (
            <section key={record.id} aria-label={record.name}>
              <ReadingResultView
                t={t}
                record={record}
                warnAt={reading.warnAt}
                busy={reading.busy}
                onAsk={reading.onAsk}
                onCopy={reading.onCopy}
                onDownload={(result) => reading.onDownload(record, result)}
                onGoOn={reading.canGoOn(record.id) ? () => reading.goOn(record.id) : undefined}
                onRequestMore={(stop, note) => requestMoreForReading(record.id, stop.limit, note)}
                moreRequest={readingMore !== null && readingMore.id === record.id ? readingMore.state : 'none'}
                moreSentOn={readingMore !== null && readingMore.id === record.id && readingMore.state === 'sent'
                  ? readingMore.date : null}
              />
            </section>
          ))}
        </div>
      ),
    },
    {
      id: 'parties' as const,
      status: stepStatusOf('parties', matter, extraStatus),
      content: <PartyRegister parties={[...realParties(matter.parties)]} onChange={writeRegister} paper={docType}
        newDraft={isNewPaperLayout(matter)}
        printsDeponentParticulars={printsDeponentParticulars(matter, docType, exporter.template)}
        rowPersonsQuestion={partyRowPersonsQuestion(matter, {
          printsEarlierStatement: isNewPaperLayout(matter) && definition !== null
            && definition.layout.some((slot) => slot.kind === 'earlier_proceedings')
            && exporter.template?.parts.noEarlierPetition !== undefined,
          hindiLines: readHindiLinesSetting().enabled,
        })}
        onRowPersons={(name, choice) => editAnswer((current) => withPartyRowChoice(current, name, choice))}
        applicationSides={hasApplicantSideLabels(matter) || initial.meta.applicationSides === 'applicant'}
        addRoleRequest={partyAddRequest}
        suggestedNames={suggestedNotInRegister} foundText={`${orderText}\n${matter.bareFacts}`} onAddNameRole={onAddName}
        onSheetClose={partyMarks.close} openDetail={partyDetail} />,
    },
    {
      id: 'questions' as const,
      status: stepStatusOf('questions', matter,
        askingPaper === null ? extraStatus : { ...extraStatus, paper: askingPaper.id }),
      content: (
        <>
          <Interview
            answers={matter.interview}
            mode={matter.entryMode}
            onModeChange={(mode) => edit({ ...matter, entryMode: mode })}
            onAnswer={(answer) => editAnswer((current) => ({
              ...current,
              interview: [...current.interview.filter((entry) => entry.key !== answer.key), answer],
            }))}
            stay={matter.stay}
            onStayChange={(stay) => editAnswer((current) => ({ ...current, stay }))}
            earlierQuestion={earlierPetitionQuestion(matter)}
            onEarlierPrint={() => editAnswer((current) => ({
              ...current,
              caseDetails: { ...(current.caseDetails ?? {}), earlierPetition: 'none_filed' },
            }))}
            onEarlierQuestionNo={() => editAnswer((current) => {
              const typed = earlierPetitionPlainNoAnswer(current.interview);
              if (typed === null) return current;
              return { ...current, caseDetails: { ...(current.caseDetails ?? {}), earlierQuestionDismissed: typed } };
            })}
            {...(ownAsks === null ? {} : { asks: ownAsks })}
            {...(askingPaper === null ? {} : { paper: askingPaper.id })}
          />
          {(stayDocument ? definitionFor('stay') : definition) === null ? null : (
            <DocQuestionsPanel
              definition={(stayDocument ? definitionFor('stay') : definition)!}
              answers={matter.docAnswers ?? {}}
              newDraft={isNewPaperLayout(matter)}
              hints={docAnswerHints((stayDocument ? definitionFor('stay') : definition)!, matter)}
              onChange={(key, value) => editAnswer((current) => {
                const docAnswers = { ...(current.docAnswers ?? {}) };
                // A cleared answer leaves no key, exactly as a question the advocate never answered.
                if (value === undefined) delete docAnswers[key];
                else docAnswers[key] = value;
                // The last answer cleared leaves no empty map either: an untouched draft stores no docAnswers.
                if (Object.keys(docAnswers).length === 0) {
                  const without = { ...current };
                  delete without.docAnswers;
                  return without;
                }
                return { ...current, docAnswers };
              })}
            />
          )}
        </>
      ),
    },
    {
      id: 'court' as const,
      status: stepStatusOf('court', matter, extraStatus),
      content: (
        <div>
          <CaseDetails docType={docType} details={matter.caseDetails ?? {}} accountKey={accountKey}
            fromMyDetails={matter.myDetailsFields} templateId={matter.templateId} paperLayout={matter.paperLayout}
            docAnswers={matter.docAnswers}
            onDocAnswersChange={(docAnswers) => {
              // The pending case print choice stands beside the answers; an empty map leaves none stored.
              const next: MatterBodyV1 = { ...matter, docAnswers };
              if (Object.keys(docAnswers).length === 0) delete next.docAnswers;
              edit(next);
            }}
            onChange={(caseDetails) => {
              // A field the advocate changes stops being one that came from My details, so its note goes with it.
              const before = matter.caseDetails ?? {};
              const still = (matter.myDetailsFields ?? []).filter((field) => {
                const key = field as keyof typeof before;
                return caseDetails[key] === before[key];
              });
              const next: MatterBodyV1 = { ...matter, caseDetails };
              if (still.length === 0) delete next.myDetailsFields;
              else next.myDetailsFields = still;
              edit(next);
            }} />
          {dateView === null || dateView.rows.length === 0 ? null : (
            <section aria-labelledby="dates-heading">
              <h2 id="dates-heading" style={{ fontSize: '1rem', margin: '0 0 8px' }}>{t('doctype.dates_heading')}</h2>
              {/* With the box below, the line that the app works out no limitation would be untrue; the box has its own warning. */}
              <DateFieldsPanel t={t} view={chequeBoxOn ? { ...dateView, showLimitationNotice: false } : dateView}
                onChange={onDateValue} offers={dateOfferWords} onUseOffer={onUseDateOffer} />
              {chequeBoxOn ? (
                <ChequeDatesBox t={t} lang={uiLang} values={matter.dateValues ?? {}} today={liveDay} stamp={now()} draftId={draftId}
                  rules={chequeDates} onChange={onDateValue} />
              ) : null}
            </section>
          )}
          {definition === null ? null : (
            <AppealParticularsPanel
              definitionId={definition.id}
              values={matter.fieldValues}
              onChange={onAppealFieldValue}
            />
          )}
        </div>
      ),
    },
    {
      id: 'annexures' as const,
      status: stepStatusOf('annexures', matter, extraStatus),
      content: (
        <AnnexureList
          annexures={labelledAnnexures}
          docType={docType}
          onChange={(annexures, numberedAgain) => {
            const next = numberAnnexures(annexures, annexureReferences(matter, annexureLabelOf), annexureLabelOf, annexureUsed).annexures;
            const inList = highestNumber(next, annexureLabelOf);
            edit({ ...matter, annexures: next,
              annexureNumberUsed: numberedAgain === true ? inList : Math.max(annexureUsed, inList) });
          }}
          template={template}
          references={annexureRefs}
          used={annexureUsed}
        />
      ),
    },
    {
      id: 'facts' as const,
      status: stepStatusOf('facts', matter, extraStatus),
      content: (
        <FactsAndDates
          facts={matter.facts}
          chronology={matter.chronology}
          contradictions={matterContradictions}
          focusFact={factFocus}
          onGoToDrafting={() => goStage('draft')}
          onChange={(change) => {
            const facts = change.facts ?? matter.facts;
            const chronology = change.chronology ?? matter.chronology;
            const changedIds = change.facts === undefined ? [] : [
              ...facts
                .filter((fact) => !matter.facts.some((old) => old.id === fact.id && old.text === fact.text))
                .map((fact) => fact.id),
              ...matter.facts.filter((old) => !facts.some((fact) => fact.id === old.id)).map((old) => old.id),
            ];
            const next = { ...matter, facts, chronology };
            const gone = matter.facts.find((old) => !facts.some((fact) => fact.id === old.id));
            const undone = change.facts === undefined ? null : undoneFactDelete(factDeleteRef.current, matter, facts);
            const after = undone !== null ? { ...next, sections: undone }
              : changedIds.length === 0 ? next : markStale(next, changedIds, 'a fact changed');
            if (changedIds.length > 0) {
              answerMarks.forget();
              factDeleteRef.current = gone === undefined ? null : { fact: gone, before: matter.sections, after };
            }
            edit(after);
          }}
        />
      ),
    },
    {
      id: 'diary' as const,
      status: stepStatusOf('diary', matter, extraStatus),
      content: (
        <div>
          <CaseDiaryPanel
            entries={diaryEntries}
            legacy={{ nextDate: calendarMeta.nextDateFrom === 'diary' ? null : calendarMeta.nextDate,
              orderNote: calendarMeta.orderNote }}
            undoableId={lastRemoved(diaryEntries)?.id ?? null}
            onAdd={onDiaryAdd}
            onChange={onDiaryChange}
            onRemove={onDiaryRemove}
            onUndo={onDiaryUndo}
          />
          {calendarItems.length === 0 ? null : (
            <CalendarFilePanel
              cases={calendarCases}
              items={calendarItems}
              today={liveDay}
              stamp={now()}
              offerNames
              loadLatest={loadCalendarLatest}
            />
          )}
        </div>
      ),
    },
  ];

  const openFacts = useCallback((factId?: string): void => {
    guard(() => {
      setFactToConfirm(factId ?? null);
      setStage('brief');
      setStep('facts');
      setFactNonce((nonce) => nonce + 1);
      requestReveal();
    });
  }, [guard, setStage, requestReveal]);
  // The link on a part the app builds itself (cause title, list of dates): opens the Brief step it is filled from.
  const openBriefStep = useCallback((next: EntryStep): void => {
    guard(() => {
      setStage('brief');
      setStep(next);
      requestReveal();
    });
  }, [guard, setStage, requestReveal]);
  const openQuestionInDraft = useCallback((questionId: string | null): void => {
    guard(() => {
      setStage('draft');
      setQuestionsOpen(true);
      if (questionId !== null) {
        setRevealQuestion((held) => ({ id: questionId, nonce: (held?.nonce ?? 0) + 1 }));
      }
      const el = globalThis.document.getElementById('questions-in-draft');
      if (el !== null && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' });
    });
  }, [guard, setStage]);
  const openQuestionsInDraft = useCallback((): void => {
    openQuestionInDraft(null);
  }, [openQuestionInDraft]);
  // The open question a citation taken out left behind, for the citations check of Check and download.
  const citationQuestionId = matter.questions.find((question) =>
    question.origin === 'citation' && question.status === 'open')?.id;
  // After "Confirm and send" on the reading of a paper, once a reading lands: open "Check facts and dates" with
  // the focus on its heading. A failed reading adds nothing and moves nothing.
  const readingWasBusy = useRef(false);
  const readingSigAtStart = useRef('');
  const readingSig = storedReadings.map((record) => `${record.id}:${String(record.results.length)}`).join('|');
  useEffect(() => {
    if (reading.busy) {
      readingWasBusy.current = true;
      readingSigAtStart.current = readingSig;
      return;
    }
    if (!readingWasBusy.current) return;
    readingWasBusy.current = false;
    if (readingSig === readingSigAtStart.current) return;
    guard(() => {
      setStage('brief');
      setStep('facts');
      requestReveal('head');
    });
  }, [reading.busy, readingSig, guard, setStage, requestReveal]);

  // A body this app cannot read is never opened as a blank form and never written over.
  if (unreadable) {
    return (
      <div style={sectionStyle}>
        <DraftHeader headerRef={headerRef} title={initial.meta.title} typeName={headerType} court={headerCourt}
          saveState={saveState} savedAt={savedAt} onWhy={saveWhy} actions={p.headerActions} onClose={onClose}
          onMenuClosed={p.onMenuClosed} {...(p.backTo === undefined ? {} : { backTo: p.backTo })} t={t} />
        <p ref={unreadableNoticeRef} tabIndex={-1} role="alert" style={noticeStyle}>{t('workspace.unreadable')}</p>
        {autosave.conflictCopyId === null ? null : (
          <p ref={conflictNoteRef} tabIndex={-1} role="status" style={noticeStyle}>{t('workspace.conflict_copy_kept')}</p>
        )}
      </div>
    );
  }

  // A document type this build has no definition for is opened read-only, in words: nothing is edited, nothing is
  // written over it, and the export gate refuses the file because it cannot be laid out.
  if (definition === null) {
    return (
      <div style={sectionStyle}>
        <DraftHeader headerRef={headerRef} title={initial.meta.title} typeName={headerType} court={headerCourt}
          saveState={saveState} savedAt={savedAt} onWhy={saveWhy} actions={p.headerActions} onClose={onClose}
          onMenuClosed={p.onMenuClosed} {...(p.backTo === undefined ? {} : { backTo: p.backTo })} t={t} />
        <p role="alert" style={noticeStyle}>{t('doctype.unknown_readonly', { doc_type: docType })}</p>
      </div>
    );
  }

  // The before-filing reminder of the document chosen in Export. It is handed to the export panel's checklist slot so
  // the tab reads document and paper, checks, checklist, Download (decisions 3, F-E). The ticks belong to the document
  // chosen in Export: the petition keeps its own and the stay application of a petition draft keeps its own, so a
  // point ticked for one file is never shown on the other. It stores them through this workspace's own edit and it
  // blocks nothing.
  const filingChecklist = (
    <FilingChecklistPanel
      docTypeId={docType}
      // Only a draft that prints two files has to say which one these ticks belong to.
      documentName={docType === 'petition' && (document === 'petition' || document === 'stay')
        ? t(`export_panel.document.${document}`) : undefined}
      checked={(stayDocument ? matter.stayFilingChecks : matter.filingChecks) ?? []}
      // How many citations the advocate checked himself, of those this file holds. A reminder only: it holds nothing
      // back and ticks nothing. Handed over only when there is one, so a draft without a self-check reads as before.
      selfCheckedCount={selfCheckedCount === 0 ? undefined : selfCheckedCount}
      onChange={(next) => edit(stayDocument
        ? { ...matter, stayFilingChecks: next }
        : { ...matter, filingChecks: next })}
    />
  );

  // The notes before the download and the PDF and page settings links are drawn by the export panel: under the
  // verdict line and under the download button (Fable 2 = Astra 6).
  // A part whose empty text stops the download is named by the gate; its note no longer offers "Leave blank".
  const blockedParts = exporter.gate.items
    .filter((item) => item.status === 'block'
      && (item.id === 'sections_missing' || item.id === 'verification_missing' || item.id === 'sworn_basis'))
    .flatMap((item) => item.detail);
  const afterDownloadTools = (['final_word', 'hearing_sheet', 'client_questions'] as const)
    .filter((tool) => draftTools.includes(tool));
  const afterDownload = afterDownloadTools.length === 0 ? undefined : (
    <p style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: 0 }}>
      {afterDownloadTools.map((tool) => (
        <button key={tool} type="button" className="btn-quiet"
          style={{ minHeight: 44, fontSize: '0.9375rem', color: 'var(--accent)', background: 'transparent', border: 0,
            textDecoration: 'underline', textUnderlineOffset: '0.15em', padding: '8px 0' }}
          onClick={() => { openDraftTool(tool); }}>{t(`${tool}.open`)}</button>
      ))}
    </p>
  );
  const annexureBoxes = (
    <>
      <AnnexureWarningsPanel
        annexures={labelledAnnexures.map((annexure) => ({ id: annexure.id, label: annexure.label }))}
        records={annexureChecks.records}
        warnings={annexureChecks.warnings}
        dismissedKeys={annexureChecks.dismissedKeys}
        settings={annexureChecks.settings}
        t={t}
        onDismiss={annexureChecks.dismiss}
        onRestore={annexureChecks.restore}
        onRecord={annexureChecks.record}
        onOpenSettings={() => { p.onOpenSettings?.() }}
      />
      <AnnexureCheckPanel
        report={exporter.report}
        statusText={message}
        defects={exporter.defects}
        onOpenAnnexures={() => { guard(() => { setStage('brief'); setStep('annexures'); requestReveal(); }); }}
      />
    </>
  );
  const notesPanel = (
    <NotesBeforeDownloadPanel
      notes={openNotes}
      left={leftNotesHeld}
      blockedParts={blockedParts}
      onOpen={openNote}
      onLeave={leaveNote}
      onRestore={restoreNote}
      onMoveUp={moveNotedRow}
      movedTo={movedRow !== null && movedRow.list === matter.chronology ? movedRow.row : null}
    />
  );
  const exportFileTools = (
    <div className="export-file-links" style={exportToolsRowStyle}>
      {pageStandard === null ? null : (
        <div style={{ flex: '0 1 auto', minWidth: 0 }}>
          <button type="button" style={pageToggleStyle} aria-expanded={pagePanelOpen}
            onClick={() => setPagePanelChoice(!pagePanelOpen)}>
            {t('pages_draft.summary')}
          </button>
          {pagePanelOpen ? (
            <MarginRangeContext.Provider value={marginOverride !== null}>
              <DraftPagePanel
                t={t}
                settings={panelPages}
                library={pageLibrary}
                standard={pageStandard}
                paperSize={paperSize}
                onChange={onDraftPageSettings}
              />
            </MarginRangeContext.Provider>
          ) : null}
        </div>
      )}
      <PdfJoinPanel
        t={t}
        annexures={matter.annexures}
        docType={docType}
        document={document}
        onAnnexureChange={(next) => edit({ ...matter, annexures: next })}
        settings={readFilingSettings(matter)}
        onChange={(next) => edit(withFilingSettings(matter, next))}
        draftTitle={initial.meta.title}
        save={(fileName, bytes) => saveFile({ fileName, mime: 'application/pdf', bytes }, browserDownload)}
      />
    </div>
  );

  return (
    <UnsavedEditsContext.Provider value={papersEdits}>
    <BoxDictationProvider
      status={p.dictation}
      draftKey={draftId}
      language={matter.draftLanguage === 'hi' ? 'hi' : 'en'}
      getIdToken={() => binding.token()}
      relayBaseUrl={relayBaseUrl}
      accountKey={accountKey}
      fetchImpl={guardedFetch}
      guardRef={dictationGuard}
      tab={stage}
      inFront={inFront}
      switchSaving={switchSaving}
      {...(subscribeSwitchSaving === undefined ? {} : { subscribeSwitchSaving })}
      onShowTarget={showDictationTarget}
      {...(guardOn ? { guardTexts: guardReadingTexts } : {})}
      caseBlockedMessage={caseBlockedMessage}
    >
    <div style={sectionStyle}>
      <DraftHeader headerRef={headerRef} title={initial.meta.title} typeName={headerType} court={headerCourt}
        saveState={saveState} savedAt={savedAt} onWhy={saveWhy} actions={(
          <>
            {caseHost === undefined ? null : <CaseMenuButton host={caseHost} onOpen={() => { setCaseOpen(true); }} />}
            <DraftToolButtons t={t} tools={draftTools} onOpen={openDraftTool} />
            {p.headerActions}
          </>
        )} onClose={() => {
          // The scans hold pages only while the tool is open: it asks before they are lost, and only then the draft
          // closes. With nothing to lose the panel closes itself at once and the close goes on from its answer.
          if (draftTool === 'scans') {
            // The draft's own Close replaces any tool chosen from the menu: the pending Close wins when answered.
            setToolAfterScans(null);
            setCloseAfterScans(true);
            setScansLeaveAsked((n) => n + 1);
            return;
          }
          leave(close);
        }}
        onMenuClosed={p.onMenuClosed} {...(p.backTo === undefined ? {} : { backTo: p.backTo })} t={t}
        metaBadge={isSampleMatter(initial.meta) ? (
          <span className="badge">{t('sample_case.badge')}</span>
        ) : definition.confirmed ? null : (
          // A definition nobody has confirmed says so, on every screen of its draft, on the type line.
          <span role="status" className="badge badge--warn">
            <Icon name="triangle-alert" size={16} />
            {t('doctype.unconfirmed')}
          </span>
        )}>
        <NextLine state={nextState} t={t} onGo={onNextGo} onAlt={onNextAlt} stage={stage} busy={drafting.extracting} />
        {/* The single Dictate button: the one language of the draft lives in the review bar. */}
        <DictationToolbar inFront={inFront} />
        <StageStepper stage={stage} done={stageDone} onStage={goStage} />
      </DraftHeader>

      {choice}

      {nameQuestions.open.length === 0 ? null : (
        <>
          <NameQuestionsCard open={nameQuestions.open} answeredBefore={nameQuestions.answeredBefore}
            paperOnly={nameQuestions.paperOnly}
            storageRefused={nameQuestions.storageRefused}
            onHide={nameQuestions.onHide} onLeave={nameQuestions.onLeave}
            onHideAll={nameQuestions.onHideAll} onCancel={nameQuestions.onCancel} />
          {nameQuestions.error === null ? null : (
            <p role="alert" style={noticeStyle}>{nameQuestions.error}</p>
          )}
        </>
      )}

      {caseHost === undefined || casePaper === null ? null : (
        <CasePanel host={caseHost} paper={casePaper} open={caseOpen} guard={(action) => { guard(action); }}
          onOpen={() => { setCaseOpen(true); }} onClose={() => { setCaseOpen(false); }} />
      )}

      {draftTool === null || !draftTools.includes(draftTool) ? null : (
        <DraftToolPanel key={draftTool} t={t} tool={draftTool} matter={printedMatter} title={initial.meta.title} court={headerCourt}
          nextDate={(nextDatePatch(calendarMeta, diaryEntries) ?? calendarMeta).nextDate ?? null}
          orderNote={calendarMeta.orderNote ?? ''} annexureLabelOf={annexureLabelOf} document={document} renderText={sheetRenderText}
          draftInput={rawExporter.draftInput} steps={rawExporter.steps} onFieldValues={onFieldValues}
          documentLabel={documentChoices.length > 1 ? (documentChoices.find((choice) => choice.id === document)?.label ?? '') : undefined}
          savePdf={(fileName, bytes) => saveFile({ fileName, mime: 'application/pdf', bytes }, browserDownload)}
          asked={draftToolAsked}
          leaveScansAsked={scansLeaveAsked}
          onScansStay={() => { setToolAfterScans(null); setCloseAfterScans(false); }}
          clientQuestionsMemo={clientQuestionsMemo}
          onClientQuestionsMemo={(next) => {
            setClientQuestionsMemo(next);
            saveClientQuestionsMemo(accountKey, draftId, next);
          }}
          onClose={() => {
            if (draftTool === 'scans') {
              // A leave ask is used up by the one close it asked for: the scans opened again start with none standing.
              setScansLeaveAsked(0);
            }
            if (draftTool === 'scans' && closeAfterScans) {
              // The scans asked, and the reader chose to lose them: the draft's Close goes on as it was pressed,
              // and it is used up, as is any tool chosen earlier from the menu.
              setCloseAfterScans(false);
              setToolAfterScans(null);
              setDraftTool(null);
              leave(close);
              return;
            }
            if (draftTool === 'scans' && toolAfterScans !== null) {
              // The scans asked, and the reader chose to lose them: the tool chosen from the menu opens now.
              const next = toolAfterScans;
              setToolAfterScans(null);
              setCloseAfterScans(false);
              setDraftTool(next);
              setDraftToolAsked((n) => n + 1);
              return;
            }
            setToolAfterScans(null);
            setDraftTool(null);
            // The keyboard goes back to the menu button that led here.
            headerRef.current?.querySelector<HTMLElement>('.draft-header__more > button')?.focus();
          }} />
      )}

      {/* A-33: the quiet way back to the checks, at the top of the stage a repair link from Check opened. */}
      {repairFrom && stage !== 'check' ? (
        <p style={{ margin: '0 0 12px' }}>
          <button type="button" className="btn-quiet" style={returnChecksStyle} onClick={returnToChecks}>
            {t('design_w.return_to_checks')}
          </button>
        </p>
      ) : null}

      {closeUnsaved ? (
        <div role="alert" style={noticeStyle}>
          <p style={{ margin: '0 0 8px' }}>{t('workspace.close_unsaved')}</p>
          <div style={barStyle}>
            <button type="button" onClick={close}>{t('workspace.try_again')}</button>
            <button type="button" onClick={closeWithoutSaving}>{t('workspace.close_without_saving')}</button>
          </div>
        </div>
      ) : null}

      {closeDictation ? (
        <div role="alert" style={noticeStyle}>
          <p style={{ margin: '0 0 8px' }}>{closeWords.text}</p>
          <div style={barStyle}>
            <button type="button" onClick={() => { dropOnClose.current = false; setCloseDictation(false); }}>{closeWords.goBack}</button>
            <button type="button" onClick={() => {
              dictationGuard.current?.discardPending();
              setCloseDictation(false);
              if (dropOnClose.current) {
                dropOnClose.current = false;
                autosave.dropPending();
              }
              flushAndClose();
            }}>{closeWords.closeAnyway}</button>
          </div>
        </div>
      ) : null}

      {notice !== null ? <p ref={noticeRef} tabIndex={-1} role="alert" style={noticeStyle}>{showInLang(t, notice)}</p> : null}
      {drafting.fault === null ? null : <div ref={faultRef} tabIndex={-1}><RelayFaultNotice fault={drafting.fault} onTryAgain={() => {
        // A Try again after a failed section draft waits for the papers too. An extraction is not drafting: it goes on.
        if (lastDraftPress.current === 'section' && papersBlocks.length > 0) {
          setPapersNoticeOn(true);
          return;
        }
        if (drafting.retryFault() === 'preview') setPreviewOpen(true);
      }} /></div>}
      {papersNoticeOn && papersBlocks.length > 0 ? (
        <div role="alert" id="papers-block" style={noticeStyle}>
          <p style={{ margin: 0 }}>{t('reference_papers.block_heading')}</p>
          {papersBlocks.map((block, index) => (
            <p key={index} style={{ margin: '4px 0 0' }}>{blockLine(uiLang, block)}</p>
          ))}
          <button type="button" onClick={() => { goStage('brief'); setPapersFocus((n) => n + 1); }}>{t('reference_papers.block_show')}</button>
        </div>
      ) : null}
      <p role="status" aria-label={t('workspace.last_request_label')} style={statusLine === null && onStopWaiting === undefined ? statusEmptyStyle : statusStyle}>
        {statusLine}
        {onStopWaiting === undefined ? null : (
          <>
            {' '}
            <button type="button" style={{ minHeight: 44 }} onClick={onStopWaiting}>{t('sections.stop_waiting')}</button>
          </>
        )}
        {statusShown !== null && drafting.statusTab !== null ? (
          <>
            {' '}
            <button type="button" onClick={() => {
              if (drafting.statusTab === 'questions') {
                openQuestionInDraft(drafting.statusQuestionId);
              } else openFacts();
            }}>
              {t(drafting.statusTab === 'questions' ? 'workspace.msg.open_questions_tab' : 'workspace.msg.open_entry_tab')}
            </button>
          </>
        ) : null}
      </p>
      {autosave.movedToCopy ? (
        <p role="status" style={noticeStyle}>{t('workspace.moved_to_copy')}</p>
      ) : null}
      {autosave.conflictCopyId !== null ? (
        <p ref={conflictNoteRef} tabIndex={-1} role="status" style={noticeStyle}>{t('workspace.changed_elsewhere')}</p>
      ) : null}

      <StagePanel id="brief" shown={stage === 'brief'}>
        <EntrySteps steps={[...stepPanes].sort((a, b) =>
          (STEP_ORDER.get(a.id) ?? 0) - (STEP_ORDER.get(b.id) ?? 0))} step={step} onStep={setStep} wide={wide} revealNonce={revealNonce}
          revealFocus={revealFocus} revealField={revealField} openNonce={p.openNonce} />
        {papersDrawn ? (
          <div id="reference-papers" hidden={!papersOn}>
            <PapersPanel t={t} view={{ ...papers, remove: removePaper }} />
            <CoveragePanel lang={uiLang} t={t} entries={papersOn ? papers.entries : offPapers} off={!papersOn}
              onDecide={(key, decision) => (papersOn
                ? papers.change(key, (paper) => decide(paper, decision))
                : null)}
              onUndecide={(key, n) => { papers.change(key, (paper) => ({ ok: true, paper: undecide(paper, n) })); }}
              onUseSetAside={(key, index) => papers.change(key, (paper) => applySetAside(paper, index))}
              onDeleteSetAside={(key, index) => {
                papers.change(key, (paper) => ({ ok: true, paper: deleteSetAside(paper, index) }));
              }}
              now={now} />
          </div>
        ) : null}
        <FirstDraftNote />
      </StagePanel>

      <StagePanel id="draft" shown={stage === 'draft'}>
        <div>
          <FactsLeftOutNote count={unconfirmedFacts} onOpenFacts={openFacts} />
          {/* Final design check, item 4: in the reading view on a phone the paper draws the one 48 px row above
              itself (the "Reading | Edit" switch and the Outline button), and "View citations" lives in the outline
              sheet; a laptop and the cards keep the switch and the link here. */}
          {wide || draftView !== 'sheet' ? (
            <>
              <DraftViewSwitch view={draftView} onView={setDraftView} compact={!wide} />
              {/* The way from the draft to the citations it holds: "View citations" opens the Authorities stage. */}
              {authorities.occurrences.length > 0 ? (
                <button type="button" className="link-button" style={citationsLinkStyle}
                  onClick={() => guard(() => { setStage('authorities'); })}>
                  {t('polish_q.view_citations')}
                </button>
              ) : null}
            </>
          ) : null}
          {drafting.preview !== null && previewRemade ? (
            <p role="status" className="muted" style={{ margin: '8px 0' }}>{t('design_y.preview_remade_after_save')}</p>
          ) : null}
          {sendDropped !== null ? (
            <p role="status" className="muted" style={{ margin: '8px 0' }} data-send-dropped={sendDropped.reason}>
              {t(sendDropped.reason === 'cancelled' ? 'design_n.preview_cancelled_nothing_sent' : 'design_n.preview_replaced_nothing_sent')}
            </p>
          ) : null}
          {drafting.preview !== null ? (
            <SendPreview
              topConfirm={topConfirm}
              json={drafting.preview.json}
              docType={docType}
              outOfDate={drafting.previewOutOfDate}
              busy={drafting.busy !== null || drafting.extracting}
              busyReason={drafting.busyReason === null ? null : showInLang(t, drafting.busyReason)}
              omitted={drafting.preview.omitted}
              visibleParts={visibleInSend}
              suggestedNotInRegister={suggestedInSend}
              onAddName={onAddName}
              possibleNames={possibleNamesInSend.names}
              possibleNamesTotal={possibleNamesInSend.total}
              hiddenWords={hiddenWords}
              onHideWord={onHideWord}
              onShowWord={onShowWord}
              maskMap={maskMap}
              parties={[...realParties(matter.parties)]}
              contextLabels={contextLabels}
              onHidePart={onHideNamePart}
              onConfirm={onConfirmSend}
              onCancel={onCancelSend}
              onRefresh={drafting.refreshPreview}
              factsLeftOut={unconfirmedFacts}
              onOpenFacts={openFacts}
            />
          ) : null}
          <DetailGaps
            gaps={factDetailGaps}
            leftOutCount={(matter.leftOutDetails ?? []).length}
            onLeaveOut={onLeaveOutDetail}
            onBringBack={onBringBackDetails}
            onKeep={onKeepDetail}
            facts={settledForChecks.facts}
            onConfirmFact={(factId) => { openFacts(factId); }}
          />
          {/* The cards come first in the tree, though hidden in the Reading view: an editor handed from a card to the
              paper closes on the card before the paper's editor reports its unsaved words under the same id. */}
          <div hidden={draftView !== 'cards'}>
            <SectionsScreen
              lineIsMain
              catalogue={ALL_CATALOGUE}
              documents={documentChoices}
              document={document}
              onDocument={setDocument}
              sections={matter.sections}
              labels={labels}
              render={renderText}
              baseParagraphs={baseParagraphs}
              busy={drafting.busy}
              onStopWaiting={onStopWaiting}
              error={drafting.error === null || drafting.errorSection !== null ? null : showInLang(t, drafting.error)}
              sectionError={sectionRefusal}
              instructions={drafting.instructions}
              onGenerate={onGenerateSection}
              onRevise={onReviseSection}
              onInstruction={drafting.setInstruction}
              onSelectRevision={onSelectRevision}
              onApprove={onApproveSection}
              onAnalyzeContradictions={onAnalyzeContradictions}
              contradictionsFound={contradictionsAsked ? matterContradictions.length : null}
              contradictionCoverage={contradictionCoverage}
              onOpenQuestions={openQuestionsInDraft}
              onSetBasis={onSetBasis}
              onEditParagraph={onEditParagraph}
              onUndoParagraphEdit={onUndoParagraphEdit}
              undoOf={undoOf}
              authorities={matter.authorities}
              hasConfirmedFact={hasConfirmedFact}
              onOpenEntry={openFacts}
              sectionNotices={sectionNoticesOf}
              onNoticeChoice={onNoticeChoice}
              focusParagraph={focusParagraph}
              onFocusUsed={onCardsFocusUsed}
              openEditors={editorPlace === 'cards' ? openEditors : NO_OPEN_EDITORS}
              onEditorOpen={onEditorOpen}
              stayTitleDefault={pageStandard === null ? undefined : defaultStayTitleLines(pageStandard)}
              stayTitlePlaceholders={pageStandard === null ? undefined : stayTitlePlaceholdersFor(pageStandard)}
              stayTitleOverride={readStayTitleOverride(matter)}
              stayTitlePreview={stayTitleLines ?? undefined}
              onStayTitleOverride={onStayTitleOverride}
              focusInstruction={instructionFocus}
              onInstructionFocusUsed={onInstructionFocusUsed}
            />
          </div>
          {draftView === 'sheet' ? (
            <PaperSheet
              catalogue={ALL_CATALOGUE}
              document={document}
              sections={matter.sections}
              labels={paperLabels}
              render={paperText}
              wide={wide}
              chronology={printedChronology(matter)}
              listOfDates={paperListOfDates(matter, exporter.template, definition)}
              busy={drafting.busy}
              returnTo={focusParagraph}
              onReturnUsed={onPaperReturnUsed}
              onAddDates={openFacts}
              onOpenBriefStep={openBriefStep}
              onApprove={(sectionId) => onApproveSection(sectionId as Parameters<typeof onApproveSection>[0])}
              onSetBasis={(sectionId, paragraphId, basis) =>
                onSetBasis(sectionId as Parameters<typeof onSetBasis>[0], paragraphId, basis)}
              // One press: the paragraph's editor opens in its place on the paper, its text box focused; closed, it
              // gives the focus back to its Edit button.
              onOpenParagraph={(sectionId, paragraphId) => onEditorOpen(sectionId, paragraphId, true)}
              editing={editorPlace === 'paper' ? openEditors : NO_OPEN_EDITORS}
              onEditParagraph={(sectionId, paragraphId, text) =>
                onEditParagraph(sectionId as SectionId, paragraphId, text)}
              onUndoParagraphEdit={(sectionId, paragraphId, before) =>
                onUndoParagraphEdit(sectionId as SectionId, paragraphId, before)}
              onCloseParagraph={(sectionId, paragraphId) => onEditorOpen(sectionId, paragraphId, false)}
              undoOf={undoOf}
              isListedAuthority={isListedAuthority}
              authorities={matter.authorities}
              onOpenAuthority={onOpenCitedAuthority}
              onOpenSection={(sectionId) => {
                setDraftView('cards');
                focusNonceRef.current += 1;
                setFocusParagraph({ sectionId, paragraphId: '', nonce: focusNonceRef.current, paper: true });
              }}
              onDraftSection={(sectionId) => onGenerateSection(sectionId as ModelSectionId)}
              view={draftView}
              onView={setDraftView}
              {...(authorities.occurrences.length > 0
                ? { onViewCitations: () => { guard(() => { setStage('authorities'); }); } }
                : {})}
            />
          ) : null}
          <ComparePanel
            t={t}
            store={store}
            draftId={draftId}
            draftTitle={initial.meta.title}
            matter={matter}
            catalogue={ALL_CATALOGUE}
            documentIds={documentChoices.map((choice) => choice.id)}
            active={stage === 'draft'}
            onTakeParagraph={onTakeParagraph}
          />
          <QuestionsInDraft count={openQuestionCount} folded={foldedQuestionCount}
            answered={matter.questions.filter((question) => question.status === 'answered').length}
            dismissed={matter.questions.filter((question) => question.status === 'dismissed').length}
            open={questionsOpen} onToggle={setQuestionsOpen}>
            <QuestionsPanel
              questions={matter.questions}
              matter={matter}
              contradictions={matterContradictions}
              placeOf={placeOfContradiction}
              contradictionCoverage={contradictionCoverage}
              limit={null}
              onAnswer={onAnswerQuestion}
              onDismiss={onDismissQuestion}
              onRestore={onRestoreQuestion}
              onOpenParagraph={onOpenContradictionParagraph}
              {...(revealQuestion === null ? {} : { revealQuestionId: revealQuestion.id,
                revealQuestionNonce: revealQuestion.nonce })}
              showHeading
            />
          </QuestionsInDraft>
          <FirstDraftNote />
        </div>
      </StagePanel>

      <StagePanel id="authorities" shown={stage === 'authorities'}>
        <div style={sectionStyle}>
          {authorities.ikNotConnected ? <IkNotConnected /> : null}
          <AuthoritiesPanel
            entries={authorities.entries}
            attribution={authorities.attribution}
            registerHasParty={registerHasParty}
            onSearch={(query, page, confirmed, retry) => authorities.search(query, page, confirmed, retry)}
            searchHold={authorities.searchHold}
            onAddHit={authorities.addHit}
            onAddLink={authorities.addLink}
            onRemove={authorities.removeAuthority}
            onOpen={authorities.open}
            ikNotConnected={authorities.ikNotConnected}
            onManualConfirm={authorities.confirmManually}
            reviseGroundsId={nextState.markedUnused?.authorityId ?? null}
            onReviseGrounds={(_authorityId, title) => { reviseGrounds(title); }}
          />
          {viewerEntry !== null ? (
            <div ref={viewerRef}>
            <JudgmentViewer
              authority={viewerEntry.authority}
              text={authorities.viewer.text}
              status={authorities.viewer.status}
              passages={viewerEntry.passages}
              attribution={authorities.attribution}
              onMark={(start, end) => authorities.mark(viewerEntry.authority.id, start, end)}
              onRemovePassage={(id) => authorities.removePassage(viewerEntry.authority.id, id)}
              onRetry={() => authorities.open(viewerEntry.authority.id)}
              {...(viewerBack === undefined ? {} : { backTo: viewerBack })}
            />
            </div>
          ) : null}
          <div style={barStyle}>
            <button type="button" onClick={runChecksNow} disabled={checkRunning}>{t('workspace.check_citations')}</button>
          </div>
          <CitationCheckPanel
            checks={authorities.checks}
            status={overallStatus}
            states={authorities.states}
            passageText={authorities.passageText}
            gate={authorities.gate}
            manualCoveredKeys={authorities.manualCoveredKeys}
            hasLocatableText={authorities.hasLocatableText}
            onConfirm={authorities.onConfirm}
            onRecheck={authorities.onRecheck}
            busy={checkBusy}
            onCheckSupport={authorities.ikNotConnected ? undefined
              : (key, confirmed) => { void authorities.checkSupport(key, confirmed); }}
            onCheckAll={authorities.ikNotConnected ? undefined : () => { void authorities.checkAll(); }}
            supportPreview={authorities.supportPreview}
            supportPreviewReload={authorities.supportPreviewReload}
            supportHold={authorities.supportHold}
            supportSkipped={authorities.supportSkipped}
            supportBusy={authorities.supportBusy}
            selfCheck={{ outcomeOf: authorities.outcomeOf, recordOf: authorities.recordOf,
              onOpenForm: (key) => setSelfCheckKey(key) }}
          />
          {selfCheckKey === null ? null : (
            <SelfCheckForm
              key={selfCheckKey}
              citation={authorities.selfCheckCitation(selfCheckKey)}
              place={labels.get(authorities.selfCheckParagraph(selfCheckKey)) ?? ''}
              today={liveDay}
              onRecord={(entry) => {
                authorities.recordSelfCheck(selfCheckKey, entry);
                setSelfCheckKey(null);
              }}
              onCancel={() => setSelfCheckKey(null)}
            />
          )}
          <IkCredit attribution={authorities.attribution} />
        </div>
        <FirstDraftNote />
      </StagePanel>

      <StagePanel id="check" shown={stage === 'check'}>
        <div style={sectionStyle}>
          {document === 'petition' || document === 'stay' ? (
            <ExportPanel
              linePrimary={lineLive}
              documentId={exporter.documentId}
              severalPapers={docType === 'petition'}
              onDocument={exporter.onDocument}
              paperOptions={exporter.paperOptions}
              paperSize={exporter.paperSize}
              customPaper={exporter.customPaper}
              onPaperSize={exporter.onPaperSize}
              margins={exporter.margins}
              marginDefaults={exporter.marginDefaults}
              onMargins={exporter.onMargins}
              marginError={marginErrorByDoc[document] === true}
              marginNotes={marginNotes}
              gate={exporter.gate}
              gateText={exporter.gateText}
              blocksDetail={exporter.blocksDetail}
              unconfirmed={exporter.unconfirmed}
              templateName={exporter.templateName}
              templateRevision={exporter.templateRevision}
              indexNote={exporter.indexNote}
              fileNamePreview={exporter.fileNamePreview}
              busy={exporter.busy}
              error={exporter.error}
              lastExportAt={exporter.lastExportAt}
              exportWarnings={exporter.exportWarnings}
              onExport={exporter.onExport}
              onBackup={exporter.onBackup}
              selfChecked={freedBySelfCheck(exporter.gate)}
              checklist={filingChecklist}
              onRepair={onExportRepair}
              unapprovedSections={unapprovedSections}
              onOpenSection={(sectionId) => { onOpenContradictionParagraph(sectionId, ''); }}
              unconfirmedFacts={unconfirmedFacts}
              unconfirmedDates={unconfirmedDates}
              openPoints={openPointsNow}
              noticeTimeWarning={noticeTimeWarning}
              onOpenDemandParagraph={onOpenDemandParagraph}
              onOpenParagraph={onOpenGateParagraph}
              openQuestionId={citationQuestionId}
              onOpenQuestion={openQuestionInDraft}
              notesCount={openNotes.length}
              notes={notesPanel}
              notesStayOpen
              fileTools={exportFileTools}
              afterDownload={afterDownload}
              moreChecks={annexureBoxes}
              {...(isSampleMatter(initial.meta) || isSampleMatter(matter) ? { sample: true } : {})}
              {...(p.onStartOwnDraft === undefined ? {} : { onStartOwnDraft: p.onStartOwnDraft })}
            />
          ) : (
            <>
              <DocTypeExport t={t} definition={definition} answers={matter.docAnswers} newDraft={isNewPaperLayout(matter)} exporter={exporter}
                linePrimary={lineLive}
                marginError={marginErrorByDoc[document] === true}
                marginNotes={marginNotes} notesCount={openNotes.length}
                selfChecked={freedBySelfCheck(exporter.gate)} checklist={filingChecklist} onRepair={onExportRepair}
                onAddDemand={canAddDemand ? onAddDemand : undefined} onOpenDemandParagraph={onOpenDemandParagraph}
                onOpenParagraph={onOpenGateParagraph}
                openQuestionId={citationQuestionId} onOpenQuestion={openQuestionInDraft}
                unapprovedSections={unapprovedSections}
                onOpenSection={(sectionId) => { onOpenContradictionParagraph(sectionId, ''); }}
                unconfirmedFacts={unconfirmedFacts}
                unconfirmedDates={unconfirmedDates} openPoints={openPointsNow}
                noticeTimeWarning={noticeTimeWarning} />
              {exportFileTools}
              {/* A document type screen has no fold; the notes still take the blocked heading from the gate (review
                  24, Sol 2). */}
              <NotesFramingContext.Provider value={exporter.gate.canExport ? NOTES_OPEN_FRAMING : NOTES_BLOCKED_FRAMING}>
                {notesPanel}
              </NotesFramingContext.Provider>
            </>
          )}

          <DocSuggestions docTypeId={docType} matter={matter}
            {...(p.onStartPaper === undefined ? {} : { onStartPaper: p.onStartPaper })} />

          {exporter.pageNotes.map((note) => <p key={note} role="status">{note}</p>)}

          {document === 'petition' || document === 'stay' ? null : annexureBoxes}

          {exporter.usedFallback ? <p role="status">{message('template_fallback')}</p> : null}
          {backupNote ? <p role="status">{t('workspace.export.backup_note')}</p> : null}
          <FirstDraftNote />
        </div>
      </StagePanel>

      <SideSheet open={previewOpen} title={t('polish_q5.sheet_title')} onClose={() => setPreviewOpen(false)}
        width={640} closeLabel={t('stagesix_parties.close')}>
        {casePreviewNote === null ? null : (
          <p id="extract-preview-case-note" role={casePreviewBlocked ? 'alert' : 'status'}
            className="callout callout--info">{casePreviewNote}</p>
        )}
        <MaskPreview
          preview={preview}
          blocked={casePreviewBlocked}
          {...(casePreviewNote === null ? {} : { blockedNoteId: 'extract-preview-case-note' })}
          docType={matter.docTypeId ?? 'petition'}
          suggestedNotInRegister={suggestedNotInRegister}
          suggestedPlaces={suggestedPlaces}
          possibleNames={possibleNamesInPreview}
          possibleNamesWait={isNewPaperLayout(matter)}
          onNotNames={onNotNames}
          hiddenWords={hiddenWords}
          visibleParts={visibleInPreview}
          parties={[...realParties(matter.parties)]}
          onHidePart={onHideNamePart}
          onHideWord={onHideWord}
          onShowWord={onShowWord}
          holdsWord={holdsWord}
          heldWord={sendWordHeld}
          onHeldWord={(word) => setHeldSendWord({ account: accountKey, word })}
          onConfirm={() => {
            if (casePreviewBlocked) return;
            setHeldSendWord({ account: accountKey, word: '' }); setPreviewOpen(false); runExtraction();
          }}
          onCancel={() => setPreviewOpen(false)}
          onAddName={onAddName}
          onRefresh={() => setPreviewStale(false)}
        />
      </SideSheet>
    </div>
      <DictationReviewBar />
    </BoxDictationProvider>
    </UnsavedEditsContext.Provider>
  );
};

/** The contract names the factory; the component is the same function. */
export const createMatterWorkspace = MatterWorkspace;