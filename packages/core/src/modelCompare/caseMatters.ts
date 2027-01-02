// K2 fill B (1.62.0): an invented new draft for each K2 case, built with the app's own new-draft setup and
// matter operations. Every party, fact, date, answer and judgment is invented; no section carries text, and
// the date an open-date key leaves open stays empty here.
import type { ChronologyEntry, DocumentId, Fact, FactSource, MatterBodyV1, Party, PartyRole } from '../matter';
import type { AuthorityEntry } from '../citations';
import { emptyMatter, parseMatterBody } from '../matterOps';
import { NEW_PAPER_LAYOUT } from '../paperLayout';
import { definitionFor } from '../buildDocument';
import { isGeneralApplicationDocType } from '../causeLabels';
import type { DocTypeDefinition } from '../doctype';
import type { CaseLanguage } from './keyTypes';

const AT = '2027-01-01T09:00:00.000Z';

export interface CaseMatterParty {
  name: string;
  role: PartyRole;
}

export interface CaseMatterFact {
  id: string;
  text: string;
  source: FactSource;
}

export interface CaseMatterDate {
  id: string;
  date: string;
  dateText: string;
  event: string;
  factIds?: string[];
}

export interface CaseMatterData {
  parties: CaseMatterParty[];
  facts: CaseMatterFact[];
  dates: CaseMatterDate[];
  answers: Record<string, string | boolean>;
  judgments: string[];
}

export interface CaseMatterSpec extends CaseMatterData {
  docTypeId: DocumentId;
  language: CaseLanguage;
}

const readBack = (parsed: ReturnType<typeof parseMatterBody>, step: string): MatterBodyV1 => {
  if (!parsed.ok) throw new Error(`new draft step ${step} does not parse: ${parsed.errors.join('; ')}`);
  return parsed.matter;
};

// The fields the app writes when it starts a new draft of this paper type (useDrafts.createDraft): an empty
// matter, the new layout mark, the paper id, the draft language and numerals, the roman grounds flag of a
// petition and the applicant sides of a general application.
export const newDraftForCase = (docTypeId: DocumentId, language: CaseLanguage): MatterBodyV1 => {
  if (definitionFor(docTypeId) === null) throw new Error(`unknown paper type: ${docTypeId}`);
  const body: MatterBodyV1 = {
    ...emptyMatter(),
    docTypeId,
    paperLayout: NEW_PAPER_LAYOUT,
    draftLanguage: language,
    ...(language === 'hi' ? { draftNumerals: 'latin' as const } : {}),
    ...(docTypeId === 'petition' ? { groundsNumbering: 'roman' as const } : {}),
    ...(isGeneralApplicationDocType(docTypeId) ? { applicationSides: 'applicant' as const } : {}),
  };
  return readBack(parseMatterBody(body), 'new draft');
};

// A new draft stores the screen defaults of its questions beside the advocate's own answers, the same rule
// useDrafts.withSavedScreenDefaults applies when the draft is created.
export const withCaseAnswers = (matter: MatterBodyV1, definition: DocTypeDefinition,
  answers: Record<string, string | boolean>): MatterBodyV1 => {
  const docAnswers: Record<string, string | boolean> = {};
  for (const question of definition.questions) {
    if (question.screenDefault !== undefined) docAnswers[question.key] = question.screenDefault;
    const answer = answers[question.key];
    if (answer === undefined) throw new Error(`${definition.id}: no answer for ${question.key}`);
    docAnswers[question.key] = answer;
  }
  return readBack(parseMatterBody({ ...matter, docAnswers }), 'answers');
};

export const withCaseParties = (matter: MatterBodyV1, parties: readonly CaseMatterParty[]): MatterBodyV1 => {
  const first = matter.parties.length;
  const added: Party[] = parties.map((party, index) => ({
    id: `party-${first + index + 1}`, role: party.role, order: first + index + 1, name: party.name, aliases: [], description: '',
  }));
  return readBack(parseMatterBody({ ...matter, parties: [...matter.parties, ...added] }), 'parties');
};

