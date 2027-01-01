// Mask preview: shows exactly what will leave the browser for the relay, with each
// masked span highlighted at its own offset. The real text is never rendered here.
// The component is controlled: the workspace owns the preview, the register and the
// request; every action leaves through a prop.
import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FC, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Party, PartyRole } from '@arzi/core/matter';
import type { HiddenWord, MaskPreviewProps } from '../../contract';
import type { T } from '../../contractNext';
import type { MaskPreview as MaskPreviewData, VisibleNamePart } from '@arzi/core/masking';
import type { HideProblem } from '@arzi/core/hiddenWords';
import { hiddenPartyMarks } from '@arzi/core/partyMarks';
import { useT } from '../../i18n/language';
import { applicationSidesOfParty } from '@arzi/core/causeLabels';
import { roleLabelKeyFor } from './PartySheet';
import { Icon } from '../../ui/Icon';
import { SheetFootContext } from '../../ui/SideSheet';
import { useWide } from '../../ui/useWide';

/** A phone: below 640 px the Confirm row moves to the sheet's foot. Wider screens keep their layout. */
const PHONE_QUERY = '(max-width: 639.98px)';
import { CheckedTick, useChecked } from './CheckedTick';
import { NameQuestion } from '../sections/NameQuestion';

/** The register as the notice reads it: which party a word belongs to, by name. The role and order, when given,
 *  let the readable view name a masking token in the party's role words ("Petitioner 1"); without them a token
 *  keeps its own shape. */
export type NamedParty = Pick<Party, 'id' | 'name' | 'aliases'> &
  Partial<Pick<Party, 'role' | 'order' | 'roleChosen'>>;

// The readable chip: brass outline, navy words in the ordinary type, never code.
const chipStyle = {
  display: 'inline-block', border: '1px solid var(--brass)', borderRadius: 4, padding: '0 6px',
  color: 'var(--accent)', background: 'var(--card)', lineHeight: 1.6,
} as const;

const NO_PARTIES: readonly NamedParty[] = [];

/**
 * The readable label of every party token: [[PARTY_<n>]] holds the n-th registered party by register order, and
 * reads as the party's role word with its number among the parties of that role ("Petitioner 1", "Respondent 1").
 */
export const tokenLabels = (parties: readonly NamedParty[], label: (key: string) => string,
  paper?: string, newNames?: boolean): Map<string, string> => {
  const real = byRegisterOrder(parties);
  const labels = new Map<string, string>();
  const counts = new Map<PartyRole, number>();
  real.forEach((party, index) => {
    if (party.role === undefined || party.roleChosen === false) return;
    const roleKey = roleLabelKeyFor(party.role, paper, newNames);
    const ordinal = (counts.get(party.role) ?? 0) + 1;
    counts.set(party.role, ordinal);
    labels.set(`[[PARTY_${index + 1}]]`, `${label(roleKey)} ${ordinal}`);
  });
  return labels;
};

const byRegisterOrder = (parties: readonly NamedParty[]): NamedParty[] =>
  parties.slice().sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/**
 * The words for a party mark still in double brackets in the readable view when no role word is known for it: the
 * app's words for a hidden name, with what the register knows and never the name. A number no party holds says it is
 * not in Parties; a party whose role is not settled yet is named by its role.
 */
export const hiddenMarkWords = (parties: readonly NamedParty[], number: number, t: T, paper?: string): string => {
  const real = byRegisterOrder(parties);
  const party = number >= 1 && number <= real.length ? real[number - 1] : undefined;
  if (party === undefined) return t('masking.hidden_not_in_parties', { n: String(number) });
  const role = t(roleLabelKeyFor(party.role ?? 'other_person', paper));
  return t('masking.hidden_party_role', { n: String(number), role });
};

/** The masked text with each exact party token drawn as its readable chip; any other double-bracketed party mark,
 *  in another case, with spaces inside or with Devanagari digits, reads as a hidden name, never raw code, and
 *  everything else stays as it is. */
