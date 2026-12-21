// The contract between the paper sheet and the authorities panel for a citation on paper.
// A citation that points at an authority on the list is underlined in navy on the paper sheet (Fable 14, Astra 10) and
// opens the matching authority at its marked passage when one is on record. The paper sheet lives in another piece's
// files (features/sections/PaperSheet.tsx), so the callback prop is declared here for the sheet to take and the
// workspace to pass through. Nothing on this side sends, masks or stores anything.
import type { CSSProperties } from 'react';

export interface PaperCitationLinkProps {
  /**
   * Opens the authority a citation points at. `authorityId` is the listed authority's id; `paragraphId` and the
   * centre offset of the quoted words let the reader land on the marked passage when the authority has one.
   */
  onOpenAuthority?(authorityId: string, paragraphId: string, quoteStart: number): void;
}

/** The look of a linked citation on paper: navy words, underlined, in the running text; wrapped lines start at
 *  the left edge like the paragraph (round 2, item 13). The wrapped-line alignment lives in paperSheet.css under
 *  @media screen, so print keeps its centred citation. */
export const paperCitationStyle: CSSProperties = {
  color: 'var(--accent)',
  textDecoration: 'underline',
  background: 'none',
  border: 0,
  padding: 0,
  font: 'inherit',
  cursor: 'pointer',
};

/** The text to underline: the citation words a reader sees on the sheet. Never any masked name or marker. */
export const paperCitationText = (citation: string): string => citation.trim();
