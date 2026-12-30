// The sample case: a short, realistic writ petition kept in this browser, in English or in natural court Hindi.
// Every name, place, order number and date here is invented; no real person, case, citation or order number is used.
// No model is named, and nothing in this file calls a model. One sworn section (the verification) is left without a
// basis on purpose, so the advocate does that step himself; everything else is ready for the real download gate.
import type { Basis, ChronologyEntry, Fact, MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from './matter';
import type { IsoDateTime } from './types';
import type { CourtTemplateV1 } from './courtFormat';
import { sampleCaseWords } from './i18n-areas/sample_case';

export type SampleLang = 'en' | 'hi';

/** The line printed in the header of every page of a sample file, in the draft's own language. */
export const SAMPLE_HEADER_EN = 'SAMPLE, NOT FOR FILING';
// translator: check
export const SAMPLE_HEADER_HI = 'नमूना, दाखिल करने के लिए नहीं';

/** The header line for a sample draft written in `lang`. */
export const sampleHeaderLine = (lang: SampleLang): string => (lang === 'hi' ? SAMPLE_HEADER_HI : SAMPLE_HEADER_EN);

/** True for the sample mark itself, in either language: the writer prints it large and grey. */
export const isSampleHeaderLine = (line: string): boolean => line === SAMPLE_HEADER_EN || line === SAMPLE_HEADER_HI;

/** True for a sample, whether a list row (meta) or a matter body is passed: the one test used everywhere. */
export const isSampleMatter = (rowOrBody: { sample?: unknown } | null | undefined): boolean => rowOrBody?.sample === true;
/** Kept as a name for a list row; the same rule. */
export const isSampleMeta = (meta: { sample?: unknown } | null | undefined): boolean => isSampleMatter(meta);

// The sample's own title, in English and Hindi. Its row carries it; a paper made from it copies it too.
const SAMPLE_TITLE = sampleCaseWords['sample_case.title']!;
const SAMPLE_TITLE_PREFIXES = [SAMPLE_TITLE.en, SAMPLE_TITLE.hi].map((title) => `${title.split(':')[0]}:`);
/**
 * True for the sample draft itself, never a paper made from it: the sample mark in its meta, the sample's paper
 * type and its own title. A paper made from the sample is a sample in every respect (marked in its row and body),
 * but carries `sampleCopy` in its row, so "Open a sample case" never takes it for its own sample.
 */
export const isSampleDraft = (row: { sample?: unknown; docType?: unknown; title?: unknown; sampleCopy?: unknown }): boolean => {
  const title = row.title;
  return isSampleMatter(row) && row.sampleCopy !== true
    && (row.docType === undefined || row.docType === 'petition')
    && typeof title === 'string' && SAMPLE_TITLE_PREFIXES.some((prefix) => title.startsWith(prefix));
};

/**
 * A copy of the court template whose header carries the sample line on every page. The sample's own mark cannot be
 * switched off: the export applies this whenever the matter carries `sample: true`, and never for another paper.
 */
export const withSampleHeader = (template: CourtTemplateV1, lang: SampleLang): CourtTemplateV1 => {
  const line = sampleHeaderLine(lang);
  const lines = template.header?.lines ?? [];
  if (lines.includes(line)) return template;
  return {
    ...template,
    header: { lines: [line, ...lines], align: template.header?.align ?? 'center' },
  };
};

interface Localized { en: string; hi: string }
const L = (en: string, hi: string): Localized => ({ en, hi });
const pick = (text: Localized, lang: SampleLang): string => text[lang];

const ORDER = L(
  'Order No. ZP/FP/07/2031 dated 14 February 2031, issued from the Office of the respondent District Supply Officer, Zentapur, by which the licence of fair price shop No. 12, Village Zentara Kalan, held by the petitioner under Licence No. FP/ZP/14/2031, was cancelled with immediate effect on the alleged ground of a shortfall of twelve quintals of wheat in the stock register.',
  'दिनांक 14 फरवरी 2031 का आदेश संख्या ZP/FP/07/2031, जो विपक्षी जिला पूर्ति अधिकारी, ज़ेंतापुर के कार्यालय से जारी हुआ और जिसके द्वारा ग्राम ज़ेंतारा कलां की उचित दर दुकान संख्या 12 का लाइसेंस संख्या FP/ZP/14/2031, जो याची के पास था, स्टॉक रजिस्टर में बारह क्विंटल गेहूँ की कथित कमी के आधार पर तत्काल प्रभाव से निरस्त किया गया।',
);

// The facts are numbered 1 to 7 in the petition. Paragraphs 1, 2 and 7 rest on the petitioner's personal knowledge,
// paragraphs 3 to 6 on record; the affidavit says so in the same words.
const FACTS: readonly { id: string; text: Localized; basis: Basis }[] = [
  { id: 'f1', basis: 'personal_knowledge', text: L(
    'The petitioner is a resident of Village Zentara Kalan, Tehsil Zentapur, District Zentapur, and was granted fair price shop Licence No. FP/ZP/14/2031 dated 12 January 2031 by the District Supply Officer, Zentapur, for fair price shop No. 12 at Village Zentara Kalan, under which licence the petitioner ran the said shop until 18 February 2031, when he closed it.',
    'याची ग्राम ज़ेंतारा कलां, तहसील ज़ेंतापुर, जिला ज़ेंतापुर का निवासी है और उसे जिला पूर्ति अधिकारी, ज़ेंतापुर द्वारा दिनांक 12 जनवरी 2031 को ग्राम ज़ेंतारा कलां की उचित दर दुकान संख्या 12 के लिए उचित दर दुकान लाइसेंस संख्या FP/ZP/14/2031 प्रदान किया गया था, जिस लाइसेंस के अंतर्गत याची ने दिनांक 18 फरवरी 2031 तक उक्त दुकान चलाई, जब उसने उसे बंद कर दिया।') },
  { id: 'f2', basis: 'personal_knowledge', text: L(
    'On 12 January 2031 the petitioner took charge of the shop and began supplying wheat, rice and sugar to 420 ration card holders of the village under the public distribution system.',
    'दिनांक 12 जनवरी 2031 को याची ने दुकान का कार्यभार लिया और सार्वजनिक वितरण प्रणाली के अंतर्गत ग्राम के 420 राशन कार्डधारकों को गेहूँ, चावल और चीनी देना शुरू किया।') },
  { id: 'f3', basis: 'records', text: L(
    'On 2 February 2031 the supply inspector, Mirel Tandakar, inspected the shop. The stock register, the sale register and the ration card list were examined and found in order, and a copy of the inspection note was handed to the petitioner.',
    'दिनांक 2 फरवरी 2031 को पूर्ति निरीक्षक मिरेल टंडाकर ने दुकान का निरीक्षण किया। स्टॉक रजिस्टर, विक्रय रजिस्टर और राशन कार्ड सूची देखी गई और ठीक पाई गई, तथा निरीक्षण नोट की प्रति याची को दी गई।') },
  { id: 'f4', basis: 'records', text: L(
    'On 6 February 2031 the petitioner received a letter from the District Supply Officer, Zentapur, calling upon him to explain by 10 February 2031 a difference of twelve quintals of wheat in the stock register. The letter only called for an explanation, and no show cause notice proposing cancellation was issued. A true copy of the letter dated 6 February 2031 is annexed as Annexure No. 2.',
    'दिनांक 6 फरवरी 2031 को याची को जिला पूर्ति अधिकारी, ज़ेंतापुर का पत्र मिला, जिसमें उसे स्टॉक रजिस्टर में बारह क्विंटल गेहूँ के अंतर का स्पष्टीकरण दिनांक 10 फरवरी 2031 तक देने के लिए कहा गया था। उस पत्र में केवल स्पष्टीकरण माँगा गया था और निरस्तीकरण प्रस्तावित करने वाला कोई कारण बताओ नोटिस जारी नहीं किया गया था। दिनांक 6 फरवरी 2031 के पत्र की सही प्रति अनुलग्नक 2 के रूप में संलग्न है।') },
  { id: 'f5', basis: 'records', text: L(
    'On 8 February 2031 the petitioner submitted a written reply with the daily sale sheet and the delivery receipts, explaining that the difference arose from an entry error on 5 February 2031, when one delivery of wheat was entered twice in the stock register. A true copy of the reply dated 8 February 2031, with the daily sale sheet and the delivery receipts, is annexed as Annexure No. 3.',
    'दिनांक 8 फरवरी 2031 को याची ने दैनिक विक्रय पत्रक और डिलीवरी रसीदों के साथ लिखित उत्तर प्रस्तुत किया, जिसमें बताया गया कि अंतर दिनांक 5 फरवरी 2031 की प्रविष्टि की त्रुटि से हुआ, जब गेहूँ की एक डिलीवरी स्टॉक रजिस्टर में दो बार दर्ज हो गई थी। दिनांक 8 फरवरी 2031 के उत्तर की सही प्रति, दैनिक विक्रय पत्रक और डिलीवरी रसीदों सहित, अनुलग्नक 3 के रूप में संलग्न है।') },
  { id: 'f6', basis: 'records', text: L(
    'By Order No. ZP/FP/07/2031 dated 14 February 2031 the District Supply Officer, Zentapur, cancelled the licence of the said fair price shop with immediate effect on the alleged ground of a shortfall of twelve quintals of wheat in the stock register. No show cause notice proposing cancellation was issued to the petitioner and no opportunity of hearing was afforded to him before the order was passed, and the order does not refer to the reply of 8 February 2031. A true copy of the order dated 14 February 2031 is annexed as Annexure No. 1.',
    'दिनांक 14 फरवरी 2031 को जिला पूर्ति अधिकारी, ज़ेंतापुर ने आदेश संख्या ZP/FP/07/2031 द्वारा उक्त उचित दर दुकान का लाइसेंस स्टॉक रजिस्टर में बारह क्विंटल गेहूँ की कथित कमी के आधार पर तत्काल प्रभाव से निरस्त कर दिया। यह आदेश पारित होने से पहले याची को निरस्तीकरण प्रस्तावित करने वाला कोई कारण बताओ नोटिस जारी नहीं किया गया और सुनवाई का कोई अवसर नहीं दिया गया, और आदेश में दिनांक 8 फरवरी 2031 के उत्तर का कोई उल्लेख नहीं है। दिनांक 14 फरवरी 2031 के आदेश की सही प्रति अनुलग्नक 1 के रूप में संलग्न है।') },
  { id: 'f7', basis: 'personal_knowledge', text: L(
    'On 18 February 2031 the petitioner received the order and closed the shop. On 24 February 2031 the petitioner made a written representation to the District Supply Officer, Zentapur, asking for a hearing and for restoration of the licence, which has not been decided till date.',
    'दिनांक 18 फरवरी 2031 को याची को आदेश प्राप्त हुआ और उसने दुकान बंद कर दी। दिनांक 24 फरवरी 2031 को याची ने जिला पूर्ति अधिकारी, ज़ेंतापुर को सुनवाई और लाइसेंस की बहाली के लिए लिखित प्रत्यावेदन किया, जिस पर आज तक कोई निर्णय नहीं दिया गया है।') },
];

const CHRONOLOGY: readonly { id: string; date: string; dateText: Localized; event: Localized; factIds: string[] }[] = [
  { id: 'c1', date: '2031-01-12', dateText: L('12 January 2031', '12 जनवरी 2031'),
    event: L('Fair price shop licence No. FP/ZP/14/2031 granted to the petitioner.', 'याची को उचित दर दुकान लाइसेंस संख्या FP/ZP/14/2031 प्रदान हुआ।'), factIds: ['f1', 'f2'] },
  { id: 'c2', date: '2031-02-02', dateText: L('2 February 2031', '2 फरवरी 2031'),
    event: L('Supply inspector Mirel Tandakar inspected the shop and found the records in order.', 'पूर्ति निरीक्षक मिरेल टंडाकर ने दुकान का निरीक्षण किया और अभिलेख ठीक पाए।'), factIds: ['f3'] },
  { id: 'c3', date: '2031-02-06', dateText: L('6 February 2031', '6 फरवरी 2031'),
    event: L('The District Supply Officer, Zentapur, asked the petitioner to explain a difference of twelve quintals of wheat.', 'जिला पूर्ति अधिकारी, ज़ेंतापुर ने याची से बारह क्विंटल गेहूँ के अंतर का स्पष्टीकरण माँगा।'), factIds: ['f4'] },
  { id: 'c4', date: '2031-02-08', dateText: L('8 February 2031', '8 फरवरी 2031'),
    event: L('The petitioner submitted his written reply with the sale sheet and delivery receipts.', 'याची ने विक्रय पत्रक और डिलीवरी रसीदों के साथ लिखित उत्तर प्रस्तुत किया।'), factIds: ['f5'] },
  { id: 'c5', date: '2031-02-14', dateText: L('14 February 2031', '14 फरवरी 2031'),
    event: L('Order No. ZP/FP/07/2031 passed by the District Supply Officer, Zentapur, cancelled the petitioner\'s licence with immediate effect without any hearing.', 'जिला पूर्ति अधिकारी, ज़ेंतापुर द्वारा पारित आदेश संख्या ZP/FP/07/2031 ने बिना कोई सुनवाई याची का लाइसेंस तत्काल प्रभाव से निरस्त किया।'), factIds: ['f6'] },
  { id: 'c6', date: '2031-02-18', dateText: L('18 February 2031', '18 फरवरी 2031'),
    event: L('The petitioner received the order and closed the shop; on 24 February 2031 he made a written representation.', 'याची को आदेश प्राप्त हुआ और उसने दुकान बंद की; दिनांक 24 फरवरी 2031 को उसने लिखित प्रत्यावेदन किया।'), factIds: ['f7'] },
];

const SYNOPSIS: readonly Localized[] = [
  L('The petitioner was granted fair price shop licence No. FP/ZP/14/2031 dated 12 January 2031 by the District Supply Officer, Zentapur, for fair price shop No. 12 at Village Zentara Kalan, Tehsil Zentapur, District Zentapur, and ran the said shop under that licence until he received the order of cancellation on 18 February 2031. The petition challenges Order No. ZP/FP/07/2031 dated 14 February 2031, issued from the Office of the respondent District Supply Officer, Zentapur, by which the licence of the said shop held by the petitioner was cancelled with immediate effect on the alleged ground of a shortfall of twelve quintals of wheat in the stock register. A true copy of the impugned order is annexed as Annexure No. 1.',
    // translator: check
    'याची को जिला पूर्ति अधिकारी, ज़ेंतापुर द्वारा ग्राम ज़ेंतारा कलां, तहसील ज़ेंतापुर, जिला ज़ेंतापुर की उचित दर दुकान संख्या 12 के लिए दिनांक 12 जनवरी 2031 का उचित दर दुकान लाइसेंस संख्या FP/ZP/14/2031 प्रदान किया गया था और उसी लाइसेंस के अंतर्गत उक्त दुकान दिनांक 18 फरवरी 2031 तक चलाता रहा, जब याची को निरस्तीकरण का आदेश प्राप्त हुआ। यह याचिका विपक्षी संख्या 2 द्वारा दिनांक 14 फरवरी 2031 को पारित आदेश संख्या ZP/FP/07/2031 को चुनौती देती है, जिसके द्वारा याची की उक्त दुकान का लाइसेंस स्टॉक रजिस्टर में बारह क्विंटल गेहूँ की कथित कमी के आधार पर तत्काल प्रभाव से निरस्त कर दिया गया। आक्षेपित आदेश की सही प्रति अनुलग्नक 1 के रूप में संलग्न है।'),
  L('On 2 February 2031 the supply inspector inspected the shop and found the stock register, the sale register and the ration card list in order. By a letter dated 6 February 2031 the District Supply Officer, Zentapur, called upon the petitioner to explain the difference of twelve quintals of wheat, and the petitioner submitted a written reply on 8 February 2031 explaining that the difference arose from an entry error on 5 February 2031; the letter of 6 February 2031 only called for an explanation. On 14 February 2031 the respondent no. 2 cancelled the licence by the impugned order without any show cause notice proposing cancellation and without any hearing.',
    'दिनांक 2 फरवरी 2031 को पूर्ति निरीक्षक ने दुकान का निरीक्षण किया और स्टॉक रजिस्टर, विक्रय रजिस्टर तथा राशन कार्ड सूची ठीक पाई गई। दिनांक 6 फरवरी 2031 के पत्र द्वारा जिला पूर्ति अधिकारी, ज़ेंतापुर ने याची से बारह क्विंटल गेहूँ के अंतर का स्पष्टीकरण माँगा, और याची ने दिनांक 8 फरवरी 2031 को लिखित उत्तर प्रस्तुत किया, जिसमें बताया गया कि अंतर दिनांक 5 फरवरी 2031 की प्रविष्टि की त्रुटि से हुआ था; दिनांक 6 फरवरी 2031 के पत्र में केवल स्पष्टीकरण माँगा गया था। दिनांक 14 फरवरी 2031 को विपक्षी संख्या 2 ने बिना कोई निरस्तीकरण प्रस्तावित करने वाला कारण बताओ नोटिस जारी किए और बिना कोई सुनवाई किए आक्षेपित आदेश द्वारा लाइसेंस निरस्त कर दिया।'),
  L('The cancellation violates the principles of natural justice, is arbitrary and is violative of Article 14 of the Constitution of India. The petitioner accordingly prays for quashing the order, for restoration of the licence and for an interim order staying the operation of the order dated 14 February 2031.',
    'यह निरस्तीकरण नैसर्गिक न्याय के सिद्धांतों का उल्लंघन करता है, मनमाना है और भारत के संविधान के अनुच्छेद 14 का उल्लंघन करता है। याची तदनुसार आदेश को निरस्त करने, लाइसेंस की बहाली और दिनांक 14 फरवरी 2031 के आदेश के संचालन पर अंतरिम रोक के लिए प्रार्थना करता है।'),
];

const FACTS_SECTION: readonly { text: Localized; factIds: string[]; basis: Basis }[] = FACTS.map((fact) => ({
  text: fact.text, factIds: [fact.id], basis: fact.basis,
}));

const GROUNDS: readonly Localized[] = [
  L('Because the order of cancellation was passed without any show cause notice proposing cancellation and without any hearing; the letter of 6 February 2031 only called for an explanation. The cancellation of a licence on an allegation of a shortfall visits the licensee with serious civil consequences, and an order of that nature could not lawfully be passed without first informing the petitioner of the case against him and calling upon him to answer it. The impugned order is therefore contrary to the principles of natural justice and is liable to be set aside.',
    'यह कि निरस्तीकरण का आदेश बिना कोई निरस्तीकरण प्रस्तावित करने वाला कारण बताओ नोटिस जारी किए और बिना कोई सुनवाई किए पारित किया गया; दिनांक 6 फरवरी 2031 के पत्र में केवल स्पष्टीकरण माँगा गया था। कथित कमी के आधार पर लाइसेंस निरस्त करने से लाइसेंसधारी पर गंभीर नागरिक परिणाम पड़ते हैं, और ऐसा आदेश याची को उसके विरुद्ध मामला बताए और उत्तर देने का अवसर दिए बिना विधिपूर्वक पारित नहीं किया जा सकता था। आक्षेपित आदेश अतः नैसर्गिक न्याय के सिद्धांतों के विरुद्ध है और निरस्त किए जाने योग्य है।'),
  L('Because the petitioner submitted a written reply on 8 February 2031, with the daily sale sheet and the delivery receipts, explaining the difference in the stock register, the respondent no. 2 was bound to consider it and to give reasons for rejecting it before cancelling the licence.',
    'यह कि याची ने दिनांक 8 फरवरी 2031 को दैनिक विक्रय पत्रक और डिलीवरी रसीदों के साथ लिखित उत्तर प्रस्तुत करते हुए स्टॉक रजिस्टर के अंतर का स्पष्टीकरण किया, अतः विपक्षी संख्या 2 उस पर विचार करने और लाइसेंस निरस्त करने से पहले उसे अस्वीकार करने के कारण देने के लिए बाध्य था।'),
  L('Because the impugned order does not deal with the petitioner\'s explanation that the apparent shortfall arose from an entry error or with the delivery receipts furnished in support thereof, the finding of a shortfall rests on no consideration of the material placed before the authority, and the order is liable to be quashed.',
    'यह कि आदेश में याची के इस स्पष्टीकरण का कोई उल्लेख नहीं है कि कथित कमी प्रविष्टि की त्रुटि से हुई, और न ही उसके समर्थन में प्रस्तुत डिलीवरी रसीदों का; कमी का निष्कर्ष प्राधिकारी के समक्ष रखी गई सामग्री पर विचार किए बिना दिया गया है, अतः आदेश निरस्त किए जाने योग्य है।'),
  L('Because the petitioner has a strong prima facie case, the balance of convenience lies in his favour and he will suffer irreparable loss if the order dated 14 February 2031 is given effect to, the operation of the order deserves to be stayed during the pendency of this writ petition.',
    'यह कि याची का प्रथम दृष्टया प्रबल मामला है, सुविधा का संतुलन उसके पक्ष में है और आदेश दिनांक 14 फरवरी 2031 को प्रभावी होने दिए जाने पर उसकी अपूरणीय क्षति होगी, अतः याचिका के लंबित रहने तक उस आदेश के क्रियान्वयन पर रोक लगाई जानी चाहिए।'),
  L('Because the order does not refer to the reply of 8 February 2031 or give any reason for rejecting it, it is arbitrary and violative of Article 14 of the Constitution of India.',
    'यह कि आदेश में दिनांक 8 फरवरी 2031 के उत्तर का कोई उल्लेख नहीं है और उसे अस्वीकार करने का कोई कारण नहीं दिया गया है, अतः वह मनमाना है और भारत के संविधान के अनुच्छेद 14 का उल्लंघन करता है।'),
  L('Because the impugned order was passed in breach of the principles of natural justice, the alternative remedy of appeal is no bar to this writ petition. No appeal has been filed.',
    'यह कि आक्षेपित आदेश नैसर्गिक न्याय के सिद्धांतों के उल्लंघन में पारित किया गया है, अतः अपील का वैकल्पिक उपचार इस रिट याचिका में बाधा नहीं है। कोई अपील दाखिल नहीं की गई है।'),
];

const PRAYER: readonly Localized[] = [
  L('It is therefore most respectfully prayed that this Hon\'ble Court may be pleased to issue a writ, order or direction in the nature of certiorari quashing Order No. ZP/FP/07/2031 dated 14 February 2031 passed by the respondent no. 2, by which the licence of fair price shop No. 12 at Village Zentara Kalan held by the petitioner was cancelled with immediate effect on the alleged ground of a shortfall of twelve quintals of wheat in the stock register, a true copy of which is annexed as Annexure No. 1 to this petition.',
    'अतः माननीय न्यायालय से सादर प्रार्थना है कि विपक्षी संख्या 2 द्वारा पारित आदेश संख्या ZP/FP/07/2031 दिनांक 14 फरवरी 2031 को, जिसके द्वारा ग्राम ज़ेंतारा कलां की उचित दर दुकान संख्या 12 का याची का लाइसेंस स्टॉक रजिस्टर में बारह क्विंटल गेहूँ की कथित कमी के आधार पर तत्काल प्रभाव से निरस्त किया गया और जिसकी सही प्रति इस याचिका के साथ अनुलग्नक 1 के रूप में संलग्न है, को निरस्त करते हुए उत्प्रेषण की प्रकृति की रिट, आदेश अथवा निर्देश जारी करने की कृपा करें।'),
  L('That this Hon\'ble Court may further be pleased to issue a writ, order or direction in the nature of mandamus directing the respondent no. 2 to restore fair price shop Licence No. FP/ZP/14/2031 of the petitioner forthwith and to permit the petitioner to continue to run the said shop with all consequential benefits.',
    'यह कि माननीय न्यायालय से यह भी प्रार्थना है कि विपक्षी संख्या 2 को याची का उचित दर दुकान लाइसेंस संख्या FP/ZP/14/2031 तत्काल बहाल करने और याची को उक्त दुकान सभी आनुषंगिक लाभों सहित चलाते रहने की अनुमति देने के लिए परमादेश की प्रकृति की रिट, आदेश अथवा निर्देश जारी करने की कृपा करें।'),
  L('That this Hon\'ble Court may be pleased to pass an interim order staying the operation of the order dated 14 February 2031 during the pendency of this writ petition, to pass such other order as this Hon\'ble Court may deem just and proper in the circumstances of the case, and to allow the writ petition with costs.',
    'यह कि माननीय न्यायालय से यह भी प्रार्थना है कि याचिका के लंबित रहने तक आदेश दिनांक 14 फरवरी 2031 का क्रियान्वयन एवं प्रभाव स्थगित रखा जाए, तथा अन्य कोई अनुतोष जो माननीय न्यायालय उचित एवं न्यायसंगत समझे, प्रदान करने की कृपा करें, और याचिका को लागत सहित स्वीकार करने की कृपा करें।'),
];

// The affidavit's own paragraphs are numbered 1 to 4 after the template's opening line. Paragraphs 1, 3 and 4 rest
// on personal knowledge; paragraph 2 on record and legal advice. The verification repeats those numbers.
const AFFIDAVIT: readonly { text: Localized; basis: Basis }[] = [
  { basis: 'personal_knowledge', text: L(
    'That the deponent is the petitioner in the accompanying writ petition and ran fair price shop No. 12 at Village Zentara Kalan, District Zentapur, under Licence No. FP/ZP/14/2031 granted by the District Supply Officer, Zentapur, until 18 February 2031, when he closed it. The deponent is fully acquainted with the facts and circumstances of the case and is competent to swear this affidavit.',
    'यह कि शपथी संलग्न रिट याचिका में याची है और जिला पूर्ति अधिकारी, ज़ेंतापुर द्वारा प्रदान किए गए लाइसेंस संख्या FP/ZP/14/2031 के अंतर्गत ग्राम ज़ेंतारा कलां की उचित दर दुकान संख्या 12 दिनांक 18 फरवरी 2031 तक चलाता रहा, जब उसने उसे बंद कर दिया। शपथी मामले के तथ्यों और परिस्थितियों से पूर्णतः परिचित है और यह शपथपत्र देने के लिए सक्षम है।') },
  { basis: 'records', text: L(
    'That the contents of paragraphs 1, 2 and 7 of the writ petition are true to my personal knowledge, those of paragraphs 3 to 6 of the writ petition are based on record, and the grounds are based on legal advice, which I believe to be true.',
    'यह कि याचिका के प्रस्तर 1, 2 व 7 के कथन मेरे निजी ज्ञान में सत्य हैं और याचिका के प्रस्तर 3 से 6 के कथन अभिलेख पर आधारित हैं, तथा आधार विधिक परामर्श पर आधारित हैं, जिन्हें मैं सत्य मानता हूँ।') },
  { basis: 'personal_knowledge', text: L(
    'That the copy of the order dated 14 February 2031 annexed to this petition as Annexure No. 1 is a true copy of the order served on the deponent.',
    'यह कि इस याचिका के साथ अनुलग्नक 1 के रूप में संलग्न दिनांक 14 फरवरी 2031 के आदेश की प्रति उस आदेश की सही प्रति है जो शपथी को तामील हुआ।') },
  { basis: 'personal_knowledge', text: L(
    'That this is the first writ petition filed by the petitioner against the impugned order; no appeal, revision or other proceeding is pending before any court or authority, except the representation dated 24 February 2031.',
    'यह कि आक्षेपित आदेश के विरुद्ध यह याची की पहली रिट याचिका है; किसी न्यायालय या प्राधिकारी के समक्ष कोई अपील, पुनरीक्षण या अन्य कार्यवाही लंबित नहीं है, सिवाय दिनांक 24 फरवरी 2031 के प्रत्यावेदन के।') },
];

// One paragraph: paragraphs 1, 3 and 4 of the four-paragraph affidavit above rest on personal knowledge and
// paragraph 2 on record and legal advice.
const VERIFICATION: readonly Localized[] = [
  L('I, the deponent above named, do hereby verify that paragraphs 1, 3 and 4 of this affidavit are true to my personal knowledge and paragraph 2 of this affidavit is based on record and legal advice; no part of it is false and nothing material has been concealed. So help me God.',
    'मैं, उपर्युक्त शपथी, सत्यापित करता हूँ कि इस शपथपत्र के प्रस्तर 1, 3 व 4 के कथन मेरे निजी ज्ञान में सत्य हैं तथा इस शपथपत्र के प्रस्तर 2 के कथन अभिलेख व विधिक परामर्श पर आधारित हैं; इसका कोई अंश असत्य नहीं है और कोई तात्विक तथ्य छिपाया नहीं गया है। ईश्वर मेरी सहायता करे।'),
];

const ANNEXURES: readonly { id: string; label: string; description: Localized; date: string }[] = [
  { id: 'an1', label: 'Annexure No. 1', date: '2031-02-14',
    description: L('Order No. ZP/FP/07/2031 dated 14 February 2031 passed by the District Supply Officer, Zentapur.',
      'दिनांक 14 फरवरी 2031 का आदेश संख्या ZP/FP/07/2031, जो जिला पूर्ति अधिकारी, ज़ेंतापुर ने पारित किया।') },
  { id: 'an2', label: 'Annexure No. 2', date: '2031-02-06',
    description: L('Letter dated 6 February 2031 from the District Supply Officer, Zentapur, calling for an explanation.',
      'दिनांक 6 फरवरी 2031 का जिला पूर्ति अधिकारी, ज़ेंतापुर का पत्र, जिसमें स्पष्टीकरण माँगा गया था।') },
  { id: 'an3', label: 'Annexure No. 3', date: '2031-02-08',
    description: L('Reply dated 8 February 2031 with the daily sale sheet and the delivery receipts.',
      'दिनांक 8 फरवरी 2031 का उत्तर, दैनिक विक्रय पत्रक और डिलीवरी रसीदों सहित।') },
];

const paragraphOf = (id: string, text: string, factIds: string[], basis: Basis | null): Paragraph =>
  ({ id, text, factIds, basis });

const sectionDraft = (sectionId: SectionId, paragraphs: Paragraph[], at: IsoDateTime): SectionDraft => ({
  sectionId,
  status: 'drafted',
  currentRev: 1,
  staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, paragraphs, instruction: null, model: null, promptVersion: null }],
});

