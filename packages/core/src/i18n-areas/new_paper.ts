// F1: the words of "New paper from this case". Keys start with "new_paper.". The Hindi waits for a check by a
// practising advocate. The wiring piece adds the area to index.ts.
import type { UiCatalogue } from '../signaturesNext'

export const newPaperWords: UiCatalogue = {
  'new_paper.open': { en: 'New paper from this case', hi: 'इस मुकदमे से नया मसौदा' },
  'new_paper.open_for': { en: 'Start {title} from this case', hi: 'इस मुकदमे से {title} का मसौदा शुरू करें' },
  'new_paper.from_earlier': { en: 'From the earlier paper', hi: 'पिछले मसौदे से' },
  'new_paper.heading': { en: 'New paper from this case', hi: 'इस मुकदमे से नया मसौदा' },
  'new_paper.intro': {
    en: 'Choose what the new paper should carry from this case. The open draft stays as it is.',
    hi: 'चुनें कि नया मसौदा इस मुकदमे से क्या ले जाए। खुला मसौदा जैसा है वैसा ही रहेगा।',
  },
  'new_paper.carry_heading': { en: 'Carry into the new paper', hi: 'नए मसौदे में क्या ले जाना है' },
  'new_paper.carry.parties': { en: 'Parties ({count})', hi: 'पक्षकार ({count})' },
  'new_paper.carry.court': { en: 'Court', hi: 'न्यायालय' },
  'new_paper.carry.case_number': { en: 'Case number', hi: 'वाद संख्या' },
  'new_paper.carry.advocate': { en: 'Advocate details', hi: 'अधिवक्ता का विवरण' },
  'new_paper.carry.facts': { en: 'Facts ({count})', hi: 'तथ्य ({count})' },
  'new_paper.carry.chronology': { en: 'List of dates ({count})', hi: 'तारीखों की सूची ({count})' },
  'new_paper.carry.impugned_order': { en: 'Impugned order', hi: 'आक्षेपित आदेश' },
  'new_paper.carry.bare_facts': { en: 'Bare facts', hi: 'मूल तथ्य' },
  'new_paper.carry.hidden_words': { en: 'Hidden words ({count})', hi: 'छिपे शब्द ({count})' },
  'new_paper.hidden_always': {
    en: 'Hidden words always come along.',
    hi: 'छिपे शब्द हमेशा साथ आते हैं।',
  },
  'new_paper.nothing_to_carry': {
    en: 'This case has nothing to carry.',
    hi: 'इस मुकदमे में ले जाने को कुछ नहीं है।',
  },
  'new_paper.roles_heading': { en: 'Confirm party roles', hi: 'पक्षकारों की भूमिका की पुष्टि करें' },
  'new_paper.roles_intro': {
    en: 'Choose a role for each party in the new paper.',
    hi: 'नए मसौदे में हर पक्षकार के लिए भूमिका चुनें।',
  },
  'new_paper.role_not_chosen': { en: 'Role not chosen', hi: 'भूमिका नहीं चुनी' },
  'new_paper.roles_confirm': { en: 'These roles are correct', hi: 'ये भूमिकाएँ सही हैं' },
  'new_paper.roles_required': {
    en: 'Choose a role for every party and confirm before you go on.',
    hi: 'आगे बढ़ने से पहले हर पक्षकार की भूमिका चुनें और उसकी पुष्टि करें।',
  },
  'new_paper.allowance_note': {
    en: 'The new paper counts towards your drafting allowance.',
    hi: 'नया मसौदा आपकी मसौदों की सीमा में गिना जाएगा।',
  },
  'new_paper.error.not_saved': {
    en: 'The case could not be saved, so a new paper cannot be made now. Try again.',
    hi: 'मुकदमा सहेजा नहीं जा सका, इसलिए अभी नया मसौदा नहीं बनाया जा सकता। फिर से कोशिश करें।',
  },
  'new_paper.error.not_found': {
    en: 'This case was not found. Open it again and try once more.',
    hi: 'यह मुकदमा नहीं मिला। उसे दोबारा खोलकर फिर कोशिश करें।',
  },
  'new_paper.error.not_readable': {
    en: 'This case could not be read. Try again.',
    hi: 'यह मुकदमा पढ़ा नहीं जा सका। फिर से कोशिश करें।',
  },
  'new_paper.error.parties_changed': {
    en: 'The parties in this case changed. Close this form and try again.',
    hi: 'इस मुकदमे के पक्षकार बदल गए हैं। यह फ़ॉर्म बंद करके फिर कोशिश करें।',
  },
  'new_paper.error.not_created': {
    en: 'The new paper could not be made. Try again.',
    hi: 'नया मसौदा नहीं बनाया जा सका। फिर से कोशिश करें।',
  },
  'new_paper.role_of': {
    en: 'Role of {name}',
    // translator: check
    hi: '{name} की भूमिका',
  },
}
