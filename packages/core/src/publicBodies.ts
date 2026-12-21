// One shared list of the words an Indian public body's name may hold: states, union territories and major cities,
// office words, the words of public-sector undertakings and the common public-sector bank and insurer names. The
// register mask (masking.ts, a name written behind "through") and the document-type answer preview
// (apps/web/src/drafting/docAnswerNames.ts) both read it, so the two paths cannot drift apart.
// The list is written for this project. In a run that holds an office word, any word outside it is read as a
// person's name, so "Ramesh Kelvar Trust" and "Sunita Dorawat Company" stay hidden.

// Single-word states, union territories and major cities ("Punjab National Bank", "Bank of Baroda").
export const PUBLIC_PLACES: ReadonlySet<string> = new Set(`
  andhra pradesh arunachal assam bihar chhattisgarh goa gujarat haryana himachal jharkhand karnataka kerala madhya
  maharashtra manipur meghalaya mizoram nagaland odisha orissa punjab rajasthan sikkim tamil nadu telangana tripura
  uttar uttarakhand bengal delhi chandigarh jammu kashmir ladakh lakshadweep puducherry pondicherry andaman nicobar
  dadra haveli daman diu mumbai bombay kolkata calcutta chennai madras bengaluru bangalore hyderabad ahmedabad pune
  surat jaipur lucknow kanpur nagpur indore thane bhopal visakhapatnam patna vadodara baroda ghaziabad ludhiana agra
  nashik faridabad meerut rajkot varanasi srinagar amritsar prayagraj allahabad ranchi coimbatore jabalpur gwalior
  vijayawada jodhpur madurai raipur kota canara guwahati solapur bareilly noida gurugram gurgaon aurangabad mysuru
  mysore thiruvananthapuram kochi cochin ernakulam dehradun shimla panaji imphal shillong aizawl kohima gangtok
  agartala itanagar dispur bhubaneswar cuttack blair kavaratti new old greater hubballi belagavi mangaluru
  tiruchirappalli tirupati warangal guntur nellore kollam thrissur kottayam ujjain bilaspur durg bhilai jamshedpur
  dhanbad bokaro rourkela puri berhampur salem erode vellore tirunelveli kurnool rajahmundry kakinada anantapur
  karimnagar nizamabad khammam mohali panipat rohtak hisar karnal sonipat aligarh moradabad saharanpur
  muzaffarnagar jhansi mathura ayodhya gorakhpur faizabad basti sultanpur unnao etawah firozabad nainital
`.trim().split(/\s+/u));

// States and cities written in two words, which the name check reads as a first name and a surname.
export const KNOWN_PUBLIC_PLACE_PHRASES: ReadonlySet<string> = new Set(['andhra pradesh', 'arunachal pradesh',
  'himachal pradesh', 'madhya pradesh', 'uttar pradesh', 'tamil nadu', 'west bengal', 'new delhi', 'old delhi',
  'greater noida', 'greater mumbai', 'navi mumbai', 'port blair', 'andaman nicobar', 'dadra nagar haveli',
  'daman diu']);

