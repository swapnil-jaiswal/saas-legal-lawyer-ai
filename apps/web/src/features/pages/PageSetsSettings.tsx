// Piece PG4-WEB-SETS: the named page sets on the settings screen (props: apps/web/src/contractPages.ts, decisions:
// packages/core/src/pageFormat.ts). Every change goes through the pure functions of pageSets.ts and leaves as a whole
// new library through onChange; a change the library refuses shows its problem in one role="alert" line. Every word
// comes through `t` (catalogue area pages_sets), so the screen reads in English or Hindi, and the set names, document
// titles and numbers stay data in both.
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, FC } from 'react';
import type { PageSet, SetNameProblem } from '@arzi/core/pageFormat';
import { MAX_PAGE_SETS, MAX_SET_NAME } from '@arzi/core/pageFormat';
import { copyPageSet, createPageSet, removePageSet, setDefaultPageSet, updatePageSet } from '@arzi/core/pageSets';
import type { LibraryResult } from '@arzi/core/pageFormat';
import type { PageSetsSettingsProps } from '../../contractPages';
import { Icon } from '../../ui/Icon';
import { PageValuesForm } from './PageValuesForm';
import { docTypeName } from '../doctype/docTypeName';

const styles = {
  panel: { boxSizing: 'border-box', maxWidth: '100%', padding: 16 },
  heading: {
    display: 'inline-flex', alignItems: 'center', gap: 6,
    margin: '0 0 12px', maxWidth: '100%', fontSize: '1.125rem', overflowWrap: 'anywhere',
  },
  subheading: { margin: '0 0 8px', maxWidth: '100%', fontSize: '0.9375rem', overflowWrap: 'anywhere' },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, margin: '0 0 10px', maxWidth: '100%' },
  label: { minWidth: 0, overflowWrap: 'anywhere' },
  // One column for the names of the types, so the boxes beside them line up; on a phone the box drops under its name.
  defaultLabel: { flex: '1 1 18rem', minWidth: 0, overflowWrap: 'anywhere' },
  input: { boxSizing: 'border-box', flex: '1 1 160px', minWidth: 0, maxWidth: '100%', padding: '4px 6px' },
  select: { boxSizing: 'border-box', flex: '1 1 18rem', minWidth: 0, maxWidth: '100%', padding: '4px 6px' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 0 10px', maxWidth: '100%' },
  button: { maxWidth: '100%', overflowWrap: 'anywhere' },
  card: { boxSizing: 'border-box', maxWidth: '100%', margin: '0 0 12px', padding: 12 },
  setName: { margin: '0 0 8px', maxWidth: '100%', fontSize: '0.9375rem', overflowWrap: 'anywhere' },
  note: { margin: '0 0 10px', maxWidth: '100%', overflowWrap: 'anywhere' },
  alert: { margin: '0 0 12px', maxWidth: '100%', overflowWrap: 'anywhere' },
} as const satisfies Record<string, CSSProperties>;

/** The catalogue key of a refusal, and the number it names where its words name one. */
const problemKey = (problem: SetNameProblem): string => `pages_sets.${problem}`;
const problemParams = (problem: SetNameProblem): Readonly<Record<string, string | number>> | undefined => {
  if (problem === 'name_too_long') return { max: MAX_SET_NAME };
  if (problem === 'too_many_sets') return { max: MAX_PAGE_SETS };
  return undefined;
};

