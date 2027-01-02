// Answers to a document type's questions, and the title variant they select. Pure: no I/O, no clock.
import type { DocQuestion, DocTitleVariant, DocTypeDefinition } from './doctype';
import { catalogueHindi, hindiTitleVariant } from './hindiPrint';
import { translate } from './i18n';
import { suitCourtAnswerText } from './civilCourts';
import { isNewPaperLayout } from './paperLayout';
import type { MatterBodyV1 } from './matter';

export type DocAnswer = string | boolean;
export type DocAnswers = Readonly<Record<string, DocAnswer>>;

/** The language a screen reads in. */
export type ScreenLanguage = 'en' | 'hi';

/** True when this draft must answer the question: some questions are asked of new drafts only. */
export const questionRequired = (question: Pick<DocQuestion, 'required' | 'requiredInNewDraftsOnly'>,
  matter: Pick<MatterBodyV1, 'paperLayout'>): boolean =>
  question.required === true && (question.requiredInNewDraftsOnly !== true || isNewPaperLayout(matter));

/**
 * True when the screen asks this draft the question. A question whose answer only a new draft prints is not asked in an
 * older draft, where the words would be in no paper; an answer the draft already holds stays in view.
 */
export const questionAskedOf = (question: Pick<DocQuestion, 'key' | 'askedInNewDraftsOnly'>,
  answers: DocAnswers | undefined, newDraft: boolean): boolean => {
  if (question.askedInNewDraftsOnly !== true || newDraft) return true;
  const held = docAnswerOf(answers, question.key);
  return typeof held === 'boolean' || (typeof held === 'string' && held.trim() !== '');
};

/** One answer this draft holds for a question of its document type, or undefined when it holds none. */
export const docAnswerOf = (answers: DocAnswers | undefined, key: string): DocAnswer | undefined => {
  if (answers === undefined || !Object.hasOwn(answers, key)) return undefined;
  return answers[key];
};

/**
 * The answer a question box shows: its own stored answer (even an emptied one), else the typed answer of the
 * question it follows, else its pre-filled wording, else undefined. A screen default is not stored, so the box
 * never shows it for a draft that does not hold it.
 */
export const docQuestionAnswerOf = (question: DocQuestion, answers: DocAnswers | undefined): DocAnswer | undefined => {
  const own = docAnswerOf(answers, question.key);
  if (own !== undefined) return own;
  if (question.defaultFromAnswer !== undefined) {
    const from = docAnswerOf(answers, question.defaultFromAnswer);
    if (typeof from === 'string' && from.trim() !== '') return from;
  }
  return question.defaultAnswer;
};

/**
 * The answer a drafting request carries: its stored answer, else the typed answer of the question it follows, else
 * its pre-filled default; screen-only values stay out.
 */
const docSentAnswerOf = (question: DocQuestion, answers: DocAnswers | undefined,
  newPaperLayout: boolean): DocAnswer | undefined => {
  const own = docAnswerOf(answers, question.key);
  if (own !== undefined) return own;
  if (question.defaultFromAnswer !== undefined) {
    const from = docAnswerOf(answers, question.defaultFromAnswer);
    if (typeof from === 'string' && from.trim() !== '') return from;
  }
  // A question with a screen default is offered in the box and saved with a new draft; its property-only default
  // (a notice's provision filled from its type) stays out of a new draft's request until it is saved. An old draft
  // had no screen default and keeps the live rule: its property default is sent as it was.
  if (question.screenDefault !== undefined
    && (newPaperLayout || question.defaultAnswerInNewDraftsOnly === true)) return undefined;
  return question.defaultAnswer;
};

/** True when the catalogue holds a non-blank word for this key in the language asked. */
const catalogueHolds = (language: ScreenLanguage, key: string): boolean => {
  const word = translate(language, key);
  return word !== key && word.trim() !== '';
};

/** The catalogue key of a question's screen label, or null when the catalogue holds neither language for it. */
const docQuestionCatalogueKey = (definition: DocTypeDefinition, question: DocQuestion): string | null => {
  const typed = `doctype.question.${definition.id}.${question.key}`;
  if (catalogueHolds('en', typed) || catalogueHolds('hi', typed)) return typed;
  const shared = `doctype.question.${question.key}`;
  return catalogueHolds('en', shared) || catalogueHolds('hi', shared) ? shared : null;
};

/**
 * One screen word from the catalogue: the word in the language asked, else the English catalogue word, else the
 * fallback. A missing or blank Hindi word never leaves the screen empty.
 */
const screenCatalogueWord = (key: string, language: ScreenLanguage, fallback: string): string => {
  if (catalogueHolds(language, key)) return translate(language, key);
  if (language !== 'en' && catalogueHolds('en', key)) return translate('en', key);
  return fallback !== '' ? fallback : key;
};

