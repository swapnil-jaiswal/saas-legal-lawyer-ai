// The people and spellings part of the case page: one spellings row for each hidden person, with the spellings its
// papers already use proposed, the confirmed spellings shown, and a choice saved for every single word.
import { useId, useMemo, useState } from 'react';
import type { FC } from 'react';
import type { CasePerson } from '@arzi/core/caseTypes';
import type { DraftRecord } from '@arzi/core/types';
import { hiddenPeople } from '@arzi/core/casePeople';
import { foldName, wordsOfForms } from '@arzi/core/caseNameForms';
import { soundKeysOf, strictSoundKeysOf } from '@arzi/core/caseSoundKeys';
import { readNameChoices, spellingsChecked, type CaseNameChoices, type WordChoice } from '@arzi/core/nameChoices';
import type { T } from '../../contractNext';
import { SpellingsRow } from '../caseNames/SpellingsRow';
import type { SpellingsRowWord } from '../caseNames/SpellingsRow';

export interface PeopleSpellingsProps {
  t: T;
  people: readonly CasePerson[];
  papers: readonly DraftRecord[];
  choices: CaseNameChoices | null;
  /** True once this device has read the saved choices; the part stays out of the page until then. */
  ready: boolean;
  onConfirm(personId: string, spelling: string): Promise<boolean>;
  onAdd(personId: string, spelling: string): Promise<boolean>;
  onChoice(personId: string, word: string, choice: WordChoice): Promise<boolean>;
  /** True when this device keeps the answers for this session only. */
  storageRefused?: boolean;
  /** The advocate has checked this person's spellings, with these proposed ones on screen. */
  onChecked?(personId: string, name: string, seen: readonly string[]): Promise<boolean>;
  /** Takes back a Leave answered in a paper: the word is asked again there. */
  onAskAgain?(paperId: string, word: string): Promise<boolean>;
}

