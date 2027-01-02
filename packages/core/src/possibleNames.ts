// Possible names in the advocate's own text that the drafting request still sends in clear. The rule is cautious:
// a Latin word capitalised in mid-sentence is marked unless it is known; at a sentence start only when the next word
// fits a name or the word also appears capitalised in mid-sentence; a lower-case Latin word only after a cue; and a
// Devanagari word only near a cue or before a postposition where the sentence gives it as a person. Ordinary words
// are almost never marked. Nothing here hides anything by itself: the send preview offers each word with a Hide
// button, and only a press puts it into the mask map. Never throws on hostile text and stays linear on a long text.
import type { MaskMap } from './masking';
import { NOT_A_NAME, isCommonWord } from './masking';

/** The most possible-name marks a preview shows; the caller says how many more there are. */
export const MAX_POSSIBLE_NAME_MARKS = 20;

// Ordinary English words, written for this detector: function words, common case-fact words and verbs. No code
// identifiers, no sample names and no third-party list.
const WORD_LIST: ReadonlySet<string> = new Set(`
 the a an and or nor not no of in on at to for from by with as is are was were be been being am has have had having
 do does did done doing shall will would should may might must can could this that these those it its he him she
 her they them their theirs our ours your yours my mine me us we you i his hers itself himself herself themselves
 ourselves yourself if then than so but also there here when where which who whom whose what why how whether all any
 each both more most such same other another only very upon under over after before during between against about
 into through per via across along around beside besides behind front back side left right top bottom inside outside
 above below near far away out up down off else because since until while although though however therefore hence
 otherwise instead too quite rather almost nearly just even still already yet never always often sometimes usually
 soon later now today tomorrow yesterday tonight day days week weeks month months year years time times date dates
 hour hours minute minutes morning evening afternoon night noon past present future ago once twice again ahead early
 late latest earlier next previous last first second third fourth fifth sixth seventh eighth ninth tenth one two three
 four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty
 thirty forty fifty sixty seventy eighty ninety hundred thousand lakh lakhs crore crores half quarter whole double
 single several few many much little less least enough every either neither none lot lots part parts piece pieces
 number numbers count amount amounts total sum sums price prices value values cost costs fee fees rent rents charge
 charges rate rates money cash payment payments paid pay pays paying owed owes owe owing due dues debt debts loan
 loans interest balance balances receipt receipts bill bills cheque cheques check checks draft drafts promissory
 note notes bond bonds security securities deposit deposits advance advances account accounts bank banks branch
 branches transaction transactions transfer transfers signature signatures signed sign signs signing name names named
 naming surname surnames address addresses street road lane colony nagar house houses home homes shop shops room
 rooms flat flats plot plots land lands field fields farm farms crop crops wheat rice grain sugar factory mill
 building buildings wall walls boundary boundaries gate gates door doors roof roofs floor floors property
 properties estate estates possession occupation tenancy lease leases leasehold licence license licences licenses
 permission permit permits agreement agreements contract contracts deed deeds sale sales conveyance registry
 registration document documents paper papers record records register registers entry entries copy copies original
 duplicate annexure annexures exhibit exhibits list lists schedule schedules order orders judgment judgements decree
 decrees suit suits case cases matter matters petition petitions appeal appeals writ writs revision revisions review
 complaint complaints plaint plaints written statement replication rejoinder application applications notice notices
 summons warrant warrants affidavit affidavits evidence testimony statement statements deposition depositions hearing
 hearings trial trials proceeding proceedings court courts tribunal tribunals forum bench judge judges justice
 magistrate magistrates advocate advocates counsel lawyer lawyers pleader pleaders clerk clerks officer officers
 constable constables inspector inspectors police station stations thana village villages tehsil district state
 country government authority authorities board boards council commission corporation company companies firm firms
 partnership society societies trust trusts institute institution insurance insurer insurers policy policies premium
 claim claims accident accidents injury injuries injured person persons people man men woman women boy boys girl
 girls child children son sons daughter daughters father fathers mother mothers parent parents brother brothers
 sister sisters wife wives husband husbands widow widows widower heir heirs minor minors nominee nominees
 beneficiary beneficiaries claimant claimants party parties plaintiff plaintiffs defendant defendants appellant
 appellants respondent respondents petitioner petitioners applicant applicants opposite accused complainant complainants
 informant informants witness witnesses deponent deponents deceased dead alive living tenant tenants landlord
 landlords owner owners buyer buyers seller sellers vendor vendors trader traders supplier suppliers builder
 builders contractor contractors driver drivers rider riders cyclist cyclists pedestrian pedestrians passenger
 passengers worker workers employee employees employer employers manager managers principal principals teacher
 teachers student students doctor doctors nurse nurses patient patients labour labor service services employment
 job jobs post posts salary salaries wage wages pension pensions bonus termination dismissal dismissals suspension
 enquiry inquiry investigation report reports charge sheet sheets arrest arrests custody bail surety sureties
 conviction acquittal sentence sentences fine fines penalty penalties damages compensation restitution refund refunds
 recovery eviction ejectment partition share shares portion portions front rear water supply electricity drain
 drainage pipe pipes wire wires copper theft robbery burglary assault quarrel dispute disputes fight attack wounded
 cut wound head arm leg hand foot eye face neck body health centre center hospital hospitals clinic clinics
 treatment ambulance fire vehicle vehicles truck trucks bus buses car cars van vans scooter scooters motorcycle
 motorcycles cycle cycles bicycle bicycles valid invalid expired forged forgery fraud true false correct incorrect
 legal lawful unlawful written oral good bad old new young elder eldest big small large long short high low full
 empty open closed monthly yearly annual daily weekly final joint separate same whole municipal revenue criminal
 civil revenue personal public private local national temporary permanent necessary possible available unavailable
 present absent similar different various several certain particular general special common ordinary usual normal
 regular irregular immediate urgent pending decided filed issued served granted rejected dismissed allowed paid
 buy buys bought buying sell sells sold selling own owns owned owning work works worked working live lives lived
 living stay stays stayed staying marry marries married marrying deposed depose affirms affirmed thing things way ways
 fine
 say says said telling tell tells asked asking support supports supported supporting go goes went gone going come
 comes came coming get gets got gotten getting take takes took taken taking give gives gave given giving make makes
 made making write writes wrote written writing read reads reading send sends sent sending keep keeps kept keeping
 bring brings brought bringing carry carries carried carrying hold holds kept holding show shows showed shown
 showing see sees saw seen seeing hear hears heard hearing know knows knew known knowing think thinks thought
 thinking find finds found finding look looks looked looking want wants wanted wanting need needs needed needing
 use uses used using try tries tried trying call calls called calling
 unpaid dishonoured dishonored stopped closed opened started ended signed executed registered certified attested
 verified confirmed denied admitted claimed alleged stated submitted produced presented deposited returned sent
 received given taken brought carried kept held shown seen heard known found wanted needed used tried called named
 identified objected opposed refused agreed accepted offered owed refunded increased decreased collected deducted
 retained withheld retired resigned appointed directed ordered permitted refused caused suffered injured treated
 reported recorded arrested detained released sitting standing lying running driving riding hitting striking
 causing suffering injuring treating reporting recording all some any no not without within upon against under
 over between among across along beside behind beside during before after since until while because although
 meanwhile moreover furthermore nevertheless nonetheless consequently accordingly subsequently thereafter
 thereupon thereby eventually finally lastly firstly secondly thirdly additionally
 similarly likewise initially recently previously presently notwithstanding despite admittedly
 apparently allegedly undisputedly regardless
 though however therefore hence otherwise instead besides also too very quite rather almost nearly just only even
 still already yet never always often sometimes usually soon later now today tomorrow yesterday there here where
 when why how who whom whose which what whatever whoever whichever whenever wherever however
`.split(/\s+/u).filter((word) => word !== ''));

