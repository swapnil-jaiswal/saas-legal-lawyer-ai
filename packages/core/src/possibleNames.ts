// Possible names in the advocate's own text that the drafting request still sends in clear: a capitalised single
// word (a first name, say) or any Latin or Devanagari word that is not an ordinary word. The word list is built from
// the words of this project's own catalogues, document-type prompts and sample matters; no third-party list is used.
// Nothing here hides anything by itself: the send preview offers each word with a Hide button, and only a press puts
// it into the mask map. Never throws on hostile text and stays linear on a long text.
import type { MaskMap } from './masking';
import { NOT_A_NAME, isCommonWord } from './masking';

/** The most possible-name marks a preview shows; the caller says how many more there are. */
export const MAX_POSSIBLE_NAME_MARKS = 20;

// Words from the project's own catalogues, document-type prompts and samples.
const WORD_LIST: ReadonlySet<string> = new Set(`
 the hi en and of is not in const it id text key application this for to null section title doctype expect label no
 export up as date question order draft made court facts sections one kind string model that appeal on name reading are questions part affidavit
 stagesix check panel true or false at answer status missing annexure out pages was with workspace you hindi stay again an from design file
 required first parties under dictation list document matter tobe words notice what invalid definition basis own paragraph count backup names its polish left dates
 type number read so role signaturesnext by case be has your before if heading confirmed sworn filed party paper relief description page interview interim
 checks unknown verification factids word form layout line petition urgency sectionid filing sent advocate citations toequal fee try when authorities every arzi checked copy
 result nothing entry rules due block yes parent source google each field saved only bad brief download drafts citation import view msg add injunction
 other respondent never diary map empty open ex parte numbering place cause annexures rule value index box group save second cite short drive details
 app does many fact still used frame reference template knowledge contextfrom service version prayer invented personal createdat them prints record preview paragraphs petitioner quote
 found note para style stage back search english which blank datefields fp yet drafted values earlier help readonly boolean after deponent error item suit
 next remove impugned body choose places return show could typed json why edit then sign both printed arabic sample requiresfacts refuses where register can
 gate forum stringify added fault language row support confirm mm definitions failed sets new set aside tocontain isappeallate account too says browser proceedings sought
 written passed hearing month slot undefined ask defect now interviewkey push may kept limit holds two hide any numbers review languages condonation event attached
 sync titlevariants asks code change into all here default today approved reply licence changed without send masked calendar shusha step settings records setting abatement
 late runs device authority pdf sheet tab answers counter rows object amount instruction masking were will off else because substitution writ limitationcheck fieldvalues long
 rev same another speech aliases variant unconfirmed find family matterbodyv shop these parts bar cannot optional size recorded password january blocks isimpugnedannexure gateof none
 keep have vitest uicatalogue do they sound named decree warn prima facie unexpected child currentrev stalebecause revisions promptversion signed hint placeholder passage problem use
 there doc keeps how through devanagari lines cloudflare days see until disconnect balance convenience annexureid missingrequired datetext more person revision link screen interface close
 full delay stop piece max amendment act particulars grounds answeredat component judgment manual cancel shown keys home side switch go bare ready margin irreparable
 injury notapplicable hostile textof seed run tick beside data sentence ik join button once choice about sides describe right later early being refused replication
 rejoinder urgent officer appealparticularsview build builttext plant header visible point reads reached asked while topic said continue time than items misc last high limitation
 answered lang state april doctypedefinition repeated suspension overview but notes leave detail indian kanoon stored leaves token drafting shows main dictate over font pending
 warnings wait usage lucknow needed pleading evidence ad filled scanned civil gateitem docsectiondef sectionkey licensing shell held write characters did stays ts unsupported
 plain exact above starts saving hidden registry built need warning summary reasons special imported storage cancelled trim proto filter byid base gp itself their
 most listed instead press maintainability remedy between print top needs edited start busy undo phone also delete points least conflict law legal fields guidance
 margins judge closes preliminary submissions includes memo valuation rs flatmap array tothrow raw prototype matterfor intro changes below blocked identity waits mark reason come
 unsaved sending alternative catalogue address latin comma three bench mic allowed insert target like should fix work area message translation exactly taken chronology fafo
 translate format pass well upstream texts wise doctypeid tpl ok spec inspection paste connection whole whose table faults server total placeholders letter end follow
 whether day quotation paid would temporary take who summaries subject refresh formed exportgate original accepts rejects listedannexures cell docquestion buildof foreach stands payload network
 carry fills comes request way doctypes readable stale letters ends types opens ph numbered my dictated such minutes microphone unread naming approve report context
 messages done some ref against focus given credits copies proposed restrained titles bottom refs roles spaces doctyperegistry applicant plaintiff defendant indexplan defaultanswer ap alpha
 suggestedannexuresfor blockedby docslot impugnedorder good vp say results already large entered goes per inside clear necessary gives takes nukta reset buttons counts min paused
 tomorrow offline unavailable available longer lookup must verdict look yourself appeals checklist contradiction started checking owner width height ones certified lists create move aadhaar
 cap future shipped twice suggested property ni decision titlekey shortkey carries defects signatures xxxix builddocument appellant parsematterbody lower suggestedapplicationsfor courttemplatev partial factkey inherited parsed
 guarded definitionid datefielddef constructor barefacts interimrelief earlierproceedingrefs sourceof isarray keyfield oneof boolfield advice revise card session translated enter native speaker know gave apart passages
 elsewhere marked mask current territorial jurisdiction alt ya danda choices chosen unit fill tell uses closing please tap discard retry ended surname fold wrong
 signature versions been give alone standard district deleted make meanwhile came hold marker proforma safe task reviews giving suggestions statement proviso authorised suggests space
 notices footer room extra opposite titleheading causetitlequestions docanswers senior division pagebreak passes printonlywithtext blockswhenempty ip applied datefieldsview casedocument casedetails modelsection decisionquestion earlierproceedingsquestion appeallatequestion cycle
 datevalues entrymode reliefsought confirmations hassection isobj six months reasoned ca duplicate confirmation writes output shorter cut lost documents omitted compare wiring cleared previous applicable
 convert consonant aa digits adds replaces length allowance those wrote replace want turned less differ match things broken quiet extract core prompt labels sends
 overdue week spelling always chose applies mention illegible moved working finish registered damaged five self connected separate range term connect rename tpa cheque inherent
 power input different blocking disconnected pt replaced complete few internal since across cases referenced messagein worded applications death procedure suitnumber matterops exportrefs templatedata courtformat
 provision pre verify period appellate verifies numerals appealfieldsof annexurereportitem advocatename advocateenrolment casenumber typeof haslonesurrogate blankfirst indexof decreedate upper firstappealsections slots requiredsectionsfor root kinds zqx
 docquestionkind isstr inspected delivery slip stopped au ps contents sa email party's states relay character told unchanged grounding boxes ff making mode contradictions addresses
 vowel halant small capital anywhere setup call thing either filters petitioners respondents hand opus joins typing works store speak handles terms touch little writing
 gap recording clears gone let files finished ways limits looked miscellaneous stages old correct finishes something custom dropped actions skipped marking stops defaults lawyer
 opening unreadable reload yesterday anything down docusedup pair doubtful unmasked behind half past morning waiting myself book website powered ikanoon ai configured proof rather
 drop unless me deceased died representatives knows brought forward usual offers granted receipt repeats inches returns loses synced entries messageshi timeout messagefor pleadings validates
 invisible buildcasedocument buildpart buildindexplan resolveexportrefs docblock annexurereport counselfor papersize reportitem including amounts variants repeat byinterview byquestion onlybad latergood badquestion badentry malformedtext malformedlabel slice hostilematter
 memoofparties withannexures withextra parse leap onlycopy trimmedtext ownraw docnumberingrule copydates decreedates orderdates forumkind appealdefinition appealbyid cover malformed roman sectiondraft seen unsworn notadate laterfield printsannexures
 citedannexure path deferred ownkeys strfield questionkeys questionkinds laid ii req post shelf labelled issued supplied trading rests pp stp ef de cancelling cancellation his
 submit fewer badge supporting affirmed confirming telling shorten corrects challenge slug saying joined dictationwordsbox hides advocate's shortcut turn pasted consonants vowels st web becomes
 anusvara chandrabindu retroflex unicode chart sources straight ek fullstop digit monthly spending searches fixed script using stores ahead designpwords beta mix mixed seconds click
 denied internet minute listening starting foot undoes heard muted fallback op proposition col matches supported supports overall claim action courts repair editor closed rest
 travel belongs reports instructions described possible redraft nowhere counsel stated topics appear spellings really fit legend unfinished overlap dismiss restore dismissed load update stand
 relied generate depends mismatch claimed refers restored rely delhi ago options helper mb contains prepared shortened folded upload reminder paginated dispatch digital worked screens
 wired cloudflare's sits remind forums took transfer negotiable instruments arise tomatch free low access distance spacing times indent alignment align center centre prefix downloads
 meta example outside references nobody loading syncing february march june july august september october november december follows grant outline marks removed compared legacy
 casediarymessages rate limited bonus went real ctrl attach non counteraffidavit year paragraphlabels printing headings condition tolowercase continuous ufeff force content four compute begins dated
 sequence neutral computes emptymatter partvalues usedfallback newid cells documentid citationgate unlisted importpending ud udbff udc udfff test whitespace valuesin affirmatives negatives nafirst naonly bykey
 bylabel positives inheritedreference sol fieldvariants canexport gateid components getprototypeof throw showlimitationnotice appealparticularsrow throws questionsoflaw layoutof wins numberingof questionsoflawquestion appealspec secondappealsections fromdecree affirmative tried escaperegexp
 nope yesno buildregistry reuses shape resolveslots polluting contract printedtexts draftlanguage draftnumerals modelkeys planters mine payloadof backuppayload schemaversion await listsannexures ids pattern docfamily docpartyside partyrole
 doctitlevariant ownsources paperchoices builds paperorderkey ranked drops apinext decided holder synopsis sp charge met ikdocid dadbc ce eed
`.split(/\s+/u).filter((word) => word !== ''));

