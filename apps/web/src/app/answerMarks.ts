// A changed answer in the Questions step puts the sections drafted with it out of date. The marks are made in the very
// edit that holds the answer, so no save can ever store the one without the other.
import { useRef, useState } from 'react';
import type { MatterBodyV1, SectionDraft, SectionId } from '@arzi/core/matter';
import type { DocTypeId } from '@arzi/core/doctype';
import { takesReason, withReason } from '@arzi/core/staleReasons';
import { answersSentTo } from '../drafting/answerDelta';

// The reason a changed answer stores: it has its words in both languages, and a draft stores which of the two moved.
const REASON = 'an answer changed';

/**
 * `before` holds each section marked here as it stood, with the answers it was drafted with (`base`); `left` is the
 * draft as last made here.
 */
export interface HeldAnswers { before: Record<string, { section: SectionDraft; base: string }>; left: MatterBodyV1 }

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);
// Every change of an answer comes through here, so any other difference means that something else moved. Only the way of
// asking (entryMode) changes no answer.
const sameAsLeft = (a: MatterBodyV1, b: MatterBodyV1): boolean =>
  Object.keys({ ...a, ...b }).every((key) => key === 'entryMode'
    || same(a[key as keyof MatterBodyV1], b[key as keyof MatterBodyV1]));

/**
 * The changed draft `to` with its marks in line with its answers. A section that is not out of date was drafted with
 * the answers of `from`, so a section that lands between two changes is judged by its own answers and no older ones.
 * A mark is taken back only when it was made here and nothing but answers has changed since; in any doubt it stays.
 */
export const markForAnswers = (held: HeldAnswers | null, from: MatterBodyV1, to: MatterBodyV1, docType: DocTypeId):
  HeldAnswers => {
  const before = held !== null && sameAsLeft(held.left, from) ? { ...held.before } : {};
  const sections: Record<string, SectionDraft> = {};
  let touched = false;
  for (const [id, section] of Object.entries(to.sections) as [SectionId, SectionDraft][]) {
    sections[id] = section;
    // A section typed by hand was drafted with no answer at all.
    if (!section.revisions.some((revision) => revision.model !== null || revision.promptVersion !== null)) continue;
    const sent = answersSentTo(to, id, docType);
    const was = before[id];
    if (takesReason(section)) {
      const base = answersSentTo(from, id, docType);
      if (base === sent) continue;
      before[id] = { section, base };
      sections[id] = withReason(section, REASON);
      touched = true;
    } else if (was !== undefined && was.base === sent
      && same(section, withReason(was.section, REASON))) {
      sections[id] = was.section;
      delete before[id];
      touched = true;
    }
  }
  return { before, left: touched ? { ...to, sections } : to };
};

export const useAnswerMarks = (docType: DocTypeId) => {
  const held = useRef<HeldAnswers | null>(null);
  const type = useRef(docType);
  type.current = docType;
  return useState(() => ({
    /** The draft to store for an answer changed from `from` to `to`. */
    mark: (from: MatterBodyV1, to: MatterBodyV1): MatterBodyV1 => {
      held.current = markForAnswers(held.current, from, to, type.current);
      return held.current.left;
    },
    /** Another cause has marked the sections: none of the marks made here may be taken back. */
    forget: (): void => {
      if (held.current !== null) held.current = { ...held.current, before: {} };
    },
  }))[0];
};
