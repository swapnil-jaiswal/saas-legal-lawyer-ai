// Marks that travel with text read from a page field in a .docx. They are private-use characters: ordinary document
// text can never hold one (the .docx reader drops every private-use character that is not part of a known symbol),
// and the final Word check leaves the text between the marks out of its comparison. Only the check's own reader keeps
// the marks; every other import strips them, so imported text is exactly what it was before.
export const PAGE_MARK_OPEN = '\uE000'
export const PAGE_MARK_CLOSE = '\uE001'

export const stripPageMarks = (text: string): string =>
  text.split(PAGE_MARK_OPEN).join('').split(PAGE_MARK_CLOSE).join('')
