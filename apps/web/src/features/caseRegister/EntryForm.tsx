// C3b: see EntryFormProps in ../../contractCaseRegister.ts.
// The form for a typed entry or a new version. Its words stay in the form until the parent answers onSave: a refused
// save, a re-render with new props and a close all keep them; useReportUnsaved holds them for the guard. Before the
// first save the words are checked for names; the advocate picks which to add. A press while a save is with the
// parent does nothing; the next press counts once the parent has answered with a problem or the advocate has edited.
import { useEffect, useId, useRef, useState } from 'react';
import type { FC, ReactNode } from 'react';
import type { EntryInput, EntryProblem } from '@arzi/core/caseEntries';
import type { EntryContent, EntrySource, Standing, VersionReason } from '@arzi/core/caseTypes';
import { useReportUnsaved } from '../../app/unsavedEdits';
import type { EntryFormProps } from '../../contractCaseRegister';
import './EntryForm.css';

type Kind = 'fact' | 'date' | 'order';
const STANDINGS: Standing[] = ['ours', 'admitted', 'other_side_says', 'disputed'];
const REASONS: VersionReason[] = ['corrected', 'later', 'varied_by_order'];
// Problems with a sentence of their own; the rest share the generic save message.
const PROBLEM_KEY: Partial<Record<EntryProblem, string>> = {
  no_standing: 'case_register.error.no_standing',
  no_source: 'case_register.error.no_source',
  no_by_whom: 'case_register.error.no_by_whom',
  in_conflict: 'case_register.conflict',
  unreadable: 'case_register.unreadable',
};

interface Fields {
  kind: Kind; text: string; asOn: string; date: string; court: string; reference: string
  standing: Standing | ''; who: string; where: string; reason: VersionReason | ''
  document: string; paragraph: string; page: string; sourceDate: string
}

// What the form starts with. A paper's source is kept as it is; only a typed source is shown for editing.
const fieldsOf = (initial: EntryInput | null): Fields => {
  const c = initial?.content;
  const typed = initial?.source?.kind === 'typed' ? initial.source : null;
  return {
    kind: c?.kind ?? 'fact',
    text: c?.text ?? '',
    asOn: c && c.kind !== 'order' ? (c.asOn ?? '') : '',
    date: c && c.kind !== 'fact' ? (c.date ?? '') : '',
    court: c?.kind === 'order' ? c.court : '',
    reference: c?.kind === 'order' ? c.reference : '',
    standing: initial?.standing ?? '',
    who: initial?.by?.who ?? '',
    where: initial?.by?.where ?? '',
    reason: '',
    document: typed?.document ?? '',
    paragraph: typed?.paragraph ?? '',
    page: typed?.page ?? '',
    sourceDate: typed?.date ?? '',
  };
};

const Row = ({ id, label, children }: { id: string; label: string; children: ReactNode }) => (
  <div className="case-entry-field">
    <label htmlFor={id}>{label}</label>
    {children}
  </div>
);

