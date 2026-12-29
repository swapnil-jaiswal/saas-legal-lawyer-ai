// The case register on the case page: the page, then the entries of the record with their form or conflict, and
// "Delete this case". A register write goes first, and the paper is written only when the register stored it. A
// refused write shows the not-saved line until the next press.
import { useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import { closedCase, withTypedNames } from '@arzi/core/caseHostOps';
import { addEntry, addVersion, settleEntry, withdrawEntry } from '@arzi/core/caseEntries';
import type { EntryInput, EntryProblem, EntryResult } from '@arzi/core/caseEntries';
import { lookAlikePairs } from '@arzi/core/caseLookAlike';
import { papersOfCase, paperStateOf, withPaperState } from '@arzi/core/caseMembership';
import { namesToOffer } from '@arzi/core/casePeople';
import { foldName } from '@arzi/core/caseNameForms';
import { compareForm } from '@arzi/core/masking';
import { emptyNameChoices, withConfirmedAlias, withSpellingsChecked, withWordChoice } from '@arzi/core/nameChoices';
import type { WordChoice } from '@arzi/core/nameChoices';
import { entryState } from '@arzi/core/caseState';
import type { CaseMatter, CasePaperState, CaseRecord, CaseVersion, VersionReason } from '@arzi/core/caseTypes';
import type { NameChoicesPort } from '../../drafting/nameChoicesPort';
import { CasePage } from '../../features/caseRegister/CasePage';
import { DeleteCase } from '../../features/caseRegister/DeleteCase';
import { EntryConflict } from '../../features/caseRegister/EntryConflict';
import { EntryForm } from '../../features/caseRegister/EntryForm';
import { PeopleSpellings } from '../../features/caseRegister/PeopleSpellings';
import { RegisterEntries } from '../../features/caseRegister/RegisterEntries';
import { withoutLeaves } from '../../features/caseRegister/askAgain';
import { releasePapers } from './caseFiles';
import { stampFrom } from './contract';
import type { HostPaper, RegisterViewProps } from './contract';

/** What the entry form was opened for. */
type Form = { mode: 'new' } | { mode: 'version'; entryId: string } | { mode: 'settle'; entryId: string };
/** An open form and the case it was opened for. Its key is the opening, so one form never shares a key with another. */
type Opened = Form & { caseId: string; formKey: number };
interface Outcome { stored: boolean; problem: EntryProblem | null }

const keyOf = (opened: Opened): string => `form:${opened.formKey}`;

/** The versions of an entry in conflict, or null when it is not in conflict or not there. */
const conflictVersions = (record: CaseRecord | null, entryId: string | null): CaseVersion[] | null => {
  const entry = record?.entries.find((one) => one.id === entryId);
  if (entry === undefined) return null;
  const state = entryState(entry);
  return state.kind === 'conflict' ? state.versions : null;
};

/** One of the conflicting versions as the form starts from it, so settling keeps the entry's kind and words. */
const conflictingInput = (record: CaseRecord | null, entryId: string): EntryInput | null => {
  const versions = conflictVersions(record, entryId);
  if (versions === null || versions.length === 0) return null;
  const first = versions[0]!;
  return { content: first.content, standing: first.standing, by: first.by, source: first.source };
};

/** The version in force, as the form starts from it. */
const inForce = (record: CaseRecord, entryId: string): EntryInput | null => {
  const entry = record.entries.find((one) => one.id === entryId);
  if (entry === undefined) return null;
  const state = entryState(entry);
  if (state.kind !== 'usable' && state.kind !== 'withdrawn') return null;
  const { content, standing, by, source } = state.version;
  return { content, standing, by, source };
};

export const RegisterView: FC<RegisterViewProps & {
  /** Told when an entry form opens and closes, so the panel keeps this view while words may stand in it. */
  onForm?(open: boolean): void;
  /** The saved word choices and confirmed spellings of the case, when the paper is in a case the register knows. */
  nameChoices?: NameChoicesPort;
}> = ({ host, paper, guard, onDeleted, onForm, nameChoices }) => {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [problem, setProblem] = useState<EntryProblem | null>(null);
  const [conflictEntry, setConflictEntry] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  // The versions the entry of the last refused save held when it was refused, for the version limit sentence.
  const [refusedVersions, setRefusedVersions] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  // The form is locked while its save is with the store, so no word is typed that the closing form would take away.
  const [saving, setSaving] = useState(false);
  const back = useRef<Element | null>(null);
  useEffect(() => {
    // After a refusal the cursor goes back to where it was, because the lock took it away.
    if (!saving && back.current instanceof HTMLElement && back.current.isConnected) back.current.focus();
    if (!saving) back.current = null;
  }, [saving]);
  // The presses still with the store, by key: a press that comes again gets the same answer and no second write.
  const running = useRef(new Map<unknown, Promise<boolean>>());
  // Each form opened gets a key of its own, used by the form and by its save, so a later form never takes an
  // earlier form's in-flight save.
  const nextFormKey = useRef(1);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const record = host.state.record;
  // A deleted case is an empty marker, so nothing of it is drawn or written.
  const caseRecord: CaseRecord | null = record !== null && record !== 'missing' && !record.deleted ? record : null;
  // A form that is open stays with its words when the case is deleted on another device, or could not be read again. Its
  // save is then refused and says so.
  const lastRecord = useRef<CaseRecord | null>(null);
  // The form belongs to the case it was opened for: a paper that moves to another case meanwhile does not take it along.
  if (caseRecord !== null && (opened === null || caseRecord.id === opened.caseId)) lastRecord.current = caseRecord;
  const formRecord = lastRecord.current;
  const conflict = conflictVersions(caseRecord, conflictEntry);
  // The counts of the case the form was opened for, for the entry and version limit sentences.
  const counts = formRecord === null ? undefined : {
    entries: formRecord.entries.length,
    versions: refusedVersions ?? (opened !== null && opened.mode !== 'new'
      ? formRecord.entries.find((one) => one.id === opened.entryId)?.versions.length ?? 0 : 0),
  };

  // The conflict closes once the record no longer holds it, unless a form is open.
  useEffect(() => {
    if (conflictEntry !== null && opened === null && conflictVersions(caseRecord, conflictEntry) === null) {
      setConflictEntry(null);
    }
  }, [caseRecord, conflictEntry, opened]);

  const formOpen = opened !== null;
  useEffect(() => {
    onForm?.(formOpen);
    return () => { onForm?.(false); };
  }, [onForm, formOpen]);

  const once = (key: unknown, run: () => Promise<boolean>): Promise<boolean> => {
    const held = running.current.get(key);
    if (held !== undefined) return held;
    const job = run().catch(() => false).finally(() => { running.current.delete(key); });
    running.current.set(key, job);
    return job;
  };

  // One change of the record by a rule. A refusal of the rule leaves the record as it is and says why; a store that
  // refuses says no reason.
  const write = async (rule: (rec: CaseRecord) => EntryResult | null, names: readonly string[] = []): Promise<Outcome> => {
    const seen: { accepted: boolean; problem: EntryProblem | null } = { accepted: false, problem: null };
    const stored = await host.state.change((rec) => {
      const result = rule(rec);
      // null: this is another case than the one on the screen.
      if (result === null) return rec;
      if (!result.ok) {
        seen.problem = result.problem;
        return rec;
      }
      seen.accepted = true;
      return withTypedNames(result.record, names, stampFrom(host));
    }).catch(() => false);
    return { stored: stored && seen.accepted, problem: seen.problem };
  };

  const open = (form: Form): void => {
    if (caseRecord === null) return;
    setDeleting(false);
    setRefused(false);
    setProblem(null);
    setOpened({ ...form, caseId: caseRecord.id, formKey: nextFormKey.current++ });
  };

  const save = (target: Opened, input: EntryInput, reason: VersionReason | null, names: readonly string[]): Promise<boolean> =>
    // Keyed by the opening, so another form's save is never answered by this one's.
    once(keyOf(target), async () => {
      back.current = document.activeElement;
      setSaving(true);
      setProblem(null);
      setRefused(false);
      // The versions the entry held in the record the write was refused on, so the limit sentence is that count.
      let seenVersions: number | null = null;
      const outcome = await write((rec) => {
        if (rec.id !== target.caseId) return null;
        if (target.mode !== 'new') seenVersions = rec.entries.find((one) => one.id === target.entryId)?.versions.length ?? null;
        if (target.mode === 'new') return addEntry(rec, input, stampFrom(host));
        if (target.mode === 'version') return addVersion(rec, target.entryId, input, reason, stampFrom(host));
        // Settling a conflict needs a reason, as a version does.
        return reason === null ? { ok: false, problem: 'no_reason' } : settleEntry(rec, target.entryId, input, reason, stampFrom(host));
      }, names);
      if (alive.current) {
        setSaving(false);
        if (outcome.stored) setOpened((now) => (now === target ? null : now));
        else { setProblem(outcome.problem); setRefusedVersions(seenVersions); }
      }
      return outcome.stored;
    });

  const withdraw = (entryId: string): void => {
    setRefused(false);
    void once(`withdraw:${entryId}`, async () => {
      const outcome = await write((rec) => withdrawEntry(rec, entryId, stampFrom(host)));
      if (alive.current && !outcome.stored) setRefused(true);
      return outcome.stored;
    });
  };

  const pick = (entryId: string, version: CaseVersion): void => {
    setRefused(false);
    void once(`pick:${entryId}`, async () => {
      const outcome = await write((rec) => settleEntry(rec, entryId, version, 'corrected', stampFrom(host)));
      if (alive.current) {
        if (outcome.stored) setConflictEntry(null);
        else setRefused(true);
      }
      return outcome.stored;
    });
  };

  // Confirm and Add keep the spelling on the person's own aliases in the case record and list it as confirmed in the
  // stored choices. A word's choice is kept in the stored choices under the folded word.
  const writeSpelling = async (personId: string, spelling: string): Promise<boolean> => {
    const name = spelling.trim();
    if (caseRecord === null || nameChoices === undefined || name === '') return false;
    const caseId = caseRecord.id;
    const key = compareForm(name);
    const stored = await host.state.change((rec) => {
      if (rec.id !== caseId || rec.deleted) return rec;
      let changed = false;
      const people = rec.people.map((person) => {
        if (person.id !== personId) return person;
        const aliases = Array.isArray(person.aliases) ? person.aliases : [];
        if (aliases.some((alias) => compareForm(alias) === key)) return person;
        changed = true;
        return { ...person, aliases: [...aliases, name] };
      });
      return changed ? { ...rec, people } : rec;
    }).catch(() => false);
    if (!stored) return false;
    try {
      await nameChoices.save((item) => withConfirmedAlias(item ?? emptyNameChoices(caseId), personId, name));
      return true;
    } catch {
      return false;
    }
  };

  const writeWordChoice = async (personId: string, word: string, choice: WordChoice): Promise<boolean> => {
    if (caseRecord === null || nameChoices === undefined) return false;
    const caseId = caseRecord.id;
    try {
      await nameChoices.save((item) =>
        withWordChoice(item ?? emptyNameChoices(caseId), personId, foldName(word), choice, host.now()));
      return true;
    } catch {
      return false;
    }
  };

  // The check stands for the name and the proposed spellings the advocate saw, so a rename or another spelling that
  // arrives meanwhile leaves the person unchecked.
  const writeChecked = async (personId: string, name: string, seen: readonly string[]): Promise<boolean> => {
    if (caseRecord === null || nameChoices === undefined) return false;
    const caseId = caseRecord.id;
    try {
      await nameChoices.save((item) =>
        withSpellingsChecked(item ?? emptyNameChoices(caseId), { id: personId, name }, host.now(), caseId, seen));
      return true;
    } catch {
      return false;
    }
  };

  // A Leave pressed by mistake is taken back: the word's left sentences of that paper go, so it is asked again there.
  const writeAskAgain = async (paperId: string, word: string): Promise<boolean> => {
    if (caseRecord === null || nameChoices === undefined) return false;
    const caseId = caseRecord.id;
    try {
      await nameChoices.save((item) => withoutLeaves(item ?? emptyNameChoices(caseId), caseId, paperId, word));
      return true;
    } catch {
      return false;
    }
  };

  const remove = (): Promise<boolean> => {
    if (caseRecord === null) return Promise.resolve(false);
    // The id is taken before the first await, so the papers are freed from the case that was on screen.
    const caseId = caseRecord.id;
    return once('delete', async () => {
      const seen = { accepted: false };
      const stored = await host.state.change((rec) => {
        if (rec.deleted) return rec;
        seen.accepted = true;
        return closedCase(rec, stampFrom(host));
      }).catch(() => false);
      if (!stored || !seen.accepted) return false;
      // The open paper's edit is tracked, so a flush that fails after a refused edit is not counted twice.
      const edits = { refused: false };
      const open: HostPaper = { ...paper, edit: (change) => {
        const done = paper.edit(change);
        edits.refused = !done;
        return done;
      } };
      // The case is deleted now, so a paper that could not be freed is no reason to keep the case.
      let notFreed = await releasePapers(host, open, caseId).catch(() => 1);
      const flushed = await paper.flush().catch(() => false);
      if (!flushed && !edits.refused) notFreed += 1;
      host.reload();
      onDeleted(notFreed);
      return true;
    });
  };

  // The open paper goes through its editor and is flushed; another paper is written in the store. A stored write reloads.
  const onWritePaperState = async (draftId: string, next: CasePaperState): Promise<boolean> => {
    // The body may hold newer links than the drafts list this state was built from, so only the state is changed.
    const change = (body: CaseMatter): CaseMatter =>
      withPaperState(body, { ...(paperStateOf(body as Record<string, unknown>) ?? next), state: next.state });
    try {
      let stored: boolean;
      if (draftId === paper.draftId) {
        stored = paper.edit(change);
        if (stored) stored = await paper.flush();
      } else {
        stored = await host.writeDraft(draftId, change);
      }
      if (stored) host.reload();
      return stored;
    } catch {
      return false;
    }
  };

  return (
    <>
      <CasePage
        t={host.t}
        today={host.today}
        state={host.state}
        now={host.now}
        deviceId={host.deviceId}
        newId={host.newId}
        onOpenPaper={host.openPaper}
        onWritePaperState={onWritePaperState}
        onReload={() => { host.reload(); }}
      />
      {nameChoices === undefined || caseRecord === null ? null : (
        <PeopleSpellings
          t={host.t}
          people={caseRecord.people}
          papers={host.state.papers}
          choices={nameChoices.item}
          ready={nameChoices.ready}
          onConfirm={writeSpelling}
          onAdd={writeSpelling}
          onChoice={writeWordChoice}
          onChecked={writeChecked}
          onAskAgain={writeAskAgain}
          storageRefused={nameChoices.storageRefused === true}
        />
      )}
      {refused ? <p role="alert">{host.t('case_register.error.not_saved')}</p> : null}
      {opened !== null && formRecord !== null ? (
        <fieldset disabled={saving} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
          <EntryForm
            key={keyOf(opened)}
            t={host.t}
            kind={opened.mode === 'new' ? 'new' : 'version'}
            initial={opened.mode === 'version' ? inForce(formRecord, opened.entryId)
              : opened.mode === 'settle' ? conflictingInput(formRecord, opened.entryId) : null}
            counts={counts}
            problem={problem}
            namesIn={(texts) => namesToOffer(texts, formRecord.people)}
            onSave={(input, reason, names) => save(opened, input, reason, names)}
            onCancel={() => guard(() => { if (saving) return; setOpened(null); setProblem(null); })}
          />
        </fieldset>
      ) : caseRecord === null ? null : (
        <>
          {conflict !== null && conflictEntry !== null ? (
            <EntryConflict
              t={host.t}
              versions={conflict}
              thisDeviceId={host.deviceId}
              onPick={(version) => pick(conflictEntry, version)}
              onType={() => open({ mode: 'settle', entryId: conflictEntry })}
              onClose={() => setConflictEntry(null)}
            />
          ) : (
            <RegisterEntries
              t={host.t}
              entries={caseRecord.entries}
              lookAlikes={lookAlikePairs(caseRecord)}
              thisDeviceId={host.deviceId}
              onNew={() => open({ mode: 'new' })}
              onVersion={(entryId) => open({ mode: 'version', entryId })}
              onWithdraw={withdraw}
              onSettle={(entryId) => { setRefused(false); setConflictEntry(entryId); }}
            />
          )}
          {deleting ? (
            <DeleteCase
              t={host.t}
              name={caseRecord.name.value}
              entries={caseRecord.entries.length}
              papers={papersOfCase(caseRecord.id, host.state.papers).length}
              onDelete={remove}
              onCancel={() => setDeleting(false)}
            />
          ) : (
            <button type="button" onClick={() => setDeleting(true)}>{host.t('case_register.delete')}</button>
          )}
        </>
      )}
    </>
  );
};
