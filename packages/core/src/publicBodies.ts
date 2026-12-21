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
  'sanchar', 'rajya', 'utpadan', 'mahanagar', 'telephone', 'parivahan', 'awas', 'evam', 'pradhikaran', 'bhawan',
  'securities', 'exchange', 'regulatory', 'telecom', 'vigilance', 'competition', 'disputes', 'redressal', 'pollution',
  'control', 'grants', 'employees', 'appellate', 'saurashtra', 'travancore', 'patiala', 'bikaner', 'indore', 'electricity',
  'sbi', 'bsnl', 'uprvunl', 'lic', 'pnb', 'ongc', 'ntpc', 'bhel', 'iocl', 'gail', 'sail', 'bel', 'hal', 'epfo',
  'lok', 'adalat', 'prasaran', 'dakshin', 'bijli', 'purvanchal', 'paschimanchal', 'madhyanchal', 'dakshinanchal',
  'kendriya', 'vidyalaya', 'sangathan', 'provident', 'fund', 'organisation', 'permanent', 'prathama', 'gramin', 'up',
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

// Office words that alone make a phrase an institution. Private-vehicle words (trust, company, society, limited,
// institute) are none of them: "Kota Trust" and "Kanpur Bank" are private names, not public bodies.
const PUBLIC_BODY_ANCHORS: ReadonlySet<string> = new Set(`commission commissions commissioner council councils
  authority authorities corporation corporations ministry department deptt dept directorate bureau bureaus university
  college committee committees municipal municipality panchayat panchayati parishad sabha samiti court courts tribunal
  tribunals railway railways force police board boards pradhikaran`.split(/\s+/u));
// Acronyms of public-sector undertakings: an anchor only on their own, never beside a place ("Kota SBI" is a name).
const PSU_ACRONYMS: ReadonlySet<string> = new Set(`sbi bsnl uprvunl lic pnb ongc ntpc bhel iocl gail sail bel hal epfo`.split(/\s+/u));
// Words that mark a bank or insurer as a public-sector name. A bare place beside "bank" or "trust" is not enough.
const PUBLIC_BODY_QUALIFIERS: ReadonlySet<string> = new Set(`union india indian bharat hindustan state states government
  govt national central municipal municipality panchayat public united reserve cooperative co-operative gramin sahkari`.split(/\s+/u));
// Public-sector banks, SBI associates and their brand words. "Kota Bank" is a private name, "Bank of Baroda" is not.
const BANK_BRANDS: ReadonlySet<string> = new Set(`baroda canara nainital allahabad andhra vijaya dena syndicate
  corporation oriental overseas saurashtra travancore patiala bikaner jaipur indore mysore bhopal hdfc icici axis kotak idbi uco
  indusind federal karur dhanlaxmi dhanalakshmi bandhan rbl sind`.split(/\s+/u));
// Words that may stand before "nigam" ("Nagar Nigam", "Rajya Vidyut Utpadan Nigam", "Bharat Sanchar Nigam").
const NIGAM_COMPANIONS: ReadonlySet<string> = new Set(`nagar vidyut sanchar telephone utpadan vitran jal parivahan
  awas roadways mahanagar prasaran`.split(/\s+/u));

/**
 * True when the word at `index` may stand in a public body's name. "Nigam" is a common surname, so it is accepted
 * only after "nagar", a place or a companion office word ("Nagar Nigam", "Bharat Sanchar Nigam"; "Power Nigam" stays
 * hidden).
 */
export const PUBLIC_BODY_ALSO_NAMES: ReadonlySet<string> = new Set(`vikas vijaya bharat puri kota mathura ayodhya salem
  tirupati durg kotak mahindra bandhan vidyut nigam sanhita suraksha sakshya`.trim().split(/\s+/u));
const VIKAS_NEIGHBOURS: ReadonlySet<string> = new Set(['awas', 'evam', 'pradhikaran', 'parishad', 'nigam', 'bhawan']);
export const publicBodyWordAt = (words: readonly string[], index: number): boolean => {
  const word = words[index] ?? '';
  if (word === 'nigam') {
    const before = words[index - 1];
    return before !== undefined && (NIGAM_COMPANIONS.has(before) || PUBLIC_PLACES.has(before));
  }
  if (word === 'vikas') {
    const before = words[index - 1];
    const after = words[index + 1];
    return (before !== undefined && VIKAS_NEIGHBOURS.has(before))
      || (after !== undefined && VIKAS_NEIGHBOURS.has(after));
  }
  if (word === 'mahindra') return words[index - 1] === 'kotak';
  return PUBLIC_BODY_WORDS.has(word);
};

/** True when every word of the run may stand in a public body's name (and there is at least one). */
export const allPublicBodyWords = (words: readonly string[]): boolean =>
  words.length > 0 && words.every((_word, index) => publicBodyWordAt(words, index));

/**
 * True when the words hold a real office or a public-sector bank/insurer name, so a place or brand word beside a
 * private-vehicle word ("Kota Trust", "Agra Society", "Kanpur Bank") does not pass as a public body.
 */