/**
 * The screen label of a document type's question in the interface language: the same catalogue key the question box
 * reads (the type's own key when the catalogue holds it, else the shared key), else the definition's own label. The
 * printed wording and the drafting request never read this: they keep the definition's label.
 */
export const docQuestionScreenLabel = (definition: DocTypeDefinition, question: DocQuestion,
  language: ScreenLanguage = 'en'): string => {
  const key = docQuestionCatalogueKey(definition, question);
  if (key === null) return question.label !== '' ? question.label : question.key;
  return screenCatalogueWord(key, language, question.label);
};

/**
 * One stored answer line as the preview screen shows it: the question label from the catalogue word the question box
 * shows, and a yes/no answer by the catalogue's Yes or No word. A text answer stays exactly as typed, and a question
 * the definition does not know (an older draft) keeps its stored text. The body that is sent keeps the stored line.
 */
export const docAnswerScreenLine = (definition: DocTypeDefinition | null,
  line: { question: string; answer: string }, language: ScreenLanguage = 'en'): { question: string; answer: string } => {
  if (definition === null) return line;
  const question = definition.questions.find((one) => one.label === line.question);
  if (question === undefined) return line;
  const label = docQuestionScreenLabel(definition, question, language);
  if ((question.kind ?? 'text') === 'court') return { question: label, answer: suitCourtAnswerText(line.answer) };
  if ((question.kind ?? 'text') !== 'yes_no') return { question: label, answer: line.answer };
  const answerKey = line.answer === 'Yes' ? 'doctype.answer.yes'
    : line.answer === 'No' ? 'doctype.answer.no' : null;
  if (answerKey === null) return { question: label, answer: line.answer };
  return { question: label, answer: screenCatalogueWord(answerKey, language, line.answer) };
};

/**
 * True when a draft carries a stored answer to one of its type's cause-title questions. An old draft predates
 * those questions (no stored mark) and keeps printing its court, bench and case number as it always did.
 */
export const causeTitleAnswersStored = (answers: DocAnswers | undefined,
  questions: { court: string; suitNumber: string } | undefined): boolean =>
  questions !== undefined
  && (docAnswerOf(answers, questions.court) !== undefined || docAnswerOf(answers, questions.suitNumber) !== undefined);

/** The type's own cause-title questions for this draft, or undefined when it does not ask them. An old draft of the
 * evidence affidavit did not ask for a typed court on 50aecd18 and keeps printing its court detail; the injunction
 * application already asked them on 50aecd18, so its old draft keeps the blank court and suit lines. */
export const causeTitleQuestionsFor = (definition: DocTypeDefinition, matter: { docAnswers?: DocAnswers; paperLayout?: unknown },
  questions: { court: string; suitNumber: string } | undefined): { court: string; suitNumber: string } | undefined =>
  questions === undefined ? undefined
    : !isNewPaperLayout(matter)
      ? (definition.id === 'evidence_affidavit' ? undefined : questions)
      : causeTitleAnswersStored(matter.docAnswers, questions) ? questions : undefined;

/**
 * True when the definition's own title heading prints for this draft. Decided: the evidence affidavit always prints
 * its heading in a new draft (paperLayout 2); an old draft printed no heading for it on 50aecd18. A type with
 * titleHeading prints it every time.
 */
export const titleHeadingPrintsFor = (definition: DocTypeDefinition, matter?: { paperLayout?: unknown }): boolean =>
  definition.titleHeading === true
  && (definition.id !== 'evidence_affidavit' || (matter !== undefined && isNewPaperLayout(matter)));

/** True when a question's own condition holds, or when it has none: an answer to a question that is not shown is no answer. */
export const questionShown = (question: DocQuestion, answers: DocAnswers | undefined): boolean =>
  question.showWhen === undefined || docAnswerOf(answers, question.showWhen.question) === question.showWhen.answer;
/** The first title variant whose yes/no question is answered with its own answer, or null when none is selected. */
export const matchingTitleVariant = (definition: DocTypeDefinition,
  answers: DocAnswers | undefined): DocTitleVariant | null => {
  if (definition.titleVariants === undefined || answers === undefined) return null;
  for (const variant of definition.titleVariants) {
    if (docAnswerOf(answers, variant.question) === variant.answer) return variant;
  }
  return null;
};

