// The name questions of a paper: holds a request while any word of it is still open, asks the advocate with the
// card, saves each answer in the case's name choices item and then lets the held action go on once, built afresh.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CasePerson } from '@arzi/core/caseTypes';
import { hiddenPeople } from '@arzi/core/casePeople';
import { foldName, wordsOfForms } from '@arzi/core/caseNameForms';
import type { OpenNameWord, PaperLeaves } from '@arzi/core/caseNameDecisions';
import { withLeave } from '@arzi/core/caseNameDecisions';
import type { CaseNameChoices } from '@arzi/core/nameChoices';
import { emptyNameChoices, readNameChoices, withWordChoice } from '@arzi/core/nameChoices';
import type { IsoDateTime } from '@arzi/core/types';
import type { NameChoicesPort } from '../drafting/nameChoicesPort';

/** What a request builder asks of the name questions before it sends anything. */
export interface NameGate {
  /** The saved choices, this paper's leaves and the exact joined words answered Hide, read at the moment of the call. */
  names(): { choices: CaseNameChoices | null; leaves: PaperLeaves; hideWords?: string[] };
  /** Tells the card these words are open. True when the action is held and nothing may be sent. */
  ask(open: OpenNameWord[], retry: () => void): boolean;
}

export interface NameQuestionsOptions {
  /** The case's saved name choices. Absent: no card and every request as before. */
  port?: NameChoicesPort;
  /** True when a case is linked to this paper and the case register's switch is on. */
  active: boolean;
  caseId: string;
  /** The paper (matter) id the leaves are kept under. */
  paperId: string;
  /** People of the open case record; only the hidden people's words are asked about. */
  people: readonly CasePerson[] | null;
  now(): IsoDateTime;
  /** Words for a failed save, in the advocate's language. */
  saveFailedText(): string;
}

export interface NameQuestions {
  open: OpenNameWord[];
  /** The open words that were left in this paper before: they stand in other sentences too. */
  answeredBefore: string[];
  /** The open words the case keeps no choice for, so Hide holds in this paper only. */
  paperOnly: string[];
  error: string | null;
  /** True when the answers could not be saved on this device and are kept in memory for this session only. */
  storageRefused: boolean;
  gate: NameGate;
  onHide(word: string): void;
  onLeave(word: string): void;
  onHideAll(): void;
  onCancel(): void;
}

interface Pending {
  open: OpenNameWord[];
  retry: () => void;
}

