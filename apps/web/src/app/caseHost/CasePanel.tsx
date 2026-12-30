// The case register beside an open draft: the button of the "Draft actions" menu and the panel it opens under the
// draft's header. Every way out of the panel goes through the unsaved-words guard.
import { useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import { flagsOf } from '@arzi/core/caseFlags';
import { undoTakeOut } from '@arzi/core/caseMembership';
import { readCaseRecord } from '@arzi/core/caseState';
import { offersFromPaper } from '@arzi/core/caseEntries';
import { hiddenPeople } from '@arzi/core/casePeople';
import { CheckNamesNotice } from '../../features/caseNames/CheckNamesNotice';
import { isSpellingChecked } from '../../features/caseRegister/PeopleSpellings';
import { Icon } from '../../ui/Icon';
import type { CaseHost, HostPaper } from './contract';
import { GiveView } from './GiveView';
import { JoinView } from './JoinView';
import { PaperView } from './PaperView';
import { RegisterView } from './RegisterView';
import type { NameChoicesPort } from '../../drafting/nameChoicesPort';

const quiet = { minHeight: 44 } as const;

/** The case the open paper was taken out of, while its case id is null. */
const takenOutCase = (host: CaseHost): string | null =>
  (host as CaseHost & { takenOutCaseId?: string | null }).takenOutCaseId ?? null;

/** True when a case record says the case was deleted. */
const deletedRecord = (record: CaseHost['state']['record']): boolean =>
  record !== null && record !== 'missing' && record.deleted;

/** True when the paper is in no live case: standing alone, or in a case that was deleted. */
const free = (host: CaseHost): boolean => {
  const { record } = host.state;
  if (takenOutCase(host) !== null) return deletedRecord(record);
  return host.caseId === null || deletedRecord(record);
};

export const CaseMenuButton: FC<{ host: CaseHost; onOpen(): void }> = ({ host, onOpen }) => (
  <button type="button" className="btn-quiet" data-closes-menu="" onClick={onOpen}>
    {host.t(free(host) ? 'case_register.add_to_case' : 'case_register.open')}
  </button>
);

export const CasePanel: FC<{ host: CaseHost; paper: HostPaper; open: boolean; onOpen(): void; onClose(): void;
  guard(action: () => void): void }> = ({ host, paper, open, onOpen, onClose, guard }) => {
  const [giving, setGiving] = useState(false);
  // An open entry form keeps its view, whatever a sync brings: a case deleted elsewhere must not take typed words along.
  const [writing, setWriting] = useState(false);
  const [putBackFailed, setPutBackFailed] = useState(false);
  // Papers that could not be freed when the case of this draft was deleted. The notice goes with the panel, a joined
  // case, or another paper; a delete that ends late speaks only for the draft it began in.
  const [left, setLeft] = useState<{ draftId: string; count: number } | null>(null);
  useEffect(() => { if (!open) setLeft(null); }, [open]);
  useEffect(() => { setLeft(null); }, [paper.draftId]);
  useEffect(() => { setPutBackFailed(false); }, [paper.draftId]);
  const notFreed = left !== null && left.draftId === paper.draftId ? left.count : 0;
  const register = useRef<HTMLDivElement | null>(null);
  const back = useRef<HTMLButtonElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLElement | null>(null);
  // Set by the notice about unchecked spellings: the panel then opens at the people, not at its first control.
  const toPeople = useRef(false);
  // Opening the panel moves the focus into it, on its first control, so a keyboard user is not left on the button behind.
  // Closing it gives the focus back to the button that opened it.
  useEffect(() => {
    if (open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : document.body;
      const people = toPeople.current ? panel.current?.querySelector<HTMLElement>('.case-page__people h2') : null;
      toPeople.current = false;
      if (people) {
        people.scrollIntoView?.({ block: 'start' });
        people.focus({ preventScroll: true });
      } else back.current?.focus();
    } else if (opener.current !== null) {
      // The menu closes as it opens the panel, so its entry is gone: the focus then goes to the menu's own button.
      const kept = opener.current !== document.body && opener.current.isConnected;
      (kept ? opener.current : document.querySelector<HTMLElement>('.draft-header__more > button'))?.focus();
      opener.current = null;
    }
  }, [open]);
  const { t } = host;
  const { record, error } = host.state;
  const live = takenOutCase(host) === null && record !== null && record !== 'missing' && !record.deleted ? record : null;

  const nameChoices = (host as CaseHost & { nameChoices?: NameChoicesPort }).nameChoices;

  if (!open) {
    // A change in the register is told on the draft itself, or it would be found only at the download.
    const waiting = live !== null && !paper.filed
      && flagsOf(paper.matter, live, false).some((flag) => flag.reason !== 'own_words' && !flag.decided);
    // Nothing is said until the saved checks are read here and Drive has been asked for those of another device.
    const unchecked = live === null || paper.filed || nameChoices?.ready !== true || nameChoices.driveAsked === false ? 0
      : hiddenPeople(live.people).filter((person) => !isSpellingChecked(person, host.state.papers, nameChoices.item)).length;
    if (!waiting && unchecked === 0) return null;
    return (
      <>
        {waiting ? (
          <p role="status" style={{ margin: '0 0 12px' }}>
            <button type="button" className="btn-quiet" style={quiet} onClick={onOpen}>
              <Icon name="triangle-alert" size={16} /> {t('case_register.flags_heading')}
            </button>
          </p>
        ) : null}
        <CheckNamesNotice t={t} count={unchecked} onOpen={() => { toPeople.current = true; onOpen(); }} />
      </>
    );
  }
  const joining = !writing && (takenOutCase(host) === null
    ? (free(host) || record === 'missing')
    : (deletedRecord(record) || record === 'missing'));
  const isTakenOut = takenOutCase(host) !== null;
  const takenGone = isTakenOut && (deletedRecord(record) || record === 'missing');
  const putBack = (): void => {
    guard(() => {
      setPutBackFailed(false);
      const restore = (): void => {
        const edited = paper.edit(undoTakeOut);
        if (!edited) { setPutBackFailed(true); return; }
        void paper.flush().then((stored) => {
          if (stored) host.reload();
          else setPutBackFailed(true);
        }, () => { setPutBackFailed(true); });
      };
      const root = takenOutCase(host);
      if (root === null) { restore(); return; }
      void host.withStore(async (store) => {
        const one = readCaseRecord(await store.get(root));
        return one !== null && !one.deleted;
      }).then((held) => {
        if (held) restore();
        else { setPutBackFailed(true); host.reload(); }
      }, () => { setPutBackFailed(true); });
    });
  };
  // A free paper whose only failure is the Drive sync may still start a case on this device; the design keeps the
  // register on the device, in Drive and in the backup, so Drive follows. Any other error still holds the form.
  const syncError = (host.state as CaseHost['state'] & { syncError?: string | null }).syncError ?? null;
  const onlySync = record === null && error !== null && syncError !== null && error === syncError;
  const noForm = record === 'missing' || (record === null && error !== null && !onlySync);
  return (
    <section ref={panel} className="card" aria-label={t('case_register.open')} style={{ margin: '0 0 16px', padding: 12 }}>
      <button type="button" className="btn-quiet" style={quiet} ref={back}
        onClick={() => guard(() => { setGiving(false); onClose(); })}>
        {t('case_register.back_to_paper')}
      </button>
      {joining && !giving ? (
        <>
          {notFreed > 0 ? <p role="alert">{t('case_register.not_freed', { count: notFreed })}</p> : null}
          {record === 'missing' ? <p role="status">{t('case_register.missing')}</p> : null}
          {error === null || onlySync ? null : <p role="alert">{error}</p>}
          {onlySync ? <p role="status">{t('case_register.start_without_drive')}</p> : null}
          {host.caseId === null && !isTakenOut || record === 'missing' ? null : <p role="status">{t('case_register.deleted')}</p>}
          {/* The paper already names a case whose record is not here: no start form may make an empty one in its place. */}
          {noForm
            ? <button type="button" onClick={() => host.reload()}>{t('case_register.read_again')}</button>
            : (
              <JoinView key={paper.draftId} host={host} paper={paper} guard={guard}
                onJoined={() => { setLeft(null); setGiving(true); }} onClose={onClose} />
            )}
        </>
      ) : isTakenOut && !takenGone ? (
        <>
          <p>{t('case_register.paper.taken_out')}</p>
          <button type="button" style={quiet} onClick={putBack}>{t('case_register.take_out_undo')}</button>
          {putBackFailed ? <p role="alert">{t('case_register.error.not_saved')}</p> : null}
        </>
      ) : giving ? (
        <GiveView key={paper.draftId} host={host} paper={paper} guard={guard} onClose={() => { setGiving(false); }} />
      ) : (
        <>
          {live === null || offersFromPaper(paper.matter).every((offer) => offer.link !== null) ? null : (
            <button type="button" onClick={() => guard(() => { setGiving(true); })}>{t('case_register.add_to_register')}</button>
          )}
          <PaperView host={host} paper={paper} guard={guard}
            onOpenRegister={() => { register.current?.scrollIntoView?.({ block: 'start' }); register.current?.focus(); }} />
          <div ref={register} tabIndex={-1}>
            <RegisterView key={paper.draftId} host={host} paper={paper} guard={guard} nameChoices={nameChoices}
              onDeleted={(count) => { if (count === 0) onClose(); else setLeft({ draftId: paper.draftId, count }); }} onForm={setWriting} />
          </div>
        </>
      )}
    </section>
  );
};
