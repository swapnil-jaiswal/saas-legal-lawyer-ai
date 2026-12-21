// R21 privacy mask quality measurement. Forty INVENTED typed answers an Indian advocate might type
// (20 English, 10 Hindi Devanagari, 10 mixed Hinglish), each 20-60 words, with the expected hidden spans
// (unregistered client/witness names, phone numbers in many formats, emails) and the legal text that must
// stay clear (sections, Acts, Order XXXIX, case numbers, amounts, dates, court names, ex parte, prima facie)
// labelled by hand. Every passage is run through the real outgoing path the drafting hook uses:
// buildDocRequest -> withOutgoingHidden -> buildOutgoing, and the sent JSON is measured span by span.
//
// Skipped by default; run it with ARZI_MASK_EVAL=1 npx vitest run apps/web/src/drafting/maskQuality.eval.test.ts
// It prints a table and never fails: this is a measurement, not a gate.
import { describe, it } from 'vitest';
import type { MatterBodyV1, Question } from '@arzi/core/matter';
import type { DocAnswers } from '@arzi/core/docAnswers';
import * as K from '@arzi/core/masking';
import { definitionFor } from '@arzi/core/buildDocument';
import type { DocTypeId, SectionKey } from '@arzi/core/doctype';
import { buildDocRequest } from '../app/useDrafting';
import { buildOutgoing } from './outgoing';
import { withOutgoingHidden } from './docAnswerNames';

const AT = '2026-12-21T10:00:00.000Z';
const REGISTERED = 'Zorvan Quillfeather';
const DOC_TYPE = 'notice_ni_138' as DocTypeId;
const SECTION_KEY = 'notice_body' as SectionKey;
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: REGISTERED, aliases: [], description: '' }];
const INTERVIEW_KEYS = ['territorial_jurisdiction', 'maintainability_alternative_remedy', 'delay',
  'earlier_proceedings', 'necessary_parties', 'urgency', 'deponent_authority', 'filed_under', 'appeal_late'] as const;

type Lang = 'en' | 'hi' | 'hinglish';
type Carrier = 'questions' | 'interview' | 'docAnswers' | 'reliefSought' | 'stay' | 'facts' | 'chronology' | 'annexures';
interface Passage { id: string; lang: Lang; text: string; hide: string[]; keep: string[] }