const partyOf = (id: string, role: Party['role'], order: number, name: string, description: string): Party => ({
  id, role, order, name, aliases: [], description,
});

/**
 * The sample writ petition as an ordinary matter body. `lang` chooses the English or the court-Hindi case.
 * Facts and dates are confirmed; the facts and affidavit paragraphs carry their basis, while the verification's
 * paragraphs are left with no basis on purpose. Nothing here names or calls a model.
 */
export const buildSampleBody = (lang: SampleLang, at: IsoDateTime): MatterBodyV1 => {
  const en = lang === 'en';
  const facts: Fact[] = FACTS.map((fact) => ({
    id: fact.id, text: pick(fact.text, lang), source: 'advocate', status: 'confirmed', quote: null, createdAt: at,
  }));
  const chronology: ChronologyEntry[] = CHRONOLOGY.map((row) => ({
    id: row.id, date: row.date, dateText: pick(row.dateText, lang), event: pick(row.event, lang),
    factIds: [...row.factIds], annexureId: null, quote: null, status: 'confirmed',
  }));
  const petitioner = partyOf('p1', 'petitioner', 1, en ? 'Zorvan Quillfeather' : 'ज़ोरवन क्विलफ़ेदर',
    en ? 'Son of Keshav Quillfeather, aged about 47 years, resident of House No. 14, Devi Lane, Village Zentara Kalan, Tehsil Zentapur, District Zentapur.'
      : 'पुत्र केशव क्विलफ़ेदर, आयु लगभग 47 वर्ष, निवासी मकान संख्या 14, देवी गली, ग्राम ज़ेंतारा कलां, तहसील ज़ेंतापुर, जिला ज़ेंतापुर।');
  petitioner.age = '47';
  petitioner.parentage = en ? 'son of Keshav Quillfeather' : 'पुत्र केशव क्विलफ़ेदर';
  petitioner.address = en ? 'House No. 14, Devi Lane, Village Zentara Kalan, Tehsil Zentapur, District Zentapur'
    : 'मकान संख्या 14, देवी गली, ग्राम ज़ेंतारा कलां, तहसील ज़ेंतापुर, जिला ज़ेंतापुर';
  const parties: Party[] = [
    petitioner,
    partyOf('p2', 'respondent', 1, en ? 'State of Zentara through the Principal Secretary, Food and Civil Supplies'
      : 'ज़ेंतारा राज्य, प्रधान सचिव, खाद्य एवं नागरिक आपूर्ति विभाग के माध्यम से',
      en ? 'Through the Principal Secretary, Food and Civil Supplies, Government of Zentara.'
        : 'ज़ेंतारा सरकार के प्रधान सचिव, खाद्य एवं नागरिक आपूर्ति विभाग के माध्यम से।'),
    partyOf('p3', 'respondent', 2, en ? 'District Supply Officer, Zentapur' : 'जिला पूर्ति अधिकारी, ज़ेंतापुर',
      en ? 'Office of the District Supply Officer, Zentapur, District Zentapur.'
        : 'कार्यालय जिला पूर्ति अधिकारी, ज़ेंतापुर, जिला ज़ेंतापुर।'),
  ];
  const annexures = ANNEXURES.map((row) => ({
    id: row.id, label: row.label, description: pick(row.description, lang), date: row.date,
    attached: true, scanned: false,
  }));
  const synopsis = SYNOPSIS.map((text, index) => paragraphOf(`syn-${index + 1}`, pick(text, lang), [], null));
  const factsSection = FACTS_SECTION.map((row, index) =>
    paragraphOf(`facts-${index + 1}`, pick(row.text, lang), [...row.factIds], row.basis));
  const grounds = GROUNDS.map((text, index) => paragraphOf(`grounds-${index + 1}`, pick(text, lang), [], null));
  const prayer = PRAYER.map((text, index) => paragraphOf(`prayer-${index + 1}`, pick(text, lang), [], null));
  const affidavit = AFFIDAVIT.map((row, index) =>
    paragraphOf(`affidavit-${index + 1}`, pick(row.text, lang), [], row.basis));
  // Deliberately left without a basis: the advocate chooses the basis of this sworn section himself.
  const verification = VERIFICATION.map((text, index) => paragraphOf(`verification-${index + 1}`, pick(text, lang), [], null));

  const body: MatterBodyV1 & { sample: true } = {
    kind: 'matter',
    version: 1,
    entryMode: 'full_form',
    sample: true,
    templateId: undefined,
    docTypeId: 'petition',
    draftLanguage: lang,
    draftNumerals: 'latin',
    groundsNumbering: 'roman',
    impugnedOrder: {
      text: pick(ORDER, lang),
      date: '2031-02-14',
      authority: en ? 'District Supply Officer, Zentapur' : 'जिला पूर्ति अधिकारी, ज़ेंतापुर',
      reference: 'ZP/FP/07/2031',
    },
    bareFacts: pick(L(
      'The petitioner\'s fair price shop licence was cancelled by the District Supply Officer, Zentapur, on 14 February 2031 without any show cause notice proposing cancellation and without any hearing.',
      'याची का उचित दर दुकान लाइसेंस जिला पूर्ति अधिकारी, ज़ेंतापुर ने दिनांक 14 फरवरी 2031 को बिना कोई निरस्तीकरण प्रस्तावित करने वाला कारण बताओ नोटिस जारी किए और बिना कोई सुनवाई किए निरस्त कर दिया।'), lang),
    reliefSought: pick(PRAYER[0]!, lang),
    stay: {
      sought: true,
      interimRelief: pick(L('stay of the operation of the order dated 14 February 2031',
        'दिनांक 14 फरवरी 2031 के आदेश के संचालन पर रोक'), lang),
    },
    parties,
    facts,
    chronology,
    annexures,
    interview: [],
    sections: {
      synopsis: sectionDraft('synopsis', synopsis, at),
      facts: sectionDraft('facts', factsSection, at),
      grounds: sectionDraft('grounds', grounds, at),
      prayer: sectionDraft('prayer', prayer, at),
      affidavit: sectionDraft('affidavit', affidavit, at),
      verification: sectionDraft('verification', verification, at),
    },
    questions: [],
    earlierProceedingRefs: [],
    authorities: [],
    confirmations: [],
    caseDetails: {
      court: en ? 'High Court of Zentara' : 'ज़ेंतारा उच्च न्यायालय',
      bench: en ? 'Zentapur Bench' : 'ज़ेंतापुर पीठ',
      caseNumber: en ? 'Writ - C No. ____ of 2031 (Under Article 226 of the Constitution of India)'
        : 'रिट - सी संख्या ____ वर्ष 2031 (भारत के संविधान के अनुच्छेद 226 के अंतर्गत)',
      advocateName: en ? 'Rovan Selk' : 'रोवन सेल्क',
      advocateEnrolment: 'ENR/ZP/2031/04',
      counselFor: en ? 'Petitioner' : 'याची',
      deponent: en ? 'Zorvan Quillfeather' : 'ज़ोरवन क्विलफ़ेदर',
      place: en ? 'Zentapur' : 'ज़ेंतापुर',
      date: en ? '1 March 2031' : '1 मार्च 2031',
    },
  };
  return body;
};
