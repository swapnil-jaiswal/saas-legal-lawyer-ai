// One shared table of provisions that still hold a blank to fill by hand, and provisions that are complete. Every
// string here is an invented example; the gate, the builder and the request tests all read the same lists.
export const BLANK_PROVISION_TEXTS = [
  'Order XXXIX Rule __ CPC',
  'Rule__',
  'नियम__',
  'Rule ....',
  'Rule ...',
  'Rule [ ]',
  'Rule [__]',
  'Section … of the Act',
  'Order ...',
  'Article …',
  'नियम ...',
  'धारा ... ',
  'आदेश …',
  'section ...',
  'SECTION ...',
  'Sections ...',
  'Orders ...',
  'Articles ...',
  'Regulation ...',
  'Clause ...',
  'अनुच्छेद …',
  'विनियम ...',
  'खंड ...',
] as const

export const TYPED_PROVISION_TEXTS = [
  'Rule 10',
  'O. 39 r. 1',
  'Order XXXIX Rules 1 and 2',
  'An order ends etc... in a sentence',
  'Section 138 of the Negotiable Instruments Act, 1881',
  'Section 5.... Limitation Act',
  'Section 5 ... Limitation Act',
] as const