export const readableNodes = (text: string, labels: ReadonlyMap<string, string>, keyPrefix: string,
  hiddenMark: (number: string) => string): ReactNode[] => {
  if (typeof text !== 'string' || text === '') return [text];
  const out: ReactNode[] = [];
  const exact = /\[\[PARTY_\d+\]\]/g;
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(exact)) {
    const piece = match[0];
    const label = labels.get(piece);
    if (label === undefined) continue;
    const at = match.index ?? 0;
    if (at > last) out.push(hiddenPartyMarks(text.slice(last, at), hiddenMark));
    out.push(<span key={`${keyPrefix}-${index}`} data-token={piece} style={chipStyle}>{label}</span>);
    index += 1;
    last = at + piece.length;
  }
  if (last < text.length) out.push(hiddenPartyMarks(text.slice(last), hiddenMark));
  return out;
};

/** The parts of a name that are still visible, and the way to hide one. */
export interface HideNamePartProps {
  visibleParts?: readonly VisibleNamePart[];
  parties?: readonly NamedParty[];
  onHidePart?(partyId: string, word: string): void;
}

/** The word waiting in "Word or name to hide", kept by the caller while the sheet is shut. System Back, Cancel or
 *  Close unmount the sheet; reopened for the same matter it starts with the word still waiting (held in memory only:
 *  never sent, never hidden by itself), so Confirm and send stays off until it is hidden or the box is cleared. */
export interface HeldWordProps {
  heldWord?: string;
  /** Called with every change of the box: '' when it is cleared, when the word is hidden, or after a send. */
  onHeldWord?(word: string): void;
}

/** A warning names the kind of number, never the digits themselves. Each kind is one whole sentence in the catalogue. */
export const warningKeys: Record<MaskPreviewData['warnings'][number], string> = {
  phone: 'masking.warning.phone',
  aadhaar_like: 'masking.warning.aadhaar_like',
};

// Long text has to stay readable on a narrow screen: it wraps inside the box instead
// of scrolling sideways at 375 px.
const styles = {
  heading: { fontSize: '1rem', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 6 },
  text: {
    boxSizing: 'border-box',
    maxWidth: '100%',
    margin: 0,
    padding: 8,
    border: '1px solid var(--line)',
    borderRadius: 6,
    background: 'var(--neutral-bg)',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: '1.125rem',
    lineHeight: '28px',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    wordBreak: 'break-word',
  },
  // The readable view: the same masked text with each party token drawn as its role chip, at reading size.
  readable: {
    boxSizing: 'border-box',
    maxWidth: '100%',
    margin: 0,
    padding: 8,
    border: '1px solid var(--line)',
    borderRadius: 6,
    background: 'var(--card)',
    fontSize: '1.125rem',
    lineHeight: '28px',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    wordBreak: 'break-word',
  },
  alert: {
    boxSizing: 'border-box',
    maxWidth: '100%',
    margin: '12px 0 0',
  },
  alertTitle: { margin: 0, fontWeight: 600 },
  staleNote: { margin: '12px 0 0' },
  section: { margin: '16px 0 0', maxWidth: '100%' },
  sectionTitle: { fontSize: '0.9375rem', margin: '0 0 6px' },
  list: { margin: 0, paddingLeft: 20, maxWidth: '100%', overflowWrap: 'anywhere' },
  // The Confirm row stays at the bottom of the sheet while the rest of the sheet scrolls above it.
  actions: {
    display: 'flex', flexWrap: 'wrap', gap: 8, margin: '16px 0 0', position: 'sticky', bottom: 0, zIndex: 1,
    background: 'var(--card)', paddingTop: 12, paddingBottom: 4, borderTop: '1px solid var(--line)',
  },
  // On a phone, inside a side sheet, the Confirm row is the sheet's own foot, outside the part that scrolls, so it
  // covers nothing.
  footActions: {
    display: 'flex', flexWrap: 'wrap', gap: 8, boxSizing: 'border-box', maxWidth: '100%',
    background: 'var(--card)', padding: '12px 16px', borderTop: '1px solid var(--line)',
  },
  // Why Confirm and send is off while a word waits in the box: a whole line of its own above the buttons.
  waitsLine: { flex: '1 0 100%', margin: 0, fontSize: '0.9375rem', overflowWrap: 'anywhere' },
  // No colour here: the style classes btn-primary and btn-quiet own their own.
  button: { boxSizing: 'border-box', minHeight: 44, padding: '8px 12px', fontSize: '0.9375rem', minWidth: 0, maxWidth: '100%',
    display: 'inline-flex', alignItems: 'center', gap: 6 },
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
        <mark key={`${start}-${end}-${span.token}`} className="mask-token">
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
  } as const,
  words: { margin: '4px 0 0', paddingLeft: 20, maxWidth: '100%', overflowWrap: 'anywhere' } as const,
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 4 } as const,
  choice: { margin: '4px 0 0', paddingLeft: 20 } as const,
  done: { margin: '4px 0 0' } as const,
  button: { boxSizing: 'border-box', minHeight: 44, padding: '6px 12px', fontSize: '0.9375rem', maxWidth: '100%',
    display: 'inline-flex', alignItems: 'center', gap: 6 } as const,
} as const;