const PASSAGES: readonly Passage[] = [
  { id: "E01", lang: "en",
    text: "Advocate's note: my client Meena telephoned from 98765 43210 and stated that the accused issued a cheque for Rs. 5,00,000 which was returned unpaid. Complaint under Section 138 of the Negotiable Instruments Act, 1881 is to be filed before the District Court, Gurugram on 12.03.2031.",
    hide: ["Meena", "98765 43210"],
    keep: ["Rs. 5,00,000", "Section 138", "Negotiable Instruments Act, 1881", "District Court, Gurugram", "12.03.2031"] },
  { id: "E02", lang: "en",
    text: "Witness Tanishk Bhardwaj appeared before me today at 11:30 a.m. He can be reached at +91-98234-56789 or by email at tanishk.bhardwaj@examplemail.in. He states that on 14.07.2030 the respondent took the original sale deed from the table. An application under Order XXXIX Rules 1 and 2 CPC is ready for filing at the Delhi High Court.",
    hide: ["Tanishk Bhardwaj", "+91-98234-56789", "tanishk.bhardwaj@examplemail.in"],
    keep: ["Order XXXIX Rules 1 and 2 CPC", "Delhi High Court", "14.07.2030"] },
  { id: "E03", lang: "en",
    text: "The deponent states that Ramesh Kumar Verma and Suresh came to the shop on 03/02/2032 and demanded Rs. 12,50,000 in cash. They threatened him with criminal force if the amount was not paid by 20/02/2032. The phone number 91-9876543210 belongs to Suresh, who was not present.",
    hide: ["Ramesh Kumar Verma", "Suresh", "91-9876543210"],
    keep: ["Rs. 12,50,000", "03/02/2032", "20/02/2032"] },
  { id: "E04", lang: "en",
    text: "Please note that the ex parte order dated 09.01.2031 passed by the District Judge, Faridabad, was obtained by suppressing facts. A prima facie case exists against the respondent, and the plaintiff has been directed to file an affidavit within two weeks. Our client Farhan Qureshi has instructed us to seek stay. His contact number is (987) 654 3210.",
    hide: ["Farhan Qureshi", "(987) 654 3210"],
    keep: ["ex parte", "09.01.2031", "District Judge, Faridabad", "prima facie"] },
  { id: "E05", lang: "en",
    text: "The question for determination is whether the statement of the witness, Priya Nambiar, recorded under Section 161 CrPC, can be used at this stage. She stated that the investigating officer visited her house on 17.08.2031 at 7:45 a.m. Her mobile number is 9876 543 210 and her email is priya.nambiar@legalmail.co.in. The matter stands adjourned to 25.08.2031.",
    hide: ["Priya Nambiar", "9876 543 210", "priya.nambiar@legalmail.co.in"],
    keep: ["Section 161 CrPC", "17.08.2031", "25.08.2031"] },
  { id: "E06", lang: "en",
    text: "signed by ramesh kumar and attested by the neighbour. The original agreement to sell dated 05.05.2030 carries the signature of anita sharma, who was present at the registry office. Both were shown the notice and they said they would reply by 30.05.2030. The stamp paper bears number 4321 and value Rs. 2,50,000.",
    hide: ["ramesh kumar", "anita sharma"],
    keep: ["05.05.2030", "30.05.2030", "Rs. 2,50,000"] },
  { id: "E07", lang: "en",
    text: "Defendant no. 2, Kavya Raghunathan, was served with the summons on 11.11.2031 through registered post. She runs a boutique in Sector 18, Noida. When contacted at 98765.43210 she refused to accept the copy and threatened the process server. A complaint under Order XXXIX Rule 2A CPC for disobedience is contemplated before the Delhi High Court.",
    hide: ["Kavya Raghunathan", "98765.43210"],
    keep: ["11.11.2031", "Order XXXIX Rule 2A CPC", "Delhi High Court"] },
  { id: "E08", lang: "en",
    text: "On 22.04.2031 at about 6 p.m. the accused, Nishant Purohit, entered the premises of the complainant and abused him. The incident was recorded in the diary at page 12. An FIR was registered under Sections 323, 504 and 506 IPC at Police Station Sector 56, Gurugram. The accused's phone is 098765-43210.",
    hide: ["Nishant Purohit", "098765-43210"],
    keep: ["22.04.2031", "Sections 323, 504 and 506 IPC"] },
  { id: "E09", lang: "en",
    text: "My client Girish Tambe paid Rs. 8,75,000 for flat no. B-704, and the builder failed to deliver possession by 31.12.2030 as promised in the agreement. The builder is now demanding extra charges. We propose to invoke Section 21 of the Consumer Protection Act, 2019 and seek interest at 12% per annum. Girish can be contacted on 80456 71239.",
    hide: ["Girish Tambe", "Girish", "80456 71239"],
    keep: ["Rs. 8,75,000", "Section 21", "Consumer Protection Act, 2019", "31.12.2030", "12%"] },
  { id: "E10", lang: "en",
    text: "The evidence of the witness Rehana Sheikh was recorded on commission on 06.06.2031. She identified the signature of her late husband on the promissory note. Cross-examination was deferred at the request of counsel. Her address is House no. 23, Gandhi Nagar, and her mobile is +91 90123 45678. The suit remains pending for final arguments.",
    hide: ["Rehana Sheikh", "+91 90123 45678"],
    keep: ["06.06.2031"] },
  { id: "E11", lang: "en",
    text: "A cheque bearing no. 445566 dated 15.03.2030 for Rs. 3,00,000 drawn on State Bank of India was dishonoured with the remark of insufficient funds. The statutory notice was sent on 01.04.2030 and the accused, Devika Nambiar, replied on 09.04.2030 denying the debt. The complaint must be filed within one month. Her email is devika.nambiar@examplemail.in.",
    hide: ["Devika Nambiar", "devika.nambiar@examplemail.in"],
    keep: ["445566", "Rs. 3,00,000", "State Bank of India", "15.03.2030", "01.04.2030", "09.04.2030"] },
  { id: "E12", lang: "en",
    text: "Application for interim relief: the plaintiff prays for an order of injunction restraining the defendant, Vikramaditya Chauhan, from alienating the suit property bearing no. 45A. The defendant is threatening to sell the property to a third party. A prima facie case and balance of convenience favour the plaintiff. The next date before the District Court is 18.09.2031.",
    hide: ["Vikramaditya Chauhan"],
    keep: ["prima facie", "District Court", "18.09.2031", "45A"] },
  { id: "E13", lang: "en",
    text: "The witness, Shalini Kaushik, stated that she saw the accused running away from the spot at about 9 p.m. on 07.07.2031. She did not know him before the incident. Her statement was recorded by the police and read over to her. She can be contacted at 78965-43210 if required to appear before the court on 19.07.2031.",
    hide: ["Shalini Kaushik", "78965-43210"],
    keep: ["07.07.2031", "19.07.2031"] },
  { id: "E14", lang: "en",
    text: "Note for file: the learned counsel for the respondent has sought adjournment on the ground that the affidavit of evidence is not ready. The trial court granted one week. It appears prima facie that the respondent, Imran Qureshi, is attempting to delay the proceedings. The matter is listed on 10.10.2031. Contact him at imran.qureshi@corpmail.in or 90909 80808.",
    hide: ["Imran Qureshi", "imran.qureshi@corpmail.in", "90909 80808"],
    keep: ["prima facie", "10.10.2031"] },
  { id: "E15", lang: "en",
    text: "The respondents have filed an application under Order XXXIX Rule 4 CPC seeking vacation of the ex parte ad interim injunction dated 02.02.2031. They allege that the applicant, Yogeshwar Pande, had concealed material facts regarding the title. The application is opposed. The matter is fixed for hearing on 16.02.2031 before the High Court of Delhi.",
    hide: ["Yogeshwar Pande"],
    keep: ["Order XXXIX Rule 4 CPC", "ex parte", "02.02.2031", "16.02.2031", "High Court of Delhi"] },
  { id: "E16", lang: "en",
    text: "Statement of Mohini Deshpande, aged 34 years, wife of Aniket Deshpande, resident of House no. 9, Civil Lines. She states that on 12.12.2030 her husband took Rs. 4,00,000 from her brother and promised to return it within six months. He has not returned the amount. She has a recording of the conversation. Her phone number is 91234 56789.",
    hide: ["Mohini Deshpande", "Aniket Deshpande", "91234 56789"],
    keep: ["12.12.2030", "Rs. 4,00,000"] },
  { id: "E17", lang: "en",
    text: "Mr. Arvind Baghel, an advocate, appeared for the applicant and argued that the notice under Section 143 of the Negotiable Instruments Act, 1881 was not served upon the drawer. The learned judge observed that this is a triable issue. The case was adjourned to 24.01.2032 for arguments. The applicant's mobile is +91 88776 65544.",
    hide: ["Arvind Baghel", "+91 88776 65544"],
    keep: ["Section 143", "Negotiable Instruments Act, 1881", "24.01.2032"] },
  { id: "E18", lang: "en",
    text: "Affidavit of Pooja Malviya: I state that I have read the plaint and I am the authorised signatory of the plaintiff company. The facts stated in paragraphs 1 to 12 are true to my knowledge. The documents annexed to the affidavit are true copies of the originals. I have signed the affidavit at Delhi on 28.02.2031.",
    hide: ["Pooja Malviya"],
    keep: ["paragraphs 1 to 12", "Delhi", "28.02.2031"] },
  { id: "E19", lang: "en",
    text: "Practice note: in reply to the notice under Section 12 of the Consumer Protection Act, 2019, the company denied liability. The complainant, Rukhsar Ansari, exchanged messages with the company's representative at 95555 12345. The reply is annexure A-3. A prima facie case is made out and the complaint may be filed at the District Consumer Disputes Redressal Commission.",
    hide: ["Rukhsar Ansari", "95555 12345"],
    keep: ["Section 12", "Consumer Protection Act, 2019", "prima facie", "annexure A-3", "District Consumer Disputes Redressal Commission"] },
  { id: "E20", lang: "en",
    text: "Under Order XXXIX Rule 1 and 2 CPC the plaintiff seeks an ex parte interim injunction against the defendant Sanjay Ghorpade, restraining him from creating third party rights in the suit property. The plaintiff owns it by a registered sale deed dated 01.01.2030. The consideration was Rs. 25,00,000 paid by cheque no. 778899.",
    hide: ["Sanjay Ghorpade"],
    keep: ["Order XXXIX Rule 1 and 2 CPC", "ex parte", "01.01.2030", "Rs. 25,00,000", "778899"] },
  { id: "H01", lang: "hi",
    text: "मेरे मुवक्किल रमेश कुमार वर्मा ने मुझे फोन पर बताया कि उन्हें 12.03.2031 को नोटिस मिला है। उनका फोन नंबर 98765 43210 है और ईमेल ramesh.verma@examplemail.in है। उनकी तरफ से धारा 138 Negotiable Instruments Act, 1881 के अंतर्गत शिकायत दर्ज करनी है। मामला एकपक्षीय रूप से तय किया जाना है। न्यायालय का नाम District Court, Gurugram है।",
    hide: ["रमेश कुमार वर्मा", "98765 43210", "ramesh.verma@examplemail.in"],
    keep: ["12.03.2031", "धारा 138", "Negotiable Instruments Act, 1881", "एकपक्षीय", "District Court, Gurugram"] },
  { id: "H02", lang: "hi",
    text: "गवाह सुरेश ने अदालत में बयान दिया कि उसने आरोपी को 07.07.2031 को देखा था। उसका मोबाइल नंबर ९८७६५ ४३२१० है। वह घटना के समय घर पर नहीं था। प्राथमिकी धारा 323 और 504 IPC के अंतर्गत दर्ज की गई है। न्यायालय ने मामले की सुनवाई 19.07.2031 तक के लिए स्थगित कर दी।",
    hide: ["सुरेश", "९८७६५ ४३२१०"],
    keep: ["धारा 323", "504 IPC", "07.07.2031", "19.07.2031"] },
  { id: "H03", lang: "hi",
    text: "मेरे मुवक्किल मीना देवी ने बताया कि पति ने उन्हें घर से निकाल दिया है। उनके पास राशन कार्ड और आधार की प्रति है। उन्होंने 15.08.2031 को थाने में शिकायत दर्ज कराई। वह अब अपने भाई के घर रह रही हैं। उनका फोन 98765.43210 है। धारा 12 Domestic Violence Act, 2005 के तहत आवेदन तैयार है।",
    hide: ["मीना देवी", "98765.43210"],
    keep: ["15.08.2031", "धारा 12", "Domestic Violence Act, 2005"] },
  { id: "H04", lang: "hi",
    text: "अधिवक्ता ने कहा कि याची अनुराधा जोशी की ओर से शपथ पत्र प्रस्तुत किया गया है। याचिका में उल्लेख है कि प्रतिवादी ने 04.09.2031 को अवैध कब्जा किया। प्रथम दृष्टया मामला बनता है। न्यायालय ने प्रतिवादी को नोटिस जारी किया है और अगली तारीख 30.09.2031 नियत की है। अनुराधा का संपर्क नंबर +91 98111 22334 है।",
    hide: ["अनुराधा जोशी", "+91 98111 22334"],
    keep: ["04.09.2031", "प्रथम दृष्टया", "30.09.2031"] },
  { id: "H05", lang: "hi",
    text: "गवाही के दौरान फरहान कुरैशी ने कहा कि उसने आरोपी को रुपये 5,00,000 का चेक देते हुए देखा। चेक का नंबर 445566 था और तारीख 15.03.2030 थी। उसने यह भी कहा कि उसे धमकी दी गई। उसका मोबाइल नंबर 88776 65544 है। धारा 138 Negotiable Instruments Act, 1881 के तहत मामला चल रहा है।",
    hide: ["फरहान कुरैशी", "88776 65544"],
    keep: ["5,00,000", "445566", "15.03.2030", "धारा 138", "Negotiable Instruments Act, 1881"] },
  { id: "H06", lang: "hi",
    text: "मेरे मुवक्किल अरविंद बघेल का कहना है कि उनकी पत्नी ने 10.10.2031 को घर छोड़ दिया और बच्चों को अपने साथ ले गई। उन्होंने पुलिस में गुमशुदगी की रिपोर्ट दर्ज कराई है। उनका ईमेल arvind.baghel@corpmail.in है और फोन 90909 80808 है। परिवार न्यायालय में धारा 9 Hindu Marriage Act, 1955 के तहत याचिका दायर करनी है।",
    hide: ["अरविंद बघेल", "arvind.baghel@corpmail.in", "90909 80808"],
    keep: ["10.10.2031", "धारा 9", "Hindu Marriage Act, 1955", "परिवार न्यायालय"] },
  { id: "H07", lang: "hi",
    text: "आदेश की प्रति के अनुसार न्यायालय ने पाया कि प्रतिवादी शालिनी कौशिक ने स्थगन के लिए झूठा आधार दिया। न्यायालय ने 05.05.2030 के आदेश में कहा कि प्रथम दृष्टया याची का पक्ष मजबूत है। मामला अब 02.06.2030 को सुनवाई के लिए सूचीबद्ध है। शालिनी का नंबर 97654 32109 है।",
    hide: ["शालिनी कौशिक", "97654 32109"],
    keep: ["05.05.2030", "प्रथम दृष्टया", "02.06.2030"] },
  { id: "H08", lang: "hi",
    text: "शपथ पत्र में डिपोनेंट दीपक चौहान ने कहा कि वह दुकान का मालिक है और आरोपी के खिलाफ धारा 420 IPC के तहत शिकायत दर्ज कराना चाहता है। घटना 18.07.2031 की शाम की है। उसने आरोपी को 25,000 रुपये दिए थे। उसका फोन नंबर 70123 45678 है।",
    hide: ["दीपक चौहान", "70123 45678"],
    keep: ["धारा 420 IPC", "18.07.2031", "25,000"] },
  { id: "H09", lang: "hi",
    text: "याचिका में याची मोहिनी देशपांडे ने कहा है कि प्रतिवादी ने एकपक्षीय आदेश 11.11.2031 को प्राप्त किया और उसके बाद भी निर्माण कार्य जारी रखा। याची की ओर से फोटो और वीडियो साक्ष्य के रूप में प्रस्तुत किए गए हैं। न्यायालय ने दोनों पक्षों को 25.11.2031 तक जवाब देने का निर्देश दिया। उनका फोन 81234 56789 है।",
    hide: ["मोहिनी देशपांडे", "81234 56789"],
    keep: ["11.11.2031", "एकपक्षीय", "25.11.2031"] },
  { id: "H10", lang: "hi",
    text: "मेरे मुवक्किल सुनीता ने बताया कि उसके पति ने दहेज की मांग की और मारपीट की। घटना 03.03.2032 की रात की है। उसने थाने में धारा 498A IPC के तहत रिपोर्ट दर्ज कराई है। उसके ससुर का नाम रामप्रसाद है। मामला अब सत्र न्यायालय के समक्ष विचाराधीन है। उसका फोन नंबर 89012 34567 है।",
    hide: ["सुनीता", "रामप्रसाद", "89012 34567"],
    keep: ["03.03.2032", "धारा 498A IPC", "सत्र न्यायालय"] },
  { id: "HI01", lang: "hinglish",
    text: "My client Suresh ने आज सुबह मुझे फोन किया और बताया कि उसे धमकी मिली है। उसका number 98765 43210 है। उसने कहा कि प्रतिवादी ने 12.03.2031 को चेक दिया था जो bounce हो गया। Section 138 Negotiable Instruments Act, 1881 के तहत notice भेजा जाना है। मामला District Court, Gurugram में filed करना है।",
    hide: ["Suresh", "98765 43210"],
    keep: ["12.03.2031", "Section 138", "Negotiable Instruments Act, 1881", "District Court, Gurugram"] },
  { id: "HI02", lang: "hinglish",
    text: "Ramesh Kumar का फोन 98765-43211 पर switch off जा रहा है। उनकी wife Anita शर्मा ने बताया कि वह 05.05.2031 से गायब हैं। हमने Police Station में missing report दर्ज कराई है। अब Order XXXIX Rule 1 and 2 CPC के तहत application तैयार है।",
    hide: ["Ramesh Kumar", "98765-43211", "Anita शर्मा"],
    keep: ["05.05.2031", "Order XXXIX Rule 1 and 2 CPC"] },
  { id: "HI03", lang: "hinglish",
    text: "Witness Farhan Qureshi ने बताया कि उसने रात 9 बजे एकपक्षीय order को लेकर बात की। उसका email farhan.qureshi@examplemail.in है। प्रतिवादी ने Rs. 5,00,000 का भुगतान 20.06.2031 तक करने का वादा किया था। अब प्रथम दृष्टया case बनता है।",
    hide: ["Farhan Qureshi", "farhan.qureshi@examplemail.in"],
    keep: ["एकपक्षीय", "Rs. 5,00,000", "20.06.2031", "प्रथम दृष्टया"] },
  { id: "HI04", lang: "hinglish",
    text: "मेरे client रविंद्र पाटिल ने mujhe bataya कि unka cheque no. 334455 dated 09.09.2031 dishonour हो गया। Amount Rs. 1,50,000 था। Unka mobile +91 98765 43212 है। हम Section 138 Negotiable Instruments Act, 1881 के तहत complaint file करेंगे। Court Delhi High Court है।",
    hide: ["रविंद्र पाटिल", "+91 98765 43212"],
    keep: ["334455", "09.09.2031", "Rs. 1,50,000", "Section 138", "Negotiable Instruments Act, 1881", "Delhi High Court"] },
  { id: "HI05", lang: "hinglish",
    text: "Case No. 1234/2031 में आज hearing थी। Judge ने कहा कि prima facie case है और respondent Kavita Iyer को notice जारी किया गया। अगली date 15.10.2031 है। Kavita का phone 99887 76655 है और email kavita.iyer@legalmail.co.in है।",
    hide: ["Kavita Iyer", "Kavita", "99887 76655", "kavita.iyer@legalmail.co.in"],
    keep: ["Case No. 1234/2031", "prima facie", "15.10.2031"] },
  { id: "HI06", lang: "hinglish",
    text: "Doctor की report के अनुसार injured व्यक्ति की उम्र 34 वर्ष है। घटना 18.08.2031 की रात हुई। मेरे client प्रशांत मिश्रा ने बताया कि उनका number 81234 56789 है। हमने धारा 323 IPC के तहत complaint दी है और अब Medical Board का report आना बाकी है।",
    hide: ["प्रशांत मिश्रा", "81234 56789"],
    keep: ["18.08.2031", "धारा 323 IPC"] },
  { id: "HI07", lang: "hinglish",
    text: "मेरे मुवक्किल Neha Kulkarni ने कहा कि उनकी बहन की शादी में 2,00,000 रुपये खर्च हुए। उनके पति ने 10.01.2032 को दहेज की मांग की। उन्होंने धारा 498A IPC के तहत FIR दर्ज कराई है। उनका contact number (987) 654 3211 है।",
    hide: ["Neha Kulkarni", "(987) 654 3211"],
    keep: ["2,00,000", "10.01.2032", "धारा 498A IPC"] },
  { id: "HI08", lang: "hinglish",
    text: "Ravi Sharma ने 09.09.2031 को office में call किया और बोला कि उसका cheque bounce हो गया है। उसने बताया कि amount Rs. 2,50,000 था और cheque date 01.09.2031 थी। उसका mobile 87654 32109 है। हम Section 138 के तहत notice भेज रहे हैं।",
    hide: ["Ravi Sharma", "87654 32109"],
    keep: ["09.09.2031", "Rs. 2,50,000", "01.09.2031", "Section 138"] },
  { id: "HI09", lang: "hinglish",
    text: "सुनवाई की तारीख 22.02.2032 है। ASI Ram Singh ने मुझे bataya कि accused Suresh को kal हिरासत में लिया गया। उसका phone number 90909 80809 है। हमें Order XXXIX Rule 2A CPC के तहत application देनी है।",
    hide: ["Ram Singh", "Suresh", "90909 80809"],
    keep: ["22.02.2032", "Order XXXIX Rule 2A CPC"] },
  { id: "HI10", lang: "hinglish",
    text: "मेरे client की बेटी Pooja Malviya की शादी 14.11.2031 को तय हुई थी। लड़के वालों ने 5,00,000 रुपये की मांग की। Pooja ने बताया कि उनका number 95555 12346 है। हम धारा 498A IPC और Dowry Prohibition Act, 1961 के तहत शिकायत करेंगे।",
    hide: ["Pooja Malviya", "Pooja", "95555 12346"],
    keep: ["14.11.2031", "5,00,000", "धारा 498A IPC", "Dowry Prohibition Act, 1961"] },
];

