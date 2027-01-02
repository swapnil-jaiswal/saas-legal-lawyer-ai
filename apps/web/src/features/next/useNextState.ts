// Reads the state the workspace already holds into the small NextState shape nextStep needs (gf57 points 2, 7).
// A pure reader so it can be tested without the app; the press hook below only moves the screen and the focus.
import { useCallback } from 'react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { requiredQuestionGaps } from '@arzi/core/exportGate';
import { withDateFacts } from '@arzi/core/dateFacts';
import { definitionFor, sectionAsksBasisIn, sectionRequiresFacts } from '@arzi/core/buildDocument';
import { revisionInForce } from '@arzi/core/sections';
import { basisOf } from '@arzi/core/oneBasis';
import { hindiSideLabel, sectionTitleKey } from '@arzi/core/hindiPrint';
import { UI_CATALOGUE, translate } from '@arzi/core/i18n';
import { nextSummary, type NextDocKind, type NextSummary, type NextState, type NextStep } from '@arzi/core/nextStep';
import type { Stage, EntryStep } from '../../app/stages';

export interface NextStateInputs {
  docType: string;
  matter: MatterBodyV1;
  definition: DocTypeDefinition | null;
  /** Things that stop the download (the gate's blocking items). */
  blockingCount: number;
  /** The last download in the screen's own words, or null when never downloaded. */
  lastDownloaded: string | null;
  /** The advocate chose "Draft without judgments" for this draft: remembered for it. */
  draftWithoutJudgments?: boolean;
  /** Open optional questions of this draft: they come through the one line as its quiet second choice only. */
  openQuestions?: number;
  /** Interface language, so the paper's own side words are named in it. */
  lang?: 'en' | 'hi';
}

const docKindOf = (docType: string, definition: DocTypeDefinition | null): NextDocKind => {
  if (docType === 'petition') return 'petition';
  if (docType === 'stay' || definition?.family === 'application') return 'application';
  if (definition?.family === 'notice') return 'notice';
  if (definition?.family === 'pleading') return /vakalat/i.test(docType) ? 'vakalatnama' : 'plaint';
  if (definition?.family === 'appeal') return 'appeal';
  return 'other';
};

// The heading the screen draws for a section title, in the screen's language (the same key SectionCard reads).
const titleInLang = (title: string, lang: 'en' | 'hi'): string => {
  const key = sectionTitleKey(title);
  return Object.hasOwn(UI_CATALOGUE, key) ? translate(lang, key) : title;
};

// A section counts as drafted once a revision of it is in force; a stale one still has text and is drafted.
const sectionDrafted = (matter: MatterBodyV1, key: string): boolean => {
  const draft = (matter.sections as Record<string, Parameters<typeof revisionInForce>[0]>)[key];
  if (draft === undefined || draft.status === undefined) return false;
  return draft.status !== undefined && revisionInForce(draft) !== null;
};

