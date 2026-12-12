// Workspace props (chosen here; the contract owns only the comment above PasteEntryProps).
//   export function MatterWorkspace(p: MatterWorkspaceProps)
//   interface MatterWorkspaceProps {
//     draftId: string;                 // the DraftMeta.id opened from the drafts list; also the matterId sent to the relay
//     store: DraftStore;               // the signed-in account's store (MatterBodyV1 in record.body)
//     deviceId: DeviceId;              // versions are bumped on this device (bumpVersion) before every replaceIf
//     templates: readonly CourtTemplate[]; // template data; body.templateId selects one, absent selects DEFAULT_TEMPLATE
//     relayBaseUrl: string; getIdToken(): string | null;
//     fetchImpl: typeof fetch;         // the ONLY way out: model and ik clients are built on it, every body via buildOutgoing
//     now(): IsoDateTime; newId(): string;
//     onRelayCall(): void;             // after every finished /v1/model or /v1/ik call: App refreshes /v1/me
//     onClose(): void;                 // the "Close" button; pending edits are flushed first
//   }
// Autosave: an edit waits about one second of quiet, and no longer than five seconds, then writes with
// replaceIf against the versions of base (the record this editor loaded or last wrote). A body equal to base
// is skipped. A successful write makes the written record the new base, so this editor's own saves never
// refuse each other. A refused save follows the three-body rule in apps/web/src/contract.ts: edited equal to
// base or fresh adopts fresh; a fresh body equal to base means only meta or versions moved, so the edit is
// rebased, not copied; otherwise exactly one conflict copy of edited is stored and the editor goes on with
// fresh while keeping the typed text. Flush runs on blur, on visibilitychange to hidden, on leaving and on
// unmount. A background sync is never interrupted: it is met as fresh under the same rule.
// Judgment text lives only in this workspace's memory cache, never in the matter, the store or a backup.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { DeviceId, DraftRecord, IsoDateTime } from '@arzi/core/types';
import type { Basis, Contradiction, DocumentId, MatterBodyV1, ModelSectionId, SectionId } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE, type CourtTemplate } from '@arzi/core/template';
import { SECTION_CATALOGUE, appendRevision, buildSectionRequest, numberingInput } from '@arzi/core/sections';
import { formatNumber, numberGroups, resolveCrossRefLabels } from '@arzi/core/numbering';
import { findContradictions } from '@arzi/core/consistency';
import { answerQuestion, labelAnnexures, markStale } from '@arzi/core/matterOps';
import { buildMaskMapFromParties, findUnmasked, maskDeep, previewMask, suggestNames, unmaskDeep } from '@arzi/core/masking';
import { enforceGrounding, groundExtraction, parseExtractOutput, parseSectionOutput, parseSupportOutput } from '@arzi/core/grounding';
import { compareQuotation, stripUnlisted, validateCiteMarkers } from '@arzi/core/citations';
import { citeOccurrences, identityFromMeta, overallStatus, propositionFor } from '@arzi/core/checks';
import { extractQuotations } from '@arzi/core/quotation';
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
import { AnnexureList } from '../features/matter/AnnexureList';
import { FactsAndDates } from '../features/matter/FactsAndDates';
import { MaskPreview } from '../features/matter/MaskPreview';
import { SectionsScreen } from '../features/sections/SectionsScreen';
import { QuestionsPanel } from '../features/questions/QuestionsPanel';
import { AuthoritiesPanel } from '../features/authorities/AuthoritiesPanel';
import { JudgmentViewer } from '../features/authorities/JudgmentViewer';
import { CitationCheckPanel } from '../features/authorities/CitationCheckPanel';
import { allParagraphs } from './matterBody';
import { useMatterAutosave } from './useMatterAutosave';
import { useDrafting } from './useDrafting';
import { useAuthorities } from './useAuthorities';

export type WorkspaceTab = 'entry' | 'preview' | 'sections' | 'questions' | 'authorities';

