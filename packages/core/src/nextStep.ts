// The one line "what to do next" for a draft, and the one button beside it (gf100). Pure: it reads the small state
// the screen already holds and returns the first thing that is true for this draft and paper type. Every word is an
// i18n key (next_step.*), in English and Hindi. One line and one button at a time; singular forms where one is meant.

export type NextDocKind = 'petition' | 'application' | 'notice' | 'plaint' | 'appeal' | 'vakalatnama' | 'other';

/** The place the main button takes the advocate to; `place` names the item focus lands on. */
export type NextPlace = 'parties' | 'order' | 'facts' | 'dates' | 'questions' | 'section' | 'review' | 'basis'
  | 'send' | 'authorities' | 'revise_grounds' | 'download' | 'word_check' | 'done';

export type NextStage = 'brief' | 'draft' | 'check';

/** What the app already knows about the draft, in the small shape nextStep needs. */
export interface NextState {
  docKind: NextDocKind;
  /** Parties of the paper named so far. A paper needs the petitioner and the respondent named. */
  petitioners: number;
  respondents: number;
  /** This paper prints a cause title or has two sides; one side alone is never enough for it. */
  hasTwoSides?: boolean;
  /** The app's own words for the two sides, where the paper names them (petitioner/respondent, plaintiff/defendant). */
  partyFirst?: string;
  partySecond?: string;
  /** Further remedies to look at before filing (delay, etc.): writs and appeals only. */
  extraRemedies?: boolean;
  /** The choices this paper offers a sworn paragraph's basis, joined for the line. */
  basisChoices?: string;
  /** The Word page-number check is switched on: the post-download line carries its button. */
  wordCheckOn?: boolean;
  /** Order and facts given: a fact was brought back from the extraction. */
  orderAndFactsGiven: boolean;
  /** Text is typed in the order or facts box, but no fact has been brought back yet. */
  typedAwaitingSend?: boolean;
  /** Facts and dates not yet confirmed, counted separately. */
  factsUnconfirmed: number;
  datesUnconfirmed: number;
  /** Facts the advocate confirmed, and whether the next section to draft needs a confirmed fact. */
  factsConfirmed?: number;
  nextNeedsFact?: boolean;
  /** Questions of this paper that stop it while unanswered. */
  stoppingQuestions: number;
  /** Sections: how many the paper has, how many are drafted, and the name of the first undrafted one, in both
   *  languages from the paper's own definition (nextTitles) for the saved summary. */
  sections: { total: number; drafted: number; nextName: string | null; nextKey?: string | null;
    nextTitles?: { en: string; hi: string } | null };
  /** Drafted sections named again because an earlier fact changed after drafting. */
  sectionsToReview: string[];
  /** Drafted sections not yet read and approved, the last drafted first. */
  sectionsAwaiting?: string[];
  /** The same sections by key, in the same order, for the focus and the scroll on every language of the screen. */
  sectionsAwaitingKeys?: string[];
  /** Open optional questions of this draft. */
  openQuestions?: number;
  /** Paragraph numbers in the draft whose basis is not chosen yet (as written, e.g. "6", "8"). */
  basisParagraphs: string[];
  /** Things that stop the download (export gate blocking faults). */
  downloadBlockers: number;
  downloaded: boolean;
  /** The last download in words from the screen's date words, or null when never downloaded. */
  lastDownloaded: string | null;
  /** The next section to draft takes authorities (a model section: its request carries them, sections.ts). */
  nextSectionTakesAuthorities?: boolean;
  /** Judgments on the authorities list, and how many of them have a marked passage. */
  authoritiesListed?: number;
  authoritiesMarked?: number;
  /** The advocate chose to go on without judgments for this draft. Remembered for the draft. */
  draftWithoutJudgments?: boolean;
  /** A judgment whose passage was marked after the Grounds was drafted and is not in the petition yet. */
  markedUnused?: { title: string; authorityId: string } | null;
}

