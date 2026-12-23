// C3b: see EntryFormProps in ../../contractCaseRegister.ts.
// The form for a typed entry or a new version. Its words stay in the form until the parent answers onSave: a refused
// save, a re-render with new props and a close all keep them; useReportUnsaved holds them for the guard. Before the
// first save the words are checked for names; the advocate picks which to add. A press while a save is with the
// parent does nothing; only the parent's answer ends that wait, and words typed meanwhile stay held until they are sent.
import { useContext, useEffect, useId, useRef, useState } from 'react';
import type { FC, ReactNode } from 'react';
import type { EntryInput, EntryProblem } from '@arzi/core/caseEntries';
import { CASE_ENTRIES_MAX, CASE_VERSIONS_MAX } from '@arzi/core/caseTypes';
import type { EntryContent, EntrySource, OrderFinality, OrderState, Standing, VersionReason } from '@arzi/core/caseTypes';
import { dateInWordsBy } from '@arzi/core/dateWords';
import { UnsavedEditsContext, useReportUnsaved } from '../../app/unsavedEdits';
import type { EntryFormProps } from '../../contractCaseRegister';
import './EntryForm.css';

type Kind = 'fact' | 'date' | 'order';
const STANDINGS: Standing[] = ['ours', 'admitted', 'other_side_says', 'disputed'];
const REASONS: VersionReason[] = ['corrected', 'later', 'varied_by_order'];
const FINALITIES: OrderFinality[] = ['interim', 'final', 'not_known'];
const ORDER_STATES: OrderState[] = ['in_force', 'stayed', 'modified', 'set_aside', 'not_known'];
// The guard's key for the words of this form; the same key useReportUnsaved reports under.
const UNSAVED_ID = 'caseRegister:entry';
// Problems with a sentence of their own; the rest share the generic save message.
const PROBLEM_KEY: Partial<Record<EntryProblem, string>> = {
  empty: 'case_register.error.empty',
  no_standing: 'case_register.error.no_standing',
  no_source: 'case_register.error.no_source',
  no_by_whom: 'case_register.error.no_by_whom',
  no_reason: 'case_register.error.no_reason',
  unknown_entry: 'case_register.error.unknown_entry',
  other_kind: 'case_register.error.other_kind',
  deleted: 'case_register.error.deleted',
  in_conflict: 'case_register.conflict',
  unreadable: 'case_register.unreadable',
};
/** How many entries and how many versions of the open entry the case holds now, for the limit sentences. */
export interface EntryCounts { entries: number; versions: number }

interface Fields {
  kind: Kind; text: string; asOn: string; date: string; court: string; reference: string
  standing: Standing | ''; who: string; where: string; reason: VersionReason | ''
  finality: OrderFinality; state: OrderState
  document: string; paragraph: string; page: string; sourceDate: string
}

// What the form starts with. A paper's source is kept as it is; only a typed source is shown for editing. An order
// starts at not known, both for finality and for state, unless the register already holds them.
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
    finality: c?.kind === 'order' ? c.finality : 'not_known',
    state: c?.kind === 'order' ? c.state : 'not_known',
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

