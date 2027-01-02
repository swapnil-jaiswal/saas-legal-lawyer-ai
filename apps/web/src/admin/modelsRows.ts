// The admin page's AI models rows, pure: plain words for each function, grouping by family, version and level,
// the family rule, the answered-model rule, sums of calls and money, and the other-models rows. No clock, no
// fetch, no storage. Costs are written as the Spending table writes them.
import type { AdminModelsResponse, AdminModelsRow } from '@arzi/core/limits';

const MICRO_PER_DOLLAR = 1_000_000;
export const NOT_COUNTED = 'Not counted yet';
export const STANDARD_LEVEL = 'Standard';
export const UNDER_ONE_CENT = 'Under $0.01';
export const COULD_NOT_READ = 'Could not be read';
export const NO_FAMILY = '-';
export const SOURCE_SETTINGS = "These settings come from the server's settings file.";
export const SOURCE_PANEL = 'These settings come from this panel.';
export const SOURCE_DAMAGED = "The saved settings can't be read. Arzi uses the server's settings file.";

/** The words under the rows for the answer's source; an unknown word from a newer server reads as the file. */
export const sourceLineOf = (source: string): { text: string; damaged: boolean } => {
  if (source === 'panel') return { text: SOURCE_PANEL, damaged: false };
  if (source === 'damaged') return { text: SOURCE_DAMAGED, damaged: true };
  return { text: SOURCE_SETTINGS, damaged: false };
};

/** Whole micro-dollars as the Spending table writes dollars, or "Not counted yet" for null. */
export const costText = (microUsd: number | null): string => {
  if (microUsd === null) return NOT_COUNTED;
  if (!Number.isFinite(microUsd) || microUsd < 0) return '—';
  // A real cost that rounds to nothing must not read as free.
  if (microUsd > 0 && microUsd < 5_000) return UNDER_ONE_CENT;
  const shown = (microUsd / MICRO_PER_DOLLAR).toFixed(2);
  return shown === '-0.00' ? '$0.00' : `$${shown}`;
};

const WORDS = {
  extract: 'Find facts in papers',
  papers: 'Draft sections and other papers',
  reading: 'Read a document',
  revise: 'Change a section',
  support: 'Check a judgment supports the point',
} as const;

/** The group of one function: known groups in the brief's order (0..4), any other name last with its own name. */
const groupOf = (fn: string): { order: number; label: string } => {
  if (fn === 'extract') return { order: 0, label: WORDS.extract };
  if ((fn.startsWith('section.') && fn.length > 'section.'.length)
    || (fn.startsWith('doc.') && fn.length > 'doc.'.length)) return { order: 1, label: WORDS.papers };
  if (fn.startsWith('reading.') && fn.length > 'reading.'.length) return { order: 2, label: WORDS.reading };
  if (fn === 'revise' || fn === 'revise.changes') return { order: 3, label: WORDS.revise };
  if (fn === 'support_check') return { order: 4, label: WORDS.support };
  return { order: 5, label: fn };
};

/** The plain words of one function, or its own name when it is not a known one. */
export const functionLabel = (fn: string): string => groupOf(fn).label;

/**
 * The family of a version by rule, never a list: split at "-", keep the words made only of letters, drop the first
 * when there is more than one, and capitalise the first letter. No letter word at all is a dash.
 */
export const familyOf = (version: string): string => {
  const words = version.split('-').filter((word) => /^[A-Za-z]+$/.test(word));
  const kept = words.length > 1 ? words.slice(1) : words;
  if (kept.length === 0) return NO_FAMILY;
  const text = kept.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** True when the answered name is the version itself or the version followed by "-" and 8 digits. */
export const answerSameVersion = (version: string, answered: string): boolean => {
  if (answered === version) return true;
  if (!answered.startsWith(`${version}-`)) return false;
  return /^[0-9]{8}$/.test(answered.slice(version.length + 1));
};

export interface ModelsRow {
  key: string;
  /** Plain words of the function group. */
  label: string;
  /** "12 parts" (or "1 part") while the group has more than one member; null for a single-member group. */
  parts: string | null;
  family: string;
  version: string;
  level: string;
  cost: string;
  calls: string;
  /** Names that last answered from another version than the one set here, once each, in the order first seen. */
  warnings: string[];
}

export interface OtherModelRow {
  key: string;
  label: string;
  version: string;
  cost: string;
  calls: string;
}

const sumOrNull = (values: (number | null)[]): number | null => {
  let total = 0;
  let any = false;
  for (const value of values) {
    if (value === null) continue;
    total += value;
    any = true;
  }
  return any ? total : null;
};

const callsText = (value: number | null): string => (value === null ? NOT_COUNTED : String(value));

const partsText = (groupSize: number, parts: number): string | null => {
  if (groupSize <= 1) return null;
  return parts === 1 ? '1 part' : `${parts} parts`;
};

/** One row per function group, or per family, version and level combination inside it, in the brief's group order. */
export const modelsRowsOf = (answer: AdminModelsResponse): ModelsRow[] => {
  const groups = new Map<string, { order: number; label: string; members: AdminModelsRow[] }>();
  for (const member of answer.rows) {
    const g = groupOf(member.fn);
    const key = `${String(g.order)}|${g.label}`;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, { order: g.order, label: g.label, members: [member] });
    else group.members.push(member);
  }
  const ordered = [...groups.values()].sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    return a.label < b.label ? -1 : a.label > b.label ? 1 : 0;
  });
  const out: ModelsRow[] = [];
  for (const group of ordered) {
    const combos = new Map<string, AdminModelsRow[]>();
    for (const member of group.members) {
      const comboKey = JSON.stringify([member.model, member.level]);
      const list = combos.get(comboKey);
      if (list === undefined) combos.set(comboKey, [member]);
      else list.push(member);
    }
    for (const [comboKey, members] of combos) {
      const first = members[0] as AdminModelsRow;
      const version = first.model;
      const warnings: string[] = [];
      for (const member of members) {
        if (member.answeredModel === null) continue;
        if (version !== null && answerSameVersion(version, member.answeredModel)) continue;
        if (!warnings.includes(member.answeredModel)) warnings.push(member.answeredModel);
      }
      out.push({
        key: `${group.label}|${comboKey}`,
        label: group.label,
        parts: partsText(group.members.length, members.length),
        family: version === null ? NO_FAMILY : familyOf(version),
        version: version ?? COULD_NOT_READ,
        level: first.level ?? STANDARD_LEVEL,
        cost: costText(sumOrNull(members.map((m) => m.microUsd))),
        calls: callsText(sumOrNull(members.map((m) => m.calls))),
        warnings,
      });
    }
  }
  return out;
};

/** The counter rows that belong to no live prompt record's model: function in plain words, version, cost, calls. */
export const otherModelsOf = (answer: AdminModelsResponse): OtherModelRow[] =>
  answer.otherModels.map((other) => ({
    key: `${other.fn}|${other.model}`,
    label: functionLabel(other.fn),
    version: other.model,
    cost: costText(other.microUsd),
    calls: String(other.calls),
  }));