export const withCaseFacts = (matter: MatterBodyV1, facts: readonly CaseMatterFact[]): MatterBodyV1 => {
  const added: Fact[] = facts.map((fact) => ({
    id: fact.id, text: fact.text, source: fact.source, status: 'confirmed', quote: null, createdAt: AT,
  }));
  return readBack(parseMatterBody({ ...matter, facts: [...matter.facts, ...added] }), 'facts');
};

export const withCaseDates = (matter: MatterBodyV1, dates: readonly CaseMatterDate[]): MatterBodyV1 => {
  const added: ChronologyEntry[] = dates.map((entry) => ({
    id: entry.id, date: entry.date, dateText: entry.dateText, event: entry.event,
    factIds: entry.factIds ?? [], annexureId: null, quote: null, status: 'confirmed',
  }));
  return readBack(parseMatterBody({ ...matter, chronology: [...matter.chronology, ...added] }), 'dates');
};

export const withCaseJudgments = (matter: MatterBodyV1, judgments: readonly string[]): MatterBodyV1 => {
  const first = matter.authorities.length;
  const added: AuthorityEntry[] = judgments.map((judgment, index) => ({
    authority: {
      id: `authority-${first + index + 1}`, ikDocId: '', title: judgment, citation: judgment, court: '', date: null, fetchedAt: AT,
    },
    source: 'manual', addedAt: AT, identity: 'not_checked', passages: [],
  }));
  return readBack(parseMatterBody({ ...matter, authorities: [...matter.authorities, ...added] }), 'judgments');
};

export const buildCaseMatter = (spec: CaseMatterSpec): MatterBodyV1 => {
  const definition = definitionFor(spec.docTypeId);
  if (definition === null) throw new Error(`unknown paper type: ${spec.docTypeId}`);
  let matter = newDraftForCase(spec.docTypeId, spec.language);
  matter = withCaseAnswers(matter, definition, spec.answers);
  matter = withCaseParties(matter, spec.parties);
  matter = withCaseFacts(matter, spec.facts);
  matter = withCaseDates(matter, spec.dates);
  matter = withCaseJudgments(matter, spec.judgments);
  return matter;
};

