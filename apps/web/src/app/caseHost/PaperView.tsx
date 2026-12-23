// The paper's side of the case register: its flags, and the takes from the register into the paper.
import { useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import { addVersion, offersFromPaper } from '@arzi/core/caseEntries';
import type { PaperOffer } from '@arzi/core/caseEntries';
import { decideFlag, declineOwnWords, flagsOf } from '@arzi/core/caseFlags';
import type { CaseFlag } from '@arzi/core/caseFlags';
import { applyGiven, giveToRegister } from '@arzi/core/caseHostOps';
import type { Given } from '@arzi/core/caseHostOps';
import { lookAlikesOf } from '@arzi/core/caseLookAlike';
import { paperStateOf } from '@arzi/core/caseMembership';
import { peopleWithParties } from '@arzi/core/casePeople';
import { entryState } from '@arzi/core/caseState';
import { takeFromRegister, takeRows } from '@arzi/core/caseTaking';
import type { Take, TakeResult } from '@arzi/core/caseTaking';
import type { CaseItemLink, CaseMatter, CaseRecord, CaseStamp, CaseVersion, EntryContent, FlagChoice } from '@arzi/core/caseTypes';
import { FlagList } from '../../features/caseRegister/FlagList';
import { TakeList } from '../../features/caseRegister/TakeList';
import { stampFrom } from './contract';
import type { HostPaper, PaperViewProps } from './contract';

// The paper's item of a link is still in the paper, counted as applyGiven counts it.
const stillIn = (matter: CaseMatter, link: CaseItemLink): boolean => {
  if (link.itemKind === 'fact') return matter.facts.some((one) => one.id === link.itemId);
  if (link.itemId === 'order') return matter.impugnedOrder !== null;
  return matter.chronology.some((one) => one.id === link.itemId);
};

// The entry has one version in force, and it is 'ours'.
const oursInForce = (record: CaseRecord, entryId: string): boolean => {
  const entry = record.entries.find((one) => one.id === entryId);
  const state = entry === undefined ? null : entryState(entry);
  return state !== null && state.kind === 'usable' && state.version.standing === 'ours';
};

// The register with the paper's words as a new version of the entry, or null when the entry is not usable or the
// version is refused. An order keeps the court, finality and state of the version in force.
const withPaperWords = (i: { record: CaseRecord; entryId: string; words: EntryContent; reason: 'corrected' | 'later'
  paper: HostPaper; stamp: CaseStamp }): { record: CaseRecord; version: CaseVersion } | null => {
  const entry = i.record.entries.find((one) => one.id === i.entryId);
  const held = entry === undefined ? null : entryState(entry);
  if (held === null || held.kind !== 'usable') return null;
  const inForce = held.version;
  // An order placed as a date row keeps the court, reference, finality and state of the version in force: the row
  // holds only its event and date.
  const content: EntryContent = i.words.kind === 'order' && inForce.content.kind === 'order'
    ? { ...i.words, court: inForce.content.court, finality: inForce.content.finality, state: inForce.content.state }
    : i.words.kind === 'date' && inForce.content.kind === 'order'
      ? { kind: 'order', text: i.words.text, date: i.words.date, court: inForce.content.court,
        reference: inForce.content.reference, finality: inForce.content.finality, state: inForce.content.state }
      : i.words;
  const added = addVersion(i.record, i.entryId, { content, standing: inForce.standing, by: inForce.by,
    source: { kind: 'paper', draftId: i.paper.draftId, title: i.paper.title } }, i.reason, i.stamp);
  if (!added.ok) return null;
  const after = added.record.entries.find((one) => one.id === i.entryId);
  const now = after === undefined ? null : entryState(after);
  if (now === null || now.kind !== 'usable') return null;
  const people = peopleWithParties(added.record.people, i.paper.matter.parties, i.stamp);
  return { record: { ...added.record, people: [...people] }, version: now.version };
};

export const PaperView: FC<PaperViewProps> = ({ host, paper, onOpenRegister }) => {
  // The ticks of the take list, the entries whose words changed at a press, and the sentence of the last failed press.
  const [ticks, setTicks] = useState<readonly Take[]>([]);
  const [changed, setChanged] = useState<readonly string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  // A press is held while its writes wait, so a second press does the work once. No state is set after unmount.
  const waiting = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const record = host.state.record;
  // A missing or deleted case has nothing to show for the paper.
  if (record === null || record === 'missing' || record.deleted) return null;
  const notSaved = host.t('case_register.error.not_saved');
  const notRead = host.t('case_register.error.not_read');

  // Runs one press. Its answer is the sentence to show, or null when it is done. A failure shows until the next press.
  const press = (run: () => Promise<string | null>): void => {
    if (waiting.current) return;
    waiting.current = true;
    setFailure(null);
    const show = (sentence: string | null): void => { if (alive.current && sentence !== null) setFailure(sentence); };
    run()
      .then(show, () => show(notSaved))
      .finally(() => { waiting.current = false; });
  };

  const flags = flagsOf(paper.matter, record, paper.filed);
  const onChoose = (flag: CaseFlag, choice: FlagChoice): void => {
    press(async () => (paper.edit((matter) => decideFlag({ matter, record, flag, choice, stamp: stampFrom(host) }))
      ? null : notSaved));
  };
  const onOwnWords = (flag: CaseFlag, reason: 'corrected' | 'later' | null): void => {
    if (reason === null) {
      press(async () => (paper.edit((matter) => declineOwnWords(matter, flag.link)) ? null : notSaved));
      return;
    }
    const words = flag.paperWords;
    if (words === null) return;
    press(async () => {
      const stamp = stampFrom(host);
      // The register goes first; the paper only when the register was stored.
      const made: { version: CaseVersion | null } = { version: null };
      const stored = await host.state.change((rec) => {
        const next = withPaperWords({ record: rec, entryId: flag.link.entryId, words, reason, paper, stamp });
        if (next === null) return rec;
        made.version = next.version;
        return next.record;
      });
      if (!stored || made.version === null) return notSaved;
      const given: Given = { itemKind: flag.link.itemKind, itemId: flag.link.itemId, entryId: flag.link.entryId,
        version: made.version };
      return paper.edit((matter) => applyGiven(matter, [given], stamp.at)) ? null : notSaved;
    });
  };

  // The takes: rows of entries that do not stand in this paper yet, and ticks that still stand on the screen.
  const links = paperStateOf(paper.matter as Record<string, unknown>)?.links ?? [];
  const inPaper = new Set(links.filter((link) => stillIn(paper.matter, link)).map((link) => link.entryId));
  const rows = takeRows(record, paper.matter).filter((row) => !inPaper.has(row.entryId));
  const value = ticks.filter((one) => rows.some((row) => row.entryId === one.entryId && row.way !== 'none'
    && row.version?.id === one.versionId));
  const order = paper.matter.impugnedOrder;
  const heldOrder = order === null || order.text.trim() === '' ? null : order.text;
  const notYet = offersFromPaper(paper.matter).filter((offer) => offer.link === null);

  // One confirmed item of the paper goes into the register, then is linked to it in the paper.
  const onAddAndTake = async (offer: PaperOffer): Promise<boolean> => {
    const stamp = stampFrom(host);
    const made: { given: Given[] | null } = { given: null };
    const stored = await host.state.change((rec) => {
      const looks = lookAlikesOf(offer.content, rec);
      const same = looks.length === 1 && oursInForce(rec, looks[0]!);
      const result = giveToRegister({ record: rec, matter: paper.matter, draftId: paper.draftId, title: paper.title,
        items: [{ offer, standing: 'ours', by: null, as: same ? { kind: 'same', entryId: looks[0]! } : { kind: 'new' } }],
        stamp });
      if (!result.ok) return rec;
      made.given = result.given;
      return result.record;
    });
    const given = made.given;
    if (!stored || given === null) return false;
    return paper.edit((matter) => applyGiven(matter, given, stamp.at));
  };

  // The ticks go into the paper. The register is read again at the press, and nothing changes when it refuses.
  const takeIntoPaper = (): void => {
    const caseId = host.caseId;
    const takes = value;
    press(async () => {
      if (caseId === null) return notRead;
      const read = await host.withStore((store) => store.get(caseId)).catch(() => undefined);
      if (read === undefined || read === null || read.deleted) return notRead;
      const current = read;
      const stamp = stampFrom(host);
      const taken: { result: TakeResult | null } = { result: null };
      const edited = paper.edit((matter) => {
        const result = takeFromRegister({ matter, record: current, takes, replaceOrder: true, stamp });
        taken.result = result;
        return result.ok ? result.matter : matter;
      });
      if (!edited || taken.result === null) return notSaved;
      const result = taken.result;
      if (result.ok) {
        if (alive.current) { setTicks([]); setChanged([]); }
        return null;
      }
      // Refused: the entries that moved are shown, their ticks are taken back, and the record is read again.
      const moved = result.entryIds;
      if (alive.current) {
        setChanged(moved);
        setTicks((before) => before.filter((one) => !moved.includes(one.entryId)));
      }
      host.reload();
      return result.reason === 'changed' ? null : notSaved;
    });
  };

  return (
    <>
      <FlagList t={host.t} flags={flags} filed={paper.filed} onChoose={onChoose} onOpenRegister={onOpenRegister}
        onOwnWords={onOwnWords} />
      {paper.filed ? null : (
        <>
          <TakeList t={host.t} rows={rows} value={value} lastSyncedAt={host.state.lastSyncedAt} heldOrder={heldOrder}
            notYet={notYet} onChange={(next) => { setTicks(next); }} onAddAndTake={onAddAndTake} changed={changed} />
          <button type="button" style={{ marginTop: 12 }} disabled={value.length === 0} onClick={takeIntoPaper}>
            {host.t('case_register.take_into_paper')}
          </button>
        </>
      )}
      {failure === null ? null : <p role="alert">{failure}</p>}
    </>
  );
};
