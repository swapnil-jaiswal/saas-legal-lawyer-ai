// The court line, suit number and side labels a document type prints in its cause title. buildDocument and the
// vakalatnama read them here, so one draft's two papers print the same cause title.
import type { PartContext } from './export';
import type { DocTypeDefinition } from './doctype';
import type { MatterBodyV1 } from './matter';
import { BLANK_DETAIL } from './parts';
import { causeSideLabelsFor, type CauseSideLabels } from './causeLabels';
import { printLanguageOf, sameEnglishLabel } from './hindiPrint';
import { translate } from './i18n';
import { hasVisibleText } from './visibleText';
import { causeTitleQuestionsFor, docAnswerOf } from './docAnswers';
import { SENDER_LABEL_KEY, noticeSenderLabel } from './doctypes/notices';
import { suitCourtHeading } from './civilCourts';
import { isNewPaperLayout } from './paperLayout';

export type CauseTitleContext = Pick<PartContext, 'causeTitleLines' | 'partyLabels'>;

export const causeTitleContextFor = (definition: DocTypeDefinition, m: MatterBodyV1): CauseTitleContext => {
  // A document type whose answers print as a district or civil court line and suit number: the template's court
  // heading and case-number line are not printed for it. Every other type leaves these absent and prints as before.
  const causeTitleQuestions = causeTitleQuestionsFor(definition, m, definition.causeTitleQuestions);
  const typedAnswer = (key: string): string => {
    const value = docAnswerOf(m.docAnswers, key);
    return hasVisibleText(value) ? (value as string).trim() : BLANK_DETAIL;
  };
  // A notice's own label for the side that sends it: the advocate's answer to the sender_label question, the
  // question's default Sender when that answer is empty or cleared, else the definition's fixed label. The
  // question is optional, so an empty answer never blocks the file and never adds a printed line of its own.
  const answeredSenderLabel = (role: 'petitioner' | 'respondent' | 'proforma_respondent'): string | undefined =>
    (role === 'petitioner' && definition.questions.some((one) => one.key === SENDER_LABEL_KEY)
      ? noticeSenderLabel(m.docAnswers) : undefined);
  const labelForRole = (role: 'petitioner' | 'respondent' | 'proforma_respondent'): string | undefined =>
    answeredSenderLabel(role) ?? definition.parties.find((side) => side.role === role)?.label;
  const language = printLanguageOf(m);
  const hindiDraft = language === 'hi';
  // A pleading's own Plaintiff and Defendant have no paper word in the catalogue yet, so a Hindi draft takes their
  // Hindi side words from the screen's side-word entries, keeping the court format's ellipsis and plural bracket.
  const hindiPleadingLabels = (labels: CauseSideLabels): CauseSideLabels => {
    const convert = (label: string): string => {
      const word = sameEnglishLabel(label, 'Plaintiff') ? translate('hi', 'parties.side.plaintiff')
        : sameEnglishLabel(label, 'Defendant') ? translate('hi', 'parties.side.defendant') : undefined;
      if (word === undefined) return label;
      return label.replace(/Plaintiff|Defendant/i, word).replace(/\(s\)/i, '(गण)');
    };
    const proformaHi = `\u2026${translate('hi', 'parties.role.proforma_respondent')}(गण)`;
    return { petitioner: convert(labels.petitioner), respondent: convert(labels.respondent),
      proforma: labels.proforma === undefined || /proforma/i.test(labels.proforma)
        ? proformaHi : convert(labels.proforma) };
  };
  const definitionPartyLabels = {
    petitioner: labelForRole('petitioner') ?? '',
    respondent: labelForRole('respondent') ?? '',
    ...(labelForRole('proforma_respondent') === undefined
      ? {} : { proforma: labelForRole('proforma_respondent') as string }),
  };
  // Only an appeal, a bail application and the five general applications print their own side pair; an excluded
  // application keeps the template's (see causeLabels.ts).
  const causeLabels = causeSideLabelsFor(definition, m);
  const followsMainPetition = definition.family === 'application'
    && definition.id !== 'injunction_application' && definition.id !== 'stay';
  // A Hindi draft carries the document type's own side labels into the part, where they are printed in Hindi only
  // when the English label is exactly a catalogue word. An English draft does so for a type that asks for its own
  // cause-title questions and for a notice, whose sender and addressee labels are its own. An appeal, a bail
  // application and the five general applications print their own side pair; an excluded application keeps the
  // template's Petitioner and Respondent in both languages.
  const partyLabels = causeLabels !== undefined
    ? (hindiDraft && definition.family === 'pleading' ? hindiPleadingLabels(causeLabels) : causeLabels)
    : hindiDraft
      ? (followsMainPetition ? undefined
        : (definition.parties.length > 0 ? definitionPartyLabels : undefined))
      : (causeTitleQuestions === undefined && definition.family !== 'notice' ? undefined : definitionPartyLabels);
  const causeTitleContext = causeTitleQuestions === undefined && partyLabels === undefined ? {} : {
    ...(causeTitleQuestions === undefined ? {} : {
      causeTitleLines: {
        // The court answer prints as a court heading built for the draft's language; an empty answer keeps its blank.
        court: hasVisibleText(docAnswerOf(m.docAnswers, causeTitleQuestions.court))
          ? (suitCourtHeading(typedAnswer(causeTitleQuestions.court), language, isNewPaperLayout(m))
            ?? typedAnswer(causeTitleQuestions.court))
          : typedAnswer(causeTitleQuestions.court),
        suitNumber: typedAnswer(causeTitleQuestions.suitNumber),
      },
    }),
    ...(partyLabels === undefined ? {} : { partyLabels }),
  };
  return causeTitleContext;
};
