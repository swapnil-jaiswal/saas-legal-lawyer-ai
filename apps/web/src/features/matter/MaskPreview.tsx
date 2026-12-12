// Mask preview: shows exactly what will leave the browser for the relay, with each
// masked span highlighted at its own offset. The real text is never rendered here.
// The component is controlled: the workspace owns the preview, the register and the
// request; every action leaves through a prop.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FC, ReactNode } from 'react';
import type { Party } from '@arzi/core/matter';
import type { MaskPreviewProps } from '../../contract';
import type { MaskPreview as MaskPreviewData, VisibleNamePart } from '@arzi/core/masking';

/** The register as the notice reads it: which party a word belongs to, by name. */
export type NamedParty = Pick<Party, 'id' | 'name' | 'aliases'>;

/** The parts of a name that are still visible, and the way to hide one. */
export interface HideNamePartProps {
  visibleParts?: readonly VisibleNamePart[];
  parties?: readonly NamedParty[];
  onHidePart?(partyId: string, word: string): void;
}

/** A warning names the kind of number, never the digits themselves. */
const warningLabels: Record<MaskPreviewData['warnings'][number], string> = {
  phone: 'Phone number',
  aadhaar_like: 'Aadhaar-like number',
};

const WARNING_HINT = 'It is not masked. Remove it from the text before sending.';

// Long text has to stay readable on a narrow screen: it wraps inside the box instead
// of scrolling sideways at 375 px.
const styles = {
  heading: { fontSize: 16, margin: '0 0 8px' },
  text: {
    boxSizing: 'border-box',
    maxWidth: '100%',
    margin: 0,
    padding: 8,
    border: '1px solid #d0d0d0',
    borderRadius: 6,
    background: '#f7f7f7',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: 14,
    lineHeight: 1.5,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    wordBreak: 'break-word',
  },
  mark: { background: '#ffe58a', color: 'inherit', padding: '0 1px', borderRadius: 2 },
  alert: {
    boxSizing: 'border-box',
    maxWidth: '100%',
    margin: '12px 0 0',
    padding: 8,
    border: '1px solid #c66',
    borderRadius: 6,
    background: '#fdf1f1',
    color: '#7a1f1f',
  },
  alertTitle: { margin: 0, fontWeight: 600 },
  staleNote: { margin: '12px 0 0', color: '#6b4b00' },
  section: { margin: '12px 0 0', maxWidth: '100%' },
  sectionTitle: { fontSize: 15, margin: '0 0 6px' },
  list: { margin: 0, paddingLeft: 20, maxWidth: '100%', overflowWrap: 'anywhere' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: 8, margin: '16px 0 0' },
  button: { boxSizing: 'border-box', padding: '8px 12px', fontSize: 15, minWidth: 0, maxWidth: '100%' },
} as const;

/**
 * Cuts the masked string into text and highlighted spans, using each span's offsets
 * as given. Out-of-order or overlapping spans are clamped so no character is lost
 * and no character is shown twice.
 */
const segmentsOf = (preview: MaskPreviewData): ReactNode[] => {
  const spans = [...preview.spans].sort((a, b) => a.start - b.start || a.end - b.end);
  const pieces: ReactNode[] = [];
  let at = 0;
  for (const span of spans) {
    const start = Math.min(Math.max(span.start, at), preview.masked.length);
    const end = Math.min(Math.max(span.end, start), preview.masked.length);
    if (start > at) pieces.push(preview.masked.slice(at, start));
    if (end > start) {
      pieces.push(
        <mark key={`${start}-${end}-${span.token}`} style={styles.mark}>
          {preview.masked.slice(start, end)}
        </mark>,
      );
    }
    at = Math.max(at, end);
  }
  if (at < preview.masked.length) pieces.push(preview.masked.slice(at));
  return pieces;
};

/** What the advocate is looking at, so a stale preview is told apart by its content. */
const signatureOf = (preview: MaskPreviewData): string =>
  JSON.stringify([preview.masked, preview.spans, preview.unmaskedHits, preview.warnings]);

