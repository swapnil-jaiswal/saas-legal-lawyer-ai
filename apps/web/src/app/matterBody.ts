// Helpers the workspace uses to move between a stored DraftRecord body and a
// MatterBodyV1. The stored body is plain JSON; the working body is the parsed
// matter. Comparison is on the sorted-key JSON, the same rule mergeDrafts uses,
// so a body that differs only in key order never counts as an edit.
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Paragraph, SectionId } from '@arzi/core/matter';
import { emptyMatter, parseMatterBody } from '@arzi/core/matterOps';

const sorted = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sorted);
  if (value === null || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) out[key] = sorted(record[key]);
  return out;
};

/** The whole value as JSON with sorted keys. */
export const sortedJson = (value: unknown): string => JSON.stringify(sorted(value));

/** True when both bodies would write the same JSON. */
export const sameBody = (a: unknown, b: unknown): boolean => sortedJson(a) === sortedJson(b);

/** The working matter of a stored body that has already been read. Never use it to open a stored body: it opens
 *  empty when the body does not parse, which would hide an unreadable record. */
export const matterOf = (body: Record<string, unknown> | undefined): MatterBodyV1 => {
  const parsed = parseMatterBody(body ?? {});
  return parsed.ok ? parsed.matter : emptyMatter();
};

/** A stored body as a matter, or why it cannot be read. An unreadable body (a newer version, a wrong shape) is
 *  reported, never opened blank: the workspace must not edit it or write over it. */
export type MatterRead = { ok: true; matter: MatterBodyV1 } | { ok: false; errors: string[] };
export const readMatter = (body: Record<string, unknown> | undefined): MatterRead => parseMatterBody(body ?? {});

/** The body to store for a working matter. */
export const bodyOf = (matter: MatterBodyV1): Record<string, unknown> => matter as unknown as Record<string, unknown>;

/** A record whose body is `{}` (a new draft) opens on the Entry tab. */
export const isBlankRecord = (record: DraftRecord): boolean => !('kind' in record.body);

/** Every paragraph of the new current revision of a section. */
export const sectionParagraphs = (matter: MatterBodyV1, sectionId: SectionId): Paragraph[] => {
  const draft = matter.sections[sectionId];
  if (draft === undefined) return [];
  const revision = draft.revisions.find((entry) => entry.rev === draft.currentRev);
  return revision?.paragraphs ?? [];
};

/** Every paragraph the draft holds, in catalogue order, without repeats. */
export const allParagraphs = (matter: MatterBodyV1): Paragraph[] => {
  const out: Paragraph[] = [];
  const seen = new Set<string>();
  for (const draft of Object.values(matter.sections)) {
    if (draft === undefined) continue;
    const revision = draft.revisions.find((entry) => entry.rev === draft.currentRev);
    for (const paragraph of revision?.paragraphs ?? []) {
      if (seen.has(paragraph.id)) continue;
      seen.add(paragraph.id);
      out.push(paragraph);
    }
  }
  return out;
};