const HINDI_WORD_LIST: ReadonlySet<string> = new Set(`
 नहीं में के है। से है और का की पर फिर इस यह करें लिए करें। गया फ़ाइल या पाठ एक पहले मसौदा कोई
 नाम हैं अभी कोशिश हो मसौदे जाँच हैं। को जा जो हर तथ्य पृष्ठ दोबारा सूची आप किसी कुछ इसलिए निर्यात उसे तिथि शब्द
 भेजा दस्तावेज़ आपके आपका जोड़ें न्यायालय खंड तैयार सहेजा वह बाद भी रहा अनुच्छेद जाँचें गया। प्रश्न अनुलग्नक डाउनलोड गए आदेश क्या गई आवेदन
 दर्ज कम ही ब्राउज़र चरण पक्षकार तक बोलकर इसे तो पक्ष ऐप करने जाता लिखें साइन डिवाइस रूप बंद इन विवरण सका। संस्करण हुआ
 चुनें उत्तर बैकअप दिखाएँ दिया पुष्टि ठीक संख्या हटाएँ कर बदल पंक्ति यहाँ इस्तेमाल तारीख इसी आपकी पुष्ट पूरा दूसरा सकते सेवा ये नीचे
 निर्णय दूसरे पढ़ा ने उसके लिखा पूर्वावलोकन सीमा हटाएँ। साथ जाँचा काग़ज़ किया बाकी छोड़ जाते कि ऊपर लें। खाली केवल अपील आधार प्रारूप
 सवाल वापस लिखें। वे रजिस्टर उसका होने जैसा लिखे संपादित दूसरी सकता। आपने तिथियाँ अगली महीने पूरी सार अपने खोज अंश बॉक्स स्थगन तारीखें
 भेजने बीच वाले उस खाते हवाले सुनवाई बदलाव प्रति लें तथ्यों इंडियन कानून मुकदमे पेज पक्षकारों निशान सहेजें जिस याचिका अंग्रेज़ी रहता जब शीर्षक
 किस अपनी शुरू आज दायर भूमिका चुनें। सेट मान इन्हें था नंबर हुई आयात सिंक खाता स्थान दें कहीं हिस्से उन्हें हवाला देखें अब
 जाएगा अक्षर अंक डायरी आगे लिखने देय काम संदर्भ सत्यापन करता जगह ज़िक्र जाता। सारांश पासवर्ड जवाब सकता हिस्सा दिख रद्द खोलें कनेक्शन दबाएँ।
 दी बदलें वही छिपाएँ अंतरिम राहत खुला नया जैसे छोटा सुरक्षित अलग गई। स्वयं चाहिए शपथ आकार सेटिंग प्रतिलिपि देने मामला क्योंकि देखें। पढ़ी
 ओर ज़रूरी नोटिस डिस्कनेक्ट व्यक्ति वैसे रहे बात अधिकतम प्रविष्टि ऐसी वैकल्पिक पूर्व आवाज़ शुशा मानक हिंदी वाणी दिन लिखना समय रही समर्थन मिला
 रखा शपथपत्र पढ़े बाहर बिंदु भेजें हाशिया अधिक लिख इसके भेजे रखे सकी। लगाएँ। लिंक चिपकाएँ। प्राधिकार अक्षरों शपथकर्ता चालू कैसे कीबोर्ड नए वाद
 प्रकार उपलब्ध दोनों जाती पढ़ें जाँचने जाने अंतिम जोड़ी ऐसे प्रश्नों अन्य छिपाया मामले अधिवक्ता क्यों नहीं। जाँचें। बिना केस कैलेंडर कौन जानकारी भर
 ताज़ा मसौदों उपयोग द्वारा सर्वर होकर विषय पिछला देवनागरी पते व्यंजन चिह्न देता कॉमा साधारण जोड़ने भाषा बदलने छिपाए ड्राफ़्ट टैप शेष अनुमति जहाँ
 हवालों नतीजा देख बातें आक्षेपित हस्ताक्षर वाला कार्यवाही ऐसा फ़ॉन्ट अनुवाद संलग्न पढ़ वैसा खोलें। थे हटा पढ़ने उल्लेख जोड़ा दें। समीक्षा जाँचे लिया
 अगले बार जिन कारण रखें। भंडारण नज़ीरें संशोधन धारा परिणाम मिला। अगला मैंने स्रोत बताने उसी वकील उसने बनने लागू माँगा हिन्दी प्लेसहोल्डर रहते
 तालिका दो अंत पता बन लौटें मुख्य जिसे अनुच्छेदों चाहते बढ़ें भेजी कल था। लिखी उद्धरण विफल मिलाकर अक्षर। डिक्री पीडीएफ़ फाइलिंग सकती। शीघ्र
 प्रतिस्थापन निषेधाज्ञा अंतर्निहित उनमें जाएँ दिए चुना रखें सत्य प्रमाणित चेतावनियाँ चेतावनी सहेजे टकराव सके। स्वीकृति बना उनके रिट वर्ड छिपा नोट फ़ोन रहती
 समीक्षाएँ सुबह बजे ताकि आउट शुल्क उसकी विरुद्ध डिफ़ॉल्ट करना जुड़ा हाशिए दाख़िल इंतज़ार इंच हाशियों लेआउट खंडों खोलकर जोड़ें। प्रविष्टियाँ इनमें बदलता। राशि
 रखना निर्देश जाते। मॉडल सत्र नामों कहता सहेजी जाँचा। चुनौती जाएगा। खुले लिखते ध्वनि बनता स्वर लंबा छोटे दंड नुक़्ता दबाने फुल स्टॉप पास
 प्रतिवादी छपेगा मिली संग्रहीत व्यक्तिगत हुए कृपया मूल मिनट माइक्रोफ़ोन छूटा टाइप तैयार। छोड़ें साफ़ किसके विकल्प चुनी विविध विलंब क्षमा माँगी स्वीकृत रजिस्ट्री
 दोषों पेशी कहाँ हुईं पत्र मानों कभी अनुलग्नकों क्रम अंकन उससे अनुरोध भेजें। चिह्नित प्रतीक्षा सामग्री जिससे आया उसमें थी हटाया हटाए जोड़े बनाएँ
 गए। सका पहला लोड तय वाली चीज़ ले बारे लगाएँ छिपाएँ। चाहिए। संकेत सारे चुकी गिनती साढ़े पाँच होगी। अदालत संचालित करके प्रतियाँ परिसीमा
 एकपक्षीय डिक्टेशन प्रथम सा रुका मुकदमा आपसे पेपर हुआ। रखी रखने अंतर्गत दूरी बाईं मिले कॉपी छपेगा। रिक्त अनुक्रमणिका आया। तारीखों भरें। नामित भरें
 १२ माँगें होती खोजें लेकर खोजने डालें। गईं। रहा। बनाया प्रश्नोत्तर उपचार आवश्यक तात्कालिकता अधिकार मास्क चिपकाया मात्रा हलंत बड़ा अनुसार छोटी पूर्ण विराम
 नियम तुरंत पंक्तियाँ छापता याचिकाकर्ता रख हाथ रहने रोकें बीटा बोली करता। बोलते सहेजते सहायता क्लिक इंटरनेट समाप्त वहाँ बजाय सभी प्रतिपाद्य ब्यौरा मिलता
 दावे बदलें। बनी पीडीएफ पन्ना जोड़ता बड़ी अस्थायी घटना जिन्हें संलग्नक पीछे छूट होना ज्ञान अतिदेय सप्ताह सहेजें। वर्तनी छपेगी छपेगी। होता छपता जारी
 अंकों संख्याएँ अपठनीय अनुपलब्ध होते जाँचों पिछले अद्यतन बनाएँ। टिक गईं प्रयोग बताता मौजूद प्रत्यर्थी अपना उपनाम टेक्स्ट इसका तुलना देखने छिपता खराब तरह
 स्कैन पूछा पढ़ें। बदला छपी पुस्तक वेबसाइट कागज़ श्रेय विधि डेटा बहुत जाँची छूटे जाती। मुक़दमे सहेजने हाँ संपत्ति अधिनियम प्रत्युत्तर पुनः द्वितीय विशेष
 लीगल दाख़िले अभिहिति अपास्त रोक तात्कालिक यदि फ़ील्ड इसमें बदला। कहें दफ़्तर मंज़ूर साइट देगा कहेगा। यहीं रहेंगे। पहुँच चौड़ाई ऊँचाई दाईं करनी पूछें
 बटन चिपकाएँ पैराग्राफ किए मिलीं चीज़ें जाएँगे। ऑफ़लाइन बचती छपतीं। संक्षेप न्यायाधीश हटाना नवीनतम ट्रैकर निकालता। माँगें। पुराने छापती कहती। मेल देती गड़बड़ काल्पनिक
`.split(/\s+/u).filter((word) => word !== ''));

