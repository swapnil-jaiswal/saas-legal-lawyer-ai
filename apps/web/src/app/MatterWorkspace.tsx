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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import type { DeviceId, DraftRecord, IsoDateTime, PaperSize } from '@arzi/core/types';
import type { Basis, Contradiction, DocumentId, MatterBodyV1, SectionId } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE, type CourtTemplate } from '@arzi/core/template';
import { SECTION_CATALOGUE, appendRevision, buildSectionRequest, numberingInput } from '@arzi/core/sections';
import { formatNumber, numberGroups, resolveCrossRefLabels } from '@arzi/core/numbering';
import { findContradictions } from '@arzi/core/consistency';
import { answerQuestion, markStale } from '@arzi/core/matterOps';
import { annexureLabelMaker, annexureReferences, annexuresToRead, highestNumber, numberAnnexures } from '@arzi/core/annexures';
import { buildMaskMapFromParties, findUnmasked, maskDeep, previewMask, suggestNames, unmaskDeep, visibleNameParts } from '@arzi/core/masking';
import { messageFor } from '@arzi/core/messages';
import type { ImportResult } from '@arzi/core/export';
import { enforceGrounding, groundExtraction, parseExtractOutput, parseSectionOutput, parseSupportOutput } from '@arzi/core/grounding';
import { compareQuotation, stripUnlisted, validateCiteMarkers } from '@arzi/core/citations';
import { citeOccurrences, identityFromMeta, overallStatus, propositionFor } from '@arzi/core/checks';
import { extractQuotations } from '@arzi/core/quotation';
import { bumpVersion } from '@arzi/core/drafts';
import type { DraftStore } from '../contract';
import { createModelClient } from '../drafting/modelClient';
import { buildOutgoing } from '../drafting/outgoing';
import { runExtract } from '../drafting/runExtract';
import { runSection } from '../drafting/runSection';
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
import { SendPreview } from '../features/sections/SendPreview';
import { QuestionsPanel } from '../features/questions/QuestionsPanel';
import { AuthoritiesPanel } from '../features/authorities/AuthoritiesPanel';
import { JudgmentViewer } from '../features/authorities/JudgmentViewer';
import { CitationCheckPanel } from '../features/authorities/CitationCheckPanel';
import { ExportPanel } from '../features/export/ExportPanel';
import { AnnexureCheckPanel } from '../features/export/AnnexureCheckPanel';
import { ImportPanel } from '../features/matter/ImportPanel';
import { allParagraphs } from './matterBody';
import { useMatterAutosave } from './useMatterAutosave';
import { useDrafting } from './useDrafting';
import { useAuthorities } from './useAuthorities';
import { useExport } from './useExport';
import { useImport } from './useImport';
import type { Authorities } from './useAuthorities';
import { createAccountBinding } from './accountBinding';
import { tabIndexOf, tabStop } from './tabKeys';

export type WorkspaceTab = 'entry' | 'preview' | 'sections' | 'questions' | 'authorities' | 'export';

export interface MatterWorkspaceProps {
  draftId: string;
  store: DraftStore;
  deviceId: DeviceId;
  templates: readonly CourtTemplate[];
  relayBaseUrl: string;
  getIdToken(): string | null;
  /** The account this workspace may send for: the session's sub. */
  accountKey: string;
  fetchImpl: typeof fetch;
  now(): IsoDateTime;
  newId(): string;
  onRelayCall(): void;
  onClose(): void;
}

const TABS: readonly { id: WorkspaceTab; label: string }[] = [
  { id: 'entry', label: 'Entry' },
  { id: 'preview', label: 'Preview' },
  { id: 'sections', label: 'Sections' },
  { id: 'questions', label: 'Questions' },
  { id: 'authorities', label: 'Authorities' },
  { id: 'export', label: 'Export' },
];

const barStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12, alignItems: 'center' };
const noticeStyle: CSSProperties = { margin: '0 0 12px', color: '#a33', overflowWrap: 'anywhere' };
const statusStyle: CSSProperties = { margin: '0 0 12px', overflowWrap: 'anywhere' };
const statusEmptyStyle: CSSProperties = { margin: 0, height: 0 };
const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, overflowWrap: 'anywhere' };
// A title with no space to break at must not widen the page on a phone.
const titleStyle: CSSProperties = { margin: 0, maxWidth: '100%', minWidth: 0, overflowWrap: 'anywhere', wordBreak: 'break-word' };

