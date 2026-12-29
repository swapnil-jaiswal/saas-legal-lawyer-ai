// The one line "what to do next" for a draft, and the place its button opens. Pure: it reads the small state the
// screen already holds and returns the first thing that stops the drafting or the download. Open questions are
// optional, so they are never passed in and never counted. Every word is an i18n key (next_step.*), in both languages.

export type NextDocKind = 'petition' | 'application' | 'notice' | 'vakalatnama' | 'other';

/** The place the main button takes the advocate to; `place` names the item focus lands on. */
export type NextPlace = 'parties' | 'order' | 'facts' | 'dates' | 'questions' | 'section' | 'review' | 'basis'
  | 'authorities' | 'revise_grounds' | 'download' | 'done';

export type NextStage = 'brief' | 'draft' | 'check';

/** What the app already knows about the draft, in the small shape nextStep needs. */
export interface NextState {
  docKind: NextDocKind;
  /** Parties of the paper named so far. A paper needs the petitioner and the respondent named. */
  petitioners: number;
  respondents: number;
  /** Order and facts given (the order text and the facts of the paper). */
  orderAndFactsGiven: boolean;
  /** Facts and dates not yet confirmed, counted separately. */
  factsUnconfirmed: number;
  datesUnconfirmed: number;
  /** Questions of this paper that stop it while unanswered. Optional questions never come in here. */
  stoppingQuestions: number;
  /** Sections: how many the paper has, how many are drafted, and the name of the first undrafted one. */
  sections: { total: number; drafted: number; nextName: string | null };
  /** Drafted sections named again because an earlier fact changed after drafting. */
  sectionsToReview: string[];
  /** Drafted sections not yet read and approved, the last drafted first. */
  sectionsAwaiting?: string[];
  /** Open optional questions of this draft: never the main step, only the quiet second choice. */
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
  /** A second, quieter choice beside the main button: draft without judgments, or the open optional questions. */
  alt?: 'draft_without_judgments' | 'questions';
}

const listOf = (items: readonly string[]): string =>
  items.length <= 1 ? (items[0] ?? '')
    : items.length === 2 ? `${items[0]} and ${items[1]}`
      : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

function nextStepCore(state: NextState): NextStep {
  if (state.petitioners < 1) {
    return { place: 'parties', stage: 'brief', focus: 'petitioner', count: 1,
      key: 'next_step.petitioner', params: {} };
  }
  if (state.respondents < 1) {
    return { place: 'parties', stage: 'brief', focus: 'respondent', count: 1,
      key: 'next_step.respondent', params: {} };
  }
  if (!state.orderAndFactsGiven) {
    return { place: 'order', stage: 'brief', focus: 'order', count: 1,
      key: 'next_step.order', params: {} };
  }
  if (state.factsUnconfirmed > 0) {
    const n = state.factsUnconfirmed;
    return { place: 'facts', stage: 'brief', focus: 'facts', count: n,
      key: n === 1 ? 'next_step.facts_one' : 'next_step.facts_many', params: { n } };
  }
  if (state.datesUnconfirmed > 0) {
    const n = state.datesUnconfirmed;
    return { place: 'dates', stage: 'brief', focus: 'dates', count: n,
      key: n === 1 ? 'next_step.dates_one' : 'next_step.dates_many', params: { n } };
  }
  if (state.stoppingQuestions > 0) {
    const n = state.stoppingQuestions;
    return { place: 'questions', stage: 'brief', focus: 'questions', count: n,
      key: n === 1 ? 'next_step.questions_one' : 'next_step.questions_many', params: { n } };
  }
  if (state.sectionsToReview.length > 0) {
    const name = state.sectionsToReview[0] ?? '';
    return { place: 'review', stage: 'draft', focus: name, count: state.sectionsToReview.length,
      key: 'next_step.review', params: { name } };
  }
  // A drafted section that has not been read and approved yet: read and approve it before moving on.
  const awaiting = state.sectionsAwaiting ?? [];
  if (awaiting.length > 0) {
    const name = awaiting[0] ?? '';
    return { place: 'review', stage: 'draft', focus: name, count: awaiting.length,
      key: 'next_step.read_approve', params: { name } };
  }
  if (state.basisParagraphs.length > 0) {
    const n = state.basisParagraphs.length;
    const paras = listOf(state.basisParagraphs);
    return { place: 'basis', stage: 'draft', focus: paras, count: n,
      key: n === 1 ? 'next_step.basis_one' : 'next_step.basis_many', params: { paras } };
  }
  if (state.sections.drafted < state.sections.total && state.sections.nextName !== null) {
    const name = state.sections.nextName;
    // A section that takes authorities asks for them first, once per draft: it stops nothing, "Draft without
    // judgments" goes on and is remembered for this draft. Only judgments with a passage marked travel at all.
    const takes = state.nextSectionTakesAuthorities !== false;
    const listed = state.authoritiesListed ?? 0;
    const marked = state.authoritiesMarked ?? 0;
    if (takes && !state.draftWithoutJudgments && marked === 0) {
      const count = state.sections.total - state.sections.drafted;
      if (listed === 0) {
        return { place: 'authorities', stage: 'draft', focus: 'authorities', count,
          key: 'next_step.authorities_add', params: { name }, alt: 'draft_without_judgments' };
      }
      return { place: 'authorities', stage: 'draft', focus: 'authorities', count: listed,
        key: listed === 1 ? 'next_step.authorities_mark_one' : 'next_step.authorities_mark_many',
        params: { n: listed } };
    }
    return { place: 'section', stage: 'draft', focus: name, count: state.sections.total - state.sections.drafted,
      key: 'next_step.section', params: { name } };
  }
  // A passage marked after the Grounds was drafted is not yet in the petition: revise the Grounds with it.
  if (state.markedUnused != null) {
    const { title, authorityId } = state.markedUnused;
    return { place: 'revise_grounds', stage: 'draft', focus: 'Grounds', count: 1,
      key: 'next_step.revise_grounds', params: { title, authorityId } };
  }
  if (state.downloadBlockers > 0) {
    const n = state.downloadBlockers;
    return { place: 'download', stage: 'check', focus: 'download', count: n,
      key: n === 1 ? 'next_step.blocked_one' : 'next_step.blocked_many', params: { n } };
  }
  if (!state.downloaded) {
    return { place: 'download', stage: 'check', focus: 'download', count: 1,
      key: 'next_step.download', params: {} };
  }
  const date = state.lastDownloaded;
  return { place: 'done', stage: 'check', focus: 'done', count: 0,
    key: date === null ? 'next_step.nothing' : 'next_step.nothing_last', params: date === null ? {} : { date } };
}

/** The one line: the first step in its order, with the quiet second choice for open optional questions. */
export function nextStep(state: NextState): NextStep {
  const step = nextStepCore(state);
  if (step.alt === undefined && step.place !== 'done' && (state.openQuestions ?? 0) > 0) {
    return { ...step, alt: 'questions' };
  }
  return step;
}

/** The small answer a saved draft carries so the start screen knows its next step without reading the whole draft:
 *  the kind of paper and the count (the stopping items left). */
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
  // The saved summary cannot know whether something stops the download or whether it was already downloaded, so it
  // never claims the download is ready: the card says to check before download (gf77 point 1).
  if (step.place === 'download') {
    return { docKind: state.docKind, count: step.count, place: step.place, stage: step.stage, focus: step.focus,
      key: 'next_step.check_before_download', params: {} };
  }
  return { docKind: state.docKind, count: step.count, place: step.place, stage: step.stage, focus: step.focus,
    key: step.key, params: step.params };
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