export const useNameQuestions = (o: NameQuestionsOptions): NameQuestions => {
  const { port, active, caseId, paperId, people, now, saveFailedText } = o;
  const [open, setOpen] = useState<OpenNameWord[]>([]);
  const [answeredBefore, setAnsweredBefore] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [memoryOnly, setMemoryOnly] = useState(false);
  const pendingRef = useRef<Pending | null>(null);
  const savingRef = useRef<Promise<void>>(Promise.resolve());
  // The paper and case the card stands for. A card of another paper is taken away: its answers would go to the wrong one.
  const place = JSON.stringify([active, caseId, paperId]);
  const placeRef = useRef(place);
  placeRef.current = place;
  useEffect(() => () => {
    pendingRef.current = null;
    setOpen([]);
    setError(null);
  }, [place]);
  // The exact joined words answered Hide for each paper: they become hidden entries of that paper's next request.
  const joinedHidesRef = useRef<Record<string, string[]>>({});
  const addJoinedHides = useCallback((words: readonly string[]): void => {
    if (words.length === 0) return;
    const held = joinedHidesRef.current[paperId] ?? [];
    const next = [...held]
    for (const word of words) if (typeof word === 'string' && word !== '' && !next.includes(word)) next.push(word)
    joinedHidesRef.current[paperId] = next
  }, [paperId]);

  // The item this paper reads: the port's own, with an answer saved here kept in front of it until the port's
  // next copy arrives.
  const portItem = port?.item ?? null;
  const lastPortItem = useRef<CaseNameChoices | null | undefined>(undefined);
  const itemRef = useRef<CaseNameChoices | null>(portItem);
  if (lastPortItem.current !== portItem) {
    lastPortItem.current = portItem;
    itemRef.current = portItem;
  }

  const names = useCallback((): { choices: CaseNameChoices | null; leaves: PaperLeaves; hideWords?: string[] } => {
    if (!active) return { choices: null, leaves: {}, hideWords: [] };
    const item = itemRef.current;
    return {
      choices: item,
      leaves: item?.papers?.[paperId] ?? {},
      hideWords: joinedHidesRef.current[paperId] ?? [],
    };
  }, [active, paperId]);

  const ask = useCallback((words: OpenNameWord[], retry: () => void): boolean => {
    if (words.length === 0) return false;
    // Two presses in a row: the second is held by the open card and never starts a second request.
    if (pendingRef.current !== null) return true;
    setError(null);
    pendingRef.current = { open: words, retry };
    const left = names().leaves;
    setAnsweredBefore(words.filter((row) => row.place === undefined && Object.hasOwn(left, row.word)
      && (left[row.word] ?? []).length > 0).map((row) => row.word));
    setOpen(words);
    return true;
  }, [names]);

  const gate = useMemo<NameGate>(() => ({ names, ask }), [names, ask]);

  const idsFor = useCallback((row: OpenNameWord): string[] => {
    const hidden = hiddenPeople(people ?? []);
    const namesWant = new Set(row.people);
    return hidden.filter((person) => namesWant.has(person.name)).map((person) => person.id);
  }, [people]);

  // The case keeps a choice for a single word of a person's known spellings. A row made of anything else, such as the
  // whole name in another script, is hidden in this paper and asked about again in the next one.
  const paperOnly = useMemo<string[]>(() => {
    const known = new Set(hiddenPeople(people ?? []).flatMap((person) =>
      wordsOfForms({ id: person.id, name: person.name, aliases: person.aliases }).words
        .map((word) => JSON.stringify([person.name, foldName(word)]))));
    return open.filter((row) => row.place === undefined
      && !row.people.some((name) => known.has(JSON.stringify([name, foldName(row.word)])))).map((row) => row.word);
  }, [open, people]);

  /** Takes answered rows off the card. The held action goes on once, when no row is left. */
  const dropWords = useCallback((words: readonly string[]): void => {
    const current = pendingRef.current;
    if (current === null) return;
    const rest = current.open.filter((row) => !words.includes(row.word));
    if (rest.length === current.open.length) return;
    if (rest.length === 0) {
      pendingRef.current = null;
      setOpen([]);
      current.retry();
      return;
    }
    pendingRef.current = { open: rest, retry: current.retry };
    setOpen(rest);
  }, []);

  const baseItem = (item: CaseNameChoices | null): CaseNameChoices => {
    const read = readNameChoices(item);
    if (read !== null) return read;
    return emptyNameChoices(caseId);
  };

  // One answer is saved at a time: an answer pressed while another is being saved waits its turn and is never lost.
  const save = useCallback((change: (item: CaseNameChoices | null) => CaseNameChoices, after: () => void): void => {
    const forPaper = placeRef.current;
    const run = async (): Promise<void> => {
      if (placeRef.current !== forPaper) return;
      const next = change(itemRef.current);
      try {
        if (port === undefined) {
          // No port at all: the answer is kept in memory for this session and the request goes on.
          setMemoryOnly(true);
        } else {
          await port.save(change);
          if (port.storageRefused === true) setMemoryOnly(true);
        }
      } catch {
        // A failed save keeps the card open with the same words and sends nothing.
        if (placeRef.current === forPaper) setError(saveFailedText());
        return;
      }
      if (placeRef.current !== forPaper) return;
      itemRef.current = next;
      setError(null);
      after();
    };
    savingRef.current = savingRef.current.then(run, run);
  }, [port, saveFailedText]);

  const onHide = useCallback((word: string): void => {
    const pending = pendingRef.current;
    if (pending === null) return;
    const row = pending.open.find((one) => one.word === word);
    if (row === undefined) return;
    // Hide on a row with joined words hides those joined words as they stand, for this paper.
    addJoinedHides(row.joined);
    const ids = idsFor(row);
    const at = now();
    const change = (item: CaseNameChoices | null): CaseNameChoices => {
      let next = baseItem(item);
      for (const id of ids) next = withWordChoice(next, id, row.word, 'hide', at);
      return next;
    };
    save(change, () => dropWords([word]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addJoinedHides, idsFor, now, save, dropWords]);

  const onHideAll = useCallback((): void => {
    const pending = pendingRef.current;
    if (pending === null) return;
    const rows = pending.open;
    for (const row of rows) addJoinedHides(row.joined);
    const at = now();
    const change = (item: CaseNameChoices | null): CaseNameChoices => {
      let next = baseItem(item);
      for (const row of rows) {
        for (const id of idsFor(row)) next = withWordChoice(next, id, row.word, 'hide', at);
      }
      return next;
    };
    save(change, () => dropWords(rows.map((row) => row.word)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addJoinedHides, idsFor, now, save, dropWords]);

  const onLeave = useCallback((word: string): void => {
    const pending = pendingRef.current;
    if (pending === null) return;
    const row = pending.open.find((one) => one.word === word);
    if (row === undefined) return;
    const change = (item: CaseNameChoices | null): CaseNameChoices => {
      const base = baseItem(item);
      const leaves = base.papers?.[paperId] ?? {};
      return { ...base, papers: { ...(base.papers ?? {}), [paperId]: withLeave(leaves, row) } };
    };
    save(change, () => dropWords([word]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paperId, save, dropWords]);

  const onCancel = useCallback((): void => {
    pendingRef.current = null;
    setOpen([]);
    setError(null);
  }, []);

  return { open, answeredBefore, paperOnly, error, storageRefused: memoryOnly || port?.storageRefused === true, gate, onHide, onLeave, onHideAll, onCancel };
};
