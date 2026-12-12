// Drafting and extraction for one open draft: the model calls of the Sections and
// Questions tabs. Every call goes through the injected core functions; the workspace
// only supplies the inputs, holds the busy flag and the error, and writes only what the
// answer adds through the same autosave path as a typed change, so text typed while the
// call runs is never replaced. /v1/me is refreshed after every call, because the relay
// counts drafts and spend.
//
// Nothing is sent before the advocate has seen the body: generate() and revise() build the
// guarded body and hold it as a preview, and only confirmSend() sends that exact body. A
// change of the matter after the preview makes the preview out of date, and it has to be
// made again before anything is sent.
import { useCallback, useRef, useState } from 'react';
import type { IsoDateTime } from '@arzi/core/types';
import type { MatterBodyV1, ModelSectionId } from '@arzi/core/matter';
import type { CourtTemplate } from '@arzi/core/template';
import type {
  DraftingCore,
  DraftingDeps,
  ModelClient,
  OutgoingBody,
  RunExtract,
  RunSection,
} from '../contract';
import { withExtractAnswer, withSectionAnswer } from '../drafting/answerDelta';

const SECTION_FAILED = 'That section could not be drafted. Try again.';
const EXTRACT_FAILED = 'The facts could not be read out of the order and facts you entered. Try again.';
const NO_REGISTER = 'No party name is in the register yet, so no request can be sent.';
const PREVIEW_OUT_OF_DATE = 'The matter changed after this preview was made. Make the preview again before sending.';
const STALE_REASON = 'the facts or the parties changed while this section was drafted';

/** One guarded body that was made for the preview and is not sent until the advocate confirms it. */
export interface SendPreview {
  sectionId: ModelSectionId;
  instruction: string | null;
  /** The exact bytes that go to the relay, masked and guarded. */
  json: string;
  body: OutgoingBody<'model'>;
  /** The matter the body was built from. Any other body means the preview is out of date. */
  basedOn: MatterBodyV1;
}

export interface DraftingOptions {
  matterId: string;
  matter: MatterBodyV1;
  template: CourtTemplate;
  runSectionFn: RunSection;
  runExtractFn: RunExtract;
  core: DraftingCore;
  client: ModelClient;
  deps: Pick<DraftingDeps, 'build' | 'now' | 'newId'>;
  /** The text of a stored passage, resolved by authority id and passage id. */
  passageText(authorityId: string, passageId: string): string | null;
  /** Applies a change to the newest body (autosave.editWith), never a whole older one. */
  editWith(change: (current: MatterBodyV1) => MatterBodyV1): void;
  /** Runs after every call that reached the relay, so the usage meter is current. */
  refreshMe?(): void;
  /** The workspace's own signal: aborted on close and on an account change. */
  signal?: AbortSignal;
}

export interface Drafting {
  /** The section being drafted or revised, else null. */
  busy: ModelSectionId | null;
  extracting: boolean;
  error: string | null;
  /** The body waiting for "Confirm and send", else null. */
  preview: SendPreview | null;
  /** True when the matter changed after the preview was built, so it has to be made again. */
  previewOutOfDate: boolean;
  generate(sectionId: ModelSectionId): void;
  revise(sectionId: ModelSectionId, instruction: string): void;
  /** Makes the preview again from the newest body. */
  refreshPreview(): void;
  /** Sends the previewed body, byte for byte. */
  confirmSend(): Promise<void>;
  /** Sends nothing and drops the preview. */
  cancelPreview(): void;
  extract(): Promise<void>;
  clearError(): void;
}

