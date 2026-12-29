// A changed answer in the Questions step puts the sections drafted with it out of date, once the change is finished.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MatterBodyV1, SectionDraft, SectionId } from '@arzi/core/matter';
import type { DocTypeId } from '@arzi/core/doctype';
import { answersSentTo } from '../drafting/answerDelta';

// The reason a changed fact stores too: it has its words in both languages, and an answer is a fact of the case.
const REASON = 'a fact changed';
/** How long the advocate stops before an answer counts as finished. */
const PAUSE_MS = 1500;

/** `base` holds the answers as drafted with, `before` the sections marked here, `left` the draft as last seen here. */
export interface HeldAnswers { base: MatterBodyV1; before: Record<string, SectionDraft>; left: MatterBodyV1 }

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);
const ANSWER_KEYS = new Set(['interview', 'stay', 'docAnswers', 'entryMode']);
const sameBesidesAnswers = (a: MatterBodyV1, b: MatterBodyV1): boolean =>
  Object.keys({ ...a, ...b }).every((key) => ANSWER_KEYS.has(key)
    || same(a[key as keyof MatterBodyV1], b[key as keyof MatterBodyV1]));

/**
 * The draft with its marks brought in line with the answers. A mark is taken back only when it was made here and
 * nothing but answers has changed since; in any doubt it stays.
 */
export const markForAnswers = (held: HeldAnswers, matter: MatterBodyV1, docType: DocTypeId):
  { body: MatterBodyV1; before: HeldAnswers['before'] } => {
  const before = sameBesidesAnswers(held.left, matter) ? { ...held.before } : {};
  const sections: Record<string, SectionDraft> = {};
  let touched = false;
  for (const [id, section] of Object.entries(matter.sections) as [SectionId, SectionDraft][]) {
    sections[id] = section;
    // A section typed by hand was drafted with no answer at all.
    if (!section.revisions.some((revision) => revision.model !== null || revision.promptVersion !== null)) continue;
    const moved = answersSentTo(held.base, id, docType) !== answersSentTo(matter, id, docType);
    const was = before[id];
    if (moved && section.status !== 'stale') {
      before[id] = section;
      sections[id] = { ...section, status: 'stale', staleBecause: REASON };
      touched = true;
    } else if (!moved && was !== undefined && same(section, { ...was, status: 'stale', staleBecause: REASON })) {
      sections[id] = was;
      delete before[id];
      touched = true;
    }
  }
  return { body: touched ? { ...matter, sections } : matter, before };
};

export const useAnswerMarks = (editWith: (change: (current: MatterBodyV1) => MatterBodyV1) => boolean,
  docType: DocTypeId) => {
  const held = useRef<(HeldAnswers & { pending: boolean }) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ editWith, docType });
  latest.current = { editWith, docType };

  const commit = useCallback((): void => {
    if (timer.current !== null) clearTimeout(timer.current);
    const now = held.current;
    if (now === null || !now.pending) return;
    latest.current.editWith((current) => {
      const { body, before } = markForAnswers(now, current, latest.current.docType);
      held.current = { base: now.base, before, left: body, pending: false };
      return body;
    });
  }, []);

  /** An answer is being changed: `from` is the draft before this keystroke or press, `to` after it. */
  const note = useCallback((from: MatterBodyV1, to: MatterBodyV1): void => {
    let now = held.current;
    if (now === null || !sameBesidesAnswers(now.left, from)) {
      // Something else moved: no earlier mark is taken back. A change still waiting keeps its starting answers.
      now = { base: now?.pending === true ? now.base : from, before: {}, left: from, pending: false };
    }
    held.current = { ...now, left: to, pending: true };
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(commit, PAUSE_MS);
  }, [commit]);

  /** Another cause has marked the sections: none of the marks made here may be taken back. */
  const forget = useCallback((): void => {
    if (held.current !== null) held.current = { ...held.current, before: {} };
  }, []);

  // Leaving the draft by any way, before the autosave's own last write (layout effects are cleaned up first; the
  // window hears a hidden page before the document does).
  useLayoutEffect(() => () => commit(), [commit]);
  useEffect(() => {
    window.addEventListener('visibilitychange', commit, true);
    window.addEventListener('pagehide', commit, true);
    return () => {
      window.removeEventListener('visibilitychange', commit, true);
      window.removeEventListener('pagehide', commit, true);
    };
  }, [commit]);

  return useState(() => ({ commit, note, forget }))[0];
};
