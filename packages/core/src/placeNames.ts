// The bare place names a party description may give without an address word: only the district towns of Uttar
// Pradesh and the capitals and High Court seats of India (with their benches), in English and Hindi. A description
// names an address by one of these, or by an address word, a PIN code or a number; no other city is listed here.
export const PLACE_NAMES: readonly string[] = [
  // Uttar Pradesh: district towns (with the headquarters town where it differs) and older names.
  'Agra', 'Aligarh', 'Ambedkar Nagar', 'Akbarpur', 'Amethi', 'Gauriganj', 'Amroha', 'Auraiya', 'Ayodhya', 'Faizabad',
  'Azamgarh', 'Baghpat', 'Bahraich', 'Ballia', 'Balrampur', 'Banda', 'Barabanki', 'Bareilly', 'Basti', 'Bhadohi',
  'Gyanpur', 'Bijnor', 'Budaun', 'Badaun', 'Bulandshahr', 'Chandauli', 'Chitrakoot', 'Karwi', 'Deoria', 'Etah',
  'Etawah', 'Farrukhabad', 'Fatehpur', 'Firozabad', 'Gautam Buddha Nagar', 'Noida', 'Ghaziabad', 'Ghazipur', 'Gonda',
  'Gorakhpur', 'Hamirpur', 'Hapur', 'Hardoi', 'Hathras', 'Jalaun', 'Orai', 'Jaunpur', 'Jhansi', 'Kannauj',
  'Kanpur Dehat', 'Kanpur Nagar', 'Kanpur', 'Kasganj', 'Kaushambi', 'Manjhanpur', 'Kushinagar', 'Padrauna',
  'Lakhimpur Kheri', 'Lakhimpur', 'Kheri', 'Lalitpur', 'Lucknow', 'Maharajganj', 'Mahoba', 'Mainpuri', 'Mathura',
  'Mau', 'Meerut', 'Mirzapur', 'Moradabad', 'Muzaffarnagar', 'Pilibhit', 'Pratapgarh', 'Prayagraj', 'Allahabad',
  'Rae Bareli', 'Raebareli', 'Rampur', 'Saharanpur', 'Sambhal', 'Sant Kabir Nagar', 'Khalilabad', 'Shahjahanpur',
  'Shamli', 'Shravasti', 'Bhinga', 'Siddharthnagar', 'Naugarh', 'Sitapur', 'Sonbhadra', 'Robertsganj', 'Sultanpur',
  'Unnao', 'Varanasi',
  // Uttar Pradesh: the same, in Hindi.
  'आगरा', 'अलीगढ़', 'अंबेडकर नगर', 'अकबरपुर', 'अमेठी', 'गौरीगंज', 'अमरोहा', 'औरैया', 'अयोध्या', 'फैजाबाद', 'आज़मगढ़',
  'आजमगढ़', 'बागपत', 'बहराइच', 'बलिया', 'बलरामपुर', 'बांदा', 'बाराबंकी', 'बरेली', 'बस्ती', 'भदोही', 'ज्ञानपुर', 'बिजनौर',
  'बदायूँ', 'बुलंदशहर', 'चंदौली', 'चित्रकूट', 'करवी', 'देवरिया', 'एटा', 'इटावा', 'फर्रुखाबाद', 'फतेहपुर', 'फिरोजाबाद',
  'गौतम बुद्ध नगर', 'नोएडा', 'गाजियाबाद', 'गाज़ीपुर', 'गाजीपुर', 'गोंडा', 'गोरखपुर', 'हमीरपुर', 'हापुड़', 'हरदोई',
  'हाथरस', 'जालौन', 'उरई', 'जौनपुर', 'झांसी', 'झाँसी', 'कन्नौज', 'कानपुर देहात', 'कानपुर नगर', 'कानपुर', 'कासगंज',
  'कौशांबी', 'मंझनपुर', 'कुशीनगर', 'पडरौना', 'लखीमपुर खीरी', 'लखीमपुर', 'खीरी', 'ललितपुर', 'लखनऊ', 'महराजगंज', 'महोबा',
  'मैनपुरी', 'मथुरा', 'मऊ', 'मेरठ', 'मिर्जापुर', 'मुरादाबाद', 'मुजफ्फरनगर', 'पीलीभीत', 'प्रतापगढ़', 'प्रयागराज',
  'इलाहाबाद', 'रायबरेली', 'रामपुर', 'सहारनपुर', 'संभल', 'संत कबीर नगर', 'खलीलाबाद', 'शाहजहांपुर', 'शामली', 'श्रावस्ती',
  'भिनगा', 'सिद्धार्थनगर', 'नौगढ़', 'सीतापुर', 'सोनभद्र', 'राबर्ट्सगंज', 'सुल्तानपुर', 'उन्नाव', 'वाराणसी',
  // State capitals and the capitals of Union Territories.
  'Agartala', 'Aizawl', 'Amaravati', 'Bengaluru', 'Bangalore', 'Bhopal', 'Bhubaneswar', 'Chandigarh', 'Chennai',
  'Dehradun', 'Delhi', 'New Delhi', 'Dispur', 'Gandhinagar', 'Gangtok', 'Hyderabad', 'Imphal', 'Itanagar', 'Jaipur',
  'Kohima', 'Kolkata', 'Mumbai', 'Panaji', 'Patna', 'Raipur', 'Ranchi', 'Shillong', 'Shimla', 'Srinagar', 'Jammu',
  'Puducherry', 'Pondicherry', 'Port Blair', 'Kavaratti', 'Leh', 'Silvassa', 'Daman', 'Diu',
  'Thiruvananthapuram', 'त्रिवेंद्रम', 'तिरुवनंतपुरम',
  // District towns named in the review beside the capitals: Bikaner (Rajasthan) and Haridwar (Uttarakhand).
  'Bikaner', 'बीकानेर', 'Haridwar', 'हरिद्वार',
  // Haryana: the National Capital Region cities and the district towns, English and Hindi.
  'Gurugram', 'Gurgaon', 'गुरुग्राम', 'गुड़गाँव', 'गुड़गांव', 'Faridabad', 'फरीदाबाद', 'Sonipat', 'Sonepat', 'सोनीपत',
  'Panipat', 'पानीपत', 'Rohtak', 'रोहतक', 'Bahadurgarh', 'बहादुरगढ़', 'Rewari', 'रेवाड़ी', 'Jhajjar', 'झज्जर',
  'Manesar', 'मानेसर', 'Ambala', 'अंबाला', 'Karnal', 'करनाल', 'Hisar', 'हिसार', 'Sirsa', 'सिरसा', 'Bhiwani', 'भिवानी',
  'Jind', 'जींद', 'Kaithal', 'कैथल', 'Kurukshetra', 'कुरुक्षेत्र', 'Palwal', 'पलवल', 'Nuh', 'नूह', 'Fatehabad', 'फतेहाबाद',
  'Mahendragarh', 'महेंद्रगढ़', 'Charkhi Dadri', 'चरखी दादरी', 'Yamunanagar', 'यमुनानगर',
  'अगरतला', 'आइजोल', 'अमरावती', 'बेंगलुरु', 'बेंगलूर', 'बैंगलोर', 'भोपाल', 'भुवनेश्वर', 'चंडीगढ़', 'चेन्नई', 'देहरादून',
  'दिल्ली', 'नई दिल्ली', 'दिसपुर', 'गांधीनगर', 'गंगटोक', 'हैदराबाद', 'इंफाल', 'ईटानगर', 'जयपुर', 'कोहिमा', 'कोलकाता',
  'मुंबई', 'मुम्बई', 'पणजी', 'पटना', 'रायपुर', 'रांची', 'शिलांग', 'शिमला', 'श्रीनगर', 'जम्मू', 'पुदुचेरी', 'पांडिचेरी',
  'पोर्ट ब्लेयर', 'कवरत्ती', 'लेह', 'सिलवासा', 'दमन', 'दीव',
  // The seats and benches of the High Courts.
  'Allahabad', 'Prayagraj', 'Lucknow', 'Mumbai', 'Nagpur', 'Aurangabad', 'Panaji', 'Amaravati', 'Kolkata', 'Bilaspur',
  'New Delhi', 'Guwahati', 'Itanagar', 'Kohima', 'Aizawl', 'Imphal', 'Ahmedabad', 'Shimla', 'Srinagar', 'Jammu',
  'Ranchi', 'Bengaluru', 'Dharwad', 'Hubballi', 'Kalaburagi', 'Mangaluru', 'Mysuru', 'Mysore', 'Kochi', 'Cochin',
  'Ernakulam', 'Jabalpur', 'Gwalior', 'Indore', 'Chennai', 'Madurai', 'Imphal', 'Shillong', 'Cuttack', 'Patna',
  'Chandigarh', 'Jodhpur', 'Jaipur', 'Gangtok', 'Hyderabad', 'Agartala', 'Nainital',
  'इलाहाबाद', 'प्रयागराज', 'लखनऊ', 'मुंबई', 'नागपुर', 'औरंगाबाद', 'पणजी', 'अमरावती', 'कोलकाता', 'बिलासपुर', 'नई दिल्ली',
  'गुवाहाटी', 'ईटानगर', 'कोहिमा', 'आइजोल', 'इंफाल', 'अहमदाबाद', 'शिमला', 'श्रीनगर', 'जम्मू', 'रांची', 'बेंगलुरु', 'धारवाड़',
  'हुब्बल्ली', 'कलबुर्गी', 'मंगलुरु', 'मैसूर', 'कोच्चि', 'एर्नाकुलम', 'जबलपुर', 'ग्वालियर', 'इंदौर', 'चेन्नई', 'मदुरै',
  'शिलांग', 'कटक', 'पटना', 'चंडीगढ़', 'जोधपुर', 'जयपुर', 'गंगटोक', 'हैदराबाद', 'अगरतला', 'नैनीताल',
];