export const EntryForm: FC<EntryFormProps & { counts?: EntryCounts }> = ({ t, kind, initial, problem, counts, namesIn, onSave, onCancel }) => {
  const base = useId();
  // This form's own key for the guard, so a closed form's late answer cannot take another form's entry away.
  const entryId = `${UNSAVED_ID}:${base}`;
  const [baseline] = useState(() => fieldsOf(initial));
  const [f, setF] = useState<Fields>(baseline);
  const [offer, setOffer] = useState<{ names: string[]; picked: string[] } | null>(null);
  const [refused, setRefused] = useState(false);
  // One model: the last sent snapshot, the present words and one running flag. Only the answer of a save ends running.
  // The snapshot is also state, so a stored answer re-renders the words that are still unsent.
  const [sentJson, setSentJson] = useState(() => JSON.stringify(baseline));
  const sent = useRef(sentJson);
  const present = useRef<Fields>(baseline);
  const running = useRef(false);
  // True while the last answer was true and no word has changed since that save.
  const stored = useRef(false);
  // Bumped by a discard, so an answer to a save sent before it does not hold the discarded words again.
  const epoch = useRef(0);
  const alive = useRef(true);
  const edits = useContext(UnsavedEditsContext);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // A problem the parent sets while a save is with it is that parent's refusal, so the next press may send again.
  // Clearing an old problem is not an answer and releases nothing.
  const seenProblem = useRef(problem);
  useEffect(() => {
    if (problem !== null && problem !== seenProblem.current) running.current = false;
    seenProblem.current = problem;
  }, [problem]);

  // Only the words that differ from the last sent snapshot are unsaved.
  const typedNow = JSON.stringify(f) !== sentJson;
  // An edit starts a new try: an earlier list of names no longer applies and the words are not stored. A save that is
  // with the parent keeps running until its own answer.
  const set = (patch: Partial<Fields>) => {
    stored.current = false;
    setOffer(null);
    setRefused(false);
    const next = { ...present.current, ...patch };
    present.current = next;
    setF(next);
  };

  // The date as the paper wrote it, for example "early January", stays while the date itself is not changed.
  // A date entered here or changed is kept in words in the interface language, never as the raw stored date.
  const dateWords = (v: Fields): string => {
    const held = initial?.content;
    if (held?.kind === 'date' && v.date === (held.date ?? '')) return held.dateText;
    return v.date === '' ? '' : dateInWordsBy(v.date, t) ?? v.date;
  };
  const build = (v: Fields): EntryInput => {
    const content: EntryContent = v.kind === 'fact'
      ? { kind: 'fact', text: v.text, asOn: v.asOn || null }
      : v.kind === 'date'
        ? { kind: 'date', text: v.text, date: v.date || null, dateText: dateWords(v), asOn: v.asOn || null }
        : { kind: 'order', text: v.text, court: v.court, date: v.date || null, reference: v.reference,
            finality: v.finality, state: v.state };
    // Any typed source word makes a typed source, so a paragraph, page or date typed without a document is refused
    // (the core refuses a blank document) and never dropped while the form closes as saved.
    const typedSource = v.document.trim() !== '' || v.paragraph.trim() !== '' || v.page.trim() !== ''
      || v.sourceDate !== '';
    const source: EntrySource | null = typedSource
      ? { kind: 'typed', document: v.document, paragraph: v.paragraph, page: v.page,
          date: v.sourceDate || null }
      : initial?.source?.kind === 'paper' ? initial.source : null;
    const by = v.standing === 'admitted' || v.standing === 'other_side_says' ? { who: v.who, where: v.where } : null;
    return { content, standing: v.standing || null, by, source };
  };

  // The answer of the parent to the save of `snap`. Stored: the snapshot moves on, so only words typed since stay held,
  // and once the form has closed its own entry goes when nothing is left unsent. Not stored: the words stay, the
  // not-saved line shows and the next press may send again.
  const answered = (ok: boolean, snap: string, at: number) => {
    running.current = false;
    if (at !== epoch.current) return;
    if (!ok) {
      if (alive.current) setRefused(true);
      return;
    }
    sent.current = snap;
    stored.current = JSON.stringify(present.current) === snap;
    if (alive.current) setSentJson(snap);
    // Also while the form still stands: the answer may close it in the same step, before the effect that takes it off.
    if (stored.current) edits?.report(entryId, null);
  };

  // Sends the present words. Returns false: the guard's question stays open until the words are stored.
  const send = (names: readonly string[]): boolean => {
    running.current = true;
    stored.current = false;
    setRefused(false);
    const v = present.current;
    const snap = JSON.stringify(v);
    const at = epoch.current;
    // A parent that throws at once is refused like a parent that answers false, so the form is never left waiting.
    let answer: Promise<boolean>;
    try {
      answer = Promise.resolve(onSave(build(v), kind === 'version' ? (v.reason || null) : null, names));
    } catch {
      answer = Promise.resolve(false);
    }
    answer.then(ok => answered(ok, snap, at), () => answered(false, snap, at));
    return false;
  };

  // The button. The names step comes first when the words have names in them; the advocate picks which to add.
  const submit = (): boolean => {
    if (stored.current) return true;
    if (running.current) return false;
    if (offer === null) {
      const v = present.current;
      const texts = [v.text, v.document, v.who, v.where, v.court, v.reference, v.paragraph, v.page]
        .map(s => s.trim()).filter(s => s !== '');
      const found = namesIn(texts);
      if (found.length > 0) {
        setOffer({ names: found, picked: found });
        return false;
      }
    }
    return send(offer ? offer.names.filter(n => offer.picked.includes(n)) : []);
  };

  // The unsaved-words guard's save. No names are ticked for it, so the names step never blocks the guard.
  const guardSave = (): boolean => {
    if (stored.current) return true;
    if (running.current) return false;
    return send([]);
  };

  // Words typed here are held for the unsaved-words guard until they are saved or discarded.
  useReportUnsaved(entryId, typedNow ? {
    save: guardSave,
    discard: () => {
      epoch.current += 1;
      stored.current = false;
      sent.current = JSON.stringify(baseline);
      present.current = baseline;
      setSentJson(sent.current);
      setOffer(null);
      setRefused(false);
      setF(baseline);
    },
  } : null, t(kind === 'new' ? 'case_register.new_entry' : 'case_register.new_version'));

  const needsBy = f.standing === 'admitted' || f.standing === 'other_side_says';
  const problemText = problem === 'entry_limit'
    ? t('case_register.error.entry_limit', { max: CASE_ENTRIES_MAX, count: counts?.entries ?? CASE_ENTRIES_MAX })
    : problem === 'version_limit'
      ? t('case_register.error.version_limit',
        { max: CASE_VERSIONS_MAX, count: counts?.versions ?? CASE_VERSIONS_MAX })
      : problem !== null
        ? t(PROBLEM_KEY[problem] ?? 'case_register.error.not_saved')
        : refused ? t('case_register.error.not_saved') : null;

  return (
    <form className="case-entry" noValidate onSubmit={e => { e.preventDefault(); submit(); }}>
      {kind === 'new' && (
        <div className="case-entry-kinds">
          {(['fact', 'date', 'order'] as const).map(k => (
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
          <Row id={`${base}-finality`} label={t('case_register.field.finality')}>
            <select id={`${base}-finality`} value={f.finality}
              onChange={e => set({ finality: e.target.value as OrderFinality })}>
              {FINALITIES.map(v => <option key={v} value={v}>{t(`case_register.order_finality.${v}`)}</option>)}
            </select>
          </Row>
          <Row id={`${base}-order-state`} label={t('case_register.field.order_state')}>
            <select id={`${base}-order-state`} value={f.state}
              onChange={e => set({ state: e.target.value as OrderState })}>
              {ORDER_STATES.map(v => <option key={v} value={v}>{t(`case_register.order_state.${v}`)}</option>)}
            </select>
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
          <select id={`${base}-reason`} value={f.reason} required aria-required="true"
            aria-describedby={`${base}-reason-needed`}
            onChange={e => set({ reason: e.target.value as VersionReason | '' })}>
            <option value="" />
            {REASONS.map(r => <option key={r} value={r}>{t(`case_register.reason.${r}`)}</option>)}
          </select>
          <p id={`${base}-reason-needed`} className="case-entry-hint">{t('case_register.reason_needed')}</p>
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
