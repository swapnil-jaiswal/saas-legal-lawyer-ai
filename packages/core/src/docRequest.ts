// The request of one section of a document type after version 1, built in core so a script outside the browser can
// build exactly the request the live site sends. The web wrapper in apps/web/src/app/useDrafting.ts only reads the
// Hindi-lines setting and calls this pure function.
import type { MatterBodyV1 } from './matter';
import type { PromptAuthority } from './api';
import type { DocDraftRequest, DocReviseRequest } from './apiNext';
import type { DocTypeDefinition, DocTypeId, SectionKey } from './doctype';
import { definitionFor } from './buildDocument';
import { isNewPaperLayout } from './paperLayout';
import { docAnswerLines } from './docAnswers';
import { NOTICE_SECTION_NOTE } from './doctypes/notices';
import { noticeRequestParties, noticeSideWordAnswer, noticeSideWordsFor } from './noticeSideWords';
import { paperSideWordAnswer, paperSidesFor } from './paperSideWords';
import { advocateRowsFor, rowWordsOwnedByApp } from './appRowTitles';
import { withDateFacts } from './dateFacts';
import { revisionInForce, toPromptMatter } from './sections';
import { basisOf } from './oneBasis';
import { paragraphPrints } from './paragraphPrints';
import { docLabels } from './contextLabels';
import { contextLang, resolveContextText } from './contextRefs';
import { draftNumerals } from './draftLanguage';
import { indiaDay } from './indiaTime';

// The rows the builder noted as written by the app itself (appRowTitles.ts). Kept here, beside the builder, so the
// masking scan in apps/web/src/drafting/docAnswerNames.ts asks about the same row objects.
const APP_WRITTEN_ROWS = new WeakSet<object>();

/** Notes a row the app itself wrote, so the name scan and the last step before sending pass it over. */
export const noteAppWrittenRow = <T extends { question: string; answer: string }>(row: T): T => {
  APP_WRITTEN_ROWS.add(Object.freeze(row));
  return row;
};

/** True only for the very row object the builder noted. The name scan and the last step before sending both ask here. */
export const isAppWrittenRow = (value: unknown): value is { readonly question: string; readonly answer: string } =>
  typeof value === 'object' && value !== null && APP_WRITTEN_ROWS.has(value);

// Moved from apps/web/src/app/sectionChangesSwitch.ts (with trySwitch.ts's reader) so this builder makes the same
// choice in core. Only the exact value 'on' (or 'try' in a browser that asked for the trial) turns it on, so a
// missing switch keeps the old whole-section revision. A draft without paperLayout 2 is an OLD draft and keeps the
// old request whatever the switch says.
const trialOn = (): boolean => {
  try {
    return (globalThis as { localStorage?: { getItem(key: string): string | null } }).localStorage
      ?.getItem('arzi.try') === '1';
  } catch {
    return false;
  }
};

const switchOn = (value: string | undefined): boolean => {
  const v = (value ?? '').trim().toLowerCase();
  if (v === 'on') return true;
  if (v !== 'try') return false;
  return trialOn();
};

/** True only in a NEW draft (paperLayout 2) while the switch is on. */
export const usesSectionChanges = (
  matter: { paperLayout?: unknown },
  env?: Record<string, string | undefined>,
): boolean => {
  const meta = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  const source = env ?? (proc === undefined ? meta : { ...meta, ...proc });
  return switchOn(source.VITE_SECTION_CHANGES) && isNewPaperLayout(matter);
};

/** One section of a document type after version 1, as a request carries it: its own key and its paragraphs. */
type DocSection = DocDraftRequest['context'][number];
type PassageText = (authorityId: string, passageId: string) => string | null;

/** The current revision of one section, as the request carries it, or null while it has no text to carry. */
const promptSectionOf = (m: MatterBodyV1, key: SectionKey): DocSection | null => {
  const revision = revisionInForce(m.sections[key]);
  if (revision === null) return null;
  return { sectionId: key, paragraphs: revision.paragraphs.map((p) =>
    ({ id: p.id, text: p.text, factIds: [...p.factIds], basis: basisOf(m, p) })) };
};

/** Fetched passage text is the only authority text that travels, exactly as the version 1 builder decides it. */
const authoritiesFor = (m: MatterBodyV1, passageText: PassageText): PromptAuthority[] =>
  m.authorities.flatMap((entry) => {
    const passages = entry.passages
      .map((p) => ({ id: p.id, text: passageText(entry.authority.id, p.id) }))
      .filter((p): p is { id: string; text: string } => typeof p.text === 'string');
    return passages.length === 0 ? []
      : [{ id: entry.authority.id, title: entry.authority.title, citation: entry.authority.citation, passages }];
  });

/**
 * The request of one section of a document type after version 1 (apiNext.ts): the type's own id, the section's own
 * key, the sections its definition allows as context and the same prompt matter and fetched authorities the version 1
 * builder sends. No request of a version 1 type goes through here, so a version 1 body stays byte for byte as it was.
 * A sworn section of such a type keeps the version 1 rule: it is never built without a basis for every paragraph.
 */