const WORD = /[\p{L}\p{M}\p{N}']+/gu;
const stripApostrophes = (word: string): string => word.replace(/^'+|'+$/gu, '');

const wordsOfName = (name: string): string[] => {
  const out: string[] = [];
  for (const match of name.matchAll(WORD)) {
    const word = stripApostrophes(match[0]);
    if (word !== '') out.push(word);
  }
  return out;
};

const sameFold = (one: string, two: string): boolean => {
  const a = foldName(one);
  return a !== '' && a === foldName(two);
};

const wordsShareSound = (one: string, two: string): boolean => {
  if (sameFold(one, two)) return true;
  const loose = soundKeysOf(two);
  if (soundKeysOf(one).some((key) => loose.includes(key))) return true;
  const strict = strictSoundKeysOf(two);
  return strictSoundKeysOf(one).some((key) => strict.includes(key));
};

const nameMatchesPerson = (candidate: string, forms: readonly string[]): boolean => {
  const candidateWords = wordsOfName(candidate);
  if (candidateWords.length === 0) return false;
  return forms.some((form) => {
    const formWords = wordsOfName(form);
    return formWords.length === candidateWords.length
      && candidateWords.every((word, index) => wordsShareSound(word, formWords[index] as string));
  });
};

/** Every name or alias its papers already use for a party. */
export const paperNames = (papers: readonly DraftRecord[]): string[] => {
  const out: string[] = [];
  for (const paper of papers) {
    const body = paper.body as { parties?: unknown } | null;
    if (body === null || typeof body !== 'object' || !Array.isArray(body.parties)) continue;
    for (const party of body.parties) {
      if (party === null || typeof party !== 'object') continue;
      const row = party as { name?: unknown; aliases?: unknown };
      if (typeof row.name === 'string' && row.name.trim() !== '') out.push(row.name.trim());
      if (Array.isArray(row.aliases)) {
        for (const alias of row.aliases) {
          if (typeof alias === 'string' && alias.trim() !== '') out.push(alias.trim());
        }
      }
    }
  }
  return out;
};

const uniqueSpellings = (list: readonly string[]): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    const value = typeof raw === 'string' ? raw.trim() : '';
    const key = foldName(value);
    if (value === '' || key === '' || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
};

/** Spellings the papers already use that sound like the person and are not confirmed yet. */
export const proposalsFor = (
  person: CasePerson,
  papers: readonly DraftRecord[],
  confirmed: readonly string[],
): string[] => {
  const forms = uniqueSpellings([person.name, ...(person.aliases ?? []), ...confirmed]);
  const known = new Set(confirmed.map(foldName));
  const out: string[] = [];
  for (const candidate of paperNames(papers)) {
    const key = foldName(candidate);
    if (key === '' || known.has(key)) continue;
    if (!nameMatchesPerson(candidate, forms)) continue;
    known.add(key);
    out.push(candidate);
  }
  return out;
};

/** Every spelling Arzi looks for, the person's name first. */
const formsOf = (person: CasePerson, choices: CaseNameChoices | null): string[] => uniqueSpellings([person.name,
  ...(person.aliases ?? []), ...(readNameChoices(choices)?.people[person.id]?.confirmedAliases ?? [])]);

/** True while the advocate's check still covers this person: the same name, and no proposed spelling they have not seen. */
export const isSpellingChecked = (person: CasePerson, papers: readonly DraftRecord[], choices: CaseNameChoices | null): boolean =>
  spellingsChecked(choices, person, proposalsFor(person, papers, formsOf(person, choices)));

const choiceOf = (choices: CaseNameChoices | null, personId: string, foldedWord: string): WordChoice => {
  const read = readNameChoices(choices);
  const words = read?.people[personId]?.words ?? {};
  let latest = -Infinity;
  let choice: WordChoice = 'ask';
  for (const [key, mark] of Object.entries(words)) {
    if (foldName(key) !== foldedWord) continue;
    const at = Date.parse(mark.at);
    if (!Number.isFinite(at)) continue;
    if (at > latest) {
      latest = at;
      choice = mark.choice;
    } else if (at === latest && mark.choice === 'hide') choice = 'hide';
  }
  return choice;
};

const displayForms = (forms: readonly string[]): Map<string, string> => {
  const map = new Map<string, string>();
  for (const form of forms) {
    for (const word of wordsOfName(form)) {
      const key = foldName(word);
      if (key !== '' && !map.has(key)) map.set(key, word);
    }
  }
  return map;
};

export const PeopleSpellings: FC<PeopleSpellingsProps> = ({ t, people, papers, choices, ready, onConfirm, onAdd,
  onChoice, onChecked, onAskAgain, storageRefused = false }) => {
  const headingId = useId();
  const [refused, setRefused] = useState(false);
  const hidden = useMemo(() => hiddenPeople(people), [people]);
  if (!ready || hidden.length === 0) return null;

  // The answered words of the case, so a Hide or a Leave pressed by mistake can be taken back.
  const read = readNameChoices(choices);
  const shownWord = new Map<string, string>();
  for (const person of hidden) {
    const forms = [person.name, ...(person.aliases ?? []), ...(read?.people[person.id]?.confirmedAliases ?? [])];
    for (const [key, word] of displayForms(forms)) if (!shownWord.has(key)) shownWord.set(key, word);
  }
  const answeredHides: { personId: string; word: string; shown: string }[] = [];
  for (const person of hidden) {
    for (const [word, mark] of Object.entries(read?.people[person.id]?.words ?? {})) {
      if (mark.choice !== 'hide') continue;
      answeredHides.push({ personId: person.id, word, shown: shownWord.get(foldName(word)) ?? word });
    }
  }
  const answeredLeaves: { paperId: string; word: string; shown: string; paper: string }[] = [];
  for (const [paperId, leaves] of Object.entries(read?.papers ?? {})) {
    const title = papers.find((one) => one.meta.id === paperId)?.meta.title ?? paperId;
    for (const [word, keys] of Object.entries(leaves)) {
      if (keys.length === 0) continue;
      const bare = word.startsWith('h:') ? word.slice(2) : word;
      answeredLeaves.push({ paperId, word, shown: shownWord.get(foldName(bare)) ?? bare, paper: title });
    }
  }

  const press = (run: () => Promise<boolean>): Promise<boolean> => {
    setRefused(false);
    return run().catch(() => false).then((stored) => {
      if (!stored) setRefused(true);
      return stored;
    });
  };

  return (
    <section className="case-page__people" aria-labelledby={headingId}>
      <h2 id={headingId} tabIndex={-1} className="section-title">{t('case_names.people_spellings')}</h2>
      {refused ? <p role="alert">{t('case_register.error.not_saved')}</p> : null}
      {storageRefused ? <p role="status">{t('case_names.not_saved_device')}</p> : null}
      {hidden.map((person) => {
        const confirmedAliases = readNameChoices(choices)?.people[person.id]?.confirmedAliases ?? [];
        const confirmed = formsOf(person, choices);
        const proposals = proposalsFor(person, papers, confirmed);
        const sourceAliases = [person.name, ...(person.aliases ?? []), ...confirmedAliases];
        const { words, notLookedForAlone } = wordsOfForms({ id: person.id, name: person.name, aliases: sourceAliases });
        const shown = displayForms(sourceAliases);
        const rows: SpellingsRowWord[] = words.map((word) => ({
          word: shown.get(word) ?? word,
          choice: choiceOf(choices, person.id, word),
        }));
        const alone = notLookedForAlone.map((word) => shown.get(word) ?? word);
        return (
          <SpellingsRow
            key={person.id}
            person={person}
            proposals={proposals}
            confirmed={confirmed}
            words={rows}
            notLookedForAlone={alone}
            onConfirm={(spelling) => { void press(() => onConfirm(person.id, spelling)); }}
            onAdd={(spelling) => press(() => onAdd(person.id, spelling))}
            onChoice={(word, choice) => { void press(() => onChoice(person.id, word, choice)); }}
            checked={spellingsChecked(choices, person, proposals)}
            {...(onChecked === undefined ? {} : { onChecked: () => press(() => onChecked(person.id, person.name, proposals)) })}
          />
        );
      })}
      {answeredHides.length === 0 && answeredLeaves.length === 0 ? null : (
        <div className="case-page__answered">
          <h3 className="section-title">{t('case_names.answered_words')}</h3>
          <ul>
            {answeredHides.map((row) => (
              <li key={`hide:${row.personId}:${row.word}`}>
                <span>{row.shown}</span>{' '}
                <button type="button" aria-label={t('case_names.ask_again_word', { word: row.shown })}
                  onClick={() => { void press(() => onChoice(row.personId, row.word, 'ask')); }}>
                  {t('case_names.ask.again')}
                </button>
              </li>
            ))}
            {answeredLeaves.map((row) => (
              <li key={`leave:${row.paperId}:${row.word}`}>
                <span>{row.shown}</span> <span>{t('case_names.left_in', { paper: row.paper })}</span>{' '}
                {onAskAgain === undefined ? null : (
                  <button type="button" aria-label={t('case_names.ask_again_word', { word: row.shown })}
                    onClick={() => { void press(() => onAskAgain(row.paperId, row.word)); }}>
                    {t('case_names.ask.again')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
