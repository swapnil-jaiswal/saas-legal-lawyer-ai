// The fixed lines the court template prints in a Hindi draft. The stored template is never changed; only a draft
// that chose Hindi prints these words in place of the template's English line. Exact template lines only: a line
// the advocate typed is never rewritten. Every word waits for a translator: check.
const HINDI_FIXED_LINES: Readonly<Record<string, string>> = {
  // translator: check
  INDEX: 'अनुक्रमणिका',
  // translator: check
  'Sl. No.': 'क्रम संख्या',
  // translator: check
  'Particulars': 'विवरण',
  // translator: check
  'Page No.': 'पृष्ठ संख्या',
  // translator: check
  Annexure: 'अनुलग्नक',
  // translator: check
  'MEMO OF PARTIES': 'पक्षकारों का विवरण',
  // translator: check
  VERSUS: 'बनाम',
  // translator: check
  'Place: {{place}}': 'स्थान: {{place}}',
  // translator: check
  'Date: {{date}}': 'दिनांक: {{date}}',
  // translator: check
  "It is, therefore, most respectfully prayed that this Hon'ble Court may be pleased to:":
    'अतः माननीय न्यायालय से सादर प्रार्थना है कि:',
  // translator: check
  'I, {{deponent}}, aged about {{deponent_age}} years, {{deponent_parentage}}, resident of {{deponent_address}}, the deponent, do hereby solemnly affirm and state as under:':
    'मैं, {{deponent}}, आयु लगभग {{deponent_age}} वर्ष, {{deponent_parentage}}, निवासी {{deponent_address}}, शपथकर्ता, इस प्रकार सत्यनिष्ठा से घोषणा एवं कथन करता/करती हूँ कि:',
  // translator: check
  "No earlier petition on this cause has been filed by the petitioners in this Hon'ble Court or in any other court.":
    'इस वाद-कारण पर याचिकाकर्ताओं द्वारा इस माननीय न्यायालय में अथवा किसी अन्य न्यायालय में कोई पूर्व याचिका दायर नहीं की गई है।',
};

/** The Hindi words for one fixed English template line, or null when the line has no Hindi wording. */
export const hindiFixedLine = (line: string): string | null => HINDI_FIXED_LINES[line.trim()] ?? null;
