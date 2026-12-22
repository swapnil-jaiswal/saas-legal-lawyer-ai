// The case register on the case page: the page, then the entries of the record with their form or conflict, and
// "Delete this case". A register write goes first, and the paper is written only when the register stored it. A
// refused write shows the not-saved line until the next press.
import { useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import { closedCase, withTypedNames } from '@arzi/core/caseHostOps';
import { addEntry, addVersion, settleEntry, withdrawEntry } from '@arzi/core/caseEntries';
import type { EntryInput, EntryProblem, EntryResult } from '@arzi/core/caseEntries';
import { lookAlikePairs } from '@arzi/core/caseLookAlike';
import { papersOfCase, withPaperState } from '@arzi/core/caseMembership';
import { namesToOffer } from '@arzi/core/casePeople';
import { entryState } from '@arzi/core/caseState';
import type { CaseMatter, CasePaperState, CaseRecord, CaseVersion, VersionReason } from '@arzi/core/caseTypes';
import { CasePage } from '../../features/caseRegister/CasePage';
import { DeleteCase } from '../../features/caseRegister/DeleteCase';
import { EntryConflict } from '../../features/caseRegister/EntryConflict';
import { EntryForm } from '../../features/caseRegister/EntryForm';
import { RegisterEntries } from '../../features/caseRegister/RegisterEntries';
import { releasePapers } from './caseFiles';
import { stampFrom } from './contract';
import type { RegisterViewProps } from './contract';

/** What the entry form was opened for. Its key follows this, so the words stay when the record changes. */
type Opened = { mode: 'new' } | { mode: 'version'; entryId: string } | { mode: 'settle'; entryId: string };
interface Outcome { stored: boolean; problem: EntryProblem | null }

const keyOf = (opened: Opened): string => (opened.mode === 'new' ? 'new' : `${opened.mode}:${opened.entryId}`);

/** The versions of an entry in conflict, or null when it is not in conflict or not there. */
const conflictVersions = (record: CaseRecord | null, entryId: string | null): CaseVersion[] | null => {
  const entry = record?.entries.find((one) => one.id === entryId);
  if (entry === undefined) return null;
  const state = entryState(entry);
  return state.kind === 'conflict' ? state.versions : null;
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
}> = ({ host, paper, guard, onDeleted, onForm }) => {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [problem, setProblem] = useState<EntryProblem | null>(null);
  const [conflictEntry, setConflictEntry] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // The presses still with the store, by key: a press that comes again gets the same answer and no second write.
  const running = useRef(new Map<string, Promise<boolean>>());
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const record = host.state.record;
  // A deleted case is an empty marker, so nothing of it is drawn or written.
  const caseRecord: CaseRecord | null = record !== null && record !== 'missing' && !record.deleted ? record : null;
  // A form that is open stays with its words when the case is deleted on another device, or could not be read again. Its
  // save is then refused and says so.
  const lastRecord = useRef<CaseRecord | null>(null);
  if (caseRecord !== null) lastRecord.current = caseRecord;
  const formRecord = caseRecord ?? lastRecord.current;
  const conflict = conflictVersions(caseRecord, conflictEntry);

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

  const once = (key: string, run: () => Promise<boolean>): Promise<boolean> => {
    const held = running.current.get(key);
    if (held !== undefined) return held;
    const job = run().catch(() => false).finally(() => { running.current.delete(key); });
    running.current.set(key, job);
    return job;
  };

  // One change of the record by a rule. A refusal of the rule leaves the record as it is and says why; a store that
  // refuses says no reason.
  const write = async (rule: (rec: CaseRecord) => EntryResult, names: readonly string[] = []): Promise<Outcome> => {
    const seen: { accepted: boolean; problem: EntryProblem | null } = { accepted: false, problem: null };
    const stored = await host.state.change((rec) => {
      const result = rule(rec);
      if (!result.ok) {
        seen.problem = result.problem;
        return rec;
      }
      seen.accepted = true;
      return withTypedNames(result.record, names, stampFrom(host));
    }).catch(() => false);
    return { stored: stored && seen.accepted, problem: seen.problem };
  };

  const open = (target: Opened): void => {
    setDeleting(false);
    setRefused(false);
    setProblem(null);
    setOpened(target);
  };

  const save = (target: Opened, input: EntryInput, reason: VersionReason | null, names: readonly string[]): Promise<boolean> =>
    once('save', async () => {
      setProblem(null);
      setRefused(false);
      const outcome = await write((rec) => {
        if (target.mode === 'new') return addEntry(rec, input, stampFrom(host));
        if (target.mode === 'version') return addVersion(rec, target.entryId, input, reason, stampFrom(host));
        // Settling a conflict needs a reason, as a version does.
        return reason === null ? { ok: false, problem: 'no_reason' } : settleEntry(rec, target.entryId, input, reason, stampFrom(host));
      }, names);
      if (alive.current) {
        if (outcome.stored) setOpened((now) => (now === target ? null : now));
        else setProblem(outcome.problem);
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
      // The case is deleted now, so a paper that could not be freed is no reason to keep the case.
      await releasePapers(host, paper, caseId).catch(() => false);
      await paper.flush().catch(() => false);
      host.reload();
      onDeleted();
      return true;
    });
  };

  // The open paper goes through its editor and is flushed; another paper is written in the store. A stored write reloads.
  const onWritePaperState = async (draftId: string, next: CasePaperState): Promise<boolean> => {
    const change = (body: CaseMatter): CaseMatter => withPaperState(body, next);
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
      />
      {refused ? <p role="alert">{host.t('case_register.error.not_saved')}</p> : null}
      {opened !== null && formRecord !== null ? (
        <EntryForm
          key={keyOf(opened)}
          t={host.t}
          kind={opened.mode === 'new' ? 'new' : 'version'}
          initial={opened.mode === 'version' ? inForce(formRecord, opened.entryId) : null}
          problem={problem}
          namesIn={(texts) => namesToOffer(texts, formRecord.people)}
          onSave={(input, reason, names) => save(opened, input, reason, names)}
          onCancel={() => guard(() => { setOpened(null); setProblem(null); })}
        />
      ) : caseRecord === null ? null : (
        <>
          {conflict !== null && conflictEntry !== null ? (
            <EntryConflict
              t={host.t}
              versions={conflict}
              thisDeviceId={host.deviceId}
              onPick={(version) => pick(conflictEntry, version)}
              onType={() => setOpened({ mode: 'settle', entryId: conflictEntry })}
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