const noticeStyles = {
  box: {
    boxSizing: 'border-box',
    maxWidth: '100%',
    margin: '12px 0 0',
    padding: 8,
    border: '1px solid #d9a400',
    borderRadius: 6,
    background: '#fffbe6',
    color: '#5c4500',
  } as const,
  words: { margin: '4px 0 0', paddingLeft: 20, maxWidth: '100%', overflowWrap: 'anywhere' } as const,
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 4 } as const,
  choice: { margin: '4px 0 0', paddingLeft: 20 } as const,
  done: { margin: '4px 0 0' } as const,
  button: { boxSizing: 'border-box', minHeight: 40, padding: '6px 12px', fontSize: 15, maxWidth: '100%' } as const,
} as const;

/** One word the advocate can still read, with the parties whose name holds it. */
interface WordGroup { word: string; partyIds: string[] }

/**
 * The visible parts of a party's name, with a Hide button for each. Hiding a word adds it to that party's aliases and
 * the preview is made again, so the word is gone from it. Two parties with the same word are never guessed at: the
 * advocate is told the word is in more than one name and chooses. The notice is announced, not just drawn, and it
 * keeps the focus when a word is hidden.
 */
export const VisibleNameNotice = ({ visibleParts = [], parties = [], onHidePart }: HideNamePartProps) => {
  const headingId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);
  // The word whose Hide was just pressed: the focus follows it, or the notice, when the preview is made again.
  const pendingFocus = useRef<string | null>(null);
  const [hidden, setHidden] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<string | null>(null);

  const groups = useMemo((): WordGroup[] => {
    const byWord = new Map<string, WordGroup>();
    for (const part of visibleParts) {
      const key = part.word.toLowerCase();
      const group = byWord.get(key) ?? { word: part.word, partyIds: [] };
      if (!group.partyIds.includes(part.partyId)) group.partyIds.push(part.partyId);
      byWord.set(key, group);
    }
    return [...byWord.values()];
  }, [visibleParts]);

  // A hidden word keeps the focus in the notice: the button is left alone while it is still drawn, and once the word
  // is gone the focus moves to the next word, else to the line that says what happened.
  useEffect(() => {
    const word = pendingFocus.current;
    if (word === null) return;
    const box = boxRef.current;
    if (box === null) return;
    const buttons = [...box.querySelectorAll('button')];
    if (buttons.some((button) => button.dataset['word'] === word)) return;
    pendingFocus.current = null;
    (buttons[0] ?? doneRef.current ?? box).focus();
  }, [groups, hidden]);

  if (groups.length === 0 && hidden === null) return null;

  const nameOf = (id: string): string => parties.find((party) => party.id === id)?.name ?? 'that party';

  const hide = (partyId: string, word: string): void => {
    pendingFocus.current = word.toLowerCase();
    setChoosing(null);
    setHidden(word);
    onHidePart?.(partyId, word);
  };

  const words = groups.map((group) => group.word);
  const sentence = words.length === 1
    ? `Part of a party's name is still visible: ${words[0]}. Press Hide to add it as another name of that party.`
    : `Parts of a party's names are still visible: ${words.join(', ')}. Press Hide to add each as another name of that party.`;

  return (
    <div ref={boxRef} tabIndex={-1} style={noticeStyles.box} aria-labelledby={headingId}>
      <p id={headingId} role="status" style={{ margin: 0, fontWeight: 600 }}>
        {groups.length === 0 ? 'A visible part of a name was hidden.' : sentence}
      </p>

      {groups.length === 0 ? null : (
        <ul style={noticeStyles.words}>
          {groups.map((group) => {
            const key = group.word.toLowerCase();
            const shared = group.partyIds.length > 1;
            return (
              <li key={key}>
                <div style={noticeStyles.row}>
                  <span>{group.word}</span>
                  <button
                    type="button"
                    style={noticeStyles.button}
                    data-word={key}
                    aria-label={shared ? `Hide ${group.word} for one party` : `Hide ${group.word}`}
                    onClick={() => {
                      if (shared) {
                        setChoosing(key);
                        return;
                      }
                      const only = group.partyIds[0];
                      if (only !== undefined) hide(only, group.word);
                    }}
                  >
                    Hide
                  </button>
                </div>
                {shared && choosing === key ? (
                  <div role="group" aria-label={`Which party has ${group.word}`} style={noticeStyles.choice}>
                    <p style={{ margin: '0 0 4px' }}>
                      {`More than one party has the word ${group.word}: ${group.partyIds.map(nameOf).join(', ')}. ` +
                        'Choose the party it belongs to.'}
                    </p>
                    {group.partyIds.map((partyId) => (
                      <button
                        key={partyId}
                        type="button"
                        style={noticeStyles.button}
                        onClick={() => hide(partyId, group.word)}
                      >
                        {`Add to ${nameOf(partyId)}`}
                      </button>
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {hidden === null ? null : (
        <p ref={doneRef} tabIndex={-1} role="status" style={noticeStyles.done}>
          {`${hidden} is now hidden. The preview is made again below.`}
        </p>
      )}
    </div>
  );
};

export const MaskPreview: FC<MaskPreviewProps & HideNamePartProps> = ({
  preview,
  suggestedNotInRegister,
  onConfirm,
  onCancel,
  onAddName,
  onRefresh,
  visibleParts,
  parties,
  onHidePart,
}: MaskPreviewProps & HideNamePartProps) => {
  const headingId = useId();
  const suggestionsId = useId();
  // Set when the advocate adds a name: from then on this very preview may no longer
  // match the register, so it may not be sent until a new one arrives.
  const [staleFor, setStaleFor] = useState<{ preview: MaskPreviewData; signature: string } | null>(null);

  const signature = signatureOf(preview);
  const stale = staleFor !== null && (staleFor.preview === preview || staleFor.signature === signature);
  const leaks = preview.unmaskedHits.length > 0;
  const blocked = stale || leaks;

  const handleAddName = (name: string): void => {
    setStaleFor({ preview, signature });
    onAddName(name);
  };

  return (
    <div>
      <h2 id={headingId} style={styles.heading}>
        Masked text
      </h2>
      <p style={{ margin: '0 0 6px' }}>
        This is the exact text that leaves the browser. Names are replaced by tokens and restored on the way back.
      </p>

      <section aria-labelledby={headingId}>
        <pre style={styles.text}>{segmentsOf(preview)}</pre>
      </section>

      {leaks ? (
        <div style={styles.alert} role="alert">
          <p style={styles.alertTitle}>Names not masked</p>
          <p style={{ margin: '4px 0 0' }}>
            These names would be sent as they are. Add each one to the register, then refresh the preview.
          </p>
          <ul style={styles.list}>
            {preview.unmaskedHits.map((hit, index) => (
              <li key={`${hit}-${index}`}>{hit}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {stale ? (
        <p style={styles.staleNote} role="status">
          The register changed after this preview was made. Refresh the preview before sending.
        </p>
      ) : null}

      <VisibleNameNotice visibleParts={visibleParts} parties={parties} onHidePart={onHidePart} />

      {preview.warnings.length > 0 ? (
        <section style={styles.section} aria-labelledby={`${headingId}-warnings`}>
          <h3 id={`${headingId}-warnings`} style={styles.sectionTitle}>
            Check before sending
          </h3>
          <ul aria-label="Warnings" style={styles.list}>
            {preview.warnings.map((warning, index) => (
              <li key={`${warning}-${index}`}>
                {warningLabels[warning]}: {WARNING_HINT}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {suggestedNotInRegister.length > 0 ? (
        <section style={styles.section} aria-labelledby={suggestionsId}>
          <h3 id={suggestionsId} style={styles.sectionTitle}>
            Names found in the text
          </h3>
          <p style={{ margin: '0 0 6px' }}>
            These names are not in the party register. Add the ones that are parties, so they are masked too.
          </p>
          <ul style={styles.list}>
            {suggestedNotInRegister.map((name) => (
              <li key={name} style={{ marginBottom: 6 }}>
                <button type="button" style={styles.button} onClick={() => handleAddName(name)}>
                  {`Add ${name} to register`}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div style={styles.actions}>
        <button
          type="button"
          style={styles.button}
          onClick={() => {
            if (blocked) return;
            onConfirm();
          }}
          disabled={blocked}
        >
          Confirm and send
        </button>
        <button type="button" style={styles.button} onClick={onRefresh}>
          Refresh preview
        </button>
        <button type="button" style={styles.button} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
};