// A blank left inside the provision ("Order I Rule __ ...") is no answer: the paper must never print the blank, and
// the gate asks for the provision exactly as when the field is empty. One rule, shared with the gate and the builder
// in filedUnder.ts. An old draft keeps the 50aecd18 reading: three dots or an ellipsis in a typed provision are the
// advocate's own text there (four dots and an underscore run were the blanks on 50aecd18).
const PROVISION_BLANK = new RegExp([
  '_{2,}',
  '(^|[^\\p{L}\\p{N}_])_(?=$|[^\\p{L}\\p{N}_])',
  '\\.{3,}',
  '…',
  '\\[\\s*(?:_+\\s*)*\\]',
].join('|'), 'iu')
const OLD_PROVISION_BLANK = /_{2,}|(^|[^\p{L}\p{N}_])_(?=$|[^\p{L}\p{N}_])|\.{4,}|\[\s*(?:_+\s*)*\]/u
export const provisionWithoutBlank = (value: string, newPaperLayout = true): string =>
  ((newPaperLayout ? PROVISION_BLANK : OLD_PROVISION_BLANK).test(value) ? '' : value)

/**
 * The answers a document type's questions hold, as the question and answer lines a drafting request carries like the
 * other answers: a yes is Yes, a no is No, a typed answer is trimmed, and an empty answer is left out. A provision
 * still holding a blank token is no answer and is left out like an empty one. In the order the definition asks the
 * questions.
 */
export const docAnswerLines = (definition: DocTypeDefinition,
  answers: DocAnswers | undefined, newPaperLayout = true): { question: string; answer: string }[] => {
  const lines: { question: string; answer: string }[] = [];
  for (const question of definition.questions ?? []) {
    if (!questionShown(question, answers)) continue;
    const value = docSentAnswerOf(question, answers, newPaperLayout);
    if (value === undefined) continue;
    const text = typeof value === 'boolean' ? (value ? 'Yes' : 'No')
      : (question.kind === 'court' ? suitCourtAnswerText(value) : value).trim();
    const answer = question.key === 'filed_under' ? provisionWithoutBlank(text) : text;
    if (answer !== '') lines.push({ question: question.label, answer });
  }
  return lines;
};

/**
 * Every free-text answer a drafting request carries: each interview answer, whatever its key, since the request sends
 * the whole interview (an older draft may hold there the answer of a question that now has a box of its own, such as
 * Filed under), and the typed text of each text question (the default kind). Yes/no answers are not free text and are
 * left out. The questions are read from the definition, so a question added to one is covered without a list of its
 * own. A question's own pre-filled wording is the app's, not the advocate's, and holds nothing personal.
 */
export const docAnswerFreeTexts = (definition: DocTypeDefinition, answers: DocAnswers | undefined,
  interview: readonly { key: string; answer: string }[] = []): string[] => {
  const out = interview.map((entry) => entry.answer).filter((answer) => answer.trim() !== '');
  for (const question of definition.questions ?? []) {
    if (question.kind === 'yes_no' || question.notAName === true || !questionShown(question, answers)) continue;
    const value = docAnswerOf(answers, question.key);
    if (typeof value === 'string' && value.trim() !== '') out.push(value);
  }
  return out;
};

/** The language a draft is written in: Hindi drafts print the Hindi catalogue word of a variant, all others English. */
export type TitleLanguage = 'en' | 'hi';

/** One variant's title in the draft's language: a printable Hindi catalogue word for a Hindi draft, else its title. */
export const titleVariantTextFor = (definition: DocTypeDefinition, variant: DocTitleVariant,
  language: TitleLanguage = 'en'): string => {
  if (language !== 'hi') return variant.title;
  const key = `doctype.title_variant.${definition.id}.${variant.question}.${variant.answer ? 'yes' : 'no'}`;
  return hindiTitleVariant(key) ?? catalogueHindi(key) ?? variant.title;
};

/**
 * The one resolver the title, the heading and the index read: the text of the application's own heading when an answer
 * selects a variant, else null. The variant replaces the heading of the definition's first section (the application
 * itself); every other heading is left as it is.
 */
export const variantHeadingFor = (definition: DocTypeDefinition, answers: DocAnswers | undefined,
  sectionId: string, language: TitleLanguage = 'en'): string | null => {
  // A type that prints its own title heading already names the paper above the table: the variant there must not
  // rename the body section as well, or the same title prints twice with the table between them.
  if (definition.titleHeading === true) return null;
  if (definition.sections[0]?.key !== sectionId) return null;
  const variant = matchingTitleVariant(definition, answers);
  return variant === null ? null : titleVariantTextFor(definition, variant, language);
};

/** The title the document carries: the matching variant when an answer selects one, else its definition title. */
export const documentTitleFor = (definition: DocTypeDefinition, answers: DocAnswers | undefined,
  language: TitleLanguage = 'en'): string => {
  const variant = matchingTitleVariant(definition, answers);
  return variant === null ? definition.title : titleVariantTextFor(definition, variant, language);
};
