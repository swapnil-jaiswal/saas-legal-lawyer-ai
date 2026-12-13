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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import type { IsoDate, DeviceId, DraftMeta, DraftRecord, IsoDateTime, PaperSize } from '@arzi/core/types';
import type { Basis, Contradiction, DocumentId, MatterBodyV1, Party, SectionId } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE, type CourtTemplate } from '@arzi/core/template';
import { appendRevision, buildSectionRequest } from '@arzi/core/sections';
import { formatNumber, resolveCrossRefLabels } from '@arzi/core/numbering';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { catalogueOf } from '@arzi/core/doctypeRegistry';
import { definitionFor } from '@arzi/core/buildDocument';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { dateFieldsView } from '@arzi/core/dateFields';
import { translate } from '@arzi/core/i18n';
import { citesForScreen } from '@arzi/core/screenCites';
import type { UiLang } from '@arzi/core/signaturesNext';
import { createUiLanguageStore } from '../lib/uiLanguage';
import type { T } from '../contractNext';
import { paragraphLabels } from '@arzi/core/paragraphLabels';
import { findContradictions } from '@arzi/core/consistency';
import { answerQuestion, markStale } from '@arzi/core/matterOps';
import { annexureLabelMaker, annexureReferences, annexuresToRead, highestNumber, numberAnnexures } from '@arzi/core/annexures';
import { buildMaskMap, buildMaskMapFromParties, compareForm, findUnmasked, mask, maskDeep, previewMask, suggestNames, unmaskDeep, visibleNameParts } from '@arzi/core/masking';
import { addHiddenWord, hiddenWordsOf, realParties, removeHiddenWord, suggestPlaces, withRealParties } from '@arzi/core/hiddenWords';
import type { HideProblem } from '@arzi/core/hiddenWords';
import type { ImportResult } from '@arzi/core/export';
import { enforceGrounding, groundExtraction, parseExtractOutput, parseSectionOutput, parseSupportOutput } from '@arzi/core/grounding';
import { compareQuotation, stripUnlisted, validateCiteMarkers } from '@arzi/core/citations';
import { citeOccurrences, identityFromMeta, overallStatus, propositionFor } from '@arzi/core/checks';
import { extractQuotations } from '@arzi/core/quotation';
import { bumpVersion } from '@arzi/core/drafts';
import type { BuildOutgoing, CallResult, DraftStore } from '../contract';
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
import type { DocumentChoice } from '../features/sections/SectionsScreen';
import { DateFieldsPanel } from '../features/doctype/DateFieldsPanel';
import { FilingChecklistPanel } from '../features/doctype/FilingChecklistPanel';
import { SendPreview } from '../features/sections/SendPreview';
import { QuestionsPanel } from '../features/questions/QuestionsPanel';
import { AuthoritiesPanel } from '../features/authorities/AuthoritiesPanel';
import { JudgmentViewer } from '../features/authorities/JudgmentViewer';
import { CitationCheckPanel } from '../features/authorities/CitationCheckPanel';
import { ExportPanel } from '../features/export/ExportPanel';
import { DownloadAction, ExportChecks, ExportLayoutNote, PaperField } from '../features/export/ExportChecks';
import { AnnexureCheckPanel } from '../features/export/AnnexureCheckPanel';
import { ImportPanel } from '../features/matter/ImportPanel';
import { allParagraphs } from './matterBody';
import { useMatterAutosave } from './useMatterAutosave';
import { readMatter } from './matterBody';
import { useDrafting } from './useDrafting';
import { useAuthorities } from './useAuthorities';
import { useExport } from './useExport';
import type { ExportState } from './useExport';
import { useImport } from './useImport';
import type { Authorities } from './useAuthorities';
import { createAccountBinding } from './accountBinding';
import { tabIndexOf, tabStop } from './tabKeys';
import { browserDownload, createExportDeps } from './exportDeps';
import { buildDocxParts } from '../export/docxXml';
import { languageSettingsFor } from '@arzi/core/draftLanguage';
import type { DraftPageSettings, PageSetLibrary } from '@arzi/core/pageFormat';
import { EMPTY_PAGE_SET_LIBRARY } from '@arzi/core/pageFormat';
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate';
import { DEFAULT_COURT_TEMPLATE_ID, COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import {
  effectivePageValues, readDraftPageSettings, setOwnPageValue, withDraftPageSettings,
} from '@arzi/core/pageSets';
import { DraftPagePanel } from '../features/pages/DraftPagePanel';
import type { CaseDocument } from '@arzi/core/document';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';

export type WorkspaceTab = 'entry' | 'preview' | 'sections' | 'questions' | 'authorities' | 'export';

/**
 * A word the advocate hid is never a party: the real parties keep their own order numbers, which decide their tokens,
 * and the hidden words come after them with numbers of their own.
 */
/** Every name, alias and hidden word of a register, as the advocate typed it. */
const typedNames = (parties: readonly Party[]): string[] =>
  parties.flatMap((party) => [party.name, ...party.aliases]).map((name) => name.trim()).filter((name) => name !== '');
/** Every name the mask map of a register hides, in the form names are compared in. */
const maskedNames = (parties: readonly Party[]): string[] =>
  buildMaskMapFromParties([...parties]).entries.map((entry) => compareForm(entry.original));
const highestOrder = (parties: readonly Party[]): number =>
  parties.reduce((highest, party) => Math.max(highest, party.order), 0);
const realFirstThenHidden = (real: readonly Party[], hidden: readonly Party[]): Party[] =>
  [...real, ...hidden.map((party, index) => ({ ...party, order: highestOrder(real) + index + 1 }))];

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
  newId(): string;
  onRelayCall(): void;
  onClose(): void;
  /**
   * The interface language the app is showing at this moment. A change of it reaches every screen of the open draft
   * at once, without closing and reopening the draft. Absent: the language this browser kept when the draft opened.
   */
  uiLang?: UiLang;
}