// Legal terms, courts, Acts, months, places the app knows, abbreviations and reference words that are not names.
const EXTRA_COMMON: ReadonlySet<string> = new Set(`
 heir heirs widow widower minor minors nominee nominees beneficiary beneficiaries claimant claimants deponent deponents defendant defendants plaintiff plaintiffs appellant appellants respondent respondents petitioner petitioners
 applicant applicants accused complainant informant witness witnesses tribunal tribunals forum forums bench judge judges magistrate magistrates subsection subsections statute statutes ordinance decree decrees suit
 suits revision writ writs summons warrant complaint rejoinder replication quash quashed quashing allowed dismissed rejected pending served issued passed payable rupees rupee inr compensation
 damages costs fee fees hearing hearings proceeding proceedings trial trials testimony deposition sworn affirm affirmed verified verification legal lawful valid invalid void null voidable
 enforceable cause ground grounds synopsis submission submissions argument arguments learned honble honourable shri sri smt kumari mr mrs ms dr prof late master india
 indian delhi mumbai kolkata chennai pune jaipur lucknow kanpur noida allahabad prayagraj uttar pradesh gautam buddh nagar district tehsil village thana police station state
 union government govt ministry department authority board commission corporation company limited ltd pvt private bank society trust university college school hospital temple mosque gurudwara
 church public prosecutor versus v etc viz namely whereas therefore hereby herein thereof aforesaid above below same such other another any all both each
 every either neither one two three four five six seven eight nine ten first second third fourth fifth last next previous following without prejudice
 ex parte inter alia prima facie suo motu bona fide no nos sec secs art arts para paras anr ors co crpc cpc ipc
 bns bnss bsa fir firs wb wp crl cmp misc cbi objection reply notice dated date month months january february march april may june
 july august september october november december monday tuesday wednesday thursday friday saturday sunday today tomorrow yesterday day days week weeks year years time meantime
 pendency pendente lite abinitio ab initio apply applies applied applying hindu succession negotiable instruments motor vehicles accident claims punjab national life insurance consumer protection
 criminal procedure civil penal evidence limitation transfer property contract companies partnership specific registration stamp arbitration conciliation mediation courts guardians wards minorities mental healthcare medical
 termination pregnancy maternity wages minimum payment bonus gratuity factories industrial disputes electricity environment forest wildlife water air pollution municipalities panchayat revenue tenancy rent premises
 eviction competition securities banking insolvency bankruptcy trademarks copyright patents designs information technology goods services income customs excise prohibition dowry domestic violence women children juvenile
 atrocities scheduled castes tribes prevention corruption laundering unlawful activities cooperative cl cls
`.split(/\s+/u).filter((word) => word !== ''));