// Ordinary Hindi words, written for this detector, including the words that often stand before ने or beside a cue.
export const HINDI_WORD_LIST: ReadonlySet<string> = new Set(`
 नहीं में के है से और का की पर फिर इस यह करें लिए या एक पहले कोई नाम हैं अभी हो को जा जो हर तथ्य पृष्ठ सूची आप
 किसी कुछ इसलिए उसे तिथि शब्द भेजा दस्तावेज़ आपके आपका जोड़ें न्यायालय खंड तैयार सहेजा वह बाद भी रहा अनुच्छेद
 जाँचें प्रश्न अनुलग्नक गए आदेश क्या गई आवेदन दर्ज कम ही चरण पक्षकार तक इसे तो पक्ष करने जाता लिखें साइन रूप बंद
 इन विवरण संस्करण हुआ चुनें उत्तर दिखाएँ दिया पुष्टि ठीक संख्या हटाएँ कर बदल पंक्ति यहाँ इस्तेमाल तारीख इसी आपकी
 पुष्ट पूरा दूसरा सकते सेवा ये नीचे निर्णय दूसरे पढ़ा ने उसके लिखा पूर्वावलोकन सीमा साथ जाँचा काग़ज़ किया बाकी छोड़
 जाते कि ऊपर लें खाली केवल अपील आधार प्रारूप सवाल वापस वे रजिस्टर उसका होने जैसा लिखे संपादित दूसरी सकता आपने
 तिथियाँ अगली महीने पूरी सार अपने खोज अंश स्थगन तारीखें भेजने बीच वाले उस खाते हवाले सुनवाई बदलाव प्रति तथ्यों
 कानून मुकदमे पेज पक्षकारों निशान सहेजें जिस याचिका अंग्रेज़ी रहता जब शीर्षक किस अपनी शुरू आज दायर भूमिका सेट मान
 इन्हें था नंबर हुई सिंक खाता स्थान दें कहीं हिस्से उन्हें हवाला देखें अब जाएगा अक्षर अंक डायरी आगे लिखने देय काम
 संदर्भ सत्यापन करता जगह ज़िक्र जाता सारांश जवाब सकता हिस्सा दिख रद्द खोलें कनेक्शन दबाएँ दी बदलें वही छिपाएँ
 अंतरिम राहत खुला नया जैसे छोटा सुरक्षित अलग गई स्वयं चाहिए शपथ आकार देने मामला क्योंकि देखें पढ़ी ओर ज़रूरी नोटिस
 व्यक्ति वैसे रहे बात अधिकतम प्रविष्टि ऐसी वैकल्पिक पूर्व आवाज़ मानक हिंदी वाणी दिन लिखना समय रही समर्थन मिला
 रखा शपथपत्र पढ़े बाहर बिंदु भेजें हाशिया अधिक लिख इसके भेजे रखे लगाएँ प्राधिकार अक्षरों शपथकर्ता चालू कैसे नए
 वाद प्रकार उपलब्ध दोनों जाती पढ़ें जाँचने जाने अंतिम जोड़ी ऐसे प्रश्नों अन्य छिपाया मामले अधिवक्ता क्यों जाँचें
 बिना केस कैलेंडर कौन जानकारी भर ताज़ा मसौदों उपयोग द्वारा होकर विषय पिछला देवनागरी पते व्यंजन चिह्न देता कॉमा
 साधारण जोड़ने भाषा बदलने छिपाए ड्राफ़्ट शेष अनुमति जहाँ हवालों नतीजा देख बातें हस्ताक्षर वाला कार्यवाही ऐसा
 अनुवाद संलग्न पढ़ वैसा थे हटा पढ़ने उल्लेख जोड़ा समीक्षा जाँचे लिया अगले बार जिन कारण रखें भंडारण नज़ीरें संशोधन
 धारा परिणाम मिला अगला मैंने स्रोत बताने उसी वकील उसने बनने लागू माँगा हिन्दी रहते तालिका दो अंत पता बन लौटें
 मुख्य जिसे अनुच्छेदों चाहते बढ़ें भेजी कल लिखी उद्धरण विफल मिलाकर डिक्री फाइलिंग शीघ्र प्रतिस्थापन निषेधाज्ञा
 अंतर्निहित उनमें जाएँ दिए चुना सत्य प्रमाणित चेतावनियाँ चेतावनी सहेजे टकराव स्वीकृति बना उनके रिट नोट रहती
 समीक्षाएँ सुबह बजे ताकि शुल्क उसकी विरुद्ध करना जुड़ा हाशिए दाख़िल इंतज़ार इंच हाशियों लेआउट खंडों खोलकर
 प्रविष्टियाँ इनमें बदलता राशि रखना निर्देश मॉडल सत्र नामों कहता सहेजी जाँचा चुनौती खुले लिखते ध्वनि बनता स्वर
 लंबा छोटे दंड नुक़्ता दबाने स्टॉप पास प्रतिवादी मिली संग्रहीत व्यक्तिगत हुए कृपया मूल मिनट छूटा टाइप छोड़ें साफ़
 किसके विकल्प चुनी विविध विलंब क्षमा माँगी स्वीकृत रजिस्ट्री दोषों पेशी कहाँ हुईं पत्र मानों कभी अनुलग्नकों क्रम
 अंकन उससे अनुरोध चिह्नित प्रतीक्षा सामग्री जिससे आया उसमें थी हटाया हटाए जोड़े बनाएँ पहला लोड तय वाली चीज़ ले
 बारे छिपाएँ संकेत सारे चुकी गिनती साढ़े पाँच होगी अदालत संचालित करके प्रतियाँ परिसीमा एकपक्षीय प्रथम सा रुका
 मुकदमा आपसे हुआ रखी रखने अंतर्गत दूरी बाईं मिले अनुक्रमणिका नामित माँगें होती खोजें लेकर खोजने डालें बनाया
 प्रश्नोत्तर उपचार आवश्यक तात्कालिकता अधिकार मात्रा हलंत बड़ा अनुसार छोटी पूर्ण विराम नियम तुरंत पंक्तियाँ छापता
 याचिकाकर्ता रख हाथ रहने रोकें बोली करता बोलते सहेजते सहायता समाप्त वहाँ बजाय सभी प्रतिपाद्य ब्यौरा मिलता दावे
 बदलें बनी पन्ना जोड़ता बड़ी अस्थायी घटना जिन्हें संलग्नक पीछे छूट होना ज्ञान अतिदेय सप्ताह वर्तनी होता छपता जारी
 अंकों संख्याएँ अपठनीय अनुपलब्ध होते जाँचों पिछले अद्यतन टिक गईं प्रयोग बताता मौजूद प्रत्यर्थी अपना उपनाम इसका
 तुलना देखने छिपता खराब तरह पूछा बदला छपी पुस्तक कागज़ श्रेय विधि बहुत जाँची छूटे जाती मुक़दमे सहेजने हाँ संपत्ति
 अधिनियम प्रत्युत्तर पुनः द्वितीय विशेष लीगल दाख़िले अभिहिति अपास्त रोक तात्कालिक यदि फ़ील्ड इसमें कहें दफ़्तर
 मंज़ूर साइट देगा कहेगा यहीं रहेंगे पहुँच चौड़ाई ऊँचाई दाईं करनी पूछें बटन पैराग्राफ किए मिलीं चीज़ें जाएँगे बचती
 संक्षेप न्यायाधीश हटाना नवीनतम ट्रैकर निकालता पुराने छापती कहती मेल देती गड़बड़ काल्पनिक
 किरायेदार मालिक किराया मकान मकानों दुकान जमीन भूमि प्लॉट बिक्री विक्रेता खरीदार खरीदा रजिस्ट्री रसीद समझौता
 बेदखली कब्ज़ा वसूली बकाया टपकती छत मरम्मत आपूर्ति ट्रक बस कार स्कूटर साइकिल चालक महिला पुरुष आदमी औरत
 आरक्षी शिकायतकर्ता शिकायत दर्ज गिरफ्तार गिरफ्तारी आरोप चोरी डकैती मारपीट झगड़ा नाली घायल घटना दुर्घटना अस्पताल
 क्लिनिक इलाज चोट सिर पैर हाथ बीमा बीमाकर्ता पॉलिसी वाहन चेक बैंक खाता व्यक्ति नौकरी वेतन सेवा बहाली इस्तीफा
 प्रबंधक कंपनी परिवहन ड्राइवर मजदूर कारखाना पेंशन सड़क राजमार्ग पुल बाजार कॉलोनी शहर गाँव तहसील जिला
 पुलिस मजिस्ट्रेट आयुक्त पति पत्नी बेटा बेटी माता पिता पुत्र पुत्री भाई बहन विधवा वारिस गवाह साक्षी श्री
 श्रीमती आदेश नोटिस समन वारंट कर्मचारी सदस्य साझेदार फर्म व्यापारी आपूर्तिकर्ता ठेकेदार वकील अधिवक्ता
 न्यायाधीश मालिक किरायेदार कंपनी सरकार नगरपालिका समिति सोसायटी संस्था विभाग अधिकारी प्रधान सचिव निदेशक
 प्रबंधक प्रशिक्षक शिक्षक छात्र डॉक्टर नर्स रोगी दुकानदार ठेला रिक्शा टेंपो जीप बाइक मोटरसाइकिल पैदल यात्री
 सड़क मोड़ चौराहा गली मोहल्ला मकान मालिक किरायेदार पट्टा लीज बकाया किश्त अग्रिम जमा राशि मूल्य कीमत खर्च
 हर्जाना मुआवज़ा क्षतिपूर्ति भुगतान नकद उधार कर्ज़ ब्याज दर अवधि शर्त समय सीमा तारीख न्यायालय अदालत
 याचिका अपील रिट समीक्षा पुनरीक्षण नोटिस समन आदेश डिक्री फैसला निर्णय आदेश निर्देश प्रार्थना राहत स्थगन
 निषेधाज्ञा अंतरिम आदेश जमानत मुचलका गिरफ़्तारी हिरासत पुलिस थाना आरोपी अभियुक्त प्रतिवादी वादी याची
 प्रार्थी आवेदक अनावेदक अपीलार्थी प्रत्यर्थी शिकायतकर्ता गवाह साक्षी पीड़ित मृतक दोषी निर्दोष सज़ा दंड
 जुर्माना मुआवज़ा हर्जाना भरपाई वापसी बहाली सेवा नौकरी पद वेतन वेतनमान भत्ता पेंशन ग्रेच्युटी बोनस छंटनी
 बर्खास्तगी निलंबन जाँच पूछताछ रिपोर्ट आरोप पत्र चालान गवाही बयान कथन शपथ हलफनामा सत्यापन पुष्टि
 दस्तावेज़ कागज़ात रसीद रजिस्ट्री लेख दाखिला प्रविष्टि प्रति मूल अनुलग्नक संलग्नक सूची अनुक्रमणिका पृष्ठ
 पंक्ति अनुच्छेद खंड धारा उपधारा नियम विनियम अधिनियम संहिता विधि कानून वैध अवैध शून्य बातिल प्रवर्तनीय
 अनुबंध इकरारनामा समझौता विक्रय बिक्री क्रय खरीद कब्ज़ा स्वामित्व मालिकाना हिस्सा हिस्सेदारी बँटवारा
 विभाजन साझा संयुक्त भूमि प्लॉट मकान दुकान कमरा छत दीवार बाढ़ सीमा पड़ोसी सड़क गली नाली पानी बिजली
 किराया किरायेदार मकान मालिक बेदखली कब्ज़ा वसूली बकाया राशि जमा अग्रिम किश्त भुगतान चेक हुंडी वचन
 पत्र बैंक खाता शाखा लेनदेन हस्ताक्षर मुहर कंपनी फर्म साझेदारी व्यापार व्यवसाय लाभ हानि हिसाब बही
 बीमा पॉलिसी दावा प्रीमियम वाहन दुर्घटना घायल चोट इलाज अस्पताल क्लिनिक एम्बुलेंस सड़क राजमार्ग पुल
 यातायात पैदल साइकिल मोटरसाइकिल स्कूटर बस ट्रक कार जीप टैक्सी रिक्शा चालक मालिक बीमाकर्ता
 अपराध चोरी डकैती लूट ठगी धोखाधड़ी धोखा हत्या हमला मारपीट झगड़ा विवाद कहासुनी गाली धमकी आगज़नी
 तोड़फोड़ नुकसान घर परिवार पति पत्नी पुत्र पुत्री बेटा बेटी माता पिता भाई बहन दादा दादी चाचा चाची
 मामा मामी ससुर सास वर वधू रिश्तेदार संबंधी पड़ोसी मित्र साथी सहयोगी अभिभावक संरक्षक विधवा वारिस
 उत्तराधिकार वसीयत दान गिफ्ट वर्ष दिन महीना सप्ताह घंटा मिनट पल सुबह दोपहर शाम रात आज कल परसों
 यहाँ वहाँ जहाँ तब जब कब क्यों कैसे कहाँ कौन क्या जो जिस जिसने जिन्होंने जिन जिनको जिसको जिसे उसे उन्हें
 उसने उन्होंने मैंने हमने आपने तुमने इसने इन्होंने सबने मैं हम तुम आप वह वे यह ये उस उन इस इन अपना
 अपनी अपने अपने आप स्वयं खुद सभी सारे सारी सारा दोनों कई कुछ कोई हर प्रत्येक अलग अधिक कम बहुत थोड़ा
 ज़्यादा पूरा आधा थोड़े बड़े बड़ी बड़ा छोटे छोटी छोटा लंबे लंबी लंबा नए नई नया पुराने पुरानी पुराना अच्छा
 अच्छी अच्छे बुरा बुरी बुरे सही गलत सच झूठ साफ़ असली नकली पहला दूसरा तीसरा चौथा पाँचवाँ छठा सातवाँ
 आठवाँ नौवाँ दसवाँ अंतिम पिछले पिछला अगले अगला समय पहले बाद बाद में साथ साथ में बिना सिवाय केवल मात्र
 इसलिए क्योंकि किंतु परंतु लेकिन बल्कि फिर तो भी और भी कभी कभी हमेशा अक्सर शायद ज़रूर अवश्य फिर
 यहाँ वहाँ हाँ नहीं जी कृपया धन्यवाद साहब लड़का लड़की लड़के लड़कों बच्चा बच्ची बच्चे बच्चों गाड़ी गाड़ियाँ
 ट्रेन किसान मजदूर नगर परिषद पंचायत समाज सेवक शिक्षक छात्रा महिलाएँ पुरुषों लोग लोगों सदस्यों पक्षकारों
 गवाहों दुकानदारों कर्मचारियों अधिकारियों मालिकों किरायेदारों
`.split(/\s+/u).filter((word) => word !== '').map((word) => word.normalize('NFC')));

