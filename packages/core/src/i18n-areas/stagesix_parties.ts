// Interface words added by design stage 6 piece M. Every key holds English and Hindi.
// The Hindi is a proposal and waits for a check by a practising advocate before release.
import type { UiCatalogue } from '../signaturesNext'

export const design6MWords: UiCatalogue = {
  'stagesix_parties.name_in_court': { en: 'Name as it should appear on the paper', hi: 'दस्तावेज़ में छपने वाला नाम' },
  'stagesix_parties.choose_role': { en: 'Choose the role', hi: 'भूमिका चुनें' },
  'stagesix_parties.other_spellings': { en: 'Other spellings of this name', hi: 'इस नाम की दूसरी वर्तनियाँ' },
  'stagesix_parties.add_spelling': { en: 'Add another spelling', hi: 'एक और वर्तनी जोड़ें' },
  'stagesix_parties.remove_spelling': { en: 'Remove spelling', hi: 'यह वर्तनी हटाएँ' },
  'stagesix_parties.address_details': { en: 'Address and other details', hi: 'पता और अन्य विवरण' },
  'stagesix_parties.edit': { en: 'Edit', hi: 'संपादित करें' },
  'stagesix_parties.close': { en: 'Close', hi: 'बंद करें' },
  'stagesix_parties.new_party': { en: 'New party', hi: 'नया पक्षकार' },
  // The same words as parties.register.particulars_hint, in one short line above the open details.
  'stagesix_parties.deponent_prints_particulars': {
    en: "Age, parentage and address print in the deponent's affidavit line.",
    hi: 'आयु, माता-पिता का नाम और पता शपथकर्ता की शपथपत्र वाली पंक्ति में छपते हैं।',
  },
}
