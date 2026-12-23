// "Add to case register": the confirmed items of the open paper that are not in the register yet. The register is
// written first, and the paper gets its links only when the register stored the items.
import { useRef } from 'react';
import type { FC } from 'react';
import { lookAlikesOf as lookAlikesIn } from '@arzi/core/caseLookAlike';
import { offersFromPaper } from '@arzi/core/caseEntries';
import { applyGiven, giveToRegister } from '@arzi/core/caseHostOps';
import type { Given } from '@arzi/core/caseHostOps';
import type { CaseEntry, CaseRecord } from '@arzi/core/caseTypes';
import type { PaperOffer } from '@arzi/core/caseEntries';
import { AddToRegister } from '../../features/caseRegister/AddToRegister';
import type { AddItem } from '../../contractCaseRegister';
import type { GiveViewProps } from './contract';
import { stampFrom } from './contract';

export const GiveView: FC<GiveViewProps> = ({ host, paper, guard, onClose }) => {
  // The choices and typed words stay when the case is deleted on another device, or could not be read again. Their save
  // is then refused and says so.
  const lastRecord = useRef<CaseRecord | null>(null);
  const held = host.state.record;
  // They belong to the case they were made for, so a paper that moves to another case does not take them along.
  if (held !== null && held !== 'missing' && !held.deleted
    && (lastRecord.current === null || lastRecord.current.id === held.id)) lastRecord.current = held;
  const record = lastRecord.current;
  // Nothing held and no record: still loading, or the register can't be read, which says so with a way to try again.
  if (record === null) {
    const unread = held === null && host.state.error !== null ? host.state.error : null;
    if (unread === null && held !== 'missing') return null;
    return (
      <>
        <p role="alert">{held === 'missing' ? host.t('case_register.missing') : unread}</p>
        <button type="button" onClick={() => host.reload()}>{host.t('case_register.read_again')}</button>
      </>
    );
  }

  const offers = offersFromPaper(paper.matter).filter((offer) => offer.link === null);
  const lookAlikesOf = (offer: PaperOffer): CaseEntry[] => {
    const ids = lookAlikesIn(offer.content, record);
    return record.entries.filter((entry) => ids.includes(entry.id));
  };

  const onAdd = async (items: readonly AddItem[]): Promise<boolean> => {
    const stamp = stampFrom(host);
    const matter = paper.matter;
    const out: { given: Given[] | null } = { given: null };
    // The rules can refuse: then the record is handed back as it was, and nothing is stored.
    const stored = await host.state.change((current) => {
      if (current.id !== record.id) return current;
      const put = giveToRegister({ record: current, matter, draftId: paper.draftId, title: paper.title, items, stamp });
      if (!put.ok) return current;
      out.given = put.given;
      return put.record;
    }).catch(() => false);
    if (!stored || out.given === null) return false;
    const given = out.given;
    // The register holds the items now, so the paper's side is written even when its draft can't be changed; the caller
    // is told the paper was not linked rather than that all was saved.
    if (!paper.edit((m) => applyGiven(m, given, host.now()))) return false;
    return paper.flush();
  };

  return (
    <AddToRegister t={host.t} offers={offers} lookAlikesOf={lookAlikesOf} onAdd={onAdd}
      onCancel={() => guard(onClose)} />
  );
};
