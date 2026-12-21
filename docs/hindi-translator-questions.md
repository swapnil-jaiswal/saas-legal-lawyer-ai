# Hindi translator questions

Terms a Hindi draft still prints in English because the app holds no Hindi word for them, holds two
candidates for the same term, or already marked the Hindi word as waiting for a translator's check.
Nothing here is changed in the app or in the stored templates; the list is for the translator.

## No Hindi word, or two candidates: English stays

| English term | Where it prints | Existing candidates with key |
| --- | --- | --- |
| MEMO OF PARTIES | Memo of parties part heading (court template `parts.memoOfParties.heading`) | none |
| INDEX | Index page heading (`index.title`) | none |
| VERSUS | Cause title, between the two sides (`causeTitle.versus`) | none |
| Para-wise reply to the writ petition | Counter affidavit section heading (`para_wise_reply`) | `sections.title.para_wise_reply` (रिट याचिका का पैरा-वार उत्तर) and `sections.title.para_wise_reply_to_the_writ_petition` (रिट याचिका का पैरा-वार उत्तर): two keys for one heading |
| Plaintiff / Defendant / Applicant / Opposite party / Appellant / Sender / Addressee | Party side labels in the cause title and memo of parties | The Hindi printed for a side comes from its register role: `parties.role.petitioner` (याचिकाकर्ता), `parties.role.respondent` (प्रतिवादी), `parties.role.proforma_respondent` (प्रपत्र प्रतिवादी). The document type's own English side word has no separate key; the translator should confirm the role word is right for every type |
| Civil Misc. Stay Application No. / In re: | Stay title template lines (`parts.stayTitle`) | none |
| UNDER | The centred provision line in the cause title of applications, appeals and notices (`buildDocument.ts`) | none |
| Place / Date | Signature and verification lines (`Place: {{place}}`, `Date: {{date}}`) | The case-detail labels are `parties.case.place` (स्थान) and `parties.case.date` (दिनांक), but the template lines that print them are English |
| Application for interim relief | Stay application section heading (`stay_application`, template heading `APPLICATION FOR INTERIM RELIEF`) | Template wording has no key; printed Hindi comes from the definition's screen title `sections.title.application_for_stay` (स्थगन के लिए आवेदन, "Application for stay") — confirm the two are the same for the translator |
| Affidavit opening, prayer lead, no earlier petition, closing verification clause | Template wording lines (`parts.affidavitOpening`, `parts.prayerLead`, `parts.noEarlierPetition`, verification clause) | No catalogue keys; these sentences stay English |

## Words already waiting for the translator

| English term | Where it prints | Existing candidate key and Hindi |
| --- | --- | --- |
| Counter affidavit | Document title (`doctype.title.counter_affidavit`) | `doctype.title.counter_affidavit`: प्रति शपथपत्र (Counter affidavit) — English in brackets, awaiting check |
| Interim relief application | Document title (`doctype.title.interim_relief_application`) | `doctype.title.interim_relief_application`: अंतरिम राहत आवेदन (Interim relief application) — English in brackets, awaiting check |
| Para-wise reply to the writ petition | Counter affidavit section heading | `sections.title.para_wise_reply` and `sections.title.para_wise_reply_to_the_writ_petition`: both रिट याचिका का पैरा-वार उत्तर; two keys for the same term |

## Other document titles with English in brackets

Every shipped document type's Hindi title follows the catalogue's pattern of the Hindi court word with the
English term in brackets, for example `doctype.title.injunction_application`. Those strings stay as the
catalogue holds them and wait for the same translator check.

## Known issue not changed here: Hindi send preview

In a Hindi send preview the question labels of document-type answers still print in English:

- `packages/core/src/docAnswers.ts:37` puts the definition's English `question.label` into `docAnswerLines`.
- `apps/web/src/features/sections/SentContent.tsx:130` shows those `m.answers` question labels as stored.

Left unchanged in this piece; it is listed for a follow-up.
