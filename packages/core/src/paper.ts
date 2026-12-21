// The paper sizes a draft may use. They stand in a file of their own, so that the template validator and the default
// template can both read them without importing each other.
export const PAPER_OPTIONS = [
  { value: 'A4', label: 'A4' },
  { value: 'legal', label: 'Legal (F.S.)' },
] as const;