export const publicBodyAnchor = (words: readonly string[]): boolean => {
  if (words.some((word) => PUBLIC_BODY_ANCHORS.has(word))) return true;
  // "Nigam" alone is a surname: it anchors only after a companion or place word ("Nagar Nigam").
  if (words.some((word, index) => word === 'nigam' && index > 0
    && (NIGAM_COMPANIONS.has(words[index - 1] ?? '') || PUBLIC_PLACES.has(words[index - 1] ?? '')))) return true;
  // Generic organisation/sangathan/adalat words anchor only inside a known complete name, never a bare place plus one.
  if (words.includes('organisation') && words.includes('provident') && (words.includes('fund') || words.includes('employees'))) return true;
  if (words.includes('sangathan') && words.includes('kendriya') && words.includes('vidyalaya')) return true;
  if (words.includes('adalat') && words.includes('lok')) return true;
  // A PSU acronym is an anchor on its own, not beside a place or brand word.
  if (words.some((word) => PSU_ACRONYMS.has(word)) && !words.some((word) => PUBLIC_PLACES.has(word))) return true;
  const brand = words.some((word) => BANK_BRANDS.has(word));
  const qualifier = brand || words.some((word) => PUBLIC_BODY_QUALIFIERS.has(word));
  const financial = words.some((word) => word === 'bank' || word === 'banks' || word === 'insurance'
    || word === 'assurance' || word === 'insurer' || word === 'insurers');
  if (financial && qualifier) return true;
  const corporate = words.some((word) => word === 'limited' || word === 'ltd' || word === 'company'
    || word === 'corporation');
  // "Assurance Company Limited", "Insurance Company Limited": the insurer's own suffix, even when the name check
  // has already stripped the leading "New India" or "Oriental" as an ordinary word.
  // The insurer's own suffix ("Assurance Company Limited") without a private place before it.
  if (financial && corporate && (qualifier || !words.some((word) => PUBLIC_PLACES.has(word)))) return true;
  if (corporate && brand) return true;
  // PSU names that carry no office word of their own ("Coal India Limited", "Bharat Heavy Electricals Limited").
  if (words.some((word) => word === 'coal') && words.some((word) => word === 'india' || word === 'bharat')) return true;
  if (words.some((word) => word === 'heavy') && words.some((word) => word === 'electricals')) return true;
  // "Indian Institute of Technology": a national institute, not a private "Kota Institute".
  if (words.some((word) => word === 'institute')
    && words.some((word) => word === 'indian' || word === 'national' || word === 'technology')) return true;
  // "Government of Rajasthan", "Government of Maharashtra": a state government.
  if (words.some((word) => word === 'government' || word === 'govt')
    && words.some((word) => PUBLIC_PLACES.has(word))) return true;
  // "Union of India", "Government of India": an organ of the Union with no office word of its own.
  return words.some((word) => word === 'india' || word === 'bharat')
    && words.some((word) => word === 'union' || word === 'government' || word === 'govt');
};

// Complete statute and forum names that must stay readable, matched whole so no single loose word clears a name.
export const READABLE_STATUTE_PHRASES: readonly string[] = [
  'real estate regulation and development act',
  'real estate (regulation and development) act',
  'real estate regulatory authority',
  'rera',
  'up rera',
  'uttar pradesh rera',
  'information technology act',
  'right of children to free and compulsory education act',
  'right to education act',
  'hindu adoptions and maintenance act',
  'zila parishad',
  'posh act',
  'christian marriage act',
  'indian christian marriage act',
  'sexual harassment of women at workplace act',
  'sexual harassment of women at workplace (prevention, prohibition and redressal) act',
  'sexual harassment of women at workplace (prevention prohibition and redressal) act',
  'pocso act',
  'protection of children from sexual offences act',
  'mgnrega',
  'mahatma gandhi national rural employment guarantee act',
  'national rural employment guarantee act',
  'land acquisition act',
  'right to fair compensation and transparency in land acquisition rehabilitation and resettlement act',
  'judicial magistrate first class',
  'chief metropolitan magistrate',
  'metropolitan magistrate',
  'fast track court',
  'special judge cbi',
  'kanpur dehat district court',
  'food safety and standards authority of india',
  'nabard',
  'export import bank of india',
  'export import bank',
  'civil procedure code',
  'code of civil procedure',
  'negotiable instruments act',
  'bharatiya nyaya sanhita',
  'bharatiya nagarik suraksha sanhita',
  'bharatiya sakshya adhiniyam',
];
/** Letters and digits of a phrase in lower case, punctuation (hyphens, brackets) turned into single spaces. */
export const readablePhraseKey = (text: string): string =>
  text.toLowerCase().replace(/[^\p{L}\p{M}\s]+/gu, ' ').replace(/\s+/gu, ' ').trim();
const READABLE_KEYS: ReadonlySet<string> = new Set(READABLE_STATUTE_PHRASES);
/** True when the words, taken whole, are one of the complete statute or forum names. */
export const isReadablePhrase = (words: readonly string[]): boolean => READABLE_KEYS.has(words.join(' '));
const READABLE_PATTERNS: readonly RegExp[] = READABLE_STATUTE_PHRASES
  .slice().sort((a, b) => b.length - a.length)
  .map((phrase) => {
    // Punctuation (a comma, semicolon or bracket) never bridges two separate words of a title, so an appositive
    // beside a statute title is not swallowed into its span. Bracketed forms of a title carry their brackets in
    // the phrase itself.
    const body = phrase.split(' ').map((word) => word.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('[\\s&\\-]+');
    return new RegExp(`(?<![\\p{L}\\p{M}])${body}(?![\\p{L}\\p{M}])`, 'giu');
  });
/** Character spans of the complete statute and forum names in a text, so a run inside one is never offered. */
export const readablePhraseSpans = (text: string): [number, number][] => {
  const spans: [number, number][] = [];
  for (const pattern of READABLE_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const start = match.index ?? 0;
      spans.push([start, start + match[0].length]);
    }
  }
  return spans;
};