const CARRIERS: readonly Carrier[] = ['questions', 'interview', 'docAnswers', 'reliefSought', 'stay', 'facts',
  'chronology', 'annexures'];

const matterOf = (passage: Passage, carrier: Carrier, index: number, docAnswerKey: string): MatterBodyV1 => {
  const base: MatterBodyV1 = {
    kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' }, parties: PARTIES,
    facts: [{ id: 'f1', text: 'The defendant threatens to alienate the disputed plot.', source: 'advocate',
      status: 'confirmed', quote: null, createdAt: AT }],
    chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
    authorities: [], confirmations: [], docTypeId: DOC_TYPE,
  };
  switch (carrier) {
    case 'questions': {
      const q: Question = { id: 'q-eval', origin: 'model', sectionId: null,
        text: 'Note on the facts typed by the advocate', factKey: null, status: 'answered', answer: passage.text,
        createdAt: AT, answeredAt: AT };
      return { ...base, questions: [q] };
    }
    case 'interview':
      return { ...base, interview: [{ key: INTERVIEW_KEYS[index % INTERVIEW_KEYS.length] ?? 'urgency',
        answer: passage.text, notApplicable: false, answeredAt: AT }] };
    case 'docAnswers': {
      const answers: Record<string, string> = { [docAnswerKey]: passage.text };
      return { ...base, docAnswers: answers as DocAnswers };
    }
    case 'reliefSought': return { ...base, reliefSought: passage.text };
    case 'stay': return { ...base, stay: { sought: true, interimRelief: passage.text } };
    case 'facts':
      return { ...base, facts: [{ id: 'f-eval', text: passage.text, source: 'advocate', status: 'confirmed',
        quote: null, createdAt: AT }] };
    case 'chronology':
      return { ...base, chronology: [{ id: 'c-eval', dateText: '01/12/2031', event: passage.text,
        source: 'advocate', status: 'confirmed', quote: null, createdAt: AT, annexureId: null } as never] };
    case 'annexures':
      return { ...base, annexures: [{ id: 'a-eval', label: 'A-1', description: passage.text,
        status: 'confirmed' } as never] };
  }
};

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const lettersOf = (text: string): number => Array.from(text).filter((c) => /[\p{L}\p{M}]/u.test(c)).length;
// Whole-word presence of a Latin or Devanagari word in the sent JSON.
const hasWord = (haystack: string, word: string): boolean =>
  new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escapeRegExp(word)}(?![\\p{L}\\p{M}\\p{N}])`, 'u').test(haystack);

// A hidden span is hidden-correct when the whole span is gone and no substantial piece of it is left;
// missed when the whole span is still in clear; partial when only a piece of it survives.
type HiddenOutcome = 'ok' | 'partial' | 'miss';
const hiddenOutcome = (sent: string, span: string): HiddenOutcome => {
  if (sent.includes(span)) return 'miss';
  const probes: string[] = [];
  const at = span.indexOf('@');
  if (at > 0) probes.push(span.slice(0, at));
  for (const word of span.split(/\s+/u)) {
    const min = /[\u0900-\u097f]/u.test(word) ? 3 : 4;
    if (lettersOf(word) >= min) probes.push(word);
    const digits = word.replace(/[^\p{Nd}]/gu, '');
    if (digits.length >= 4) probes.push(digits);
  }
  return probes.some((probe) => sent.includes(probe) || hasWord(sent, probe)) ? 'partial' : 'ok';
};

interface Row { passage: Passage; carrier: Carrier; refused: boolean; outcomes: HiddenOutcome[]; overHidden: string[];
  maskedPassage: string }

const measure = (): Row[] => {
  const definition = definitionFor(DOC_TYPE);
  if (definition === null) throw new Error('missing definition');
  const keys = definition.questions.filter((q) => (q.kind ?? 'text') === 'text').map((q) => q.key);
  if (keys.length === 0) throw new Error('no text question to carry an answer');
  return PASSAGES.map((passage, index) => {
    const carrier = CARRIERS[index % CARRIERS.length] ?? 'questions';
    const key = keys[index % keys.length] ?? keys[0] ?? '';
    const matter = matterOf(passage, carrier, index, key);
    const request = buildDocRequest({ matter, matterId: 'm1', docType: DOC_TYPE, sectionId: SECTION_KEY,
      instruction: null, requestId: 'r1', passageText: () => null });
    // The same two steps useDrafting takes before buildOutgoing: the map with every outgoing free text hidden,
    // then the one producer of the relay body.
    const map = withOutgoingHidden(K.buildMaskMapFromParties(PARTIES), definition, matter);
    const built = buildOutgoing('model', request as never, map);
    const refused = !built.ok;
    const sent = built.ok ? built.body.json : JSON.stringify(K.maskDeep(request, map));
    const outcomes = passage.hide.map((span) => hiddenOutcome(sent, span));
    const overHidden = passage.keep.filter((span) => !sent.includes(span));
    const maskedPassage = K.maskDeep(passage.text, map);
    return { passage, carrier, refused, outcomes, overHidden, maskedPassage };
  });
};

const pad = (text: string, width: number): string => text + ' '.repeat(Math.max(0, width - text.length));
const padLeft = (text: string, width: number): string => ' '.repeat(Math.max(0, width - text.length)) + text;

describe.skipIf(process.env.ARZI_MASK_EVAL !== '1')('R21 mask quality measurement (skipped unless ARZI_MASK_EVAL=1)', () => {
  it('prints per-passage hidden-correct, missed and wrongly hidden counts against the expected labels', () => {
    const rows = measure();
    const lines: string[] = [];
    lines.push('');
    lines.push('R21 MASK QUALITY EVAL - 40 invented advocate answers through withOutgoingHidden + buildOutgoing');
    lines.push('');
    lines.push(`${pad('id', 5)} ${pad('lang', 9)} ${pad('carrier', 12)} ${padLeft('hide', 4)} `
      + `${padLeft('ok', 4)} ${padLeft('miss', 4)} ${padLeft('part', 4)} ${padLeft('keep', 4)} `
      + `${padLeft('kept', 4)} ${padLeft('over', 4)} refused`);
    let hideTotal = 0; let okTotal = 0; let missTotal = 0; let partTotal = 0;
    let keepTotal = 0; let keptTotal = 0; let overTotal = 0; let refusedTotal = 0;
    for (const row of rows) {
      const ok = row.outcomes.filter((o) => o === 'ok').length;
      const miss = row.outcomes.filter((o) => o === 'miss').length;
      const part = row.outcomes.filter((o) => o === 'partial').length;
      const keep = row.passage.keep.length;
      const over = row.overHidden.length;
      const kept = keep - over;
      hideTotal += row.outcomes.length; okTotal += ok; missTotal += miss; partTotal += part;
      keepTotal += keep; keptTotal += kept; overTotal += over; if (row.refused) refusedTotal += 1;
      lines.push(`${pad(row.passage.id, 5)} ${pad(row.passage.lang, 9)} ${pad(row.carrier, 12)} `
        + `${padLeft(String(row.outcomes.length), 4)} ${padLeft(String(ok), 4)} ${padLeft(String(miss), 4)} `
        + `${padLeft(String(part), 4)} ${padLeft(String(keep), 4)} ${padLeft(String(kept), 4)} `
        + `${padLeft(String(over), 4)} ${row.refused ? 'YES' : 'no'}`);
    }
    lines.push('');
    lines.push(`TOTALS passages=${String(rows.length)} expectedHiddenSpans=${String(hideTotal)} `
      + `hiddenCorrect=${String(okTotal)} missedFull=${String(missTotal)} missedPartial=${String(partTotal)} `
      + `expectedKeepClear=${String(keepTotal)} keptClear=${String(keptTotal)} wronglyHidden=${String(overTotal)} `
      + `refusedBodies=${String(refusedTotal)}`);
    for (const lang of ['en', 'hi', 'hinglish'] as const) {
      const subset = rows.filter((r) => r.passage.lang === lang);
      const h = subset.reduce((n, r) => n + r.outcomes.length, 0);
      const ok = subset.reduce((n, r) => n + r.outcomes.filter((o) => o === 'ok').length, 0);
      const m = subset.reduce((n, r) => n + r.outcomes.filter((o) => o === 'miss').length, 0);
      const p = subset.reduce((n, r) => n + r.outcomes.filter((o) => o === 'partial').length, 0);
      const keep = subset.reduce((n, r) => n + r.passage.keep.length, 0);
      const over = subset.reduce((n, r) => n + r.overHidden.length, 0);
      lines.push(`BY LANGUAGE ${lang}: passages=${String(subset.length)} hidden=${String(ok)}/${String(h)} `
        + `fullMiss=${String(m)} partialMiss=${String(p)} keptClear=${String(keep - over)}/${String(keep)} `
        + `wronglyHidden=${String(over)}`);
    }
    lines.push('');
    lines.push('MISSED SPANS (still in the sent JSON, exact text):');
    for (const row of rows) {
      row.passage.hide.forEach((span, i) => {
        const outcome = row.outcomes[i];
        if (outcome !== 'ok') lines.push(`  ${outcome === 'miss' ? 'MISS' : 'PART'} [${row.passage.id}/${row.carrier}] "${span}"`);
      });
    }
    lines.push('');
    lines.push('WRONGLY HIDDEN KEEP-CLEAR SPANS (legal text missing from the sent JSON, exact text):');
    for (const row of rows) {
      for (const span of row.overHidden) lines.push(`  OVER [${row.passage.id}/${row.carrier}] "${span}"`);
    }
    lines.push('');
    lines.push('MASKED TEXT OF PASSAGES WITH A MISS, PARTIAL MISS OR OVER-HIDE (the passage as it stands in the sent JSON):');
    for (const row of rows) {
      const problem = row.outcomes.some((o) => o !== 'ok') || row.overHidden.length > 0;
      if (problem) lines.push(`  [${row.passage.id}/${row.carrier}] ${row.maskedPassage}`);
    }
    lines.push('');
    console.log(lines.join('\n'));
  });
});