export interface NextStep {
  place: NextPlace;
  /** The stage the button opens on: brief, draft or check. */
  stage: NextStage;
  /** Where focus lands inside that stage (a section name, a paragraph list, or the block above). */
  focus: string;
  /** How many items this step counts; 0 when nothing is left or the step counts nothing. */
  count: number;
  /** The i18n key of the line, and its parameters. */
  key: string;
  params: Record<string, string | number>;
  /** The i18n key of the button's label, or null when the step has no button. */
  button: string | null;
  buttonParams?: Record<string, string | number>;
  /** A quieter way on beside the main button: draft the next section without judgments (never blocks). */
  alt?: 'draft_without_judgments';
}

const listOf = (items: readonly string[]): string =>
  items.length <= 1 ? (items[0] ?? '')
    : items.length === 2 ? `${items[0]} and ${items[1]}`
      : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

const MAX_PARAS = 10;

function nextStepCore(state: NextState): NextStep {
  const first = state.partyFirst ?? 'petitioner';
  const second = state.partySecond ?? 'respondent';
  // First visit, no draft yet: start with the order, notice or papers the case is about.
  if (!state.orderAndFactsGiven && state.typedAwaitingSend !== true) {
    return { place: 'order', stage: 'brief', focus: 'order', count: 1,
      key: 'next_step.first_visit', params: {}, button: 'next_step.btn_start_first' };
  }
  // Order and facts given, no party on either side: both sides first, so their names are hidden before anything is sent.
  if (state.petitioners === 0 && state.respondents === 0) {
    return { place: 'parties', stage: 'brief', focus: 'petitioner', count: 2,
      key: 'next_step.both_sides', params: {}, button: 'next_step.btn_add_parties' };
  }
  // One side has no named party, however many the other side has: only for papers with a cause title or two sides; the
  // paper's own word for the missing side.
  if ((state.petitioners === 0 || state.respondents === 0)
    && (state.hasTwoSides ?? state.docKind !== 'vakalatnama')) {
    const missing = state.petitioners < 1 ? { word: first, focus: 'petitioner' } : { word: second, focus: 'respondent' };
    return { place: 'parties', stage: 'brief', focus: missing.focus, count: 1,
      key: 'next_step.one_side', params: {},
      button: 'next_step.btn_add_other_side', buttonParams: { side: missing.word } };
  }
  // Typed words with no fact brought back yet: the send sheet's button is the one that must come next; drafting
  // stays grey until a fact is brought back.
  if (state.typedAwaitingSend === true) {
    return { place: 'send', stage: 'draft', focus: 'send', count: 1,
      key: 'next_step.before_send', params: {}, button: 'polish_entry.check_sent' };
  }
  // No confirmed fact yet while the next section to draft needs one: confirm at least one first, or the draft
  // refuses. A fact left out on purpose is neither proposed nor confirmed, so it never counts as waiting.
  if (state.factsConfirmed === 0 && state.nextNeedsFact === true) {
    return { place: 'facts', stage: 'brief', focus: 'facts', count: Math.max(1, state.factsUnconfirmed),
      key: 'next_step.confirm_one_fact', params: {}, button: 'next_step.btn_check_facts' };
  }
  // Before the first send: nothing drafted yet, so the next send to the AI is the first.
  if (state.sections.drafted === 0) {
    return { place: 'send', stage: 'draft', focus: 'send', count: 1,
      key: 'next_step.before_send', params: {}, button: 'next_step.btn_review_sending' };
  }
  // Facts not confirmed: left out of the draft, said plainly with its count.
  if (state.factsUnconfirmed > 0) {
    const n = state.factsUnconfirmed;
    return { place: 'facts', stage: 'brief', focus: 'facts', count: n,
      key: n === 1 ? 'next_step.facts_one' : 'next_step.facts_many', params: { n },
      button: n === 1 ? 'next_step.btn_review_facts_one' : 'next_step.btn_review_facts_many', buttonParams: { n } };
  }
  // Questions open and nothing else to do first: they never stop the draft, but look at them before filing.
  const questions = state.stoppingQuestions + (state.openQuestions ?? 0);
  if (questions > 0) {
    const remedies = state.extraRemedies ?? (state.docKind === 'petition' || state.docKind === 'appeal');
    return { place: 'questions', stage: 'brief', focus: 'questions', count: questions,
      key: remedies ? 'next_step.questions_remedies' : 'next_step.questions_plain', params: {},
      button: 'next_step.btn_answer_now' };
  }
  const awaiting = state.sectionsAwaiting ?? [];
  const awaitingKeys = state.sectionsAwaitingKeys ?? [];
  const allDrafted = state.sections.drafted >= state.sections.total;
  // A section drafted, not approved (while drafting goes on): read it, then approve it or ask for changes.
  if (!allDrafted && awaiting.length > 0) {
    const name = awaiting[0] ?? '';
    return { place: 'review', stage: 'draft', focus: awaitingKeys[0] ?? name, count: awaiting.length,
      key: 'next_step.read_this_section', params: {}, button: 'next_step.btn_read_approve' };
  }
  if (state.datesUnconfirmed > 0 && !allDrafted) {
    const n = state.datesUnconfirmed;
    return { place: 'dates', stage: 'brief', focus: 'dates', count: n,
      key: n === 1 ? 'next_step.dates_one' : 'next_step.dates_many', params: { n },
      button: n === 1 ? 'next_step.btn_review_dates_one' : 'next_step.btn_review_dates_many', buttonParams: { n } };
  }
  // Judgments are asked for only before an undrafted section that takes authorities; a paper with nothing left to
  // draft goes on to review and download, never back to the Authorities stage.
  const listed = state.authoritiesListed ?? 0;
  const marked = state.authoritiesMarked ?? 0;
  // A passage marked: it is used only when a section is next drafted or revised.
  if (marked > 0 || state.markedUnused != null) {
    const unused = state.markedUnused ?? null;
    if (unused !== null) {
      return { place: 'revise_grounds', stage: 'draft', focus: 'Grounds', count: 1,
        key: 'next_step.marked_passage', params: {}, button: 'next_step.btn_revise_grounds' };
    }
    if (state.sections.nextKey !== undefined && state.sections.nextKey !== null
      ? state.sections.nextKey === 'grounds' : state.sections.nextName === 'Grounds') {
      return { place: 'section', stage: 'draft', focus: state.sections.nextKey ?? 'Grounds', count: 1,
        key: 'next_step.marked_passage', params: {}, button: 'next_step.btn_draft_grounds' };
    }
    if (!allDrafted && state.sections.nextName !== null) {
      const name = state.sections.nextName;
      return { place: 'section', stage: 'draft', focus: state.sections.nextKey ?? name,
        count: state.sections.total - state.sections.drafted,
        key: 'next_step.marked_passage', params: {}, button: 'next_step.btn_go_to_draft' };
    }
  }
  // A sworn paragraph without a basis: name only the choices this paper offers.
  if (state.basisParagraphs.length > 0) {
    const n = state.basisParagraphs.length;
    const choices = state.basisChoices ?? 'own knowledge, records or legal advice';
    return { place: 'basis', stage: 'draft', focus: listOf(state.basisParagraphs.slice(0, MAX_PARAS)), count: n,
      key: 'next_step.basis', params: { choices }, button: 'next_step.btn_choose_basis' };
  }
  if (!allDrafted && state.sections.nextName !== null) {
    const name = state.sections.nextName;
    // A section that takes authorities asks for them first, once per draft: it stops nothing, and "Draft without
    // judgments" goes on and is remembered for this draft. Only judgments with a passage marked travel at all.
    const takes = state.nextSectionTakesAuthorities === true;
    if (takes && !state.draftWithoutJudgments && marked === 0) {
      const count = state.sections.total - state.sections.drafted;
      if (listed === 0) {
        return { place: 'authorities', stage: 'draft', focus: 'authorities', count,
          key: 'next_step.authorities_add', params: { name }, button: 'next_step.go_authorities',
          alt: 'draft_without_judgments' };
      }
      return { place: 'authorities', stage: 'draft', focus: 'authorities', count: listed,
        key: listed === 1 ? 'next_step.authorities_mark_one' : 'next_step.authorities_mark_many',
        params: { n: listed, name }, button: 'next_step.btn_open_judgment', alt: 'draft_without_judgments' };
    }
    return { place: 'section', stage: 'draft', focus: state.sections.nextKey ?? name,
      count: state.sections.total - state.sections.drafted,
      key: 'next_step.section', params: { name }, button: 'next_step.btn_draft_section', buttonParams: { name } };
  }
  // Check and download, sections not approved: said, never stops the download.
  if (awaiting.length > 0) {
    const n = awaiting.length;
    return { place: 'review', stage: 'check', focus: awaitingKeys[0] ?? awaiting[0] ?? '', count: n,
      key: n === 1 ? 'next_step.not_approved_one' : 'next_step.not_approved_many', params: { n },
      button: 'next_step.btn_go_to_section' };
  }
  if (state.downloadBlockers > 0) {
    const n = state.downloadBlockers;
    return { place: 'download', stage: 'check', focus: 'download', count: n,
      key: n === 1 ? 'next_step.blocked_one' : 'next_step.blocked_many', params: { n },
      button: 'next_step.btn_check_download' };
  }
  if (!state.downloaded) {
    return { place: 'download', stage: 'check', focus: 'download', count: 1,
      key: 'next_step.download', params: {}, button: 'next_step.btn_download' };
  }
  // After the download: the Word page-number words; only a button when that tool is switched on.
  return { place: state.wordCheckOn === true ? 'word_check' : 'done', stage: 'check', focus: 'done', count: 0,
    key: 'next_step.after_download', params: {}, button: state.wordCheckOn === true ? 'next_step.btn_check_word' : null };
}