/** One word the advocate can still read, with the parties whose name holds it. */
interface WordGroup { word: string; partyIds: string[] }

// Why a word cannot be hidden, said as one whole sentence. The reason is never shown as a code.
export const problemKeys: Record<HideProblem, string> = {
  too_short: 'masking.problem.too_short',
  common_word: 'masking.problem.common_word',
  already_hidden: 'masking.problem.already_hidden',
  looks_like_code: 'masking.problem.looks_like_code',
};

// The box that hides a word of the advocate's own. Every control keeps a 44 px height on a phone, and no colour of a
// style class is overridden here.
const wordStyles = {
  section: { margin: '16px 0 0', maxWidth: '100%' } as const,
  field: { boxSizing: 'border-box', flex: '1 1 220px', minWidth: 0, maxWidth: '100%' } as const,
  label: { display: 'block', fontSize: 'var(--small-text, 13px)', fontWeight: 600, marginBottom: 4, overflowWrap: 'anywhere' } as const,
  input: { boxSizing: 'border-box', width: '100%', minWidth: 0, minHeight: 44, padding: '6px 8px', fontSize: '1rem' } as const,
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 8 } as const,
  button: { boxSizing: 'border-box', minHeight: 44, padding: '6px 12px', fontSize: '0.9375rem', maxWidth: '100%',
    display: 'inline-flex', alignItems: 'center', gap: 6 } as const,
  problem: {
    boxSizing: 'border-box', maxWidth: '100%', margin: '8px 0 0', overflowWrap: 'anywhere',
  } as const,
  done: { margin: '8px 0 0', maxWidth: '100%', overflowWrap: 'anywhere' } as const,
} as const;

/**
 * The visible parts of a party's name, with a Hide button for each. Hiding a word adds it to that party's aliases and
 * the preview is made again, so the word is gone from it. Two parties with the same word are never guessed at: the
 * advocate is told the word is in more than one name and chooses. The notice is announced, not just drawn, and it
 * keeps the focus when a word is hidden.
 */