const HINDI_EXTRA: ReadonlySet<string> = new Set(`
 न्यायालय अदालत धारा अधिनियम आवेदन अपील मामला तिथि आदेश विधि भारत दिल्ली उच्च सर्वोच्च जिला सत्र न्यायाधीश माननीय विद्वान अधिवक्ता वकील शपथ पत्र हलफनामा
 शपथकर्ता याची याचिकाकर्ता प्रार्थी वादी प्रतिवादी विपक्षी आवेदक अनावेदक अपीलार्थी प्रत्यर्थी अभियुक्त परिवादी शिकायतकर्ता पीड़ित गवाह साक्षी मृतक आरोपी न्यायमूर्ति पुलिस थाना ग्राम गाँव
 तहसील निवासी अधिकारी प्रधान सचिव निदेशक प्रबंधक मालिक किरायेदार भाई बहन पति पिता माता माँ बेटा बेटी अभियोजन मुकदमा दस्तावेज़ अनुलग्नक साक्ष्य प्रमाण सूची
 प्रार्थना राहत स्थगन नोटिस समन वारंट कथन उत्तर प्रत्युत्तर प्रतिपत्र पुनर्निवेदन दोषसिद्धि दोषमुक्ति सज़ा मुआवज़ा अधिकार क्षेत्र परिसीमा डिक्री निर्णय कानून कानूनी वैध अवैध
 रुपये राशि दावा क्षतिपूर्ति हर्जाना शुल्क खर्च सुनवाई कार्यवाही विचारण परीक्षण गवाही शपथपूर्वक पुष्टि सत्यापन आज कल दिनांक तारीख महीना वर्ष वर्षों पक्ष पक्षकार
 वादग्रस्त प्रतिउत्तर आपत्ति आपत्तियाँ प्रसंज्ञा दस्तावेज़ीकृत संलग्नक संलग्न अभिलेख ब्यौरा विवरण विवरणी नाम पता स्थान श्री श्रीमती कुमारी डॉ प्रोफेसर स्वर्गीय मृत जीवित विधवा
 नाबालिग संरक्षक अभिभावक प्राप्त दिया गया है था थी थे हैं होगा होगी करना होना जाना आना देना लेना कहना लिखना पढ़ना देखना सुनना
 रखना बनाना मानना माँगना चाहना सकना पड़ना चाहिए तथा एवं अथवा वर्णित उपरोक्त उक्त कथित अन्य सभी दोनों एक दो तीन चार पाँच छह
 सात आठ नौ दस प्रथम द्वितीय तृतीय चतुर्थ पंचम अंतिम अगला पिछला पूर्व पश्चात बाद पहले यहाँ वहाँ जहाँ जब तब क्योंकि यदि अगर
 तो फिर अतः इसलिए किंतु परंतु लेकिन बल्कि केवल मात्र स्वयं कृपया धन्यवाद भवदीय सादर सम्मानित महोदय महोदया
`.split(/\s+/u).filter((word) => word !== ''));