/** The one line and its one button: the first step that is true for this draft and paper type. */
export function nextStep(state: NextState): NextStep {
  return nextStepCore(state);
}

/** The small answer a saved draft carries so the start screen knows its next step without reading the whole draft:
 *  the kind of paper and the count (the stopping items left). A section is saved by its title in both languages
 *  (`params.name` English, `params.nameHi` Hindi), so the start card shows the one of the screen's language (rx87). */
export interface NextSummary {
  docKind: NextDocKind;
  count: number;
  place: NextPlace;
  /** The stage and focus the line names, so the start card opens that place and focuses it. */
  stage: NextStage;
  focus: string;
  key: string;
  params: Record<string, string | number>;
}

export function nextSummary(state: NextState): NextSummary {
  const step = nextStep(state);
  // A section is saved by its title in both languages from the paper's own definition (rx87): the start card shows
  // the one of the screen's language, and an older summary (a key or one title) still shows as it did.
  const titles = state.sections.nextTitles;
  const params = typeof step.params.name === 'string' && titles !== undefined && titles !== null
    ? { ...step.params, name: titles.en, nameHi: titles.hi } : step.params;
  // The saved summary cannot know whether something stops the download or whether it was already downloaded, so it
  // never claims the download is ready: the card says to check before download (gf77 point 1).
  if (step.place === 'download') {
    return { docKind: state.docKind, count: step.count, place: step.place, stage: step.stage, focus: step.focus,
      key: 'next_step.check_before_download', params: {} };
  }
  return { docKind: state.docKind, count: step.count, place: step.place, stage: step.stage, focus: step.focus,
    key: step.key, params };
}

/** The saved-time half of the start screen's one card line. The screen joins it to `t(step.key, step.params)` with a
 *  full stop+space, e.g. "Saved today, 8:31 pm. Next: check 3 dates". */
export interface SavedLine {
  key: string;
  params: Record<string, string | number>;
}

export function savedCardLine(when: 'today' | 'yesterday' | 'earlier', time: string, date: string): SavedLine {
  if (when === 'today') return { key: 'next_step.saved_today', params: { time } };
  if (when === 'yesterday') return { key: 'next_step.saved_yesterday', params: { time } };
  return { key: 'next_step.saved_on', params: { date, time } };
}