const CLOSE_UNSAVED = 'Your last change was not saved. The draft is still open.';

/** The template of a draft: its own templateId, else the one whose id is the default, else the default template. */
const templateOf = (templates: readonly CourtTemplate[], templateId: string | undefined): CourtTemplate => {
  if (templateId !== undefined) {
    const found = templates.find((template) => template.id === templateId);
    if (found !== undefined) return found;
  }
  return templates.find((template) => template.id === DEFAULT_TEMPLATE.id) ?? DEFAULT_TEMPLATE;
};

/**
 * One tab's panel. While the tab is shown the panel holds that screen; while it is not, the panel is an empty hidden
 * element, so every tab points at something and no tab is left without a panel to open. The Entry panel is not made
 * this way: it is mounted for as long as the workspace is open, so the paste box keeps what was typed into it.
 */
function TabPanel({ id, shown, children }: { id: WorkspaceTab; shown: boolean; children: ReactNode }) {
  return (
    <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} hidden={!shown}>
      {shown ? children : null}
    </div>
  );
}

export function MatterWorkspace(p: MatterWorkspaceProps) {
  const [initial, setInitial] = useState<DraftRecord | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  // {} opens the Entry tab, and so does every draft: the advocate starts at the text they pasted.
  const [tab, setTab] = useState<WorkspaceTab>('entry');
  // A body that cannot be read has no form, so it has no tab list either.
  const [unreadable, setUnreadable] = useState(false);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Arrow keys, Home and End move inside the tab list; only the current tab is a tab stop.
  const moveTab = (event: KeyboardEvent<HTMLDivElement>): void => {
    const index = TABS.findIndex((entry) => entry.id === tab);
    const next = tabIndexOf(event.key, index, TABS.length);
    if (next === null) return;
    const target = TABS[next];
    if (target === undefined) return;
    event.preventDefault();
    setTab(target.id);
    tabRefs.current[target.id]?.focus();
  };

  // A tab opened by a press on a tab, on Send or on "Open annexures" takes the focus, so a keyboard user is never
  // thrown back to the top of the document. Nothing is focused when a draft is first drawn, so opening one leaves the
  // focus where the advocate put it.
  const showTab = useCallback((next: WorkspaceTab): void => {
    setTab(next);
    tabRefs.current[next]?.focus();
  }, []);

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
      {unreadable ? null : (
      <div role="tablist" aria-label="Workspace" style={barStyle} onKeyDown={moveTab}>
        {TABS.map((entry) => (
          <button
            key={entry.id}
            ref={(el) => {
              tabRefs.current[entry.id] = el;
            }}
            id={`tab-${entry.id}`}
            type="button"
            role="tab"
            aria-selected={tab === entry.id}
            aria-controls={`panel-${entry.id}`}
            tabIndex={tabStop(tab === entry.id)}
            onClick={() => showTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>
      )}

      {loadFailed ? <p role="alert">This draft could not be read. Try again.</p> : null}
      {loadFailed || initial !== null ? null : <p role="status">Opening draft…</p>}
      {initial === null ? null : (
        <WorkspaceBody key={initial.meta.id} props={p} initial={initial} tab={tab} onTab={showTab}
          onUnreadable={setUnreadable} />
      )}
    </section>
  );
}

const WorkspaceBody = ({ props: p, initial, tab, onTab, onUnreadable }: { props: MatterWorkspaceProps;
  initial: DraftRecord; tab: WorkspaceTab; onTab(next: WorkspaceTab): void; onUnreadable(unreadable: boolean): void }) => {
  const { draftId, store, deviceId, templates, relayBaseUrl, getIdToken, accountKey, fetchImpl, now, newId, onRelayCall, onClose }
    = p;
  const setTab = onTab;

  const [document, setDocument] = useState<DocumentId>('petition');
  const [contradictions, setContradictions] = useState<Contradiction[]>([]);
  const [previewStale, setPreviewStale] = useState(false);
  const [closeUnsaved, setCloseUnsaved] = useState(false);

  // One memory-only cache for this workspace: judgment text never reaches the store.
  const cacheRef = useRef(createJudgmentCache({ maxEntries: 8 }));

  const onRelayCallRef = useRef(onRelayCall);
  onRelayCallRef.current = onRelayCall;
  const tokenRef = useRef(getIdToken);
  tokenRef.current = getIdToken;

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

  useEffect(() => () => {
    abortRef.current?.abort();
    bindingRef.current?.close();
  }, []);

  const model = useMemo(() => {
    const inner = createModelClient({ baseUrl: relayBaseUrl, getIdToken: () => binding.token(), fetchImpl: guardedFetch });
    return {
      call: async (body: Parameters<typeof inner.call>[0]) => {
        const result = await inner.call(body);
        onRelayCallRef.current();
        return result;
      },
    };
  }, [relayBaseUrl, guardedFetch, binding]);

  const ik = useMemo(() => {
    const inner = createIkClient({ baseUrl: relayBaseUrl, getIdToken: () => binding.token(), fetchImpl: guardedFetch });
    const wrap = <T,>(call: () => Promise<T>): Promise<T> => call().then((result) => {
      onRelayCallRef.current();
      return result;
    });
    return {
      search: (body: Parameters<typeof inner.search>[0]) => wrap(() => inner.search(body)),
      meta: (body: Parameters<typeof inner.meta>[0]) => wrap(() => inner.meta(body)),
      doc: (body: Parameters<typeof inner.doc>[0]) => wrap(() => inner.doc(body)),
      fragment: (body: Parameters<typeof inner.fragment>[0]) => wrap(() => inner.fragment(body)),
    };
  }, [relayBaseUrl, guardedFetch, binding]);

  const draftingCore = useMemo(() => ({
    buildMaskMapFromParties, maskDeep, unmaskDeep, findUnmasked, buildSectionRequest,
    parseSectionOutput, parseExtractOutput, enforceGrounding, groundExtraction,
    validateCiteMarkers, stripUnlisted, appendRevision, catalogue: SECTION_CATALOGUE,
  }), []);

  const checksCore = useMemo(() => ({
    citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
    parseSupportOutput, maskDeep, buildMaskMapFromParties, findUnmasked,
  }), []);

  const autosave = useMatterAutosave({ store, deviceId, draftId, initial, now, newId });
  const matter = autosave.matter;
  const template = useMemo(() => templateOf(templates, matter.templateId), [templates, matter.templateId]);
  // The paper choice lives in DraftMeta, so it follows the draft and is never lost by a tab change.
  const [paperSize, setPaperSize] = useState<PaperSize>(initial.meta.paperSize);
  const [backupNote, setBackupNote] = useState(false);
  const { unreadable } = autosave;
  // The tab list lives above this body, so the workspace is told when there is no form to show.
  useEffect(() => {
    onUnreadable(unreadable);
  }, [unreadable, onUnreadable]);

  // A model answer changes the body only while this workspace is still open and still on its own account: the drafting
  // hook writes through editLine below, which is the same rule for the same reason.

  // The drafting hook reads passage text from the authorities hook and the authorities hook
  // needs none of the drafting state, so a ref carries the lookup without a second fetch.
  const passageLookup = useRef<Authorities | null>(null);

  const drafting = useDrafting({
    matterId: draftId,
    matter,
    template,
    runSectionFn: runSection,
    runExtractFn: runExtract,
    core: draftingCore,
    client: model,
    deps: { build: buildOutgoing, now, newId },
    passageText: (authorityId, passageId) => passageLookup.current?.passageFor(authorityId, passageId) ?? null,
    passageState: (authorityId, passageId) => passageLookup.current?.passageStateOf(authorityId, passageId) ?? 'unread',
    // The version whose words are on screen is the one an answer is written into, and a body for this workspace may
    // only be written while its own account still holds the token.
    currentLine: () => autosave.currentLine(),
    editLine: async (line, change) => (binding.token() === null ? 'gone' : autosave.editLine(line, change)),
    refreshMe: onRelayCall,
    signal,
  });

  const authorities = useAuthorities({
    matterId: draftId,
    matter,
    ik,
    model,
    build: buildOutgoing,
    core: checksCore,
    runChecksFn: runChecks,
    cache: cacheRef.current,
    now,
    newId,
    editWith: autosave.editWith,
    refreshMe: onRelayCall,
    // The local checks run when the tab opens; the paid one only on a press. Close or an account change stops both.
    active: tab === 'authorities',
    signal,
  });
  // A marked passage is resolved by authority and passage id: a first draft has no citation to look it up by.
  passageLookup.current = authorities;

  const edit = useCallback((next: MatterBodyV1): void => {
    autosave.edit(next);
  }, [autosave]);

  const registerNames = matter.parties.flatMap((party) => [party.name, ...party.aliases]);
  const maskMap = useMemo(() => buildMaskMapFromParties(matter.parties), [matter.parties]);
  const orderText = matter.impugnedOrder?.text ?? '';
  const maskSource = `${orderText}\n\n${matter.bareFacts}`;
  const preview = useMemo(() => previewMask(maskSource, maskMap), [maskSource, maskMap]);
  const suggestedNotInRegister = useMemo(() => {
    const known = new Set(registerNames.map((name) => name.toLowerCase()));
    return suggestNames(maskSource).filter((name) => !known.has(name.toLowerCase()));
  }, [maskSource, registerNames]);

  // The words of a registered name that each preview still shows, so the advocate can hide one before sending.
  const visibleInPreview = useMemo(() => visibleNameParts(preview.masked, matter.parties),
    [preview.masked, matter.parties]);
  const visibleInSend = useMemo(() => (drafting.preview === null ? []
    : visibleNameParts(drafting.preview.json, matter.parties)), [drafting.preview, matter.parties]);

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

  // One rule labels an annexure everywhere: the same function the list uses, over every text the two documents print
  // and every text the advocate typed. While no text refers to a label, the list is numbered in its order; once one
  // does, a label stays with its annexure, so a move changes the order of the list and of the index and never a number.
  const annexureLabelOf = useMemo(
    () => annexureLabelMaker(template.annexure.pattern, formatNumber, template.annexure.style),
    [template],
  );
  const annexureRefs = useMemo(() => annexureReferences(matter, annexureLabelOf),
    [matter, annexureLabelOf]);
  // Every number this matter ever used, also those of annexures that were removed: none is given to another paper.
  const annexureUsed = Math.max(matter.annexureNumberUsed ?? 0, highestNumber(matter.annexures, annexureLabelOf));
  const labelledAnnexures = useMemo(() => annexuresToRead(matter.annexures, annexureRefs, annexureLabelOf, annexureUsed),
    [matter.annexures, annexureRefs, annexureLabelOf, annexureUsed]);
  // The file prints the numbers the list shows, also for an old draft whose labels were never stored.
  const printedMatter = useMemo(() => labelledAnnexures === matter.annexures ? matter
    : { ...matter, annexures: labelledAnnexures }, [matter, labelledAnnexures]);

  const labels = useMemo(() => {
    const groups = numberingInput(matter, document, template);
    return new Map(numberGroups(groups).map((entry) => [entry.id, entry.label]));
  }, [matter, document, template]);

  // A pending write is flushed first, so the paper change never races the autosave for the same versions.
  const onPaperSize = useCallback((paper: PaperSize): void => {
    setPaperSize(paper);
    void (async (): Promise<void> => {
      await autosave.flush();
      try {
        const id = autosave.recordId();
        const fresh = await store.get(id);
        if (fresh === null || fresh.meta.deleted) return;
        const next: DraftRecord = { ...fresh, meta: bumpVersion({ ...fresh.meta, paperSize: paper }, deviceId, now()) };
        await store.replaceIf(id, { ...fresh.meta.versions }, next);
      } catch {
        // A refused paper write leaves the draft as it was; autosave rebases the next edit onto fresh.
      }
    })();
  }, [autosave, store, deviceId, now]);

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
        }], annexureRefs, annexureLabelOf, annexureUsed).annexures,
      }),
    });
  }, [edit, matter, annexureRefs, annexureLabelOf, annexureUsed, newId]);

  const importer = useImport({ onKeep: onKeepImport });

  const exporter = useExport({
    matter: printedMatter, title: initial.meta.title, labels, documentId: document, onDocument: setDocument,
    paperSize, onPaperSize, citationGate: authorities.gate, importPending: importer.open,
    now, newId, onBackup: () => setBackupNote(true),
  });

  const renderText = useCallback((text: string): string => resolveCrossRefLabels(text, labels).text, [labels]);

  const baseParagraphs = useCallback((occurrence: { paragraphId: string }): string[] => {
    const paragraph = allParagraphs(matter).find((entry) => entry.id === occurrence.paragraphId);
    return paragraph === undefined ? [] : [renderText(paragraph.text)];
  }, [matter, renderText]);

  const onAnswerQuestion = useCallback((id: string, answer: string): void => {
    edit(answerQuestion(matter, id, answer, now(), newId));
  }, [edit, matter, now, newId]);

  const onDismissQuestion = useCallback((id: string): void => {
    edit({
      ...matter,
      questions: matter.questions.map((question) => question.id !== id ? question : {
        ...question, status: 'dismissed' as const,
      }),
    });
  }, [edit, matter]);

  const onSelectRevision = useCallback((sectionId: SectionId, rev: number): void => {
    const draft = matter.sections[sectionId];
    if (draft === undefined) return;
    edit({ ...matter, sections: { ...matter.sections, [sectionId]: { ...draft, currentRev: rev, status: 'drafted' } } });
  }, [edit, matter]);

  const onApproveSection = useCallback((sectionId: SectionId): void => {
    const draft = matter.sections[sectionId];
    if (draft === undefined) return;
    edit({ ...matter, sections: { ...matter.sections, [sectionId]: { ...draft, status: 'approved' } } });
  }, [edit, matter]);

  const onSetBasis = useCallback((sectionId: SectionId, paragraphId: string | null, basis: Basis): void => {
    const draft = matter.sections[sectionId];
    if (draft === undefined) return;
    edit({
      ...matter,
      sections: {
        ...matter.sections,
        [sectionId]: {
          ...draft,
          revisions: draft.revisions.map((revision) => revision.rev !== draft.currentRev ? revision : {
            ...revision,
            paragraphs: revision.paragraphs.map((paragraph) =>
              (paragraphId === null ? paragraph.basis === null : paragraph.id === paragraphId) ? { ...paragraph, basis } : paragraph),
          }),
        },
      },
    });
  }, [edit, matter]);

  const onAnalyzeContradictions = useCallback((): void => {
    setContradictions(findContradictions(matter, template, newId));
  }, [matter, template, newId]);

  const onAddName = useCallback((name: string): void => {
    edit({
      ...matter,
      parties: [...matter.parties, {
        id: newId(), role: 'other_person', order: matter.parties.length + 1, name, aliases: [], description: '',
      }],
    });
  }, [edit, matter, newId]);

  const runExtraction = useCallback((): void => {
    void drafting.extract();
  }, [drafting]);

  // Close waits for the flush. It answers true only when the newest text is stored.
  const close = useCallback((): void => {
    setCloseUnsaved(false);
    void autosave.flush().then((stored) => {
      if (stored === false) setCloseUnsaved(true);
      else onClose();
    });
  }, [autosave, onClose]);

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

  const notice = autosave.notice ?? drafting.error ?? authorities.checksError;
  const viewerEntry = authorities.viewer.authorityId === null ? null
    : authorities.entries.find((entry) => entry.authority.id === authorities.viewer.authorityId) ?? null;
  const matterContradictions = contradictions.length === 0 ? findContradictions(matter, template, newId) : contradictions;

  // A body this app cannot read is never opened as a blank form and never written over.
  if (unreadable) {
    return (
      <div style={sectionStyle}>
        <div style={barStyle}>
          <h1 id="workspace-heading" className="view-heading" style={titleStyle}>{initial.meta.title}</h1>
          <button type="button" onClick={onClose}>Close</button>
        </div>
        <p role="alert" style={noticeStyle}>
          This draft was saved in a form this version cannot read. It is left exactly as it is and cannot be edited
          here. Update the app, or open another draft.
        </p>
        {autosave.conflictCopyId === null ? null : (
          <p role="status" style={noticeStyle}>
            The words you typed here that were not saved yet are kept in a draft of their own. Its title ends in
            &quot;(conflict copy)&quot;.
          </p>
        )}
      </div>
    );
  }

  return (
    <div style={sectionStyle}>
      <div style={barStyle}>
        <h1 id="workspace-heading" className="view-heading" style={titleStyle}>{initial.meta.title}</h1>
        <button type="button" onClick={close}>Close</button>
        {/* The indicator keeps its space, so the page never shifts under a click while a save runs. */}
        <span role="status" style={{ visibility: autosave.saving ? 'visible' : 'hidden' }}>Saving…</span>
      </div>

      {closeUnsaved ? (
        <div role="alert" style={noticeStyle}>
          <p style={{ margin: '0 0 8px' }}>{CLOSE_UNSAVED}</p>
          <div style={barStyle}>
            <button type="button" onClick={close}>Try again</button>
            <button type="button" onClick={onClose}>Close without saving the last change</button>
          </div>
        </div>
      ) : null}

      {notice !== null ? <p role="alert" style={noticeStyle}>{notice}</p> : null}
      {/* What the last call brought, in words: seen and read out whatever tab is shown. The next action clears it. */}
      {/* The line stays mounted: some screen readers stay silent when a region appears together with its words. */}
      <p role="status" aria-label="Result of the last request" style={drafting.status === null ? statusEmptyStyle : statusStyle}>{drafting.status ?? ''}</p>
      {autosave.movedToCopy ? (
        <p role="status" style={noticeStyle}>
          This draft was deleted elsewhere. Your text was kept as a new draft, and you are working in that one.
        </p>
      ) : null}
      {autosave.conflictCopyId !== null ? (
        <p role="status" style={noticeStyle}>
          This draft changed elsewhere. Your version was kept as a conflict copy, and you are now on the newer one.
        </p>
      ) : null}

      {/* Mounted even while another tab is shown: the paste box keeps what was typed into it. */}
      <div role="tabpanel" id="panel-entry" aria-labelledby="tab-entry" hidden={tab !== 'entry'}>
        <div>
          <PasteEntry
            orderText={orderText}
            bareFacts={matter.bareFacts}
            suggestedNames={suggestedNotInRegister}
            registerHasParty={matter.parties.length > 0}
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
            onSubmit={() => { setPreviewStale(false); setTab('preview'); }}
            onRefreshPreview={() => { setPreviewStale(false); setTab('preview'); }}
            busy={drafting.extracting}
          />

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

          <Interview
            answers={matter.interview}
            mode={matter.entryMode}
            onModeChange={(mode) => edit({ ...matter, entryMode: mode })}
            onAnswer={(answer) => edit({
              ...matter,
              interview: [...matter.interview.filter((entry) => entry.key !== answer.key), answer],
            })}
            stay={matter.stay}
            onStayChange={(stay) => edit({ ...matter, stay })}
          />

          <PartyRegister parties={matter.parties} onChange={(parties) => edit({ ...matter, parties })} />

          <CaseDetails details={matter.caseDetails ?? {}} onChange={(caseDetails) => edit({ ...matter, caseDetails })} />

          <AnnexureList
            annexures={labelledAnnexures}
            onChange={(annexures, numberedAgain) => {
              const next = numberAnnexures(annexures, annexureRefs, annexureLabelOf, annexureUsed).annexures;
              const inList = highestNumber(next, annexureLabelOf);
              edit({ ...matter, annexures: next,
                annexureNumberUsed: numberedAgain === true ? inList : Math.max(annexureUsed, inList) });
            }}
            template={template}
            references={annexureRefs}
            used={annexureUsed}
          />

          <FactsAndDates
            facts={matter.facts}
            chronology={matter.chronology}
            contradictions={matterContradictions}
            onChange={(change) => {
              const facts = change.facts ?? matter.facts;
              const chronology = change.chronology ?? matter.chronology;
              // A fact whose words moved, and a fact that is no longer in the list: a paragraph that rests on
              // either is resting on text that is not there any more, so the sections that use it go out of date.
              const changedIds = change.facts === undefined ? [] : [
                ...facts
                  .filter((fact) => !matter.facts.some((old) => old.id === fact.id && old.text === fact.text))
                  .map((fact) => fact.id),
                ...matter.facts.filter((old) => !facts.some((fact) => fact.id === old.id)).map((old) => old.id),
              ];
              const next = { ...matter, facts, chronology };
              edit(changedIds.length === 0 ? next : markStale(next, changedIds, 'a fact changed'));
            }}
          />
        </div>
      </div>

      <TabPanel id="preview" shown={tab === 'preview'}>
        <MaskPreview
          preview={preview}
          suggestedNotInRegister={suggestedNotInRegister}
          visibleParts={visibleInPreview}
          parties={matter.parties}
          onHidePart={onHideNamePart}
          onConfirm={runExtraction}
          onCancel={() => setTab('entry')}
          onAddName={onAddName}
          onRefresh={() => setPreviewStale(false)}
        />
      </TabPanel>

      <TabPanel id="sections" shown={tab === 'sections'}>
        <div>
          {/* The preview of the exact body that will be sent; nothing goes out before "Confirm and send". */}
          {drafting.preview !== null ? (
            <SendPreview
              json={drafting.preview.json}
              outOfDate={drafting.previewOutOfDate}
              busy={drafting.busy !== null || drafting.extracting}
              busyReason={drafting.busyReason}
              omitted={drafting.preview.omitted}
              visibleParts={visibleInSend}
              parties={matter.parties}
              onHidePart={onHideNamePart}
              onConfirm={() => void drafting.confirmSend()}
              onCancel={drafting.cancelPreview}
              onRefresh={drafting.refreshPreview}
            />
          ) : null}
          <SectionsScreen
            catalogue={SECTION_CATALOGUE}
            document={document}
            onDocument={setDocument}
            sections={matter.sections}
            labels={labels}
            render={renderText}
            baseParagraphs={baseParagraphs}
            busy={drafting.busy}
            error={drafting.error}
            instructions={drafting.instructions}
            onGenerate={drafting.generate}
            onRevise={drafting.revise}
            onInstruction={drafting.setInstruction}
            onSelectRevision={onSelectRevision}
            onApprove={onApproveSection}
            onAnalyzeContradictions={onAnalyzeContradictions}
            onSetBasis={onSetBasis}
          />
        </div>
      </TabPanel>

      <TabPanel id="questions" shown={tab === 'questions'}>
        {/* A panel's own heading: the level under the draft's name is never skipped. */}
        <h2 style={titleStyle}>Questions</h2>
        <QuestionsPanel
          questions={matter.questions}
          contradictions={matterContradictions}
          limit={null}
          onAnswer={onAnswerQuestion}
          onDismiss={onDismissQuestion}
        />
      </TabPanel>

      <TabPanel id="authorities" shown={tab === 'authorities'}>
        <div style={sectionStyle}>
          <AuthoritiesPanel
            entries={authorities.entries}
            attribution={authorities.attribution}
            onSearch={authorities.search}
            onAddHit={authorities.addHit}
            onAddLink={authorities.addLink}
            onRemove={authorities.removeAuthority}
            onOpen={authorities.open}
          />

          {viewerEntry !== null ? (
            <JudgmentViewer
              authority={viewerEntry.authority}
              text={authorities.viewer.text}
              status={authorities.viewer.status}
              passages={viewerEntry.passages}
              attribution={authorities.attribution}
              onMark={(start, end) => authorities.mark(viewerEntry.authority.id, start, end)}
              onRemovePassage={(id) => authorities.removePassage(viewerEntry.authority.id, id)}
              onRetry={() => authorities.open(viewerEntry.authority.id)}
            />
          ) : null}

          <div style={barStyle}>
            <button type="button" onClick={runChecksNow} disabled={checkBusy}>Check citations</button>
          </div>

          <CitationCheckPanel
            checks={authorities.checks}
            status={overallStatus}
            states={authorities.states}
            passageText={authorities.passageText}
            gate={authorities.gate}
            hasLocatableText={authorities.hasLocatableText}
            onConfirm={authorities.onConfirm}
            onRecheck={authorities.onRecheck}
            busy={checkBusy}
            onCheckSupport={(key) => { void authorities.checkSupport(key); }}
            onCheckAll={() => { void authorities.checkAll(); }}
            supportPreview={authorities.supportPreview}
            supportBusy={authorities.supportBusy}
          />
        </div>
      </TabPanel>

      <TabPanel id="export" shown={tab === 'export'}>
        <div style={sectionStyle}>
          <ExportPanel
            documentId={exporter.documentId}
            onDocument={exporter.onDocument}
            paperOptions={exporter.paperOptions}
            paperSize={exporter.paperSize}
            onPaperSize={exporter.onPaperSize}
            gate={exporter.gate}
            gateText={exporter.gateText}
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
          />

          <AnnexureCheckPanel
            report={exporter.report}
            statusText={messageFor}
            defects={exporter.defects}
            onOpenAnnexures={() => setTab('entry')}
          />

          {exporter.usedFallback ? <p role="status">{messageFor('template_fallback')}</p> : null}
          {backupNote ? (
            <p role="status">Back up from the Backup view before you clear this browser. Nothing leaves this device.</p>
          ) : null}
        </div>
      </TabPanel>
    </div>
  );
};

/** The contract names the factory; the component is the same function. */
export const createMatterWorkspace = MatterWorkspace;
