// Stage-2 stubs. Each contract line is kept word for word as an overload signature.
export interface ParagraphInput { id: string; text: string }
export interface SectionInput { sectionId: string; paragraphs: ParagraphInput[] }
// text stays the unnumbered, unresolved source text ({{para:<id>}} references kept); paragraph numbers and resolved
// references are put in only at display and export.
export interface NumberedParagraph { id: string; sectionId: string; number: number; text: string }
export function numberParagraphs(sections: SectionInput[]): NumberedParagraph[];
export function numberParagraphs(): NumberedParagraph[] { throw new Error("not built yet"); }
export function resolveCrossRefs(text: string, numbers: ReadonlyMap<string, number>): string; // replaces {{para:<id>}}
export function resolveCrossRefs(): string { throw new Error("not built yet"); }