// A token of the app, a word, or the punctuation between them. The token branch keeps [[PARTY_1]] out of the words.
const TOKEN_OR_WORD = /\[\[PARTY_\d+\]\]|[\p{L}\p{M}]+/gu;
// Contact details and links are hidden elsewhere; their pieces are no possible name.
const CONTACT_OR_LINK = /[^\s<>()[\]]+@[^\s<>()[\]]+|https?:\/\/[^\s<>]+/gu;
const LATIN = /^[A-Za-z][A-Za-z'’]*$/u;
const DEVANAGARI = /^[\u0900-\u097F]+$/u;
const UPPER_WORD = /^[A-Z]{2,}$/u;
const HAS_SENTENCE_BREAK = /[!?…\n\r]|[.](?:[\s"'”’)\]}]|$)/u;

export interface PossibleNameOptions {
 /** Words that are already hidden, in the register or part of a known name: never marked. */
 exclude?: Iterable<string>;
 /** Most names to return; default {@link MAX_POSSIBLE_NAME_MARKS}. */
 limit?: number;
}

export interface PossibleNameResult {
 /** The words marked, each once, in the order they first appear, at most `limit`. */
 names: string[];
 /** Every distinct word that qualifies. */
 total: number;
 /** How many qualifying words are not shown because of the limit. */
 more: number;
}

const wordKey = (word: string): string => word.normalize('NFC').toLowerCase();
const wordsOf = (text: string): string[] => {
 const out: string[] = [];
 if (typeof text !== 'string' || text === '') return out;
 for (const match of text.matchAll(TOKEN_OR_WORD)) {
 const word = match[0];
 if (word.startsWith('[[')) continue;
 out.push(word);
 }
 return out;
};

/** The lower-case word keys of the names already held by a mask map or a register: none of their words is marked. */
export function possibleNameExclusions(names: Iterable<string>): Set<string> {
 const excluded = new Set<string>();
 for (const name of names) {
 if (typeof name !== 'string') continue;
 for (const word of wordsOf(name)) excluded.add(wordKey(word));
 }
 return excluded;
}

/** The lower-case word keys of every entry of a mask map, so a word already hidden is never offered again. */
export const possibleNameExclusionsOfMap = (map: MaskMap): Set<string> =>
 possibleNameExclusions(map.entries.map((entry) => entry.original));

const isExcludedWord = (word: string): boolean => {
 const key = wordKey(word);
 const normal = word.normalize('NFC');
 return NOT_A_NAME.has(key) || isCommonWord(key) || EXTRA_COMMON.has(key) || HINDI_EXTRA.has(normal);
};

const inWordList = (word: string): boolean => {
 const normal = word.normalize('NFC');
 return WORD_LIST.has(wordKey(word)) || HINDI_WORD_LIST.has(normal);
};

const isLetterWord = (word: string): boolean => LATIN.test(word) || DEVANAGARI.test(word);

const contactSpans = (text: string): [number, number][] => {
 const spans: [number, number][] = [];
 for (const match of text.matchAll(CONTACT_OR_LINK)) {
 const at = match.index ?? 0;
 spans.push([at, at + match[0].length]);
 }
 return spans;
};
const inSpans = (spans: readonly [number, number][], at: number, end: number): boolean =>
 spans.some(([from, to]) => from < end && to > at);

/**
 * The possible names in one text: a capitalised single word that does not start a sentence, or one that starts a
 * sentence and is not in the word list, and any Latin or Devanagari word not in the English or Hindi word list.
 */
export function findPossibleNames(text: string, options: PossibleNameOptions = {}): PossibleNameResult {
 const limit = options.limit ?? MAX_POSSIBLE_NAME_MARKS;
 const excluded = options.exclude === undefined ? new Set<string>() : possibleNameExclusions(options.exclude);
 const empty: PossibleNameResult = { names: [], total: 0, more: 0 };
 if (typeof text !== 'string' || text === '') return empty;
 const contacts = text.includes('@') || text.includes('http') ? contactSpans(text) : [];
 const names: string[] = [];
 const seen = new Set<string>();
 let total = 0;
 let lastEnd = 0;
 let started = false;
 for (const match of text.matchAll(TOKEN_OR_WORD)) {
 const raw = match[0];
 const at = match.index ?? 0;
 const end = at + raw.length;
 if (raw.startsWith('[[')) {
 lastEnd = end;
 started = true;
 continue;
 }
 const gap = text.slice(lastEnd, at);
 const sentenceStart = !started || HAS_SENTENCE_BREAK.test(gap);
 lastEnd = end;
 started = true;
 if (raw.length < 2 || !isLetterWord(raw)) continue;
 if (inSpans(contacts, at, end)) continue;
 if (UPPER_WORD.test(raw)) continue;
 const key = wordKey(raw);
 if (excluded.has(key) || isExcludedWord(raw)) continue;
 // A capitalised Latin word in the middle of a sentence is looked at as a name even when it is an ordinary word;
 // at a sentence start, or in lower case, or in Devanagari, only a word the word lists do not hold is marked.
 const capitalisedMid = LATIN.test(raw) && /^\p{Lu}/u.test(raw) && !sentenceStart;
 if (inWordList(raw) && !capitalisedMid) continue;
 if (seen.has(key)) continue;
 seen.add(key);
 total += 1;
 if (names.length < limit) names.push(raw);
 }
 return { names, total, more: Math.max(0, total - names.length) };
}

/** The possible names in several pieces of the advocate's text, each once, in the order they first appear. */
export function findPossibleNamesIn(texts: readonly string[], options: PossibleNameOptions = {}): PossibleNameResult {
 const limit = options.limit ?? MAX_POSSIBLE_NAME_MARKS;
 const names: string[] = [];
 const seen = new Set<string>();
 let total = 0;
 for (const text of texts) {
 if (typeof text !== 'string' || text === '') continue;
 const found = findPossibleNames(text, { exclude: options.exclude, limit: Number.MAX_SAFE_INTEGER });
 for (const name of found.names) {
 const key = wordKey(name);
 if (seen.has(key)) continue;
 seen.add(key);
 total += 1;
 if (names.length < limit) names.push(name);
 }
 }
 return { names, total, more: Math.max(0, total - names.length) };
}