// Legal terms, courts, Acts, months, places the app knows, abbreviations and reference words that are not names.
const EXTRA_COMMON: ReadonlySet<string> = new Set(`
 heir heirs widow widower minor minors nominee nominees beneficiary beneficiaries claimant claimants deponent deponents defendant defendants plaintiff plaintiffs appellant appellants respondent respondents petitioner petitioners
 applicant applicants accused complainant informant witness witnesses tribunal tribunals forum forums bench judge judges magistrate magistrates subsection subsections statute statutes ordinance decree decrees suit
 suits revision writ writs summons warrant complaint rejoinder replication quash quashed quashing allowed dismissed rejected pending served issued passed payable rupees rupee inr rs compensation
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

export const HINDI_EXTRA: ReadonlySet<string> = new Set(`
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
`.split(/\s+/u).filter((word) => word !== '').map((word) => word.normalize('NFC')));

// Legal words the question leaves out, kept apart from the lists above because other readers use those. They count only
// with a capital letter (Latin) and only away from a hidden name: beside one they are asked about like any other word.
// A word that is also a person's name (Nigam, Liberty, Suraksha, Adalat, मंत्री, लोक and the like) never belongs here.
const LEGAL_WORDS: ReadonlySet<string> = new Set(`
 constitution constitutional clause proviso explanation preamble regulation regulations notification circular gazette
 governments states central parliament legislature assembly cabinet governor minister secretariat appellate caveat
 caveator judgments mandamus certiorari quo warranto habeas corpus judicata vires standi vakalatnama leave
 miscellaneous interlocutory anticipatory injunction prayers particulars status issues counter supplementary tax
 acquisition resettlement rehabilitation marriage matrimonial guardianship adoption waqf human narcotic drugs arms
 psychotropic substances rights fundamental duties directive principles natural equality freedom speech religion privacy
 reservation election elections reasonable arbitrary convenience irreparable larger attorney solicitor amicus curiae
 municipality cantonment development housing railway railways postal republic nation reserve memo memorandum probate
 title reference curative contempt execution execute recall restoration condonation delay impleadment amendment
 withdrawal substitution abatement inspection interrogatories discovery admission examination jurisdiction territorial
 pecuniary valuation stamps adhiniyam sabha zila parishad aadhaar chargesheet challan remand judicial legislative
 impugned ld backward classes commercial control maintenance custodial parole probation securitisation reconstruction
 financial assets enforcement ombudsman vigilance disciplinary provident fund award awards arbitral arbitrator
 conciliator mediator
 संविधान खंडपीठ पीठ आयोग अधिकरण न्यायाधिकरण प्राधिकरण मंत्रालय कलेक्टर जिलाधिकारी उपजिलाधिकारी थानाध्यक्ष निरीक्षक
 उपनिरीक्षक अधीक्षक रजिस्ट्रार पंजीयक अपीलकर्ता याचीगण वादीगण प्रतिवादीगण विपक्षीगण प्रत्यर्थीगण संसद विधानसभा राष्ट्रपति
 राज्यपाल मुख्यमंत्री महाधिवक्ता प्रशासन उपभोक्ता अभियोजक सरकारी प्राधिकारी बोर्ड विद्यालय उपनिबंधक रेलवे आयकर वक्फ
 पीड़िता अभियुक्तगण आरोपीगण वादिनी प्रतिवादिनी याचिनी आवेदिका परिवादिनी विवेचक विवेचना
`.split(/\s+/u).filter((word) => word !== '').map((word) => word.normalize('NFC')));
// Full titles whose single words can also be a person's name: left out only as a whole.
const FIXED_TITLES: readonly (readonly string[])[] = [
  'Bharatiya Nyaya Sanhita', 'Bharatiya Nagarik Suraksha Sanhita', 'Bharatiya Sakshya Adhiniyam',
  'Lok Adalat', 'Lok Sabha', 'Rajya Sabha', 'Nagar Nigam',
  'भारतीय न्याय संहिता', 'भारतीय नागरिक सुरक्षा संहिता', 'भारतीय साक्ष्य अधिनियम', 'लोक अदालत', 'लोक सभा', 'नगर निगम',
].map((title) => title.normalize('NFC').split(' '));
// A token of the app, a word, or the punctuation between them. The token branch keeps [[PARTY_1]] out of the words.
const TOKEN_OR_WORD = /\[\[PARTY_\d+\]\]|[\p{L}\p{M}]+/gu;
// Contact details and links are hidden elsewhere; their pieces are no possible name.
const CONTACT_OR_LINK = /[^\s<>()[\]']+@[^\s<>()[\]']+|https?:\/\/[^\s<>]+/gu;
const LATIN = /^[A-Za-z][A-Za-z'’]*$/u;
const DEVANAGARI = /^[\u0900-\u097F]+$/u;
const UPPER_WORD = /^[A-Z]{2,}$/u;
const HAS_SENTENCE_BREAK = /[!?…।\n\r]|[.](?:[\s"'”’)\]}┘]|$)/u;
const LATIN_CUE_BEFORE =
  /(?:^|[^\p{L}\p{M}])(?:(?:named|name[ \t]+is|called|son[ \t]+of|daughter[ \t]+of|wife[ \t]+of|heir[ \t]+is|witness|one|brother|sister)\b|shri\.?|smt\.?|mr\.?|mrs\.?|s\/o\.?|d\/o\.?|w\/o\.?)[ \t]*$/iu;
const HI_CUES: ReadonlySet<string> = new Set(
  ['श्री', 'श्रीमती', 'नामक', 'नाम', 'पुत्र', 'पुत्री', 'पत्नी', 'भाई', 'बहन', 'वारिस', 'गवाह'].map((w) => w.normalize('NFC')),
);
const HI_POSTPOSITIONS: ReadonlySet<string> = new Set(
  ['ने', 'को', 'का', 'की', 'के', 'से'].map((w) => w.normalize('NFC')),
);

export interface PossibleNameOptions {
  /** Words that are already hidden, in the register or part of a known name: never marked. */
  exclude?: Iterable<string>;
  /** Most names to return; default {@link MAX_POSSIBLE_NAME_MARKS}. */
  limit?: number;
  /** Also give a capitalised word at the start of a sentence that no word list holds. Used where the advocate is asked. */
  sentenceStarts?: boolean;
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

interface Token {
  raw: string;
  at: number;
  end: number;
  sentenceStart: boolean;
  party: boolean;
  letter: boolean;
  latin: boolean;
  devanagari: boolean;
}

const tokenize = (text: string): Token[] => {
  const out: Token[] = [];
  let lastEnd = 0;
  let started = false;
  for (const match of text.matchAll(TOKEN_OR_WORD)) {
    const raw = match[0];
    const at = match.index ?? 0;
    const end = at + raw.length;
    if (raw.startsWith('[[')) {
      out.push({ raw, at, end, sentenceStart: false, party: true, letter: false, latin: false, devanagari: false });
      lastEnd = end;
      started = true;
      continue;
    }
    const gap = text.slice(lastEnd, at);
    const sentenceStart = !started || HAS_SENTENCE_BREAK.test(gap);
    lastEnd = end;
    started = true;
    const latin = LATIN.test(raw);
    const devanagari = DEVANAGARI.test(raw);
    out.push({ raw, at, end, sentenceStart, party: false, letter: latin || devanagari, latin, devanagari });
  }
  return out;
};

const JOINED = /^[\s\u00a0-]*$/u;
/** True when tokens i and j follow each other with nothing but spaces or a hyphen between them. */
const joined = (text: string, left: Token | undefined, right: Token | undefined): boolean =>
  left !== undefined && right !== undefined && JOINED.test(text.slice(left.end, right.at));

/** The places of the words the question leaves out, unless one stands beside a name that is hidden already or directly
 *  after a word that introduces a person ("the witness named ..."). */
const legalPlaces = (text: string, tokens: readonly Token[], excluded: ReadonlySet<string>): Set<number> => {
  const places = new Set<number>();
  const hidden = (token: Token | undefined): boolean =>
    token !== undefined && (token.party || excluded.has(wordKey(token.raw)));
  const introduced = (from: number, to: number): boolean => {
    const first = tokens[from];
    if (first === undefined) return false;
    if (LATIN_CUE_BEFORE.test(text.slice(Math.max(0, first.at - 48), first.at))) return true;
    const before = tokens[from - 1];
    const after = tokens[to + 1];
    return (before !== undefined && HI_CUES.has(before.raw.normalize('NFC')) && joined(text, before, first))
      || (after !== undefined && after.raw.normalize('NFC') === 'नामक' && joined(text, tokens[to], after));
  };
  const free = (from: number, to: number): boolean =>
    !(hidden(tokens[from - 1]) && joined(text, tokens[from - 1], tokens[from]))
    && !(hidden(tokens[to + 1]) && joined(text, tokens[to], tokens[to + 1]))
    && !introduced(from, to);
  let askedUntil = -1;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === undefined || !token.letter) continue;
    const title = FIXED_TITLES.find((words) => words.every((word, k) =>
      tokens[i + k]?.raw.normalize('NFC') === word && (k === 0 || joined(text, tokens[i + k - 1], tokens[i + k]))));
    if (title !== undefined) {
      const last = i + title.length - 1;
      if (free(i, last)) title.forEach((_word, k) => places.add(i + k));
      // A person's name in the words of a title is asked about whole, its listed words too.
      else if (introduced(i, last)) askedUntil = Math.max(askedUntil, last);
    }
    const counts = token.latin ? /^\p{Lu}/u.test(token.raw) : true;
    if (i > askedUntil && counts && LEGAL_WORDS.has(wordKey(token.raw)) && free(i, i)) places.add(i);
  }
  return places;
};

// The word after a sentence-start candidate fits a name when it is is, was, has, had, son, daughter, wife, s/o, w/o,
// "and his/her", or a capitalised surname.
const nextFitsName = (text: string, token: Token, next: Token | undefined): boolean => {
  const after = text.slice(token.end, Math.min(text.length, token.end + 48));
  if (/^[ \t\r\n]+(?:is|was|has|had|son|daughter|wife)\b/iu.test(after)) return true;
  if (/^[ \t\r\n]+and[ \t\r\n]+(?:his|her)\b/iu.test(after)) return true;
  if (/^[ \t\r\n]+(?:s\/o|w\/o)\b/iu.test(after)) return true;
  if (next !== undefined && next.latin && next.raw.length >= 2 && /^\p{Lu}/u.test(next.raw)) return true;
  return false;
};

const isCueAdjacent = (text: string, from: number, to: number): boolean =>
  !HAS_SENTENCE_BREAK.test(text.slice(Math.min(from, to), Math.max(from, to)));

/**
 * The possible names in one text:
 * (a) Latin capitalised in mid-sentence is marked unless known (courts, Acts, months, places, legal terms, titles);
 * (b) Latin capitalised at a sentence start only when not in the word list and the next word fits a name, or the
 *     same word also occurs capitalised in mid-sentence;
 * (c) lower-case Latin only after a cue, for up to three following words, stopping at the first word in the list;
 * (d) Devanagari only beside a cue, or directly before ने (an agent) or another postposition when the same text gives
 *     the word as a person (it is beside a cue or before ने elsewhere). Still missed in Devanagari: a name that only
 *     appears as an object with को/का/की/के/से and never before ने or beside a cue, and a name joined to no cue whose
 *     sentence uses no ने (for example a subject with an intransitive verb).
 */
export function findPossibleNames(text: string, options: PossibleNameOptions = {}): PossibleNameResult {
  const limit = options.limit ?? MAX_POSSIBLE_NAME_MARKS;
  const excluded = options.exclude === undefined ? new Set<string>() : possibleNameExclusions(options.exclude);
  const empty: PossibleNameResult = { names: [], total: 0, more: 0 };
  if (typeof text !== 'string' || text === '') return empty;
  const contacts = text.includes('@') || text.includes('http') ? contactSpans(text) : [];
  const tokens = tokenize(text);
  const legal = legalPlaces(text, tokens, excluded);
  const count = tokens.length;
  const prevLetter = new Int32Array(count).fill(-1);
  const nextLetter = new Int32Array(count).fill(-1);
  let lastLetter = -1;
  for (let i = 0; i < count; i += 1) {
    const letter = tokens[i]?.letter === true;
    prevLetter[i] = letter ? lastLetter : -1;
    if (letter) lastLetter = i;
  }
  lastLetter = -1;
  for (let i = count - 1; i >= 0; i -= 1) {
    const letter = tokens[i]?.letter === true;
    nextLetter[i] = letter ? lastLetter : -1;
    if (letter) lastLetter = i;
  }
  // A capitalised Latin word that appears in mid-sentence anywhere in the text.
  const midCapKeys = new Set<string>();
  // A Devanagari word the text itself gives as a person: beside a cue or before ने.
  const personKeys = new Set<string>();
  for (let i = 0; i < count; i += 1) {
    const token = tokens[i];
    if (token === undefined || token.party || !token.letter || token.raw.length < 2) continue;
    if (inSpans(contacts, token.at, token.end) || UPPER_WORD.test(token.raw)) continue;
    if (token.latin) {
      if (!token.sentenceStart && /^\p{Lu}/u.test(token.raw)) midCapKeys.add(wordKey(token.raw));
      continue;
    }
    if (!token.devanagari) continue;
    const normal = token.raw.normalize('NFC');
    const prev = prevLetter[i] ?? -1;
    const next = nextLetter[i] ?? -1;
    const prevToken = prev >= 0 ? tokens[prev] : undefined;
    const nextToken = next >= 0 ? tokens[next] : undefined;
    const besideCue = (prevToken !== undefined
      && HI_CUES.has(prevToken.raw.normalize('NFC'))
      && isCueAdjacent(text, prevToken.end, token.at))
      || (nextToken !== undefined
        && HI_CUES.has(nextToken.raw.normalize('NFC'))
        && isCueAdjacent(text, token.end, nextToken.at));
    const beforeNe = nextToken !== undefined
      && nextToken.raw.normalize('NFC') === 'ने'
      && isCueAdjacent(text, token.end, nextToken.at);
    if (besideCue || beforeNe) personKeys.add(wordKey(normal));
  }
  const names: string[] = [];
  const seen = new Set<string>();
  let total = 0;
  let cueRemaining = 0;
  for (let i = 0; i < count; i += 1) {
    const token = tokens[i];
    if (token === undefined) continue;
    if (token.party) {
      cueRemaining = 0;
      continue;
    }
    if (token.raw.length < 2 || !isLetterWord(token.raw)) continue;
    if (inSpans(contacts, token.at, token.end)) continue;
    if (UPPER_WORD.test(token.raw)) continue;
    const raw = token.raw;
    const key = wordKey(raw);
    const known = legal.has(i) || excluded.has(key) || isExcludedWord(raw) || inWordList(raw);
    const isLatin = LATIN.test(raw);
    if (isLatin && LATIN_CUE_BEFORE.test(text.slice(Math.max(0, token.at - 48), token.at))) cueRemaining = 3;
    let mark = false;
    if (isLatin) {
      const lower = /^\p{Ll}/u.test(raw);
      const upper = /^\p{Lu}/u.test(raw);
      if (cueRemaining > 0) {
        if (known) cueRemaining = 0;
        else if (lower) {
          mark = true;
          cueRemaining -= 1;
        } else cueRemaining = 0;
      }
      if (!mark && !known && upper) {
        if (!token.sentenceStart) {
          // Rule (a): a capitalised Latin word in mid-sentence is marked unless known.
          mark = true;
        } else {
          // Rule (b): at a sentence start only when the next word fits a name or the word occurs mid-sentence capped.
          const nextIndex = nextLetter[i] ?? -1;
          const next = nextIndex >= 0 ? tokens[nextIndex] : undefined;
          mark = options.sentenceStarts === true || midCapKeys.has(key) || nextFitsName(text, token, next);
        }
      }
    } else if (token.devanagari) {
      cueRemaining = 0;
      if (!known) {
        const prev = prevLetter[i] ?? -1;
        const next = nextLetter[i] ?? -1;
        const prevToken = prev >= 0 ? tokens[prev] : undefined;
        const nextToken = next >= 0 ? tokens[next] : undefined;
        const prevCue = prevToken !== undefined
          && HI_CUES.has(prevToken.raw.normalize('NFC'))
          && isCueAdjacent(text, prevToken.end, token.at);
        const nextCue = nextToken !== undefined
          && HI_CUES.has(nextToken.raw.normalize('NFC'))
          && isCueAdjacent(text, token.end, nextToken.at);
        if (prevCue || nextCue) mark = true;
        else if (nextToken !== undefined && isCueAdjacent(text, token.end, nextToken.at)) {
          const nextRaw = nextToken.raw.normalize('NFC');
          if (nextRaw === 'ने') mark = true;
          else if (HI_POSTPOSITIONS.has(nextRaw) && personKeys.has(key)) mark = true;
        }
      }
    }
    if (!mark || seen.has(key)) continue;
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
    const found = findPossibleNames(text, { ...options, limit: Number.MAX_SAFE_INTEGER });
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

/** How many words the person-name question shows before "Show all". */
export const MAX_NAMES_SHOWN = 12;

/** The words the advocate said are no person's name, kept with the draft: each word as its key, always 'not_name'. */
export type NameAnswers = Readonly<Record<string, 'not_name'>>;

/** Reads the stored answers safely: only keys whose value is the known answer are kept. */
export function readNameAnswers(value: unknown): Record<string, 'not_name'> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .filter(([key, answer]) => key.trim() !== '' && answer === 'not_name')
    .map(([key]) => [wordKey(key), 'not_name' as const]));
}

/** The stored answers with these words added, or the same object when every one of them is answered already. */
export function withNotNames(answers: NameAnswers, words: readonly string[]): NameAnswers {
  const fresh = words.map(wordKey).filter((key) => key.trim() !== '' && !Object.hasOwn(answers, key));
  return fresh.length === 0 ? answers
    : Object.fromEntries([...Object.keys(answers), ...fresh].map((key) => [key, 'not_name' as const]));
}

/**
 * The body without the answers about words that its new text no longer holds, so a word the advocate deleted does not
 * stay in the draft. Only a change of the text drops an answer: the same text hands the same body back.
 */
export function withoutGoneNameAnswers<T extends object>(next: T, textBefore: string, textNow: string): T {
  const stored = (next as { nameAnswers?: unknown }).nameAnswers;
  if (stored === undefined || textBefore === textNow) return next;
  const answers = readNameAnswers(stored);
  const text = wordKey(textNow);
  const kept = Object.keys(answers).filter((key) =>
    new RegExp(`(?<![\\p{L}\\p{M}])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{M}])`, 'u').test(text));
  if (kept.length === Object.keys(answers).length) return next;
  const { nameAnswers: _gone, ...rest } = next as T & { nameAnswers?: unknown };
  return (kept.length === 0 ? rest
    : { ...rest, nameAnswers: Object.fromEntries(kept.map((key) => [key, 'not_name' as const])) }) as T;
}