export const useDrafting = (o: DraftingOptions): Drafting => {
  const { matterId, matter, template, runSectionFn, runExtractFn, core, client, deps, passageText, editWith, refreshMe, signal }
    = o;

  const [busy, setBusy] = useState<ModelSectionId | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<SendPreview | null>(null);
  const running = useRef(false);

  // The matter the call reads is the newest one: a second call never drafts from a stale body.
  const latest = useRef(matter);
  latest.current = matter;

  const stopped = useCallback((): boolean => signal?.aborted === true, [signal]);

  const depsOf = useCallback(() => ({ client, core, build: deps.build, now: deps.now, newId: deps.newId, signal }),
    [client, core, deps.build, deps.now, deps.newId, signal]);

  const showPreview = useCallback((sectionId: ModelSectionId, instruction: string | null): void => {
    const basedOn = latest.current;
    const map = core.buildMaskMapFromParties(basedOn.parties);
    if (map.entries.length === 0) {
      setError(NO_REGISTER);
      return;
    }
    const request = core.buildSectionRequest({
      m: basedOn, matterId, sectionId, instruction, requestId: deps.newId(), passageText,
    });
    const built = deps.build('model', request, map);
    if (!built.ok) {
      setError(built.message === '' ? SECTION_FAILED : built.message);
      return;
    }
    setError(null);
    setPreview({ sectionId, instruction, json: built.body.json, body: built.body, basedOn });
  }, [core, deps, matterId, passageText]);

  const generate = useCallback((sectionId: ModelSectionId): void => showPreview(sectionId, null), [showPreview]);

  const revise = useCallback((sectionId: ModelSectionId, instruction: string): void =>
    showPreview(sectionId, instruction), [showPreview]);

  const refreshPreview = useCallback((): void => {
    if (preview === null) return;
    showPreview(preview.sectionId, preview.instruction);
  }, [preview, showPreview]);

  const cancelPreview = useCallback((): void => {
    setPreview(null);
    setError(null);
  }, []);

  const confirmSend = useCallback(async (): Promise<void> => {
    const sending = preview;
    if (sending === null || running.current) return;
    if (latest.current !== sending.basedOn) {
      // The matter moved on: the previewed body no longer describes it, so it is not sent.
      setError(PREVIEW_OUT_OF_DATE);
      return;
    }
    setPreview(null);
    running.current = true;
    setBusy(sending.sectionId);
    setError(null);
    let result;
    try {
      result = await runSectionFn({
        matterId,
        matter: sending.basedOn,
        sectionId: sending.sectionId,
        instruction: sending.instruction,
        template,
        passageText,
        body: sending.body,
      }, depsOf());
    } catch {
      if (!stopped()) setError(SECTION_FAILED);
      setBusy(null);
      running.current = false;
      return;
    }
    refreshMe?.();
    running.current = false;
    setBusy(null);
    // Closed or another account: the answer is dropped, never written under a body it does not belong to.
    if (stopped()) return;
    if (result.ok) {
      const answer = result.matter;
      editWith((current) => withSectionAnswer(current, sending.basedOn, answer, sending.sectionId, STALE_REASON) ?? current);
    } else if (!stopped()) {
      setError(result.message === '' ? SECTION_FAILED : result.message);
    }
  }, [preview, runSectionFn, matterId, template, passageText, depsOf, editWith, refreshMe, stopped]);

  const extract = useCallback(async (): Promise<void> => {
    if (running.current) return;
    running.current = true;
    setExtracting(true);
    setError(null);
    const sent = latest.current;
    let result;
    try {
      result = await runExtractFn({ matterId, matter: sent }, depsOf());
    } catch {
      if (!stopped()) setError(EXTRACT_FAILED);
      setExtracting(false);
      running.current = false;
      return;
    }
    refreshMe?.();
    setExtracting(false);
    running.current = false;
    if (stopped()) return;
    if (result.ok) {
      const answer = result.matter;
      editWith((current) => withExtractAnswer(current, sent, answer));
    } else {
      setError(result.message === '' ? EXTRACT_FAILED : result.message);
    }
  }, [runExtractFn, matterId, depsOf, editWith, refreshMe, stopped]);

  const clearError = useCallback((): void => setError(null), []);

  return {
    busy, extracting, error, preview,
    previewOutOfDate: preview !== null && matter !== preview.basedOn,
    generate, revise, refreshPreview, confirmSend, cancelPreview, extract, clearError,
  };
};

export type { IsoDateTime };
