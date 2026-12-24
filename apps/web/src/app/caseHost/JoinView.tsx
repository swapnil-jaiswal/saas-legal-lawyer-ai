// "Add to a case", or "Start a new case", for an open paper. The register is written first, then the paper's link.
import { useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import { startCase, listCases } from './caseFiles';
import type { JoinViewProps } from './contract';
import { stampFrom } from './contract';
import { JoinCase } from '../../features/caseRegister/JoinCase';
import { readCaseLink } from '@arzi/core/newPaperCase';
import { linkPaper, withoutCase } from '@arzi/core/caseMembership';
import { readCaseRecord } from '@arzi/core/caseState';
import type { CaseMatter } from '@arzi/core/caseTypes';

type Case = { id: string; name: string; papers: number };

export const JoinView: FC<JoinViewProps> = ({ host, paper, guard, onJoined, onClose }) => {
  const record = host.state.record;
  const deleted = typeof record === 'object' && record !== null && record.deleted;
  // A paper that is in a case offers no other case.
  const inCase = host.caseId !== null && !deleted;
  const [cases, setCases] = useState<Case[]>([]);
  const [unread, setUnread] = useState(false);
  const live = useRef(true);
  // The id of the case this view started, so a second press after a failed link joins it and starts no other case.
  const made = useRef<string | null>(null);

  useEffect(() => {
    live.current = true;
    if (!inCase) {
      host.withStore(async (store) => listCases(store, await host.readDrafts()))
        .then((found) => { if (live.current) setCases([...found]); })
        .catch(() => { if (live.current) { setCases([]); setUnread(true); } });
    }
    return () => { live.current = false; };
    // Read once, when the view opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Writes the paper's link to the case. Answers false when the paper can't be changed or flushed.
  const link = async (caseId: string): Promise<boolean> => {
    const edited = paper.edit((m) => {
      const before = host.caseRoot ?? readCaseLink((m as Record<string, unknown>).caseLink)?.root ?? paper.draftId;
      // Items linked to another case are dropped, so they are not carried over.
      const base = before === caseId ? m : withoutCase(m);
      return linkPaper(base as CaseMatter, paper.draftId, caseId);
    });
    if (!edited) return false;
    if (!(await paper.flush())) return false;
    host.reload();
    onJoined();
    return true;
  };

  const onStart = async (name: string): Promise<boolean> => {
    const reuse = made.current !== null || inCase;
    const wanted = made.current ?? (inCase && host.caseId !== null ? host.caseId : host.rootId ?? paper.draftId);
    const parties = paper.matter.parties;
    const stamp = stampFrom(host);
    const id = await host.withStore((store) => startCase(store, { wantedId: wanted, inCase: reuse, name, parties, stamp }))
      .catch(() => null);
    if (id === null) return false;
    made.current = id;
    return link(id);
  };

  // The case must still be there and live when the paper joins it.
  const onJoin = async (caseId: string): Promise<boolean> => {
    const held = await host.withStore(async (store) => {
      const one = readCaseRecord(await store.get(caseId));
      return one !== null && !one.deleted;
    }).catch(() => false);
    return held ? link(caseId) : false;
  };

  // A paper that names a case whose record is missing here offers no form: a new record under that id would replace
  // the real case's record on the next sync.
  if (record === 'missing') return null;

  return (
    <>
      {unread ? <p role="alert">{host.t('case_register.error.not_read')}</p> : null}
      <JoinCase t={host.t} paperTitle={paper.title} cases={cases} onJoin={onJoin} onStart={onStart}
        onCancel={() => guard(onClose)} />
    </>
  );
};
