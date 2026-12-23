// One person's spellings and the choice for each single word, confirmed once for the case. The words stay in the form
// until the parent answers onSave: a refused save keeps everything and says so, and useReportUnsaved holds the words
// for the guard while they are not stored. A press while a save is with the parent does nothing; only the parent's
// answer ends that wait. An answer that comes after a discard brings no words back.
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { UnsavedEditsContext, useReportUnsaved } from '../../../app/unsavedEdits';
import type { NamePerson, NameWords, SpellingsAnswer, SpellingsFormProps, WordChoice } from './contract';
import { useCardFocus } from './cardParts';
import './names.css';

interface FormState {
  typed: string
  ticked: readonly string[]
  added: readonly string[]
  pressed: Readonly<Record<string, WordChoice>>
  already: boolean
  notSaved: boolean
  stored: boolean
}

type Taken = { kind: 'empty' } | { kind: 'already' } | { kind: 'taken'; next: FormState };

const cleanOf = (s: string): string => s.trim().replace(/\s+/g, ' ').normalize('NFC');
const keyOf = (s: string): string => cleanOf(s).toLowerCase();
const uniqueOf = (list: readonly string[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const clean = cleanOf(raw);
    const key = keyOf(raw);
    if (clean === '' || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
};

// What is listed already (the name and the stored spellings) and the proposals still open to tick.
const shapeOf = (person: NamePerson) => {
  const storedList = uniqueOf([person.name, ...person.spellings]);
  const listed = new Set(storedList.map(keyOf));
  const proposals = uniqueOf(person.proposed).filter((p) => !listed.has(keyOf(p)));
  return { storedList, listed, proposals };
};
type Shape = ReturnType<typeof shapeOf>;

const tickedOf = (v: FormState, shape: Shape): string[] => shape.proposals.filter((p) => v.ticked.includes(p));

// What was typed, and what was ticked and is no longer proposed; never a spelling that is stored by now.
const addedOf = (v: FormState, shape: Shape): string[] =>
  uniqueOf([...v.ticked.filter((p) => !shape.proposals.includes(p)), ...v.added]).filter((a) => !shape.listed.has(keyOf(a)));

const wordsFor = (v: FormState, shape: Shape, wordsOf: SpellingsFormProps['wordsOf']): NameWords =>
  wordsOf(uniqueOf([...shape.storedList, ...tickedOf(v, shape), ...addedOf(v, shape)]));

const answerOf = (v: FormState, person: NamePerson, shape: Shape,
  wordsOf: SpellingsFormProps['wordsOf']): SpellingsAnswer => {
  const on = new Set(wordsFor(v, shape, wordsOf).words.map((w) => w.key));
  const choices: Record<string, WordChoice> = {};
  for (const [key, choice] of Object.entries(v.pressed)) if (on.has(key)) choices[key] = choice;
  return { personId: person.id, added: [...tickedOf(v, shape), ...addedOf(v, shape)], choices };
};

// The typed text taken in as an Add press does it: blank does nothing, a listed one is refused, a proposal is ticked.
const takeTyped = (v: FormState, shape: Shape): Taken => {
  const clean = cleanOf(v.typed);
  if (clean === '') return { kind: 'empty' };
  const key = keyOf(clean);
  if (shape.listed.has(key) || addedOf(v, shape).some((a) => keyOf(a) === key)) return { kind: 'already' };
  const proposal = shape.proposals.find((p) => keyOf(p) === key);
  if (proposal !== undefined) {
    const ticked = v.ticked.includes(proposal) ? v.ticked : [...v.ticked, proposal];
    return { kind: 'taken', next: { ...v, typed: '', ticked } };
  }
  return { kind: 'taken', next: { ...v, typed: '', added: [...v.added, clean] } };
};

const PersonForm = ({ t, person, wordsOf, onSave, onCancel }: SpellingsFormProps) => {
  const base = useId();
  // This form's own key for the guard, so a closed form's late answer cannot take another form's entry away.
  const entryId = `caseRegister:spellings:${base}`;
  const edits = useContext(UnsavedEditsContext);
  const [baseline] = useState<FormState>(() => ({
    typed: '', ticked: [], added: [], pressed: {}, already: false, notSaved: false, stored: false }));
  const [s, setS] = useState<FormState>(baseline);
  const [saving, setSaving] = useState(false);
  const latest = useRef<FormState>(baseline);
  // The props as the latest render saw them, for handlers that a guard may call after a later render.
  const shape = shapeOf(person);
  const live = useRef({ person, wordsOf, onSave, shape });
  live.current = { person, wordsOf, onSave, shape };
  const running = useRef(false);
  // Bumped by a discard, so an answer to a save sent before it brings nothing back.
  const epoch = useRef(0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // Focus goes to the heading when the form opens and back to the control that opened it when it goes away.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const boxRef = useRef<HTMLInputElement>(null);
  useCardFocus(headingRef);

  const commit = (next: FormState) => {
    latest.current = next;
    if (alive.current) setS(next);
  };
  // Any change starts a new try: the words are no longer stored and the alerts go.
  const edit = (patch: Partial<FormState>) => commit({ ...latest.current, ...patch, already: false, notSaved: false, stored: false });

  const addPress = () => {
    const taken = takeTyped(latest.current, live.current.shape);
    if (taken.kind === 'empty') return;
    if (taken.kind === 'already') { commit({ ...latest.current, already: true }); return; }
    commit({ ...taken.next, already: false, notSaved: false, stored: false });
  };

  // The parent's answer to the save of `sent`. A discard since then (epoch) takes the answer away; a true answer
  // releases the guard's entry even after the form has closed.
  const answered = (ok: boolean, at: number, sent: FormState) => {
    running.current = false;
    if (alive.current) setSaving(false);
    if (at !== epoch.current) return;
    if (!ok) {
      commit({ ...latest.current, notSaved: true });
      return;
    }
    if (latest.current === sent) commit({ ...sent, already: false, notSaved: false, stored: true });
    edits?.report(entryId, null);
  };

  // Confirm, and the guard's save: the typed text is taken in first. Returns true only when already stored.
  const submit = (): boolean => {
    if (latest.current.stored) return true;
    if (running.current) return false;
    const cur = live.current;
    const taken = takeTyped(latest.current, cur.shape);
    const sent: FormState = { ...(taken.kind === 'taken' ? taken.next : latest.current), already: false, notSaved: false };
    commit(sent);
    running.current = true;
    if (alive.current) setSaving(true);
    const at = epoch.current;
    let pending: Promise<boolean>;
    try {
      pending = Promise.resolve(cur.onSave(answerOf(sent, cur.person, cur.shape, cur.wordsOf)));
    } catch {
      pending = Promise.resolve(false);
    }
    pending.then((ok) => answered(ok, at, sent), () => answered(false, at, sent));
    return false;
  };

  const discard = () => {
    epoch.current += 1;
    commit(baseline);
  };

  const shownTicked = tickedOf(s, shape);
  const shownAdded = addedOf(s, shape);
  const words = wordsFor(s, shape, wordsOf);
  const pressedChanged = words.words.some(({ key }) => s.pressed[key] !== undefined && s.pressed[key] !== (person.choices[key] ?? 'ask'));
  const dirty = !s.stored && (s.typed !== '' || shownTicked.length > 0 || shownAdded.length > 0 || pressedChanged);

  // Words typed or changed here are held for the unsaved-words guard until they are saved or discarded.
  useReportUnsaved(entryId, dirty ? { save: submit, discard } : null, t('case_names.form.heading', { name: person.name }));

  const toggle = (p: string) => edit({ ticked: s.ticked.includes(p) ? s.ticked.filter((x) => x !== p) : [...s.ticked, p] });
  const press = (key: string, choice: WordChoice) => edit({ pressed: { ...s.pressed, [key]: choice } });
  // The pressed button goes away with its spelling, so the focus moves to the box beside it.
  const removeAdded = (spelling: string) => {
    const others = (list: readonly string[]) => list.filter((a) => keyOf(a) !== keyOf(spelling));
    edit({ added: others(s.added), ticked: others(s.ticked) });
    boxRef.current?.focus();
  };

  // Enter on a tick box or a radio submits a form in a browser, so only the button itself confirms.
  return (
    <form className="case-names" noValidate onSubmit={(e) => e.preventDefault()}>
      <h3 ref={headingRef} tabIndex={-1} className="section-title">{t('case_names.form.heading', { name: person.name })}</h3>
      <p>{t('case_names.form.help')}</p>
      <h4>{t('case_names.form.stored')}</h4>
      <ul className="case-names__list" aria-label={t('case_names.form.stored')}>
        {shape.storedList.map((x) => <li key={x}>{x}</li>)}
      </ul>
      {shape.proposals.length > 0 && (
        <div className="case-names__field">
          <h4>{t('case_names.form.proposed')}</h4>
          <p>{t('case_names.form.proposed_help')}</p>
          <div className="case-names__choices">
            {shape.proposals.map((p) => (
              <label key={p} className="case-names__choice">
                <input type="checkbox" checked={s.ticked.includes(p)} disabled={saving} onChange={() => toggle(p)} />
                {p}
              </label>
            ))}
          </div>
        </div>
      )}
      <div className="case-names__field">
        <label htmlFor={`${base}-add`}>{t('case_names.form.add_label')}</label>
        <div className="case-names__choices">
          <input ref={boxRef} id={`${base}-add`} type="text" value={s.typed} disabled={saving}
            onChange={(e) => edit({ typed: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); addPress(); }
            }} />
          <button type="button" disabled={saving} onClick={() => addPress()}>{t('case_names.form.add')}</button>
        </div>
        {s.already && <p role="alert" className="callout callout--warn">{t('case_names.form.already')}</p>}
      </div>
      {shownAdded.length > 0 && (
        <div className="case-names__field">
          <h4>{t('case_names.form.added')}</h4>
          <ul className="case-names__list">
            {shownAdded.map((a) => (
              <li key={a} className="case-names__row">
                <span>{a}</span>
                <button type="button" aria-label={t('case_names.form.remove_of', { spelling: a })}
                  disabled={saving} onClick={() => removeAdded(a)}>
                  {t('case_names.form.remove')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <h4>{t('case_names.form.words')}</h4>
      <p>{t('case_names.form.words_help')}</p>
      {words.words.length === 0 && <p>{t('case_names.form.no_words')}</p>}
      {words.words.map((w) => {
        const choice = s.pressed[w.key] ?? person.choices[w.key] ?? 'ask';
        return (
          <fieldset key={w.key} className="case-names__item">
            <legend className="case-names__legend">{t('case_names.form.word_group', { word: w.shown })}</legend>
            <div className="case-names__choices">
              <label className="case-names__choice">
                <input type="radio" name={`${base}-word-${w.key}`} value="hide" checked={choice === 'hide'}
                  disabled={saving} onChange={() => press(w.key, 'hide')} />
                {t('case_names.form.hide')}
              </label>
              <label className="case-names__choice">
                <input type="radio" name={`${base}-word-${w.key}`} value="ask" checked={choice === 'ask'}
                  disabled={saving} onChange={() => press(w.key, 'ask')} />
                {t('case_names.form.ask')}
              </label>
            </div>
          </fieldset>
        );
      })}
      {words.notLookedForAlone.length > 0 && (
        <p>{t('case_names.form.not_alone', { words: words.notLookedForAlone.join(', ') })}</p>
      )}
      {s.notSaved && <p role="alert" className="callout callout--danger">{t('case_names.form.not_saved')}</p>}
      <div className="case-names__actions">
        <button type="button" className="btn-primary" aria-disabled={saving} onClick={() => submit()}>
          {saving ? t('case_names.form.saving') : t('case_names.form.confirm')}
        </button>
        <button type="button" onClick={() => onCancel()}>{t('case_names.cancel')}</button>
      </div>
    </form>
  );
};

/** One form for each person: another person starts a new form, so no word or choice is ever carried over. */
export const SpellingsForm = (props: SpellingsFormProps) => <PersonForm key={props.person.id} {...props} />;