// Words a public body's name may hold: offices, qualifiers, public-sector undertakings, banks and insurers.
export const PUBLIC_BODY_WORDS: ReadonlySet<string> = new Set([
  ...PUBLIC_PLACES,
  // Offices and bodies.
  'union', 'india', 'indian', 'bharat', 'hindustan', 'state', 'states', 'government', 'govt', 'ministry',
  'department', 'deptt', 'dept', 'directorate', 'office', 'officer', 'board', 'boards', 'corporation',
  'corporations', 'company', 'companies', 'limited', 'ltd', 'liability', 'llp', 'pvt', 'private', 'university',
  'college', 'school', 'institution', 'institute', 'committee', 'committees', 'commission', 'commissions',
  'commissioner', 'council', 'councils', 'authority', 'authorities', 'municipal', 'municipality', 'panchayat',
  'panchayati', 'parishad', 'sabha', 'samiti', 'society', 'societies', 'trust', 'trusts', 'bank', 'banks',
  'police', 'bar', 'association', 'associations', 'federation', 'board', 'nigam', 'nagar', 'tehsil',
  // Qualifiers and connectors.
  'of', 'the', 'and', 'for', 'at', 'in', 'on', 'to', 'by', 'new', 'old', 'greater', 'reserve', 'central',
  'national', 'regional', 'zonal', 'district', 'division', 'divisional', 'circle', 'branch', 'north', 'south',
  'east', 'west', 'northern', 'southern', 'eastern', 'western', 'public', 'general', 'united', 'oriental',
  'syndicate', 'overseas', 'sind', 'dena', 'vijaya', 'commercial', 'mercantile',
  // Public-sector bank and insurer names.
  'baroda', 'canara', 'nainital', 'hdfc', 'icici', 'axis', 'kotak', 'idbi', 'uco', 'indusind', 'federal', 'karur',
  'dhanlaxmi', 'dhanalakshmi', 'bandhan', 'rbl', 'assurance', 'insurance', 'insurer', 'insurers', 'life',
  // Words of public undertakings, commissions and boards.
  'development', 'power', 'jal', 'vidyut', 'vitran', 'transmission', 'distribution', 'energy', 'oil', 'gas',
  'petroleum', 'petro', 'natural', 'thermal', 'hydro', 'nuclear', 'atomic', 'heavy', 'electricals', 'steel', 'coal',
  'mining', 'minerals', 'metals', 'aluminium', 'copper', 'cement', 'fertilizers', 'chemicals', 'textiles', 'food',
  'bureau', 'investigation', 'enforcement', 'grid', 'road', 'roads', 'roadway', 'roadways', 'highway', 'highways',
  'transport', 'rail', 'railways', 'railway', 'metro', 'air', 'airport', 'airports', 'port', 'ports', 'shipping',
  'inland', 'waterways', 'water', 'housing', 'industrial', 'industry', 'industries', 'commerce', 'trade', 'tax',
  'taxes', 'income', 'customs', 'goods', 'services', 'corporate', 'consumer', 'legal', 'legislative',
  'parliamentary', 'election', 'electoral', 'audit', 'accounts', 'planning', 'statistics', 'programme',
  'implementation', 'external', 'internal', 'home', 'affairs', 'defence', 'defense', 'finance', 'revenue', 'works',
  'irrigation', 'agriculture', 'cooperative', 'rural', 'urban', 'education', 'basic', 'secondary', 'higher',
  'technical', 'medical', 'health', 'family', 'welfare', 'shiksha', 'personnel', 'labour', 'labor', 'forest',
  'excise', 'civil', 'supplies', 'law', 'justice', 'information', 'technology', 'science', 'scientific',
  'research', 'human', 'rights', 'women', 'child', 'children', 'social', 'tribal', 'scheduled', 'castes', 'tribes',
  'environment', 'climate', 'renewable', 'sanitation', 'drinking', 'swachh', 'minority', 'minorities', 'backward',
  'classes', 'disability', 'disabilities', 'disabled', 'empowerment', 'employment', 'skill', 'entrepreneurship',
  'micro', 'small', 'medium', 'enterprises', 'culture', 'tourism', 'youth', 'sports', 'broadcasting', 'mining',
  // Statute and forum words, so a body named with one stays in clear.
  'act', 'acts', 'code', 'codes', 'rule', 'rules', 'order', 'orders', 'section', 'sections', 'regulation',
  'regulations', 'schedule', 'article', 'tribunal', 'tribunals', 'court', 'courts', 'bench', 'judge', 'high',
  'supreme', 'sessions',
]);

/**
 * True when the word at `index` may stand in a public body's name. "Nigam" is a common surname, so it is accepted
 * only after "nagar" or a place ("Nagar Nigam", "Uttar Pradesh Rajya Vidyut Nigam" is not matched: it is hidden).
 */
export const publicBodyWordAt = (words: readonly string[], index: number): boolean => {
  const word = words[index] ?? '';
  if (word === 'nigam') {
    const before = words[index - 1];
    return before !== undefined && (before === 'nagar' || PUBLIC_PLACES.has(before));
  }
  return PUBLIC_BODY_WORDS.has(word);
};

/** True when every word of the run may stand in a public body's name (and there is at least one). */
export const allPublicBodyWords = (words: readonly string[]): boolean =>
  words.length > 0 && words.every((_word, index) => publicBodyWordAt(words, index));