export const buildDocRequest = (i: { matter: MatterBodyV1; matterId: string; docType: DocTypeId;
  sectionId: SectionKey; instruction: string | null; requestId: string; passageText: PassageText; today?: string;
  hindiLines: boolean;
}): DocDraftRequest | DocReviseRequest => {
  const definition: DocTypeDefinition | null = definitionFor(i.docType);
  if (definition === null) throw new Error(`unknown document type: ${i.docType}`);
  const section = definition.sections.find((entry) => entry.key === i.sectionId);
  if (section === undefined) throw new Error(`unknown section: ${i.sectionId}`);
  const context = section.contextFrom.flatMap((key) => {
    const carried = promptSectionOf(i.matter, key);
    return carried === null ? [] : [carried];
  });
  const current = promptSectionOf(i.matter, i.sectionId);
  const adopted = section.key === 'verification'
    // The context paragraphs already carry the basis basisOf resolved for them; null there is no basis and must not
    // inherit the draft-wide choice a second time.
    ? context.flatMap((c) => c.paragraphs.filter((p) => p.basis === null && paragraphPrints(p))
      .map((p) => `${c.sectionId}/${p.id}`))
    : [];
  const own = section.sworn
    ? (current?.paragraphs ?? []).filter((p) => p.factIds.length === 0 && p.basis === null && paragraphPrints(p))
      .map((p) => `${i.sectionId}/${p.id}`)
    : [];
  if (adopted.length + own.length > 0) {
    throw new Error(`a sworn section needs a basis for every paragraph: ${[...adopted, ...own].join(', ')}`);
  }
  const prompt = toPromptMatter(withDateFacts(i.matter, definition));
  // A notice leaves the sender and reaches the addressee: its request names the parties sender and addressee and
  // carries the one fixed line that says how the notice names the two sides. The advocate's own words and every
  // document's text go to the model exactly as they stand. A paper whose title prints its own side words adds one
  // fixed row below; every paper without its own side words keeps the version 1 request bytes.
  const notice = definition.family === 'notice';
  const words = notice ? noticeSideWordsFor(i.matter, definition.id) : null;
  const matterPrompt = words === null ? prompt
    : { ...prompt, parties: noticeRequestParties(prompt.parties) as typeof prompt.parties };
  // The document-type answers go in as question and answer lines, the same way the advocate's own answers do.
  const newLayout = isNewPaperLayout(i.matter);
  const appRow = <T extends { question: string; answer: string }>(row: T, owned = rowWordsOwnedByApp(row)): T =>
    newLayout && owned ? noteAppWrittenRow(row) : row;
  const printedRow = { question: newLayout ? 'What the app prints in this notice' : 'Note for this section',
    answer: newLayout
      ? 'The app itself prints the way of sending, the date, the addressee with the address, the salutation, '
        + 'the opening sentence that says for whom this notice is sent, and the signature block. Do not write any of '
        + 'these again in this section.'
      : NOTICE_SECTION_NOTE };
  const hindiLines = i.hindiLines;
  const paperSideRow = notice ? null : paperSideWordAnswer(definition, i.matter, { hindiLines });
  // The plain words of the same sides go as matter.paperSides, in the title's language with the same Hindi-lines
  // setting the printer gets. Only for a paper that carries the row above: where the title prints Petitioner and
  // Respondent the request stays as it was, so the instructions name the sides alone. Never for an old draft.
  const paperSides = paperSideRow === null ? null : paperSidesFor(definition, i.matter, { hindiLines });
  const appRows: { question: string; answer: string }[] = [];
  if (words !== null) appRows.push(appRow(noticeSideWordAnswer(words, definition.id, newLayout)));
  if (paperSideRow !== null) appRows.push(appRow(paperSideRow));
  if (notice) appRows.push(appRow(printedRow, true));
  // An advocate row titled like one of the app's own rows goes out with the advocate prefix in a new draft only, and
  // only when this very request inserts an app row of that title.
  const advocateRows = advocateRowsFor(i.matter,
    [...matterPrompt.answers, ...docAnswerLines(definition, i.matter.docAnswers, newLayout)],
    appRows.map((row) => row.question));
  const answers = [...advocateRows, ...appRows];
  // A paragraph reference in the context text reads as the number the paper prints, never as the stored mark.
  const labels = docLabels(i.matter, i.docType);
  const lang = contextLang(i.matter);
  const numerals = draftNumerals(i.matter);
  const resolvedContext = context.map((c) => ({ ...c, paragraphs: c.paragraphs.map((p) => ({
    ...p, text: resolveContextText(p.text, labels, lang, numerals),
  })) }));
  const base: DocDraftRequest = { task: 'draft_section', matterId: i.matterId, requestId: i.requestId,
    docType: i.docType, sectionId: i.sectionId, context: resolvedContext,
    matter: { ...matterPrompt, answers, ...(paperSides === null ? {} : { paperSides }) },
    authorities: authoritiesFor(i.matter, i.passageText), today: i.today ?? indiaDay(Date.now()) }
  // A Hindi draft asks for the text in Hindi; an English one carries no language field at all, so its body is as it was.
  if (i.matter.draftLanguage === 'hi') base.language = 'hi';
  // A revision needs both an instruction and a current draft to revise; otherwise this is a fresh draft.
  if (i.instruction === null || current === null) return base;
  // Piece C2: a NEW draft in a browser with the switch on asks for changed paragraphs by id (version 2). An old
  // draft (no paperLayout 2), or a browser without the switch, sends the same bytes as before.
  return { ...base, task: 'revise_section', current, instruction: i.instruction,
    ...(usesSectionChanges(i.matter) ? { reviseVersion: 2 as const } : {}) };
};
