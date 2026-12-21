// Hand-written corpus of invented case facts, kept apart from the word lists so it measures the detector on text it
// was not built from. Every passage is newly written, 30 to 80 words, and every name is marked by hand.
export interface CorpusPassage {
  id: string;
  lang: 'en' | 'hi';
  matter: 'property' | 'tenancy' | 'accident' | 'cheque' | 'family' | 'service' | 'criminal';
  text: string;
  /** Every name word in the passage, as written. */
  names: string[];
  /** The single first names among them, whose recall is measured separately. */
  singleFirstNames: string[];
}

export const CORPUS: readonly CorpusPassage[] = [
  {
    id: 'en-01', lang: 'en', matter: 'property',
    text: 'The plaintiff Ramesh purchased the plot from Suresh under a sale deed dated 4 March 2019. The boundary wall stood near the wheat field. Later Suresh denied the sale and claimed the deed was forged. Ramesh produced the receipts and asked the court to restrain Suresh from selling the land.',
    names: ['Ramesh', 'Suresh'], singleFirstNames: ['Ramesh', 'Suresh'],
  },
  {
    id: 'en-02', lang: 'en', matter: 'tenancy',
    text: 'Sunita and her brother Anil live in the house owned by their aunt. The aunt let the shop to Anil in 2021 for monthly rent. Anil paid rent until June, then stopped. The aunt served a notice and filed an eviction suit. Sunita says the rent receipts were signed by Anil and not by her.',
    names: ['Sunita', 'Anil'], singleFirstNames: ['Sunita', 'Anil'],
  },
  {
    id: 'en-03', lang: 'en', matter: 'accident',
    text: 'On a rainy evening Farhan drove his truck along the highway and struck a scooter ridden by a girl. The girl suffered a broken leg and was taken to a hospital. Farhan reported the accident at the police station the next day. The insurer says Farhan was not holding a valid licence.',
    names: ['Farhan'], singleFirstNames: ['Farhan'],
  },
  {
    id: 'en-04', lang: 'en', matter: 'cheque',
    text: 'Vikram issued a cheque for ninety thousand rupees to Neha for building material. The bank returned the cheque unpaid because Vikram had stopped payment. Neha sent a notice through her advocate and later filed a complaint. Vikram claims the cheque was given only as a security for a loan.',
    names: ['Vikram', 'Neha'], singleFirstNames: ['Vikram', 'Neha'],
  },
  {
    id: 'en-05', lang: 'en', matter: 'family',
    text: 'Shalini and her husband filed a partition suit against his mother. The family owned two houses and a shop in the town. The mother said the shop belonged to her late husband. Shalini asked for a share of the rent collected from the shop. The court ordered a valuation.',
    names: ['Shalini'], singleFirstNames: ['Shalini'],
  },
  {
    id: 'en-06', lang: 'en', matter: 'service',
    text: 'Anil worked as a driver for the transport company for nine years. The manager Bharat dismissed him without notice and withheld his salary. Anil sent a demand notice and claimed reinstatement. Bharat says Anil resigned on his own and denies any dues. The labour court issued a notice to the company.',
    names: ['Anil', 'Bharat'], singleFirstNames: ['Anil', 'Bharat'],
  },
  {
    id: 'en-07', lang: 'en', matter: 'criminal',
    text: 'Rakesh was arrested for theft of copper wire from a warehouse. The complainant Prakash said he saw Rakesh near the gate at night. Rakesh denied the theft and said he was at home. The police filed a charge sheet against Rakesh and another accused.',
    names: ['Rakesh', 'Prakash'], singleFirstNames: ['Rakesh', 'Prakash'],
  },
  {
    id: 'en-08', lang: 'en', matter: 'property',
    text: 'The seller agreed to sell half of his agricultural land to Priya. Priya paid earnest money and the seller gave a receipt. Before the sale could be completed, the seller died and his son disputed the agreement. Priya filed a suit for specific performance against him.',
    names: ['Priya'], singleFirstNames: ['Priya'],
  },
  {
    id: 'en-09', lang: 'en', matter: 'tenancy',
    text: 'Meena rented a small room from Harish in the old market. She paid a deposit of ten thousand rupees. Harish asked Meena to vacate the room for his own use. Meena refused to leave and said she had no other place. Harish then filed a petition for ejectment.',
    names: ['Meena', 'Harish'], singleFirstNames: ['Meena', 'Harish'],
  },
  {
    id: 'en-10', lang: 'en', matter: 'cheque',
    text: 'On 12 July a trader signed a cheque in favour of Rita for twenty thousand rupees. Rita deposited the cheque in her account. The bank returned it with a note that the trader had closed the account. Rita sent a notice and filed a case under the cheque law. The trader offered to pay in instalments.',
    names: ['Rita'], singleFirstNames: ['Rita'],
  },
  {
    id: 'en-11', lang: 'en', matter: 'accident',
    text: 'A bus driven by a driver hit a cyclist named Arjun near the bus stand. Arjun was injured on his arm and was treated at a clinic. The driver fled from the spot and later surrendered at the police station. Arjun\'s father lodged a report against the driver.',
    names: ['Arjun'], singleFirstNames: ['Arjun'],
  },
  {
    id: 'en-12', lang: 'en', matter: 'family',
    text: 'The wife Neelam filed a maintenance petition for herself and her minor daughter against her husband Rajesh. Neelam said Rajesh had left the home and stopped paying any money. Rajesh replied that he had lost his job. The magistrate directed Rajesh to pay a monthly sum and asked both parties to appear again.',
    names: ['Neelam', 'Rajesh'], singleFirstNames: ['Neelam', 'Rajesh'],
  },
  {
    id: 'en-13', lang: 'en', matter: 'property',
    text: 'A partition dispute arose among three brothers over a house in the town. The eldest brother Mohan claimed the front portion. His brother said the house was bought with joint funds. Their sister supported her brother and produced old accounts. The court appointed a commissioner to inspect the house.',
    names: ['Mohan'], singleFirstNames: ['Mohan'],
  },
  {
    id: 'en-14', lang: 'en', matter: 'tenancy',
    text: 'The landlord Suresh served a notice on his tenant Pooja asking her to pay arrears of rent. Pooja replied that Suresh had failed to repair the leaking roof. She also claimed that the water supply was cut off. Suresh filed a suit for recovery of rent and possession of the shop.',
    names: ['Suresh', 'Pooja'], singleFirstNames: ['Suresh', 'Pooja'],
  },
  {
    id: 'en-15', lang: 'en', matter: 'criminal',
    text: 'At the police station the constable recorded the statement of the witness Sunil. Sunil said two men stopped his car on the highway and took his bag. He identified one man from a photograph. The constable sent the report to the magistrate and arrested the man the same night.',
    names: ['Sunil'], singleFirstNames: ['Sunil'],
  },
  {
    id: 'en-16', lang: 'en', matter: 'service',
    text: 'The teacher Nisha was dismissed from the school after a complaint by the principal Omkar. Nisha denied the charges and asked for an enquiry. The school said Nisha had been absent without leave. Nisha approached the tribunal and sought reinstatement with back wages.',
    names: ['Nisha', 'Omkar'], singleFirstNames: ['Nisha', 'Omkar'],
  },
  {
    id: 'en-17', lang: 'en', matter: 'cheque',
    text: 'A cheque signed by the firm\'s partner Ashok was presented at the bank by the supplier Nitin. The bank dishonoured the cheque for want of funds. Nitin sent a legal notice to Ashok and the firm. Ashok replied that the signature on the cheque was not his. Nitin filed a complaint before the magistrate.',
    names: ['Ashok', 'Nitin'], singleFirstNames: ['Ashok', 'Nitin'],
  },
  {
    id: 'en-18', lang: 'en', matter: 'accident',
    text: 'While crossing the road near the market, a boy named Tarun was hit by a motorcycle driven by a rider. Tarun suffered a head injury and was admitted to a hospital. The rider did not stop and drove away. Tarun\'s mother lodged a complaint with the police the next morning.',
    names: ['Tarun'], singleFirstNames: ['Tarun'],
  },
  {
    id: 'en-19', lang: 'en', matter: 'family',
    text: 'The widow Kamla claimed a share in the house of her late husband. Her son Gopal opposed the claim and said the house belonged to him alone. Kamla produced the marriage certificate and old tax receipts. The court directed Gopal to file a written statement.',
    names: ['Kamla', 'Gopal'], singleFirstNames: ['Kamla', 'Gopal'],
  },
  {
    id: 'en-20', lang: 'en', matter: 'property',
    text: 'In 2018 the buyer Deepa paid the full price for a flat in the new colony. The builder delayed possession for two years. Deepa served a notice asking the builder to hand over the flat or refund the money. The builder offered a different flat in another building. Deepa refused and filed a consumer complaint.',
    names: ['Deepa'], singleFirstNames: ['Deepa'],
  },
  {
    id: 'en-21', lang: 'en', matter: 'tenancy',
    text: 'The tenant Farid ran a small bakery in the shop owned by Sudha. Sudha increased the rent and Farid objected to the increase. Sudha sent a notice ending the tenancy and asked Farid to vacate. Farid said the notice was short and did not state the correct reason.',
    names: ['Farid', 'Sudha'], singleFirstNames: ['Farid', 'Sudha'],
  },
  {
    id: 'en-22', lang: 'en', matter: 'criminal',
    text: 'The police arrested Salim for assaulting a neighbour during a quarrel over a drain. The neighbour was treated at the health centre for a cut on his head. Salim said the neighbour attacked him first with a stick. The investigating officer recorded statements of both men and produced Salim before the court.',
    names: ['Salim'], singleFirstNames: ['Salim'],
  },
  {
    id: 'en-23', lang: 'en', matter: 'service',
    text: 'The worker Ramesh served the factory for twelve years and was retired without a pension. He wrote to the manager Prakash asking for his pension papers. Prakash did not reply for six months. Ramesh then filed a writ petition in the High Court and asked for payment of his dues.',
    names: ['Ramesh', 'Prakash'], singleFirstNames: ['Ramesh', 'Prakash'],
  },
  {
    id: 'en-24', lang: 'en', matter: 'cheque',
    text: 'A promissory note and a cheque for fifty thousand rupees were given by a trader to his friend Bina. Bina presented the cheque but the bank returned it unpaid. Bina sent a demand notice and filed a complaint. The trader said the cheque was a gift and not against any debt.',
    names: ['Bina'], singleFirstNames: ['Bina'],
  },
  {
    id: 'en-25', lang: 'en', matter: 'accident',
    text: 'The truck owner insured his vehicle with a company. The driver caused an accident on the bridge and injured a pedestrian named Lata. Lata filed a claim before the tribunal for compensation. The company said the driver had no valid licence and denied the claim.',
    names: ['Lata'], singleFirstNames: ['Lata'],
  },
  {
    id: 'hi-01', lang: 'hi', matter: 'property',
    text: 'रमेश ने एक प्लॉट खरीदा और उसे दस लाख रुपये दिए। बिक्री का रजिस्ट्री दस्तावेज़ तैयार हुआ। बाद में विक्रेता ने रजिस्ट्री से इनकार किया और कहा कि उसने कोई समझौता नहीं किया। रमेश ने अदालत में वाद दायर किया और दस्तावेज़ की प्रति लगाई।',
    names: ['रमेश'], singleFirstNames: ['रमेश'],
  },
  {
    id: 'hi-02', lang: 'hi', matter: 'tenancy',
    text: 'श्रीमती सुनीता और उनके भाई अनिल पुराने मकान में रहते हैं। मकान के मालिक ने अनिल को एक दुकान किराए पर दी। अनिल ने छह महीने तक किराया दिया और फिर देना बंद कर दिया। मालिक ने नोटिस भेजा और बेदखली का मुकदमा दायर किया।',
    names: ['सुनीता', 'अनिल'], singleFirstNames: ['सुनीता', 'अनिल'],
  },
  {
    id: 'hi-03', lang: 'hi', matter: 'accident',
    text: 'एक तेज़ रफ़्तार ट्रक ने सड़क किनारे खड़ी स्कूटर को टक्कर मारी। स्कूटर चला रही महिला के पैर में गंभीर चोट आई और उसे अस्पताल ले जाया गया। ट्रक चालक फरहान ने वाहन रोका नहीं और भाग गया। महिला ने पुलिस में शिकायत दर्ज कराई।',
    names: ['फरहान'], singleFirstNames: ['फरहान'],
  },
  {
    id: 'hi-04', lang: 'hi', matter: 'cheque',
    text: 'विक्रम ने नेहा को नब्बे हज़ार रुपये का एक चेक दिया। बैंक ने चेक का भुगतान करने से इनकार कर दिया और लिखा कि खाते में पर्याप्त राशि नहीं थी। नेहा ने वकील के माध्यम से नोटिस भेजा। विक्रम ने कहा कि चेक केवल सुरक्षा के लिए दिया गया था।',
    names: ['विक्रम', 'नेहा'], singleFirstNames: ['विक्रम', 'नेहा'],
  },
  {
    id: 'hi-05', lang: 'hi', matter: 'family',
    text: 'शालिनी ने अपने पति पर घरेलू हिंसा की शिकायत दर्ज की। पति ने आरोपों से इनकार किया और कहा कि उनके बीच केवल पैसों का विवाद है। शालिनी ने अदालत से संरक्षण का आदेश माँगा। अदालत ने दोनों पक्षों को सुनवाई की तारीख बताई।',
    names: ['शालिनी'], singleFirstNames: ['शालिनी'],
  },
  {
    id: 'hi-06', lang: 'hi', matter: 'service',
    text: 'अनिल एक परिवहन कंपनी में नौ साल तक ड्राइवर रहा। प्रबंधक ने उसे बिना नोटिस नौकरी से हटा दिया और वेतन रोक लिया। प्रबंधक ने कहा कि अनिल ने स्वयं इस्तीफा दिया था। अनिल ने श्रम न्यायालय में याचिका दायर की और बहाली की माँग की।',
    names: ['अनिल'], singleFirstNames: ['अनिल'],
  },
  {
    id: 'hi-07', lang: 'hi', matter: 'criminal',
    text: 'राकेश को एक गोदाम से तांबे के तार चोरी के आरोप में गिरफ्तार किया गया। शिकायतकर्ता ने कहा कि उसने राकेश को रात में गेट के पास देखा। राकेश ने चोरी से इनकार किया और कहा कि वह घर पर था। पुलिस ने राकेश के खिलाफ आरोप पत्र दाखिल किया।',
    names: ['राकेश'], singleFirstNames: ['राकेश'],
  },
  {
    id: 'hi-08', lang: 'hi', matter: 'property',
    text: 'विक्रेता ने अपनी कृषि भूमि का आधा हिस्सा प्रिया को बेचने का समझौता किया। प्रिया ने बयाना राशि दी और विक्रेता ने रसीद लिखी। बिक्री पूरी होने से पहले विक्रेता की मृत्यु हो गई। प्रिया ने विशिष्ट पालन के लिए वाद दायर किया।',
    names: ['प्रिया'], singleFirstNames: ['प्रिया'],
  },
  {
    id: 'hi-09', lang: 'hi', matter: 'tenancy',
    text: 'मीना ने पुराने बाजार में मकान मालिक से एक छोटा कमरा किराए पर लिया। उसने दस हज़ार रुपये जमा राशि के रूप में दिए। मालिक ने मीना से कमरा अपने बेटे के लिए खाली करने को कहा। मीना ने मना कर दिया और कहा कि उसके पास दूसरी जगह नहीं है। मालिक ने बेदखली की याचिका दायर की।',
    names: ['मीना'], singleFirstNames: ['मीना'],
  },
  {
    id: 'hi-10', lang: 'hi', matter: 'cheque',
    text: 'एक व्यक्ति ने बारह जुलाई को रीता के नाम का बीस हज़ार रुपये का चेक हस्ताक्षरित किया। रीता ने चेक अपने खाते में जमा किया। बैंक ने चेक यह कहकर लौटा दिया कि खाता बंद हो चुका था। रीता ने नोटिस भेजा और मामला दर्ज कराया।',
    names: ['रीता'], singleFirstNames: ['रीता'],
  },
  {
    id: 'hi-11', lang: 'hi', matter: 'accident',
    text: 'एक बस ने बस स्टैंड के पास साइकिल चला रहे अर्जुन को टक्कर मारी। अर्जुन के सिर में चोट आई और उसे क्लिनिक में इलाज दिया गया। चालक ने वाहन नहीं रोका और बाद में थाने में आत्मसमर्पण किया। अर्जुन ने पुलिस में शिकायत दर्ज कराई।',
    names: ['अर्जुन'], singleFirstNames: ['अर्जुन'],
  },
  {
    id: 'hi-12', lang: 'hi', matter: 'family',
    text: 'पत्नी नीलम ने अपने और अपनी नाबालिग बेटी के लिए गुज़र-बसर का दावा पति के खिलाफ दायर किया। नीलम ने कहा कि पति ने घर छोड़ दिया और कोई पैसा देना बंद कर दिया। मजिस्ट्रेट ने पति को हर महीने राशि देने का आदेश दिया।',
    names: ['नीलम'], singleFirstNames: ['नीलम'],
  },
  {
    id: 'hi-13', lang: 'hi', matter: 'property',
    text: 'तीन भाइयों के बीच शहर के एक मकान पर बँटवारे का विवाद था। सबसे बड़े भाई मोहन ने अगले हिस्से पर दावा किया। उसके भाई ने कहा कि मकान संयुक्त पैसे से खरीदा गया था। दोनों ने पुराने हिसाब-किताब अदालत में पेश किए। अदालत ने मकान की जाँच के लिए आयुक्त नियुक्त किया।',
    names: ['मोहन'], singleFirstNames: ['मोहन'],
  },
  {
    id: 'hi-14', lang: 'hi', matter: 'tenancy',
    text: 'मकान मालिक सुरेश ने अपने किरायेदार को किराए की बकाया राशि चुकाने का नोटिस भेजा। किरायेदार ने जवाब दिया कि सुरेश ने टपकती छत की मरम्मत नहीं कराई। उसने यह भी कहा कि पानी की आपूर्ति बंद कर दी गई थी। सुरेश ने किराए की वसूली और दुकान का कब्ज़ा माँगने के लिए वाद दायर किया।',
    names: ['सुरेश'], singleFirstNames: ['सुरेश'],
  },
  {
    id: 'hi-15', lang: 'hi', matter: 'criminal',
    text: 'थाने में आरक्षी ने गवाह सुनील का बयान दर्ज किया। सुनील ने कहा कि दो आदमी उसकी कार राजमार्ग पर रोककर उसका बैग ले गए। उसने फोटो से एक आदमी को पहचाना। आरक्षी ने रिपोर्ट मजिस्ट्रेट को भेजी और उसी रात उस आदमी को गिरफ्तार किया।',
    names: ['सुनील'], singleFirstNames: ['सुनील'],
  },
];