export const PageSetsSettings: FC<PageSetsSettingsProps> = ({
  t, library, standard, paperSize, docTypes, onChange, newId, now,
}) => {
  const baseId = useId();
  const nameId = `${baseId}-new-name`;
  /** The name typed for a new set. */
  const [newName, setNewName] = useState('');
  /** The last change the library refused, shown in words under the screen. */
  const [problem, setProblem] = useState<SetNameProblem | null>(null);
  /** The set whose values are open in the form, if any. */
  const [editingId, setEditingId] = useState<string | null>(null);
  /** The set being renamed, and the name typed for it. */
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState('');
  /** The set whose removal is waiting for the advocate's answer. */
  const [removingId, setRemovingId] = useState<string | null>(null);
  const newNameRef = useRef<HTMLInputElement | null>(null);
  const renameInputs = useRef(new Map<string, HTMLInputElement>());
  const renameButtons = useRef(new Map<string, HTMLButtonElement>());
  const removeButtons = useRef(new Map<string, HTMLButtonElement>());
  const removeConfirms = useRef(new Map<string, HTMLButtonElement>());
  const lastRenamingId = useRef<string | null>(null);
  const lastRemovingId = useRef<string | null>(null);

  // Opening a rename or remove question moves the keyboard into it; closing it returns the keyboard to the
  // control it came from, so focus never drops to the page body.
  useEffect(() => {
    if (renamingId !== null) {
      lastRenamingId.current = renamingId;
      renameInputs.current.get(renamingId)?.focus();
      return;
    }
    const last = lastRenamingId.current;
    if (last !== null) {
      lastRenamingId.current = null;
      renameButtons.current.get(last)?.focus();
    }
  }, [renamingId]);
  useEffect(() => {
    if (removingId !== null) {
      lastRemovingId.current = removingId;
      removeConfirms.current.get(removingId)?.focus();
      return;
    }
    const last = lastRemovingId.current;
    if (last !== null) {
      lastRemovingId.current = null;
      removeButtons.current.get(last)?.focus();
    }
  }, [removingId]);

  /** A whole library leaves on success; a refusal stays on this screen in its own words. */
  const apply = (result: LibraryResult): boolean => {
    if (result.ok) {
      setProblem(null);
      onChange(result.library);
      return true;
    }
    setProblem(result.problem);
    return false;
  };

  const makeSet = (): void => {
    if (apply(createPageSet(library, newName, {}, newId(), now()))) setNewName('');
  };

  const copySet = (set: PageSet): void => {
    // "Bench (copy)", then "Bench (copy) 2" and so on, so a second press makes a second copy.
    const first = t('pages_sets.copy_name', { name: set.name });
    let result = copyPageSet(library, set.id, newId(), first, now());
    for (let count = 2; !result.ok && result.problem === 'name_taken' && count <= library.sets.length + 1; count += 1) {
      result = copyPageSet(library, set.id, newId(), `${first} ${count}`, now());
    }
    apply(result);
  };

  const renameSet = (set: PageSet): void => {
    if (apply(updatePageSet(library, set.id, { name: renameName }, now()))) setRenamingId(null);
  };

  const confirmRemove = (set: PageSet): void => {
    if (apply(removePageSet(library, set.id))) {
      lastRemovingId.current = null;
      setRemovingId(null);
      // The card and its controls are gone after this change; the new-name field stays on the screen.
      newNameRef.current?.focus();
    }
  };

  return (
    <div className="card" style={styles.panel}>
      <h2 className="section-title" style={styles.heading}>
        <Icon name="file-text" size={18} />
        {t('pages_sets.heading')}
      </h2>

      <div style={styles.row}>
        <label htmlFor={nameId} style={styles.label}>
          {t('pages_sets.new_name')}
        </label>
        <input
          ref={newNameRef}
          id={nameId}
          type="text"
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          style={styles.input}
        />
        <button type="button" onClick={makeSet} style={styles.button}>
          {t('pages_sets.create')}
        </button>
      </div>

      {problem === null ? null : (
        <p role="alert" className="callout callout--danger" style={styles.alert}>
          {t(problemKey(problem), problemParams(problem))}
        </p>
      )}

      {library.sets.length === 0 ? <p className="muted" style={styles.note}>{t('pages_sets.none_yet')}</p> : null}

      {library.sets.map((set) => {
        const headingId = `${baseId}-set-${set.id}`;
        const renameId = `${baseId}-rename-${set.id}`;
        return (
          <section key={set.id} className="card" aria-labelledby={headingId} style={styles.card}>
            <h3 id={headingId} className="section-title" style={styles.setName}>
              {set.name}
            </h3>

            <div style={styles.actions}>
              <button type="button" style={styles.button} onClick={() => setEditingId(editingId === set.id ? null : set.id)}>
                {t('pages_sets.edit')}
              </button>
              <button
                type="button"
                style={styles.button}
                ref={(node) => {
                  if (node === null) renameButtons.current.delete(set.id);
                  else renameButtons.current.set(set.id, node);
                }}
                onClick={() => {
                  setRenamingId(set.id);
                  setRenameName(set.name);
                }}
              >
                {t('pages_sets.rename')}
              </button>
              <button type="button" style={styles.button} onClick={() => copySet(set)}>
                {t('pages_sets.copy')}
              </button>
              <button
                type="button"
                style={styles.button}
                ref={(node) => {
                  if (node === null) removeButtons.current.delete(set.id);
                  else removeButtons.current.set(set.id, node);
                }}
                onClick={() => setRemovingId(set.id)}
              >
                {t('pages_sets.remove')}
              </button>
            </div>

            {renamingId === set.id ? (
              <div style={styles.row}>
                <label htmlFor={renameId} style={styles.label}>
                  {t('pages_sets.rename_label', { name: set.name })}
                </label>
                <input
                  ref={(node) => {
                    if (node === null) renameInputs.current.delete(set.id);
                    else renameInputs.current.set(set.id, node);
                  }}
                  id={renameId}
                  type="text"
                  value={renameName}
                  onChange={(event) => setRenameName(event.target.value)}
                  style={styles.input}
                />
                <button type="button" style={styles.button} onClick={() => renameSet(set)}>
                  {t('pages_sets.rename_confirm')}
                </button>
                <button type="button" style={styles.button} onClick={() => setRenamingId(null)}>
                  {t('pages_sets.cancel')}
                </button>
              </div>
            ) : null}

            {removingId === set.id ? (
              <div>
                <p className="muted" style={styles.note}>{t('pages_sets.remove_note')}</p>
                <div style={styles.actions}>
                  <button
                    type="button"
                    style={styles.button}
                    ref={(node) => {
                      if (node === null) removeConfirms.current.delete(set.id);
                      else removeConfirms.current.set(set.id, node);
                    }}
                    onClick={() => confirmRemove(set)}
                  >
                    {t('pages_sets.remove_confirm')}
                  </button>
                  <button type="button" style={styles.button} onClick={() => setRemovingId(null)}>
                    {t('pages_sets.cancel')}
                  </button>
                </div>
              </div>
            ) : null}

            {editingId === set.id ? (
              <PageValuesForm
                t={t}
                legend={t('pages_sets.values_legend', { name: set.name })}
                values={set.values}
                standard={standard}
                paperSize={paperSize}
                onChange={(next) => apply(updatePageSet(library, set.id, { values: next }, now()))}
                onReset={() => apply(updatePageSet(library, set.id, { values: {} }, now()))}
              />
            ) : null}
          </section>
        );
      })}

      <h3 className="section-title" style={styles.subheading}>{t('pages_sets.defaults_heading')}</h3>
      {docTypes.map((docType) => {
        const selectId = `${baseId}-default-${docType.id}`;
        return (
          <div key={docType.id} style={styles.row}>
            <label htmlFor={selectId} style={styles.defaultLabel}>
              {t('pages_sets.default_for', { doc_type: docTypeName(docType.id, t) })}
            </label>
            <select
              id={selectId}
              value={library.defaults[docType.id] ?? ''}
              onChange={(event) =>
                apply(setDefaultPageSet(library, docType.id, event.target.value === '' ? null : event.target.value))
              }
              style={styles.select}
            >
              <option value="">{t('pages_sets.no_default')}</option>
              {library.sets.map((set) => (
                <option key={set.id} value={set.id}>
                  {set.name}
                </option>
              ))}
            </select>
          </div>
        );
      })}
    </div>
  );
};