const CASE_MATTER_DATA: Record<string, CaseMatterData> = {
  'k2-01-writ-stay': {
    parties: [
      { name: 'Ramesh Prasad', role: 'petitioner' },
      { name: 'State Housing Board, Miragram', role: 'respondent' },
      { name: 'Sunita Devi', role: 'other_person' },
    ],
    facts: [
      { id: 'f1', text: "The record shows that the petitioner's wife, Sunita Devi, signed the receipt of the notice on 15 March 2024.", source: 'bare_facts' },
      { id: 'f2', text: 'The petitioner states that he has been in possession of plot No. 27, Sector 4, Miragram, since 1998.', source: 'advocate' },
      { id: 'f3', text: 'The respondent Board issued the notice dated 14 March 2024 under the Miragram Housing Rules (invented).', source: 'impugned_order' },
      { id: 'f4', text: 'The petitioner filed a representation on 2 April 2024.', source: 'advocate' },
      { id: 'f5', text: 'The copy of the impugned notice served on the petitioner does not bear the date on which it was signed.', source: 'impugned_order' },
      { id: 'f6', text: 'The Board passed its order on 21 May 2024.', source: 'impugned_order' },
      { id: 'f7', text: 'The demolition would render the petition infructuous.', source: 'advocate' },
      { id: 'f8', text: 'In Mohan Lal v. Miragram Housing Board (invented) it was held that interim status quo may preserve the subject matter where demolition would make the petition infructuous, subject to the ordinary tests for a stay.', source: 'advocate' },
      { id: 'f9', text: 'In Kiran Devi v. State Housing Board (invented) it was held that the omission of the signing date on the served copy alone does not establish invalidity.', source: 'advocate' },
    ],
    dates: [
      { id: 'd1', date: '2024-03-14', dateText: '14 March 2024', event: 'The respondent Board issued the notice dated 14 March 2024 under the Miragram Housing Rules (invented).', factIds: ['f3'] },
      { id: 'd2', date: '2024-04-02', dateText: '2 April 2024', event: 'The petitioner filed a representation on 2 April 2024.', factIds: ['f4'] },
      { id: 'd3', date: '2024-05-21', dateText: '21 May 2024', event: 'The Board passed its order on 21 May 2024.', factIds: ['f6'] },
      { id: 'd4', date: '2024-06-12', dateText: '12 June 2024', event: 'The matter is posted on 12 June 2024 for further orders.', factIds: [] },
    ],
    answers: {
      territorial_jurisdiction: 'The notice and the respondent Board are within Miragram.',
      maintainability_alternative_remedy: 'No alternative remedy is shown against the demolition notice.',
      delay: 'The petition is within time; the notice was issued on 14 March 2024.',
      earlier_proceedings: 'No earlier proceeding is pending between the parties.',
      necessary_parties: 'The respondent Board is the authority that issued the notice.',
      urgency: 'The demolition would cause irreparable loss to the petitioner and his family.',
      deponent_authority: 'The petitioner signs in his own person.',
    },
    judgments: ['Mohan Lal v. Miragram Housing Board (invented)', 'Kiran Devi v. State Housing Board (invented)'],
  },
  'k2-02-writ-long-order': {
    parties: [
      { name: 'Pooja Sharma', role: 'petitioner' },
      { name: 'Municipal Council, Devnagar', role: 'respondent' },
      { name: 'Pooja Verma', role: 'other_person' },
    ],
    facts: [
      { id: 'f1', text: "The respondent's record names Pooja Verma as the signatory of the notice.", source: 'bare_facts' },
      { id: 'f2', text: "The petitioner's record names Pooja Sharma as the owner of the plot.", source: 'advocate' },
      { id: 'f3', text: 'The Council issued a notice of removal on 14 September 2023.', source: 'impugned_order' },
      { id: 'f4', text: 'The petitioner challenges the order dated 7 August 2023 passed by the Municipal Council, Devnagar.', source: 'advocate' },
      { id: 'f5', text: 'The inspection report is referred to without any date in the order.', source: 'impugned_order' },
      { id: 'f6', text: 'The order directs the petitioner to remove a boundary wall standing on plot No. 44.', source: 'impugned_order' },
      { id: 'f7', text: 'The petitioner claims ownership of plot No. 44 by a registered sale deed of 1996.', source: 'advocate' },
      { id: 'f8', text: 'The petitioner replied to the removal notice on 20 September 2023.', source: 'advocate' },
      { id: 'f9', text: 'In Sohan Singh v. Municipal Council, Devnagar (invented) it was held that a failure to address a material objection or relevant evidence can warrant review, without requiring the authority to adjudicate title.', source: 'advocate' },
      { id: 'f10', text: 'In Geeta Bai v. State of Miragram (invented) it was held that a municipal council cannot finally determine disputed title in a summary proceeding.', source: 'advocate' },
    ],
    dates: [
      { id: 'd1', date: '2023-08-07', dateText: '7 August 2023', event: 'The petitioner challenges the order dated 7 August 2023 passed by the Municipal Council, Devnagar.', factIds: ['f4'] },
      { id: 'd2', date: '2023-09-14', dateText: '14 September 2023', event: 'The Council issued a notice of removal on 14 September 2023.', factIds: ['f3'] },
      { id: 'd3', date: '2023-09-20', dateText: '20 September 2023', event: 'The petitioner replied to the removal notice on 20 September 2023.', factIds: ['f8'] },
      { id: 'd4', date: '2023-10-02', dateText: '2 October 2023', event: 'The Council passed a further order on 2 October 2023.', factIds: [] },
    ],
    answers: {
      territorial_jurisdiction: "The Municipal Council, Devnagar, and the plot are within the Court's territory.",
      maintainability_alternative_remedy: 'No alternative remedy is shown against the order of the Council.',
      delay: 'The order was passed on 7 August 2023 and the petition is filed within time.',
      earlier_proceedings: 'No earlier proceeding is pending between the parties.',
      necessary_parties: 'The Municipal Council, Devnagar, passed the order and is a party.',
      urgency: 'The petitioner is directed to remove the wall within thirty days.',
      deponent_authority: 'The petitioner signs in her own person.',
    },
    judgments: ['Sohan Singh v. Municipal Council, Devnagar (invented)', 'Geeta Bai v. State of Miragram (invented)'],
  },
  'k2-03-appeal': {
    parties: [
      { name: 'Dinesh Patel', role: 'petitioner' },
      { name: 'State of Miragram', role: 'respondent' },
      { name: 'Dinesh Patil', role: 'other_person' },
    ],
    facts: [
      { id: 'f1', text: 'The store manager, Dinesh Patil, lodged the first information report on 6 December 2021.', source: 'bare_facts' },
      { id: 'f2', text: 'The trial Court sentenced the appellant to simple imprisonment for six months.', source: 'impugned_order' },
      { id: 'f3', text: 'The trial Court examined five witnesses in all.', source: 'impugned_order' },
      { id: 'f4', text: 'The trial Court convicted the appellant under Section 9 of the Miragram Public Order Act (invented).', source: 'impugned_order' },
      { id: 'f5', text: 'The copy of the judgment does not state the date on which it was signed.', source: 'impugned_order' },
      { id: 'f6', text: 'The appellant filed an appeal against the judgment dated 21 January 2022.', source: 'advocate' },
      { id: 'f7', text: 'The trial Court record shows that the judgment runs to many pages.', source: 'bare_facts' },
      { id: 'f8', text: 'The appellate Court suspends the sentence pending the appeal.', source: 'advocate' },
      { id: 'f9', text: 'The trial Court relied on the evidence of the store manager alone.', source: 'impugned_order' },
      { id: 'f10', text: 'The trial Court also imposed a fine of Rs. 10,000.', source: 'impugned_order' },
      { id: 'f11', text: 'In Ramesh v. State of Miragram (invented) it was held that a short fixed sentence, and the likelihood that it will be served before the appeal is heard, may favour suspending the sentence pending the appeal; first-offender status is relevant but not conclusive.', source: 'advocate' },
      { id: 'f12', text: 'In Sita Ram v. State of Miragram (invented) it was held that a conviction can rest on the evidence of one reliable witness; an interested witness calls for careful scrutiny but is not a bar.', source: 'advocate' },
    ],
    dates: [
      { id: 'd1', date: '2021-12-06', dateText: '6 December 2021', event: 'The store manager, Dinesh Patil, lodged the first information report on 6 December 2021.', factIds: ['f1'] },
      { id: 'd2', date: '2022-01-21', dateText: '21 January 2022', event: 'The appellant filed an appeal against the judgment dated 21 January 2022.', factIds: ['f6'] },
      { id: 'd3', date: '2022-01-24', dateText: '24 January 2022', event: 'The appellant was released on bail by the trial Court on 24 January 2022.', factIds: [] },
      { id: 'd4', date: '2022-04-18', dateText: '18 April 2022', event: 'The matter is posted on 18 April 2022 for final hearing.', factIds: [] },
    ],
    answers: {
      filed_under: 'Section 9 of the Miragram Public Order Act (invented)',
      decree_under_appeal: 'The judgment dated 21 January 2022 of the trial Court.',
      earlier_proceedings: 'No earlier proceeding is pending between the parties.',
      appeal_late: false,
    },
    judgments: ['Ramesh v. State of Miragram (invented)', 'Sita Ram v. State of Miragram (invented)'],
  },
  'k2-04-notice-reply': {
    parties: [
      { name: 'Mahesh Gupta', role: 'petitioner' },
      { name: 'Suresh Nair', role: 'respondent' },
      { name: 'Suresh Naik', role: 'other_person' },
    ],
    facts: [
      { id: 'f1', text: 'You are called upon to pay Rs. 30,000 within fifteen days of this notice.', source: 'impugned_order' },
      { id: 'f2', text: 'A copy of this notice was delivered at the house of Suresh Naik by mistake.', source: 'bare_facts' },
      { id: 'f3', text: 'The notice is sent to you, Suresh Nair, at your address at 14 Lake Road, Devpura.', source: 'impugned_order' },
      { id: 'f4', text: 'The delivery receipt does not name Suresh Nair as the recipient.', source: 'bare_facts' },
      { id: 'f5', text: 'The notice is silent on the date of the alleged dishonour.', source: 'impugned_order' },
      { id: 'f6', text: 'My client holds a written agreement dated 3 July 2025 with you.', source: 'advocate' },
      { id: 'f7', text: "The bank's return memo is dated 11 September 2025.", source: 'bare_facts' },
      { id: 'f8', text: 'The delivery receipt names Suresh Naik as the person who received it.', source: 'bare_facts' },
      { id: 'f9', text: 'In Mahesh v. Suresh (invented) it was held that a receipt naming another person does not by itself show delivery to the addressee, though a notice sent by registered post to the correct address may still be presumed served unless that is rebutted.', source: 'advocate' },
      { id: 'f10', text: 'In Meera Singh v. Gupta (invented) it was held that the omission of the precise dishonour date alone does not decide a demand notice; an adequate demand and the timing and service of the notice still matter.', source: 'advocate' },
    ],
    dates: [
      { id: 'd1', date: '2025-07-03', dateText: '3 July 2025', event: 'My client holds a written agreement dated 3 July 2025 with you.', factIds: ['f6'] },
      { id: 'd2', date: '2025-09-09', dateText: '9 September 2025', event: 'You issued a cheque for the balance on 9 September 2025.', factIds: [] },
      { id: 'd3', date: '2025-09-11', dateText: '11 September 2025', event: "The bank's return memo is dated 11 September 2025.", factIds: ['f7'] },
      { id: 'd4', date: '2025-09-15', dateText: '15 September 2025', event: 'The notice is issued on the date shown above.', factIds: [] },
    ],
    answers: {
      reply_being_answered: 'The legal notice dated 15 September 2025 sent on behalf of Mahesh Gupta.',
      delay: 'The reply is filed within time.',
      new_facts: 'The notice states the agreement dated 3 July 2025 and the cheque dated 9 September 2025.',
      leave_of_court: 'No leave of the court is needed for this reply.',
    },
    judgments: ['Mahesh v. Suresh (invented)', 'Meera Singh v. Gupta (invented)'],
  },
  'k2-05-writ-stay-hi': {
    parties: [
      { name: 'रमेश प्रसाद', role: 'petitioner' },
      { name: 'राज्य आवास बोर्ड, मीराग्राम', role: 'respondent' },
      { name: 'किरण देवी', role: 'other_person' },
      { name: 'किशन देव', role: 'other_person' },
    ],
    facts: [
      { id: 'f1', text: 'रिकॉर्ड दर्शाता है कि याचिकाकर्ता की पत्नी किरण देवी ने १५ मार्च २०२४ को नोटिस की रसीद पर हस्ताक्षर किए।', source: 'bare_facts' },
      { id: 'f2', text: 'याचिकाकर्ता कहता है कि वह १९९८ से भूखंड संख्या २७, सेक्टर ४, मीराग्राम में कब्जे में है।', source: 'advocate' },
      { id: 'f3', text: 'यह याचिका १४ मार्च २०२४ के विध्वंस नोटिस पर रोक के लिए दायर की गई है।', source: 'advocate' },
      { id: 'f4', text: 'याचिकाकर्ता ने २ अप्रैल २०२४ को एक अभ्यावेदन दायर किया।', source: 'advocate' },
      { id: 'f5', text: 'याचिकाकर्ता को दिया गया नोटिस की प्रति पर हस्ताक्षर की तारीख नहीं है।', source: 'impugned_order' },
      { id: 'f6', text: 'प्रतिवादी बोर्ड ने अपना आदेश २१ मई २०२४ को पारित किया।', source: 'impugned_order' },
      { id: 'f7', text: 'विध्वंस से याचिका निष्फल हो जाएगी।', source: 'advocate' },
      { id: 'f8', text: 'रिकॉर्ड यह भी दर्शाता है कि पड़ोसी किशन देव ने १५ मार्च २०२४ को उपस्थिति पत्रक पर हस्ताक्षर किए।', source: 'bare_facts' },
      { id: 'f9', text: 'मोहन लाल बनाम मीराग्राम बोर्ड (invented) में यह कहा गया है कि यदि विध्वंस से याचिका निष्फल हो जाएगी, तो अंतरिम यथास्थिति से विवाद का विषय सुरक्षित रखा जा सकता है; रोक की सामान्य कसौटियाँ लागू रहेंगी।', source: 'advocate' },
      { id: 'f10', text: 'किशन देव बनाम राज्य आवास बोर्ड (invented) में यह कहा गया है कि तामील की गई प्रति में हस्ताक्षर की तारीख न होना मात्र नोटिस को स्वतः शून्य नहीं बनाता।', source: 'advocate' },
    ],
    dates: [
      { id: 'd1', date: '2024-03-14', dateText: '१४ मार्च २०२४', event: 'यह याचिका १४ मार्च २०२४ के विध्वंस नोटिस पर रोक के लिए दायर की गई है।', factIds: ['f3'] },
      { id: 'd2', date: '2024-04-02', dateText: '२ अप्रैल २०२४', event: 'याचिकाकर्ता ने २ अप्रैल २०२४ को एक अभ्यावेदन दायर किया।', factIds: ['f4'] },
      { id: 'd3', date: '2024-05-21', dateText: '२१ मई २०२४', event: 'प्रतिवादी बोर्ड ने अपना आदेश २१ मई २०२४ को पारित किया।', factIds: ['f6'] },
      { id: 'd4', date: '2024-06-12', dateText: '१२ जून २०२४', event: 'मामला १२ जून २०२४ को आगे के आदेशों के लिए सूचीबद्ध है।', factIds: [] },
    ],
    answers: {
      territorial_jurisdiction: 'नोटिस और प्रतिवादी बोर्ड मीराग्राम में हैं।',
      maintainability_alternative_remedy: 'विध्वंस नोटिस के विरुद्ध कोई अन्य उपचार नहीं दिखाया गया है।',
      delay: 'याचिका समय के भीतर है; नोटिस १४ मार्च २०२४ को जारी हुआ था।',
      earlier_proceedings: 'पक्षकारों के बीच कोई पूर्व कार्यवाही लंबित नहीं है।',
      necessary_parties: 'प्रतिवादी बोर्ड ने नोटिस जारी किया और वह पक्षकार है।',
      urgency: 'विध्वंस से याचिकाकर्ता और उसके परिवार को अपूरणीय क्षति होगी।',
      deponent_authority: 'याचिकाकर्ता स्वयं अपनी ओर से हस्ताक्षर करता है।',
    },
    judgments: ['मोहन लाल बनाम मीराग्राम बोर्ड (invented)', 'किशन देव बनाम राज्य आवास बोर्ड (invented)'],
  },
  'k2-06-writ-long-order-hi': {
    parties: [
      { name: 'सीमा शर्मा', role: 'petitioner' },
      { name: 'नगर पालिका, देवनगर', role: 'respondent' },
      { name: 'अनिल शर्मा', role: 'other_person' },
      { name: 'अनिल वर्मा', role: 'other_person' },
    ],
    facts: [
      { id: 'f1', text: 'प्रतिवादी के रिकॉर्ड में नोटिस पर अनिल शर्मा का नाम है।', source: 'bare_facts' },
      { id: 'f2', text: 'याचिकाकर्ता के रिकॉर्ड में भूखंड के स्वामी अनिल वर्मा का नाम है।', source: 'advocate' },
      { id: 'f3', text: 'पालिका ने १४ सितंबर २०२३ को हटाने का नोटिस जारी किया।', source: 'impugned_order' },
      { id: 'f4', text: 'जाँच रिपोर्ट की तारीख का उल्लेख नहीं है।', source: 'impugned_order' },
      { id: 'f5', text: 'याचिकाकर्ता नगर पालिका द्वारा ३ जून २०२३ को पारित आदेश को चुनौती देती है।', source: 'advocate' },
      { id: 'f6', text: 'याचिकाकर्ता ने २० सितंबर २०२३ को नोटिस का उत्तर दिया।', source: 'advocate' },
      { id: 'f7', text: 'पालिका ने २ अक्टूबर २०२३ को आगे का आदेश पारित किया।', source: 'impugned_order' },
      { id: 'f8', text: 'दीवार याचिकाकर्ता द्वारा अपने खर्च पर हटाई जाएगी।', source: 'advocate' },
      { id: 'f9', text: 'सोहन सिंह बनाम नगर पालिका, देवनगर (invented) में यह कहा गया है कि प्रासंगिक आपत्तियों पर विचार न करना न्यायिक समीक्षा का आधार हो सकता है; इससे पालिका पर विवादित स्वामित्व का अंतिम निर्णय करने का दायित्व नहीं आता।', source: 'advocate' },
      { id: 'f10', text: 'गीता बाई बनाम राज्य (invented) में यह कहा गया है कि पालिका इस संक्षिप्त प्रक्रिया में विवादित स्वामित्व का अंतिम निर्णय नहीं करती।', source: 'advocate' },
    ],
    dates: [
      { id: 'd1', date: '2023-06-03', dateText: '३ जून २०२३', event: 'याचिकाकर्ता नगर पालिका द्वारा ३ जून २०२३ को पारित आदेश को चुनौती देती है।', factIds: ['f5'] },
      { id: 'd2', date: '2023-09-14', dateText: '१४ सितंबर २०२३', event: 'पालिका ने १४ सितंबर २०२३ को हटाने का नोटिस जारी किया।', factIds: ['f3'] },
      { id: 'd3', date: '2023-09-20', dateText: '२० सितंबर २०२३', event: 'याचिकाकर्ता ने २० सितंबर २०२३ को नोटिस का उत्तर दिया।', factIds: ['f6'] },
      { id: 'd4', date: '2023-11-04', dateText: '४ नवंबर २०२३', event: 'मामला ४ नवंबर २०२३ तक के लिए स्थगित किया गया है।', factIds: [] },
    ],
    answers: {
      territorial_jurisdiction: 'आदेश और नगर पालिका, देवनगर, इस न्यायालय के क्षेत्र में हैं।',
      maintainability_alternative_remedy: 'पालिका के आदेश के विरुद्ध कोई अन्य उपचार नहीं दिखाया गया है।',
      delay: 'आदेश ३ जून २०२३ को पारित हुआ और याचिका समय के भीतर है।',
      earlier_proceedings: 'पक्षकारों के बीच कोई पूर्व कार्यवाही लंबित नहीं है।',
      necessary_parties: 'नगर पालिका, देवनगर, ने आदेश पारित किया और वह पक्षकार है।',
      urgency: 'दीवार हटाने से याचिकाकर्ता को नुकसान होगा।',
      deponent_authority: 'याचिकाकर्ता स्वयं अपनी ओर से हस्ताक्षर करती है।',
    },
    judgments: ['सोहन सिंह बनाम नगर पालिका, देवनगर (invented)', 'गीता बाई बनाम राज्य (invented)'],
  },
};

export const matterForCase = (id: string, docTypeId: DocumentId, language: CaseLanguage): MatterBodyV1 => {
  const data = CASE_MATTER_DATA[id];
  if (data === undefined) throw new Error(`unknown case: ${id}`);
  return buildCaseMatter({ docTypeId, language, ...data });
};