/** The next-line state from a matter as it stands. Open questions are never counted (point 7). */
export function buildNextState({ docType, matter, definition, blockingCount, lastDownloaded,
  draftWithoutJudgments, openQuestions, lang }: NextStateInputs): NextState {
  const sideWord = (role: 'petitioner' | 'respondent'): string => {
    const own = definition?.parties.find((side) => side.role === role)?.label;
    if (lang === 'hi') return hindiSideLabel(role, own);
    return own ?? role;
  };
  const named = (role: 'petitioner' | 'respondent'): number => matter.parties
    .filter((party) => party.role === role && party.roleChosen !== false && party.name.trim() !== '').length;
  const sectionsList = definition === null
    ? (['facts', 'grounds', 'prayer', 'affidavit'] as const).map((key) => ({ key: key as string, title: key }))
    : definition.sections.map((section) => ({ key: section.key as string, title: section.title }));
  const drafted = sectionsList.filter((section) => sectionDrafted(matter, section.key)).length;
  const undrafted = definition === null
    ? null
    : definition.sections.find((section) => (section.source ?? 'model') === 'model' && !sectionDrafted(matter, section.key));
  const sectionsToReview = sectionsList
    .filter((section) => {
      const draft = (matter.sections as Record<string, { status?: string } | undefined>)[section.key];
      return draft?.status === 'stale';
    })
    .map((section) => section.title);
  // Drafted sections not yet read and approved, the last drafted first (open review of the last section).
  const awaitingSections = sectionsList.filter((section) => {
    const draft = (matter.sections as Record<string, { status?: string } | undefined>)[section.key];
    return sectionDrafted(matter, section.key) && draft?.status !== 'approved';
  }).reverse();
  const sectionsAwaiting = awaitingSections.map((section) => section.title);
  const sectionsAwaitingKeys = awaitingSections.map((section) => section.key);
  const basisParagraphs: string[] = [];
  if (definition !== null) {
    for (const section of definition.sections) {
      if (!sectionAsksBasisIn(matter.sections, docType as Parameters<typeof sectionAsksBasisIn>[1], section.key)) continue;
      const paragraphs = revisionInForce(matter.sections[section.key])?.paragraphs ?? [];
      paragraphs.forEach((paragraph, index) => {
        if (basisOf(matter, paragraph) === null && paragraph.text.trim() !== '') {
          basisParagraphs.push(`${section.title}, paragraph ${index + 1}`);
        }
      });
    }
  }
  const orderGiven = (matter.impugnedOrder?.text.trim() ?? '') !== '' || matter.bareFacts.trim() !== '';
  const factsBroughtBack = matter.facts.length > 0;
  const factsConfirmed = withDateFacts(matter, definition).facts
    .filter((fact) => fact.status === 'confirmed').length;
  // The next section to draft needs a confirmed fact, read from the paper's own definition by the one function.
  const nextNeedsFact = undrafted !== undefined && undrafted !== null
    && sectionRequiresFacts(docType as Parameters<typeof sectionRequiresFacts>[0], undrafted.key);
  const typedAwaitingSend = orderGiven && !factsBroughtBack;
  const authoritiesMarked = matter.authorities.filter((entry) => entry.passages.length > 0);
  // A judgment marked after the Grounds was drafted is not yet in the petition: the current Grounds does not cite any
  // of its marked passages. Once a Grounds version carrying the citation is drafted, the offer goes.
  const grounds = revisionInForce(matter.sections.grounds);
  const groundsText = grounds === null ? null : grounds.paragraphs.map((paragraph) => paragraph.text).join('\n');
  const unused = groundsText === null ? undefined
    : authoritiesMarked.find((entry) => !entry.passages.some((passage) =>
      groundsText.includes(`{{cite:${entry.authority.id}#${passage.id}}}`)));
  return {
    docKind: docKindOf(docType, definition),
    petitioners: named('petitioner'),
    respondents: named('respondent'),
    hasTwoSides: definition !== null && definition.parties.some((side) => side.role === 'petitioner')
      && definition.parties.some((side) => side.role === 'respondent'),
    partyFirst: sideWord('petitioner'),
    partySecond: sideWord('respondent'),
    // Writs and appeals only carry further remedies to look at before filing (delay, etc.).
    extraRemedies: docType === 'petition' || definition?.family === 'appeal',
    orderAndFactsGiven: factsBroughtBack,
    typedAwaitingSend,
    factsUnconfirmed: matter.facts.filter((fact) => fact.status === 'proposed').length,
    datesUnconfirmed: matter.chronology.filter((row) => row.status === 'proposed').length,
    factsConfirmed,
    nextNeedsFact,
    stoppingQuestions: requiredQuestionGaps(matter, definition).length,
    sections: { total: sectionsList.length, drafted,
      nextName: undrafted === undefined || undrafted === null ? null : titleInLang(undrafted.title, lang ?? 'en'),
      nextKey: undrafted?.key ?? null,
      nextTitles: undrafted === undefined || undrafted === null ? null
        : { en: undrafted.title, hi: titleInLang(undrafted.title, 'hi') } },
    sectionsToReview,
    sectionsAwaiting,
    sectionsAwaitingKeys,
    openQuestions: openQuestions ?? 0,
    basisParagraphs,
    downloadBlockers: blockingCount,
    downloaded: lastDownloaded !== null,
    lastDownloaded,
    // Judgments are asked for only before a section whose definition says it cites them (Grounds, grounds of appeal).
    nextSectionTakesAuthorities: undrafted?.citesJudgments === true,
    authoritiesListed: matter.authorities.length,
    authoritiesMarked: authoritiesMarked.length,
    draftWithoutJudgments: draftWithoutJudgments === true,
    markedUnused: unused === undefined ? null : { title: unused.authority.title, authorityId: unused.authority.id },
  };
}