export interface MatterWorkspaceProps {
  draftId: string;
  store: DraftStore;
  deviceId: DeviceId;
  templates: readonly CourtTemplate[];
  relayBaseUrl: string;
  getIdToken(): string | null;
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
];

const barStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12, alignItems: 'center' };
const noticeStyle: CSSProperties = { margin: '0 0 12px', color: '#a33', overflowWrap: 'anywhere' };
const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, overflowWrap: 'anywhere' };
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

export function MatterWorkspace(p: MatterWorkspaceProps) {
  const [initial, setInitial] = useState<DraftRecord | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  // {} opens the Entry tab, and so does every draft: the advocate starts at the text they pasted.
  const [tab, setTab] = useState<WorkspaceTab>('entry');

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
      <div role="tablist" aria-label="Workspace" style={barStyle}>
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={tab === entry.id}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {loadFailed ? <p role="alert">This draft could not be read. Try again.</p> : null}
      {loadFailed || initial !== null ? null : <p role="status">Opening draft…</p>}
      {initial === null ? null : (
        <WorkspaceBody key={initial.meta.id} props={p} initial={initial} tab={tab} onTab={setTab} />
      )}
    </section>
  );
}

const WorkspaceBody = ({ props: p, initial, tab, onTab }: { props: MatterWorkspaceProps; initial: DraftRecord;
  tab: WorkspaceTab; onTab(next: WorkspaceTab): void }) => {
  const { draftId, store, deviceId, templates, relayBaseUrl, getIdToken, fetchImpl, now, newId, onRelayCall, onClose } = p;

  const setTab = onTab;
  const [document, setDocument] = useState<DocumentId>('petition');
  const [contradictions, setContradictions] = useState<Contradiction[]>([]);
  const [previewStale, setPreviewStale] = useState(false);

  // One memory-only cache for this workspace: judgment text never reaches the store.
  const cacheRef = useRef(createJudgmentCache({ maxEntries: 8 }));

  const onRelayCallRef = useRef(onRelayCall);
  onRelayCallRef.current = onRelayCall;
  const tokenRef = useRef(getIdToken);
  tokenRef.current = getIdToken;

  const model = useMemo(() => {
    const inner = createModelClient({ baseUrl: relayBaseUrl, getIdToken: () => tokenRef.current(), fetchImpl });
    return {
      call: async (body: Parameters<typeof inner.call>[0]) => {
        const result = await inner.call(body);
        onRelayCallRef.current();
        return result;
      },
    };
  }, [relayBaseUrl, fetchImpl]);

  const ik = useMemo(() => {
    const inner = createIkClient({ baseUrl: relayBaseUrl, getIdToken: () => tokenRef.current(), fetchImpl });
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
  }, [relayBaseUrl, fetchImpl]);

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

  // The drafting hook reads passage text from the authorities hook and the authorities hook
  // needs none of the drafting state, so a ref carries the lookup without a second fetch.
  const passageLookup = useRef<(authorityId: string, passageId: string) => string | null>(() => null);

  const drafting = useDrafting({
    matterId: draftId,
    matter,
    template,
    runSectionFn: runSection,
    runExtractFn: runExtract,
    core: draftingCore,
    client: model,
    deps: { build: buildOutgoing, now, newId },
    passageText: (authorityId, passageId) => passageLookup.current(authorityId, passageId),
    onMatter: (next) => autosave.edit(next),
    refreshMe: onRelayCall,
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
  });
  passageLookup.current = (authorityId, passageId) => authorities.passageText(`${authorityId}#${passageId}`);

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

  const labelledAnnexures = useMemo(() => labelAnnexures(matter.annexures, template, formatNumber),
    [matter.annexures, template]);

  const labels = useMemo(() => {
    const groups = numberingInput(matter, document, template);
    return new Map(numberGroups(groups).map((entry) => [entry.id, entry.label]));
  }, [matter, document, template]);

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

  const onSetBasis = useCallback((sectionId: SectionId, paragraphId: string, basis: Basis): void => {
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
            paragraphs: revision.paragraphs.map((paragraph) => paragraph.id !== paragraphId ? paragraph : { ...paragraph, basis }),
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

  const close = useCallback((): void => {
    void autosave.flush().then(() => onClose());
  }, [autosave, onClose]);

  // The four checks run once per workspace, when the Authorities tab is first shown.
  const checksStarted = useRef(false);
  useEffect(() => {
    // After the passage texts are in memory, so the checks reuse them instead of fetching again.
    if (tab !== 'authorities' || !authorities.passagesLoaded || checksStarted.current) return;
    checksStarted.current = true;
    void authorities.runChecksNow();
  }, [tab, authorities]);

  const [checkBusy, setCheckBusy] = useState(false);
  const runChecksNow = useCallback((): void => {
    setCheckBusy(true);
    void authorities.runChecksNow().finally(() => setCheckBusy(false));
  }, [authorities]);

  const notice = autosave.notice ?? drafting.error ?? authorities.checksError;
  const viewerEntry = authorities.viewer.authorityId === null ? null
    : authorities.entries.find((entry) => entry.authority.id === authorities.viewer.authorityId) ?? null;
  const matterContradictions = contradictions.length === 0 ? findContradictions(matter, template, newId) : contradictions;

  return (
    <div style={sectionStyle}>
      <div style={barStyle}>
        <h2 id="workspace-heading" style={titleStyle}>{initial.meta.title}</h2>
        <button type="button" onClick={close}>Close</button>
        {/* The indicator keeps its space, so the page never shifts under a click while a save runs. */}
        <span role="status" style={{ visibility: autosave.saving ? 'visible' : 'hidden' }}>Saving…</span>
      </div>

      {notice !== null ? <p role="alert" style={noticeStyle}>{notice}</p> : null}
      {autosave.conflictCopyId !== null ? (
        <p role="status" style={noticeStyle}>
          This draft changed elsewhere. Your version was kept as a conflict copy, and you are now on the newer one.
        </p>
      ) : null}

      {tab === 'entry' ? (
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

          <AnnexureList
            annexures={labelledAnnexures}
            onChange={(annexures) => edit({ ...matter, annexures: labelAnnexures(annexures, template, formatNumber) })}
            template={template}
          />

          <FactsAndDates
            facts={matter.facts}
            chronology={matter.chronology}
            contradictions={matterContradictions}
            onChange={(change) => {
              const facts = change.facts ?? matter.facts;
              const chronology = change.chronology ?? matter.chronology;
              const changedIds = change.facts === undefined ? [] : facts
                .filter((fact) => !matter.facts.some((old) => old.id === fact.id && old.text === fact.text))
                .map((fact) => fact.id);
              const next = { ...matter, facts, chronology };
              edit(changedIds.length === 0 ? next : markStale(next, changedIds, 'a fact changed'));
            }}
          />
        </div>
      ) : null}

      {tab === 'preview' ? (
        <MaskPreview
          preview={preview}
          suggestedNotInRegister={suggestedNotInRegister}
          onConfirm={runExtraction}
          onCancel={() => setTab('entry')}
          onAddName={onAddName}
          onRefresh={() => setPreviewStale(false)}
        />
      ) : null}

      {tab === 'sections' ? (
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
          onGenerate={(id: ModelSectionId) => void drafting.generate(id)}
          onRevise={(id: ModelSectionId, instruction: string) => void drafting.revise(id, instruction)}
          onSelectRevision={onSelectRevision}
          onApprove={onApproveSection}
          onAnalyzeContradictions={onAnalyzeContradictions}
          onSetBasis={onSetBasis}
        />
      ) : null}

      {tab === 'questions' ? (
        <QuestionsPanel
          questions={matter.questions}
          contradictions={matterContradictions}
          limit={null}
          onAnswer={onAnswerQuestion}
          onDismiss={onDismissQuestion}
        />
      ) : null}

      {tab === 'authorities' ? (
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
          />
        </div>
      ) : null}
    </div>
  );
};

/** The contract names the factory; the component is the same function. */
export const createMatterWorkspace = MatterWorkspace;