export const EntryForm: FC<EntryFormProps> = ({ t, kind, initial, problem, namesIn, onSave, onCancel }) => {
  const base = useId();
  const [baseline] = useState(() => fieldsOf(initial));
  const [f, setF] = useState<Fields>(baseline);
  const [offer, setOffer] = useState<{ names: string[]; picked: string[] } | null>(null);
  const sending = useRef(false);

  // The parent answered: a problem means the save was refused, so the next press may send again.
  useEffect(() => { sending.current = false; }, [problem]);

  const typedNow = JSON.stringify(f) !== JSON.stringify(baseline);
  // An edit starts a new try: an earlier list of names no longer applies; a press may send again.
  const set = (patch: Partial<Fields>) => {
    sending.current = false;
    setOffer(null);
    setF(prev => ({ ...prev, ...patch }));
  };

  const orderBase = initial?.content.kind === 'order' ? initial.content : null;

  const build = (): EntryInput => {
    const content: EntryContent = f.kind === 'fact'
      ? { kind: 'fact', text: f.text, asOn: f.asOn || null }
      : f.kind === 'date'
        ? { kind: 'date', text: f.text, date: f.date || null, dateText: f.date, asOn: f.asOn || null }
        // A typed order comes only from an order already in the register, so its finality and state are there.
        : { kind: 'order', text: f.text, court: f.court, date: f.date || null, reference: f.reference,
            finality: orderBase?.finality ?? 'final', state: orderBase?.state ?? 'in_force' };
    const source: EntrySource | null = f.document.trim() !== ''
      ? { kind: 'typed', document: f.document, paragraph: f.paragraph, page: f.page,
          date: f.sourceDate || null }
      : initial?.source?.kind === 'paper' ? initial.source : null;
    const by = f.standing === 'admitted' || f.standing === 'other_side_says' ? { who: f.who, where: f.where } : null;
    return { content, standing: f.standing || null, by, source };
  };

  const submit = (): boolean => {
    if (sending.current) return false;
    if (offer === null) {
      const texts = [f.text, f.document, f.who, f.where, f.court, f.reference, f.paragraph, f.page]
        .map(s => s.trim()).filter(s => s !== '');
      const found = namesIn(texts);
      if (found.length > 0) {
        setOffer({ names: found, picked: found });
        return false;
      }
    }
    sending.current = true;
    const names = offer ? offer.names.filter(n => offer.picked.includes(n)) : [];
    onSave(build(), kind === 'version' ? (f.reason || null) : null, names);
    // Never true: the save is with the parent, so the guard keeps its question and the words stay until it answers.
    return false;
  };

  // Words typed here are held for the unsaved-words guard until they are saved or discarded.
  useReportUnsaved('caseRegister:entry', typedNow ? {
    save: submit,
    discard: () => { sending.current = false; setOffer(null); setF(baseline); },
  } : null, t(kind === 'new' ? 'case_register.new_entry' : 'case_register.new_version'));

  const needsBy = f.standing === 'admitted' || f.standing === 'other_side_says';
  const problemText = problem === null ? null : t(PROBLEM_KEY[problem] ?? 'case_register.error.not_saved');

  return (
    <form className="case-entry" noValidate onSubmit={e => { e.preventDefault(); submit(); }}>
      {kind === 'new' && (
        <div className="case-entry-kinds">
          {(['fact', 'date'] as const).map(k => (
            <span key={k} className="case-entry-kind">
              <input type="radio" id={`${base}-kind-${k}`} name={`${base}-kind`} checked={f.kind === k}
                onChange={() => set({ kind: k })} />
              <label htmlFor={`${base}-kind-${k}`}>{t(`case_register.kind.${k}`)}</label>
            </span>
          ))}
        </div>
      )}
      <Row id={`${base}-text`} label={t('case_register.field.text')}>
        <textarea id={`${base}-text`} rows={4} value={f.text} onChange={e => set({ text: e.target.value })} />
      </Row>
      {f.kind !== 'fact' && (
        <Row id={`${base}-date`} label={t('case_register.field.date')}>
          <input id={`${base}-date`} type="date" value={f.date} onChange={e => set({ date: e.target.value })} />
        </Row>
      )}
      {f.kind !== 'order' && (
        <Row id={`${base}-as-on`} label={t('case_register.field.as_on')}>
          <input id={`${base}-as-on`} type="date" value={f.asOn} onChange={e => set({ asOn: e.target.value })} />
        </Row>
      )}
      {f.kind === 'order' && (
        <>
          <Row id={`${base}-court`} label={t('case_register.field.court')}>
            <input id={`${base}-court`} type="text" value={f.court} onChange={e => set({ court: e.target.value })} />
          </Row>
          <Row id={`${base}-reference`} label={t('case_register.field.reference')}>
            <input id={`${base}-reference`} type="text" value={f.reference}
              onChange={e => set({ reference: e.target.value })} />
          </Row>
        </>
      )}
      <Row id={`${base}-standing`} label={t('case_register.field.standing')}>
        <select id={`${base}-standing`} value={f.standing}
          onChange={e => set({ standing: e.target.value as Standing | '' })}>
          <option value="" />
          {STANDINGS.map(s => <option key={s} value={s}>{t(`case_register.standing.${s}`)}</option>)}
        </select>
      </Row>
      {needsBy && (
        <>
          <Row id={`${base}-who`} label={t('case_register.field.who')}>
            <input id={`${base}-who`} type="text" value={f.who} onChange={e => set({ who: e.target.value })} />
          </Row>
          <Row id={`${base}-where`} label={t('case_register.field.where')}>
            <input id={`${base}-where`} type="text" value={f.where} onChange={e => set({ where: e.target.value })} />
          </Row>
        </>
      )}
      <Row id={`${base}-document`} label={t('case_register.field.document')}>
        <input id={`${base}-document`} type="text" value={f.document} onChange={e => set({ document: e.target.value })} />
      </Row>
      <Row id={`${base}-paragraph`} label={t('case_register.field.paragraph')}>
        <input id={`${base}-paragraph`} type="text" value={f.paragraph} onChange={e => set({ paragraph: e.target.value })} />
      </Row>
      <Row id={`${base}-page`} label={t('case_register.field.page')}>
        <input id={`${base}-page`} type="text" value={f.page} onChange={e => set({ page: e.target.value })} />
      </Row>
      <Row id={`${base}-source-date`} label={t('case_register.field.source_date')}>
        <input id={`${base}-source-date`} type="date" value={f.sourceDate}
          onChange={e => set({ sourceDate: e.target.value })} />
      </Row>
      {kind === 'version' && (
        <Row id={`${base}-reason`} label={t('case_register.field.reason')}>
          <select id={`${base}-reason`} value={f.reason}
            onChange={e => set({ reason: e.target.value as VersionReason | '' })}>
            <option value="" />
            {REASONS.map(r => <option key={r} value={r}>{t(`case_register.reason.${r}`)}</option>)}
          </select>
        </Row>
      )}
      {offer && (
        <div className="case-entry-names">
          <p>{t('case_register.names_found')}</p>
          {offer.names.map((n, i) => (
            <span key={n} className="case-entry-name">
              <input type="checkbox" id={`${base}-name-${i}`} checked={offer.picked.includes(n)}
                onChange={() => setOffer({ names: offer.names,
                  picked: offer.picked.includes(n) ? offer.picked.filter(p => p !== n) : [...offer.picked, n] })} />
              <label htmlFor={`${base}-name-${i}`}>{n}</label>
            </span>
          ))}
        </div>
      )}
      {problemText !== null && <p role="alert">{problemText}</p>}
      <div className="case-entry-actions">
        <button type="submit">{t('case_register.save')}</button>
        <button type="button" onClick={() => onCancel()}>{t('case_register.cancel')}</button>
      </div>
    </form>
  );
};