export const VisibleNameNotice = ({ visibleParts = [], parties = [], onHidePart }: HideNamePartProps) => {
  const t = useT();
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

  const nameOf = (id: string): string => parties.find((party) => party.id === id)?.name ?? t('masking.that_party');

  const hide = (partyId: string, word: string): void => {
    pendingFocus.current = word.toLowerCase();
    setChoosing(null);
    setHidden(word);
    onHidePart?.(partyId, word);
  };

  const words = groups.map((group) => group.word);
  // One word and more than one are said in two keys, so the number of the words named agrees with the sentence.
  const sentence = words.length === 1
    ? t('masking.visible_one', { word: words[0] ?? '' })
    : t('masking.visible_many', { words: words.join(', ') });

  return (
    <div ref={boxRef} tabIndex={-1} className="callout callout--warn" style={noticeStyles.box} aria-labelledby={headingId}>
      <p id={headingId} role="status" style={{ margin: 0, fontWeight: 600 }}>
        {groups.length === 0 ? t('masking.hidden_all') : sentence}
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
                    aria-label={shared ? t('masking.hide_word_one_party', { word: group.word }) : t('masking.hide_word', { word: group.word })}
                    onClick={() => {
                      if (shared) {
                        setChoosing(key);
                        return;
                      }
                      const only = group.partyIds[0];
                      if (only !== undefined) hide(only, group.word);
                    }}
                  >
                    {t('masking.hide')}
                  </button>
                </div>
                {shared && choosing === key ? (
                  <div role="group" aria-label={t('masking.which_party', { word: group.word })} style={noticeStyles.choice}>
                    <p style={{ margin: '0 0 4px' }}>
                      {t('masking.shared_word', { word: group.word, names: group.partyIds.map(nameOf).join(', ') })}
                    </p>
                    {group.partyIds.map((partyId) => (
                      <button
                        key={partyId}
                        type="button"
                        style={noticeStyles.button}
                        onClick={() => hide(partyId, group.word)}
                      >
                        {t('masking.add_to_party', { name: nameOf(partyId) })}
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
          {t('masking.hidden_now', { word: hidden })}
        </p>
      )}
    </div>
  );
};

/** The words the advocate hid, each with a Show again button that takes it out of the mask map. */
export interface HiddenWordsProps {
  hiddenWords?: readonly HiddenWord[];
  onShowWord?(id: string): void;
}

export const HiddenWordsNotice = ({ hiddenWords = [], onShowWord }: HiddenWordsProps) => {
  const t = useT();
  const hiddenId = useId();
  if (hiddenWords.length === 0) return null;
  return (
    <section style={styles.section} aria-labelledby={hiddenId}>
      <h3 id={hiddenId} className="section-title" style={styles.sectionTitle}>{t('masking.hidden_heading')}</h3>
      <ul style={styles.list}>
        {hiddenWords.map((one) => (
          <li key={one.id} style={{ marginBottom: 6 }}>
            <span>{one.name}</span>{' '}
            <button
              type="button"
              style={wordStyles.button}
              aria-label={t('masking.show_word_again', { name: one.name })}
              onClick={() => onShowWord?.(one.id)}
            >
              {t('masking.show_again')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** A block the workspace sets while the sheet is open: the note beside the sheet says why, and it describes the button. */
export interface BlockedProps {
  blocked?: boolean;
  /** The id of the note that says why Confirm and send waits. */
  blockedNoteId?: string;
}

/** Single words of the text that may be a person's name and that no list beside them names. The advocate answers each. */
export interface PossibleNamesProps {
  possibleNames?: readonly string[];
  /** True in a new draft: Confirm and send waits until every word is answered. An older draft is asked and sends as before. */
  possibleNamesWait?: boolean;
  onNotNames?(words: readonly string[]): void;
}

export const MaskPreview: FC<MaskPreviewProps & HideNamePartProps & HeldWordProps & BlockedProps & PossibleNamesProps> = ({
  preview,
  blocked: blockedByWorkspace = false,
  blockedNoteId,
  suggestedNotInRegister,
  docType,
  suggestedPlaces = [],
  hiddenWords = [],
  onConfirm,
  onCancel,
  onAddName,
  onRefresh,
  onHideWord,
  onShowWord,
  holdsWord,
  visibleParts,
  parties,
  onHidePart,
  heldWord,
  onHeldWord,
  possibleNames = [],
  possibleNamesWait = false,
  onNotNames,
}: MaskPreviewProps & HideNamePartProps & HeldWordProps & BlockedProps & PossibleNamesProps) => {
  const t = useT();
  const headingId = useId();
  const suggestionsId = useId();
  const hideId = useId();
  const placesId = useId();
  const waitsId = useId();
  const namesWaitId = useId();
  const sheetFoot = useContext(SheetFootContext);
  const phone = useWide(PHONE_QUERY);
  const foot = phone ? sheetFoot : null;
  const wordRef = useRef<HTMLInputElement>(null);
  // Set when the advocate adds a name: from then on this very preview may no longer
  // match the register, so it may not be sent until a new one arrives.
  const [staleFor, setStaleFor] = useState<MaskPreviewData | null>(null);
  // The preview a word was hidden on or shown on. The very same object means no new preview has arrived yet, so this
  // one may not be sent. Its words are not the sign of that: a word this text did not hold changes none of them.
  const [changedOn, setChangedOn] = useState<MaskPreviewData | null>(null);
  // The box starts with the word the caller held for this matter, if any; every change is handed back to be held.
  const [word, setWordHere] = useState(heldWord ?? '');
  const onHeldWordRef = useRef(onHeldWord);
  onHeldWordRef.current = onHeldWord;
  const setWord = (next: string): void => {
    setWordHere(next);
    onHeldWordRef.current?.(next);
  };
  const [problem, setProblem] = useState<HideProblem | null>(null);
  // The word hidden at the last press, and whether this text held it: the advocate is told plainly when it did not.
  const [hidden, setHidden] = useState<{ word: string; found: boolean } | null>(null);

  const signature = signatureOf(preview);
  const stale = (staleFor !== null && staleFor === preview) || changedOn === preview;
  const leaks = preview.unmaskedHits.length > 0;
  const checked = useChecked((visibleParts?.length ?? 0) + preview.warnings.length === 0 ? null
    : JSON.stringify([signature, visibleParts ?? []]));
  // A word typed into the box and not yet hidden would leave with the text: nothing is sent until it is hidden or the
  // box is cleared.
  const wordWaits = word.trim() !== '';
  const namesWait = possibleNamesWait && possibleNames.length > 0;
  const cannotSend = stale || leaks || checked.waits || wordWaits || namesWait || blockedByWorkspace;
  // The button is described by the word that waits, and by the workspace's note while that block is set.
  const describedBy = [wordWaits ? waitsId : null, namesWait ? namesWaitId : null,
    blockedByWorkspace && blockedNoteId !== undefined ? blockedNoteId : null]
    .filter((id): id is string => id !== null).join(' ');
  const partyList = parties ?? NO_PARTIES;
  const newNames = applicationSidesOfParty(partyList[0]);
  const labels = useMemo(() => tokenLabels(partyList, t, docType === '' ? undefined : docType, newNames),
    [partyList, t, docType, newNames]);
  const hiddenMark = useCallback((number: string): string =>
    hiddenMarkWords(partyList, Number(number), t, docType === '' ? undefined : docType), [partyList, t, docType]);

  // The preview is made again by itself as soon as the text or the register changes, so the usual case needs no
  // press. Only when this same out-of-date preview is still here after that try does "Try again" appear.
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const [refreshTried, setRefreshTried] = useState<string | null>(null);
  useEffect(() => {
    if (!stale) {
      if (refreshTried !== null) setRefreshTried(null);
      return;
    }
    if (refreshTried === signature) return;
    setRefreshTried(signature);
    onRefreshRef.current();
  }, [stale, signature, refreshTried]);

  const handleAddName = (name: string): void => {
    setStaleFor(preview);
    onAddName(name);
  };

  // Whether the text holds the word as a whole word, read the way the masker reads it: "Ram" is not found in "Program".
  const wordHeld = (text: string): boolean => holdsWord?.(text) ??
    new RegExp(`(?:^|[^\\p{L}\\p{N}])${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu')
      .test(preview.masked);

  // Hiding a word of their own leaves through onHideWord, which answers null or the reason it cannot be hidden. A
  // reason is said in one sentence and the words stay in the box, so they can be put right; a word hidden is said in
  // words, the box is cleared and the focus stays in it.
  const hideWord = (asked: string): HideProblem | null => {
    const text = asked.trim().replace(/\s+/g, ' ');
    if (text === '') return null;
    // Read without regard to case, the text holds the word or it does not. The masked text alone cannot say it: a
    // word inside a party's name stands there as a token.
    const found = wordHeld(text);
    const answer = onHideWord === undefined ? null : onHideWord(text);
    if (answer !== null) {
      setProblem(answer);
      setHidden(null);
      return answer;
    }
    setProblem(null);
    setHidden({ word: text, found });
    setWord('');
    setChangedOn(preview);
    wordRef.current?.focus();
    return null;
  };

  // A word of the question is hidden the same way, but a word still waiting in the box stays there. The answer says
  // it is hidden only when the text really held it; a word that still stands inside another word is said not found.
  const hidePossible = (asked: string): HideProblem | null => {
    const answer = onHideWord === undefined ? null : onHideWord(asked);
    if (answer === null) {
      setHidden({ word: asked, found: wordHeld(asked) });
      setChangedOn(preview);
    }
    return answer;
  };

  // A selected passage of the masked text fills the box with the words it holds, and every [[PARTY_n]] token in it
  // falls away: the advocate is choosing words, never a placeholder. Nothing is pressed here.
  const fillFromSelection = (): void => {
    const chosen = (window.getSelection()?.toString() ?? '')
      .replace(/\[\[PARTY_\d+\]\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (chosen === '') return;
    setWord(chosen);
    setProblem(null);
  };

  const actions = (
    <div style={(foot === null ? styles.actions : styles.footActions) as CSSProperties} data-send-actions="">
      {wordWaits ? (
        <p id={waitsId} role="status" style={styles.waitsLine}>{t('design_m.word_waits')}</p>
      ) : null}
      {namesWait ? (
        <p id={namesWaitId} role="status" style={styles.waitsLine}>{t('masking.name_question_waits')}</p>
      ) : null}
      <button
        type="button"
        className="btn-primary"
        style={styles.button}
        aria-describedby={describedBy === '' ? undefined : describedBy}
        onClick={() => {
          if (cannotSend) return;
          onConfirm();
        }}
        disabled={cannotSend}
      >
        {t('masking.confirm')}
      </button>
      {stale && refreshTried === signature ? (
        <button type="button" className="btn-quiet" style={styles.button} onClick={() => setRefreshTried(null)}>
          {t('polish_q5.try_again')}
        </button>
      ) : null}
      <button type="button" className="btn-quiet" style={styles.button} onClick={onCancel}>
        {t('masking.cancel')}
      </button>
    </div>
  );

  return (
    <div className="card" style={{ padding: 16, margin: 0 }}>
      {/* The first line names the receiving service, then what is sent and what the advocate should check. */}
      <p style={{ margin: '0 0 10px' }}>
        {t('polish_q5.sheet_intro_exact')}
      </p>
      <h2 id={headingId} className="section-title" style={styles.heading}>
        <Icon name="eye-off" size={18} />
        {t('masking.heading')}
      </h2>

      <section>
        <h3 className="section-title" style={styles.sectionTitle}>{t('polish_q5.readable_heading')}</h3>
        <p role="region" aria-label={t('polish_q5.readable_heading')} style={styles.readable}>
          {readableNodes(preview.masked, labels, 'readable', hiddenMark)}
        </p>
      </section>

      <section style={{ marginTop: 16 }}>
        <h3 className="section-title" style={styles.sectionTitle}>{t('polish_q5.exact_heading')}</h3>
        {/* The exact masked string, byte for byte, beside the readable view: this is what leaves the browser. */}
        <pre role="region" aria-label={t('masking.heading')} style={styles.text} onMouseUp={fillFromSelection}
          onTouchEnd={fillFromSelection}>{segmentsOf(preview)}</pre>
      </section>

      <section aria-labelledby={hideId} style={wordStyles.section}>
        <h3 id={hideId} className="section-title" style={styles.sectionTitle}>
          {t('masking.hide_another_heading')}
        </h3>
        <div style={wordStyles.row}>
          <div style={wordStyles.field}>
            <label style={wordStyles.label} htmlFor={`${hideId}-word`}>
              {t('masking.word_label')}
            </label>
            <input
              id={`${hideId}-word`}
              ref={wordRef}
              style={wordStyles.input}
              type="text"
              value={word}
              onChange={(event) => {
                setWord(event.target.value);
                setProblem(null);
              }}
              onKeyDown={(event) => {
                // Enter presses "Hide this word", never while a Hindi word is still being composed.
                if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) return;
                event.preventDefault();
                hideWord(word);
              }}
            />
          </div>
          <button
            type="button"
            style={wordStyles.button}
            disabled={word.trim() === ''}
            onClick={() => hideWord(word)}
          >
            {t('polish_q5.hide_this_word')}
          </button>
        </div>
        {problem === null ? null : (
          <p role="alert" className="callout callout--danger" style={wordStyles.problem}>
            {t(problemKeys[problem])}
          </p>
        )}
        {hidden === null ? null : (
          <p role="status" style={wordStyles.done}>
            {t('masking.hidden_ok', { word: hidden.word })}
            {hidden.found ? null : ` ${t('masking.hidden_not_found')}`}
          </p>
        )}
      </section>

      {leaks ? (
        <div className="callout callout--danger" style={styles.alert} role="alert">
          <p style={styles.alertTitle}>{t('masking.not_masked_title')}</p>
          <p style={{ margin: '4px 0 0' }}>
            {t('masking.not_masked_help')}
          </p>
          <ul style={styles.list}>
            {preview.unmaskedHits.map((hit, index) => (
              <li key={`${hit}-${index}`}>{hit}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {stale ? (
        <p className="callout callout--warn" style={styles.staleNote} role="status">
          {/* Until the preview has been made again by itself the line says so; once that try is spent and the
              preview is still out of date, the line names the Try again button the advocate has to press. */}
          {t(refreshTried === signature ? 'polish_q5.stale_try_again' : 'polish_q5.stale')}
        </p>
      ) : null}

      <VisibleNameNotice visibleParts={visibleParts} parties={parties} onHidePart={onHidePart} />

      <NameQuestion words={possibleNames} onHide={hidePossible} onNotAName={(one) => onNotNames?.([one])}
        onNotNamesForRest={(words) => onNotNames?.(words)} />

      {preview.warnings.length > 0 ? (
        <section style={styles.section} aria-labelledby={`${headingId}-warnings`}>
          <h3 id={`${headingId}-warnings`} className="section-title" style={styles.sectionTitle}>
            {t('masking.warnings_heading')}
          </h3>
          <ul aria-label={t('masking.warnings_label')} style={styles.list}>
            {preview.warnings.map((warning, index) => (
              <li key={`${warning}-${index}`}>
                {t(warningKeys[warning])}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {suggestedNotInRegister.length > 0 ? (
        <section style={styles.section} aria-labelledby={suggestionsId}>
          <h3 id={suggestionsId} className="section-title" style={styles.sectionTitle}>
            {t('stagesix_sheet.possible_names')}
          </h3>
          <p style={{ margin: '0 0 6px' }}>
            {t('masking.suggestions_help')}
          </p>
          <ul style={styles.list}>
            {suggestedNotInRegister.map((name) => (
              <li key={name} style={{ marginBottom: 6 }}>
                <button type="button" style={styles.button} onClick={() => handleAddName(name)}>
                  <Icon name="plus" size={16} />
                  {t('masking.add_to_register', { name })}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {suggestedPlaces.length > 0 ? (
        <section style={styles.section} aria-labelledby={placesId}>
          <h3 id={placesId} className="section-title" style={styles.sectionTitle}>
            {t('masking.places_heading')}
          </h3>
          <p style={{ margin: '0 0 6px' }}>
            {t('masking.places_help')}
          </p>
          <ul style={styles.list}>
            {suggestedPlaces.map((place) => (
              <li key={place} style={{ marginBottom: 6 }}>
                <button type="button" style={wordStyles.button} onClick={() => hideWord(place)}>
                  {t('masking.hide_word', { word: place })}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <HiddenWordsNotice hiddenWords={hiddenWords} onShowWord={(id) => {
        setChangedOn(preview);
        onShowWord?.(id);
      }} />

      <CheckedTick state={checked} t={t} />

      {foot === null ? actions : createPortal(actions, foot)}
    </div>
  );
};
