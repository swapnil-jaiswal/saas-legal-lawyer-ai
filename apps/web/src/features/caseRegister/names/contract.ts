// Contract of the name screens of the case register. Lead-owned: no piece edits this file. Types only.
//
// Every screen here is controlled and shows what it is given. None reads a store, a clock or the network, and none
// decides which word is hidden: the host works that out, hands it in and acts on the answers.
import type { T } from '../../../contractNext';

/** A choice for one single word of a person's spellings: hide it wherever it stands alone, or ask in each paper. */
export type WordChoice = 'hide' | 'ask';
/** key: the form the host stores the choice under. shown: the word as the advocate typed it. */
export interface NameWord { key: string; shown: string }
/** The single words of some spellings, and the ones never looked for alone (titles, endings, company words). */
export interface NameWords { words: readonly NameWord[]; notLookedForAlone: readonly string[] }

export interface NamePerson {
  id: string
  name: string
  /** Every stored spelling other than the name. They stay: a stored spelling is never taken off here. */
  spellings: readonly string[]
  /** Spellings the app proposes, for example in the other script. None is ticked at the start. */
  proposed: readonly string[]
  /** The stored choices by NameWord.key. A word without one is asked about, and is shown so. */
  choices: Readonly<Record<string, WordChoice>>
  /** false: the advocate has not confirmed this person's spellings yet. */
  checked: boolean
}

/** added: new spellings only, ticked or typed. choices: only the words whose choice was pressed in this form, so an
 *  untouched word never overwrites a choice made on another device. */
export interface SpellingsAnswer { personId: string; added: readonly string[]; choices: Readonly<Record<string, WordChoice>> }

/** SpellingsForm.tsx: one person's spellings and the choice for each single word, confirmed once for the case. */
export interface SpellingsFormProps { t: T; person: NamePerson
  /** The words of the name and of every spelling handed in. Asked again whenever the list on the form changes. */
  wordsOf(spellings: readonly string[]): NameWords
  /** true: stored, and the host closes the form. false or a rejection: the form keeps everything and says so. */
  onSave(answer: SpellingsAnswer): Promise<boolean>
  /** The form keeps its unsaved words for the guard, as EntryForm does, so the host closes it through that guard. */
  onCancel(): void }

/** NamesList.tsx: the people of the case, those still to be checked first, with the way into each form. */
export interface NamesListProps { t: T; people: readonly NamePerson[]; onOpen(personId: string): void }

/** CheckNamesNotice.tsx: the notice in a paper whose case has people still to be checked. Nothing at a count of 0. */
export interface CheckNamesNoticeProps { t: T; count: number; onOpen(): void }

/** A piece of the advocate's text. marks: [start, end) offsets of the word in it; a mark that does not fit the text
 *  is passed over and the text is always shown whole. */
export interface MarkedText { text: string; marks: readonly (readonly [number, number])[] }

export type RowAnswer = 'hide' | 'leave';
export interface AskRow {
  id: string
  word: string
  /** Longer words that begin with `word`, which is hidden already. When there are any, the row asks about these and
   *  not about the word itself, and its heading names them. Empty for a word that stands alone. */
  joined: readonly string[]
  /** The hidden people the word may stand for: one, or more when they share it. */
  people: readonly string[]
  /** The party shown openly who also uses this word, or null. */
  alsoVisible: string | null
  /** Every sentence the answer covers. All of them are shown. */
  sentences: readonly MarkedText[]
  answer: RowAnswer | null
  /** true: it was answered before and a sentence is new or has changed, so it is asked again. */
  askedAgain: boolean
}
/** HideOrLeaveCard.tsx: one card for a paper. Nothing goes on while a row has no answer. */
export interface HideOrLeaveCardProps { t: T; rows: readonly AskRow[]
  /** true: the host is working on the answers. The card takes no press except Cancel. */
  busy: boolean
  onAnswer(rowId: string, answer: RowAnswer): void
  /** Called only when every row has an answer. */
  onContinue(): void; onCancel(): void }

export type PlaceAnswer = 'hide_words' | 'hide_value' | 'leave_out';
export interface OpenPlace {
  id: string
  /** Where it stands, in plain words and in the language on screen, for example "Facts, item 3". */
  where: string
  piece: MarkedText
  /** true: the advocate's own words. false: a judgment's passage, a page of a read document or a file name. */
  own: boolean
  answer: PlaceAnswer | null
}
/** OpenPlacesCard.tsx: a request that was held back, with each place where a name can still be read. An own place
 *  offers hide_words only; any other place offers hide_value and leave_out. */
export interface OpenPlacesCardProps { t: T; places: readonly OpenPlace[]; busy: boolean
  onAnswer(placeId: string, answer: PlaceAnswer): void
  /** Called only when every place has an answer. */
  onContinue(): void; onCancel(): void }