// Every tab keeps its key, not its words: the bar is drawn in the interface language.
const TABS: readonly { id: WorkspaceTab; labelKey: string }[] = [
  { id: 'entry', labelKey: 'workspace.tab.entry' },
  { id: 'preview', labelKey: 'workspace.tab.preview' },
  { id: 'sections', labelKey: 'workspace.tab.sections' },
  { id: 'questions', labelKey: 'workspace.tab.questions' },
  { id: 'authorities', labelKey: 'workspace.tab.authorities' },
  { id: 'export', labelKey: 'workspace.tab.export' },
];

const barStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12, alignItems: 'center' };
const noticeStyle: CSSProperties = { margin: '0 0 12px', color: '#a33', overflowWrap: 'anywhere' };
const statusStyle: CSSProperties = { margin: '0 0 12px', overflowWrap: 'anywhere' };
const statusEmptyStyle: CSSProperties = { margin: 0, height: 0 };
const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, overflowWrap: 'anywhere' };
const pageToggleStyle: CSSProperties = { minHeight: 44, maxWidth: '100%', padding: '0 12px', fontSize: 16, overflowWrap: 'anywhere' };
// A title with no space to break at must not widen the page on a phone.
const titleStyle: CSSProperties = { margin: 0, maxWidth: '100%', minWidth: 0, overflowWrap: 'anywhere', wordBreak: 'break-word' };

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
const documentsFor = (docType: DocumentId, t: T): readonly DocumentChoice[] => {
  if (docType === 'petition') return V1_DOCUMENT_KEYS.map((entry) => ({ id: entry.id, label: t(entry.labelKey) }));
  const definition = definitionFor(docType);
  return definition === null ? [] : [{ id: definition.id, label: definition.title }];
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
 * The document type a stored record names, from its meta or, when the meta names none, from its body. A record made
 * before a type was chosen holds neither, and that is the version 1 petition.
 */
const storedDocType = (record: DraftRecord): string | undefined => {
  const meta = record.meta.docType;
  if (meta !== undefined && meta !== '') return meta;
  const body = record.body.docTypeId;
  return typeof body === 'string' && body !== '' ? body : undefined;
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

/**
 * The Export screen of a draft whose type is not a version 1 document. It is the same set of steps as the version 1
 * panel, without the document switch (the type is fixed when the draft is made): the gate of that type's own required
 * sections, the paper choice, the file name preview and the one Download. The checks, the paper control, the note on a
 * layout nobody has confirmed and Download are the parts both panels draw, so the two screens read alike.
 */
function DocTypeExport({ t, definition, exporter }: { t: T; definition: DocTypeDefinition; exporter: ExportState }) {
  return (
    <div style={sectionStyle}>
      <h2 style={{ fontSize: 16, margin: '0 0 6px' }}>{t('workspace.export.heading')}</h2>
      <p style={{ margin: '0 0 12px', overflowWrap: 'anywhere' }}>
        {t('doctype.label')}: <strong>{definition.title}</strong>
        {definition.confirmed ? null : ` — ${t('doctype.unconfirmed')}`}
      </p>

      <PaperField
        id="doctype-paper"
        label={t('workspace.export.paper_size')}
        value={exporter.paperSize}
        options={exporter.paperOptions}
        customPaper={exporter.customPaper}
        disabled={exporter.busy}
        onPaperSize={exporter.onPaperSize}
      />

      <section aria-labelledby="doctype-checks-heading" style={{ marginBottom: 20 }}>
        <h2 id="doctype-checks-heading" style={{ fontSize: 16, margin: '0 0 6px' }}>
          {t('workspace.export.checks_heading')}
        </h2>
        <ExportChecks gate={exporter.gate} gateText={exporter.gateText} />
        {exporter.gate.canExport ? null : (
          <p style={{ margin: '6px 0 0' }}>
            {t('workspace.export.blocked_note')}
          </p>
        )}
      </section>

      {exporter.unconfirmed.length === 0 ? null : (
        <div style={{ marginBottom: 20 }}>
          <ExportLayoutNote
            unconfirmed={exporter.unconfirmed}
            templateName={exporter.templateName}
            templateRevision={exporter.templateRevision}
          />
        </div>
      )}

      <p style={{ margin: '0 0 6px', overflowWrap: 'anywhere' }}>{exporter.indexNote}</p>
      <p style={{ margin: '0 0 12px', overflowWrap: 'anywhere' }}>
        {t('workspace.export.file_name')} {exporter.fileNamePreview}
      </p>
      <p style={{ margin: '0 0 12px' }}>
        <button type="button" onClick={exporter.onBackup}>{t('workspace.export.backup_first')}</button>
      </p>
      <div style={{ margin: '0 0 12px' }}>
        <DownloadAction canExport={exporter.gate.canExport} busy={exporter.busy} onExport={exporter.onExport} />
      </div>
      {exporter.lastExportAt === null ? null : (
        <p style={{ margin: '0 0 6px' }}>{t('workspace.export.last_export', { when: exporter.lastExportAt })}</p>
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

// The day the advocate's own clock shows at this instant, as the tracker reads it: just after midnight in India the
// UTC day is still the day before, and a date typed for today must not read as a later one.
const localDay = (at: IsoDateTime): IsoDate => {
  const day = new Date(at);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${String(day.getFullYear())}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
};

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

  // A record whose type this build has no definition for has no screens to switch between: the body says so in words
  // and the tab list is not drawn at all. The type is read from the meta, or from the body when the meta names none:
  // a synced or hand-written record may hold a type the meta never carries.
  const known = initial === null || storedDocType(initial) === undefined || definitionFor(storedDocType(initial) ?? '') !== null;

  return (
    <section style={sectionStyle}>
      {unreadable || !known ? null : (
      <div role="tablist" aria-label={t('workspace.label')} style={barStyle} onKeyDown={moveTab}>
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
            {t(entry.labelKey)}
          </button>
        ))}
      </div>
      )}

      {loadFailed ? (
        <>
          <p role="alert">{t('workspace.load_failed')}</p>
          <button type="button" onClick={p.onClose}>{t('workspace.close')}</button>
        </>
      ) : null}
      {loadFailed || initial !== null ? null : <p role="status">{t('workspace.opening')}</p>}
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

  const [contradictions, setContradictions] = useState<Contradiction[]>([]);
  const [previewStale, setPreviewStale] = useState(false);
  const [closeUnsaved, setCloseUnsaved] = useState(false);

  // One memory-only cache for this workspace: judgment text never reaches the store.
  const cacheRef = useRef(createJudgmentCache({ maxEntries: 8 }));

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
  const langRef = useRef(uiLang);
  langRef.current = uiLang;
  const ifCurrent = useCallback(async <T,>(body: object, send: () => Promise<CallResult<T>>): Promise<CallResult<T>> => {
    const names = madeWith.current.get(body);
    if (names !== undefined && await registerIsCurrent.current(names)) {
      const result = await send();
      onRelayCallRef.current();
      return result;
    }
    return { ok: false, status: 0, code: 'unmasked_name', message: translate(langRef.current, 'workspace.msg.register_moved'),
      retryable: true };
  }, []);

  const model = useMemo(() => {
    const inner = createModelClient({ baseUrl: relayBaseUrl, getIdToken: () => binding.token(), fetchImpl: guardedFetch });
    return { call: (body: Parameters<typeof inner.call>[0]) => ifCurrent(body, () => inner.call(body)) };
  }, [relayBaseUrl, guardedFetch, binding, ifCurrent]);

  const ik = useMemo(() => {
    const inner = createIkClient({ baseUrl: relayBaseUrl, getIdToken: () => binding.token(), fetchImpl: guardedFetch });
    const wrap = <T,>(call: () => Promise<T>): Promise<T> => call().then((result) => {
      onRelayCallRef.current();
      return result;
    });
    return {
      search: (body: Parameters<typeof inner.search>[0]) => ifCurrent(body, () => inner.search(body)),
      meta: (body: Parameters<typeof inner.meta>[0]) => wrap(() => inner.meta(body)),
      doc: (body: Parameters<typeof inner.doc>[0]) => wrap(() => inner.doc(body)),
      fragment: (body: Parameters<typeof inner.fragment>[0]) => ifCurrent(body, () => inner.fragment(body)),
    };
  }, [relayBaseUrl, guardedFetch, binding, ifCurrent]);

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
  const patchMeta = useCallback((written: DraftRecord): void => {
    if (metaWriting.current) {
      metaAgain.current = true;
      return;
    }
    const wanted = metaWanted.current;
    if ((wanted.docType === null || written.meta.docType === wanted.docType)
      && (written.meta.court ?? '') === wanted.court) return;
    metaWriting.current = true;
    void (async () => {
      try {
        // Three rounds at most: one read and one write per round, and a further round only when a change landed while
        // that write ran. A refused write ends the loop; the next save writes the fields again, as before.
        for (let round = 0; round < 3; round += 1) {
          metaAgain.current = false;
          const fresh = await store.get(draftId);
          if (fresh === null || fresh.meta.deleted) return;
          const want = metaWanted.current;
          const patch: Partial<DraftMeta> = {};
          if (want.docType !== null && fresh.meta.docType !== want.docType) patch.docType = want.docType;
          if ((fresh.meta.court ?? '') !== want.court) patch.court = want.court;
          if (Object.keys(patch).length === 0) return;
          const stored = await store.replaceIf(draftId, { ...fresh.meta.versions },
            { ...fresh, meta: bumpVersion({ ...fresh.meta, ...patch }, deviceId, now()) });
          // A refused write means the record moved on under us: the next round reads it again and patches that one.
          // Otherwise a round follows only when a change landed while this write ran.
          if (stored && !metaAgain.current) return;
        }
      } catch {
        // The draft body is what matters; the tracker's fields are written again at the next save.
      } finally {
        metaWriting.current = false;
      }
    })();
  }, [store, draftId, deviceId, now]);

  const autosave = useMatterAutosave({ store, deviceId, draftId, initial, now, newId, onSaved: patchMeta });
  const matter = autosave.matter;

  // A sync can store a newer record of the draft that is open here. Names and hidden words added on the other device
  // must be masked in the next request of this one, so when the stored register holds one this editor does not have,
  // the stored record is taken up at once. Words typed here are written first (reload), as at any other save.
  const { reload: takeUpStored, flush: writeTyped, recordId } = autosave;
  const { storedVersions } = p;
  const registerHere = useRef(matter.parties);
  registerHere.current = matter.parties;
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
    let left = false;
    void (async () => {
      const record = await store.get(recordId());
      const read = record === null || record.meta.deleted ? null : readMatter(record.body);
      // A name changed only in what stands beside it (a bracketed note) masks alike, and is still shown as it is stored.
      // A name that is only here is one being typed, and is no reason to take anything up.
      const here = new Set(typedNames(registerHere.current));
      const holds = read === null || (read.ok && typedNames(read.matter.parties).every((name) => here.has(name)));
      if (!left && !holds) await takeUpStored();
    })().catch(() => {
      // A store that cannot be read is met again before anything is sent (registerIsCurrent).
    });
    return () => { left = true; };
  }, [storedVersions, store, recordId, takeUpStored]);
  // Asked before every request that carries text: a body that was not masked with a name or hidden word the stored
  // register holds is not sent.
  registerIsCurrent.current = async (names): Promise<boolean> => {
    try {
      // A name changed here a moment ago is stored first, so the stored register is the newest one.
      await writeTyped();
      if (await holdsStoredNames(names)) return true;
      void takeUpStored();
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
  const draftPages = readDraftPageSettings(matter);
  // Every draft can change its page values. The panel stays folded on a device that holds no set while the draft prints
  // with the standard values, so the Export tab is as short as it was for an advocate who needs none of it.
  // Once the advocate folds or unfolds it, that stands until the draft is closed.
  const [pagePanelChoice, setPagePanelChoice] = useState<boolean | null>(null);
  const pagePanelOpen = pagePanelChoice ?? (draftPages !== null || pageLibrary.sets.length > 0);
  // The type of this draft: the one chosen when it was made, else the one stored in the matter, else the version 1
  // petition. A type this build has no definition for is shown as it is and is never edited here.
  const chosenType = initial.meta.docType === undefined || initial.meta.docType === '' ? undefined : initial.meta.docType;
  const docType: DocumentId = chosenType ?? matter.docTypeId ?? 'petition';
  const definition: DocTypeDefinition | null = definitionFor(docType);
  const [document, setDocument] = useState<DocumentId>(docType);
  const t = useMemo<T>((): T => (key, params) => translate(uiLang, key, params), [uiLang]);
  // The fixed messages of the core (messages.ts), in the interface language: the annexure checks and the fallback note.
  const message = useMessage();
  const documentChoices = useMemo(() => documentsFor(docType, t), [docType, t]);
  // The stay application of a petition draft is the one other file of the same draft: it keeps its own before-filing
  // ticks. Any other type's one document, including a draft filed as a stay application, keeps them in filingChecks.
  const stayDocument = document === 'stay' && docType === 'petition';
  metaWanted.current = { docType: chosenType ?? matter.docTypeId ?? null, court: (matter.caseDetails?.court ?? '').trim() };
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

  const drafting = useDrafting({
    matterId: draftId,
    matter,
    docType,
    template,
    runSectionFn: runSection,
    runExtractFn: runExtract,
    core: draftingCore,
    client: model,
    deps: { build, now, newId },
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
    build,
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

  // Every name the register holds, hidden words included: a name or a place already there is never offered again.
  const registerNames = useMemo(() => matter.parties.flatMap((party) => [party.name, ...party.aliases]),
    [matter.parties]);
  const maskMap = useMemo(() => buildMaskMapFromParties(matter.parties), [matter.parties]);
  const orderText = matter.impugnedOrder?.text ?? '';
  const maskSource = `${orderText}\n\n${matter.bareFacts}`;
  const preview = useMemo(() => previewMask(maskSource, maskMap), [maskSource, maskMap]);
  const suggestedNotInRegister = useMemo(() => {
    const known = new Set(registerNames.map((name) => name.toLowerCase()));
    return suggestNames(maskSource).filter((name) => !known.has(name.toLowerCase()));
  }, [maskSource, registerNames]);
  // A place or an office the text names is offered for hiding until it is registered or hidden.
  const suggestedPlaces = useMemo(() => {
    const known = new Set(registerNames.map((name) => name.toLowerCase()));
    return suggestPlaces(maskSource).filter((place) => !known.has(place.toLowerCase()));
  }, [maskSource, registerNames]);
  // The words the advocate hid, as the preview's own list names them. They are never parties.
  const hiddenWords = useMemo(() => hiddenWordsOf(matter.parties).map((party) => ({ id: party.id, name: party.name })),
    [matter.parties]);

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
  const writeRegister = useCallback((real: readonly Party[]): void => {
    const next = withRealParties(matter.parties, real);
    edit({ ...matter, parties: realFirstThenHidden(realParties(next), hiddenWordsOf(next)) });
  }, [edit, matter]);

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

  const labels = useMemo(() => paragraphLabels(matter, document, template.numbering), [matter, document, template]);

  // The dates this document type asks for. The advocate types each one; nothing here works out a period or a last day,
  // and the limitation notice is shown only because the definition asks for it.
  const dateView = useMemo(() => (definition === null ? null
    : dateFieldsView(definition.dateFields, matter.dateValues ?? {}, localDay(now()), definition.limitationCheck)),
    [definition, matter.dateValues, now]);

  const onDateValue = useCallback((key: string, value: string): void => {
    edit({ ...matter, dateValues: { ...(matter.dateValues ?? {}), [key]: value } });
  }, [edit, matter]);

  // The paper the file is set on, kept in DraftMeta. A pending write is flushed first, so the paper change never races
  // the autosave for the same versions.
  const writePaperSize = useCallback((paper: PaperSize): void => {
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
    edit(withDraftPageSettings(matter, next));
    const named = next === null ? undefined : effectivePageValues(next).paper;
    if (named === undefined || named.size === 'custom' || named.size === paperSize) return;
    setPaperSize(named.size);
    writePaperSize(named.size);
  }, [edit, matter, paperSize, writePaperSize]);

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

  const exporter = useExport({
    matter: printedMatter, title: initial.meta.title, labels, documentId: document, onDocument: setDocument,
    // The citation result of the file this screen is about, never the whole matter: a citation that stands only in
    // the other document of a petition draft is no reason to stop this download. The tab keeps its own view.
    paperSize, onPaperSize, citationGate: authorities.gateFor(document), importPending: importer.open,
    now, newId, onBackup: () => setBackupNote(true), steps: exportSteps,
  });

  // The advocate reads the case a paragraph cites, never the marker the app stores for it.
  const renderText = useCallback((text: string): string =>
    citesForScreen(resolveCrossRefLabels(text, labels).text, matter.authorities, t('workspace.citation_unknown')),
    [labels, matter.authorities, t]);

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
    // A name from the text joins the parties, never the hidden words, with a number past every party's own.
    const next: Party = {
      id: newId(), role: 'other_person', order: highestOrder(realParties(matter.parties)) + 1, name, aliases: [], description: '',
    };
    edit({ ...matter, parties: realFirstThenHidden([...realParties(matter.parties), next], hiddenWordsOf(matter.parties)) });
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
          <button type="button" onClick={onClose}>{t('workspace.close')}</button>
        </div>
        <p role="alert" style={noticeStyle}>{t('workspace.unreadable')}</p>
        {autosave.conflictCopyId === null ? null : (
          <p role="status" style={noticeStyle}>{t('workspace.conflict_copy_kept')}</p>
        )}
      </div>
    );
  }

  // A document type this build has no definition for is opened read-only, in words: nothing is edited, nothing is
  // written over it, and the export gate refuses the file because it cannot be laid out.
  if (definition === null) {
    return (
      <div style={sectionStyle}>
        <div style={barStyle}>
          <h1 id="workspace-heading" className="view-heading" style={titleStyle}>{initial.meta.title}</h1>
          <button type="button" onClick={onClose}>{t('workspace.close')}</button>
        </div>
        <p role="alert" style={noticeStyle}>{t('doctype.unknown_readonly', { doc_type: docType })}</p>
      </div>
    );
  }

  return (
    <div style={sectionStyle}>
      <div style={barStyle}>
        <h1 id="workspace-heading" className="view-heading" style={titleStyle}>{initial.meta.title}</h1>
        <button type="button" onClick={close}>{t('workspace.close')}</button>
        {/* The indicator keeps its space, so the page never shifts under a click while a save runs. */}
        <span role="status" style={{ visibility: autosave.saving ? 'visible' : 'hidden' }}>{t('workspace.saving')}</span>
        {/* A definition nobody has confirmed says so, on every screen of its draft. */}
        {definition.confirmed ? null : <p role="status" style={{ margin: 0 }}>{t('doctype.unconfirmed')}</p>}
      </div>

      {closeUnsaved ? (
        <div role="alert" style={noticeStyle}>
          <p style={{ margin: '0 0 8px' }}>{t('workspace.close_unsaved')}</p>
          <div style={barStyle}>
            <button type="button" onClick={close}>{t('workspace.try_again')}</button>
            <button type="button" onClick={onClose}>{t('workspace.close_without_saving')}</button>
          </div>
        </div>
      ) : null}

      {notice !== null ? <p role="alert" style={noticeStyle}>{showInLang(t, notice)}</p> : null}
      {/* What the last call brought, in words: seen and read out whatever tab is shown. The next action clears it. */}
      {/* The line stays mounted: some screen readers stay silent when a region appears together with its words. */}
      <p role="status" aria-label={t('workspace.last_request_label')} style={drafting.status === null ? statusEmptyStyle : statusStyle}>
        {drafting.status === null ? '' : showInLang(t, drafting.status)}
      </p>
      {autosave.movedToCopy ? (
        <p role="status" style={noticeStyle}>{t('workspace.moved_to_copy')}</p>
      ) : null}
      {autosave.conflictCopyId !== null ? (
        <p role="status" style={noticeStyle}>{t('workspace.changed_elsewhere')}</p>
      ) : null}

      {/* Mounted even while another tab is shown: the paste box keeps what was typed into it. */}
      <div role="tabpanel" id="panel-entry" aria-labelledby="tab-entry" hidden={tab !== 'entry'}>
        <div>
          <PasteEntry
            orderText={orderText}
            bareFacts={matter.bareFacts}
            suggestedNames={suggestedNotInRegister}
            registerHasParty={realParties(matter.parties).length > 0}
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

          <PartyRegister parties={[...realParties(matter.parties)]} onChange={writeRegister} />

          <CaseDetails details={matter.caseDetails ?? {}} onChange={(caseDetails) => edit({ ...matter, caseDetails })} />

          {dateView === null || dateView.rows.length === 0 ? null : (
            <section aria-labelledby="dates-heading">
              <h2 id="dates-heading" style={{ fontSize: 16, margin: '0 0 8px' }}>{t('doctype.dates_heading')}</h2>
              <DateFieldsPanel t={t} view={dateView} onChange={onDateValue} />
            </section>
          )}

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
          suggestedPlaces={suggestedPlaces}
          hiddenWords={hiddenWords}
          visibleParts={visibleInPreview}
          parties={[...realParties(matter.parties)]}
          onHidePart={onHideNamePart}
          onHideWord={onHideWord}
          onShowWord={onShowWord}
          holdsWord={holdsWord}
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
              busyReason={drafting.busyReason === null ? null : showInLang(t, drafting.busyReason)}
              omitted={drafting.preview.omitted}
              visibleParts={visibleInSend}
              parties={[...realParties(matter.parties)]}
              onHidePart={onHideNamePart}
              onConfirm={() => void drafting.confirmSend()}
              onCancel={drafting.cancelPreview}
              onRefresh={drafting.refreshPreview}
            />
          ) : null}
          <SectionsScreen
            catalogue={ALL_CATALOGUE}
            documents={documentChoices}
            document={document}
            onDocument={setDocument}
            sections={matter.sections}
            labels={labels}
            render={renderText}
            baseParagraphs={baseParagraphs}
            busy={drafting.busy}
            error={drafting.error === null ? null : showInLang(t, drafting.error)}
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
        <h2 style={titleStyle}>{t('workspace.questions_heading')}</h2>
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
            <button type="button" onClick={runChecksNow} disabled={checkBusy}>{t('workspace.check_citations')}</button>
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
          {/* The page values this draft prints with, above the panel that builds the file: the set chosen when the
              draft was made, the values changed here, and the ways back to the standard. */}
          {pageStandard === null ? null : (
            <div style={sectionStyle}>
              <button type="button" style={pageToggleStyle} aria-expanded={pagePanelOpen}
                onClick={() => setPagePanelChoice(!pagePanelOpen)}>
                {t('pages_draft.summary')}
              </button>
              {pagePanelOpen ? (
                <DraftPagePanel
                  t={t}
                  settings={draftPages}
                  library={pageLibrary}
                  standard={pageStandard}
                  paperSize={paperSize}
                  onChange={onDraftPageSettings}
                />
              ) : null}
            </div>
          )}
          {/* A reminder of what to check before filing, above the checks that can hold the file back. The ticks belong
              to the document chosen in Export: the petition keeps its own and the stay application of a petition draft
              keeps its own, so a point ticked for one file is never shown on the other. It stores them through this
              workspace's own edit, and it blocks nothing. */}
          <FilingChecklistPanel
            docTypeId={docType}
            checked={(stayDocument ? matter.stayFilingChecks : matter.filingChecks) ?? []}
            onChange={(next) => edit(stayDocument
              ? { ...matter, stayFilingChecks: next }
              : { ...matter, filingChecks: next })}
          />
          {exporter.pageNotes.map((note) => <p key={note} role="status">{note}</p>)}
          {/* A version 1 document keeps the panel it always had. A draft of another type has no document switch: its
              type is fixed, its gate names its own required sections, and its unconfirmed badge stays in sight. */}
          {document === 'petition' || document === 'stay' ? (
            <ExportPanel
              documentId={exporter.documentId}
              onDocument={exporter.onDocument}
              paperOptions={exporter.paperOptions}
              paperSize={exporter.paperSize}
              customPaper={exporter.customPaper}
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
          ) : (
            <DocTypeExport t={t} definition={definition} exporter={exporter} />
          )}

          <AnnexureCheckPanel
            report={exporter.report}
            statusText={message}
            defects={exporter.defects}
            onOpenAnnexures={() => setTab('entry')}
          />

          {exporter.usedFallback ? <p role="status">{message('template_fallback')}</p> : null}
          {backupNote ? <p role="status">{t('workspace.export.backup_note')}</p> : null}
        </div>
      </TabPanel>
    </div>
  );
};

/** The contract names the factory; the component is the same function. */
export const createMatterWorkspace = MatterWorkspace;