/** The small answer stored with a saved draft: kind and count only, never a party's name (gf57 point 6). */
export function nextSummaryOf(docType: string, matter: MatterBodyV1): NextSummary {
  return nextSummary(buildNextState({ docType, matter, definition: definitionFor(docType), blockingCount: 0, lastDownloaded: null }));
}

const BRIEF_STEP: Partial<Record<NextStep['place'], EntryStep>> = {
  parties: 'parties', order: 'order', facts: 'facts', dates: 'facts', questions: 'questions',
};

// The field the Parties step puts the focus on, read from the screen at press time: an empty name box of the open
// party form first, else the role button of the missing side when the step names one, else the first role button of
// a party that has no role yet, else the Add party button.
const partyRevealField = (focus?: string): string | null => {
  if (typeof document === 'undefined') return null;
  const register = document.getElementById('party-register');
  if (register === null) return null;
  const nameBox = register.querySelector<HTMLInputElement>('[role="dialog"] .party-sheet input[id$="-input"]');
  if (nameBox !== null && nameBox.id !== '' && nameBox.value.trim() === '') return nameBox.id;
  const wanted = focus === 'petitioner' || focus === 'respondent'
    ? register.querySelector<HTMLElement>(`[data-party-role="${focus}"]`) : null;
  const roleButton = wanted ?? register.querySelector<HTMLElement>('[data-party-role]');
  if (roleButton !== null && roleButton.id !== '') return roleButton.id;
  return register.querySelector<HTMLElement>('#party-register-add') !== null ? 'party-register-add' : null;
};

export interface NextGo {
  setStage(next: Stage): void;
  setStep(step: EntryStep): void;
  requestReveal(focus?: 'head' | 'target', field?: string | null): void;
  setDraftView(view: 'sheet' | 'cards'): void;
}

/** Opens the place a step names and puts the focus in it after the screen has drawn. */
export function useNextGo({ setStage, setStep, requestReveal, setDraftView }: NextGo): (step: NextStep) => void {
  return useCallback((step: NextStep): void => {
    if (step.place === 'done') return;
    if (step.stage === 'brief') {
      setStage('brief');
      const briefStep = step.focus === 'petitioner' || step.focus === 'respondent' ? 'parties' : BRIEF_STEP[step.place];
      if (briefStep === undefined) return;
      setStep(briefStep);
      if (step.place === 'parties') requestReveal('target', partyRevealField(step.focus));
      else requestReveal('target');
      return;
    }
    // A review step asked from Check still opens the section in Draft, or the press would do nothing there.
    if (step.stage === 'draft' || step.place === 'review') {
      setStage('draft');
      if (step.place !== 'basis') setDraftView('cards');
      if (typeof window === 'undefined') return;
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const panel = document.getElementById('panel-draft');
          const headings = panel === null ? [] : Array.from(panel.querySelectorAll('h2, h3, h4'));
          // A section step names the section's key, never its words: the card carries it as data-section-key.
          const byKey = (step.place === 'section' || step.place === 'review') && step.focus !== ''
            ? panel?.querySelector(`[data-section-key="${step.focus}"] h2`) ?? null : null;
          const target = step.place === 'basis'
            ? panel?.querySelector('button, [tabindex]') ?? null
            : byKey ?? headings.find((heading) => (heading.textContent ?? '').trim() === step.focus) ?? null;
          if (target instanceof HTMLElement) {
            if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
            target.scrollIntoView?.({ block: 'start' });
            target.focus();
          }
        });
      });
      return;
    }
    setStage('check');
  }, [setStage, setStep, requestReveal, setDraftView]);
}
