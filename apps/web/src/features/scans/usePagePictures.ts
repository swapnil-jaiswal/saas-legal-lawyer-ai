// The pictures of the pages, drawn one at a time so a phone never draws many at once. Both colours are drawn for
// each page so the advocate can compare them before choosing. A change of edits or colour asks for a new picture; an
// answer that came for older edits is dropped, and nothing is set once the panel is gone.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PageEdits, ScanColour, ScanPage, ScanPaper } from '@arzi/core/scans/contract';

/** A ready picture: its address, and true when the safe rule kept the page grey though black and white was asked for. */
export type PictureView = { status: 'wait' } | { status: 'ready'; address: string; keptGrey?: boolean } | { status: 'failed' };
export type ColourPictures = Record<ScanColour, PictureView>;

/** The picture maker as the panel uses it: the paper the PDF will use is part of the picture. */
export type PaperPicture = (
  page: ScanPage, edits: PageEdits, colour: ScanColour, paper: ScanPaper, kept?: { grey: boolean },
) => Promise<string>;

export interface PictureJob { page: ScanPage; edits: PageEdits }

interface Want { key: string; id: string; page: ScanPage; edits: PageEdits; colour: ScanColour; paper: ScanPaper }

const WAIT: PictureView = { status: 'wait' };

/** What a picture is drawn from: the edits, the colour and the paper. A moved page keeps its key, so it is not drawn again. */
export const pictureKey = (edits: PageEdits, colour: ScanColour, paper: ScanPaper): string => `${colour}|${paper}|${JSON.stringify(edits)}`;

const slotOf = (id: string, colour: ScanColour): string => `${id}\u0000${colour}`;

/** The pictures of each page, by page id, for each colour wanted, with the edits each was drawn from now. */
export interface PagePictures {
  views: Record<string, ColourPictures>;
  /** Draws a page's picture again after it failed; the other pictures are left as they are. */
  retry(id: string, colour: ScanColour): void;
}

/** The pictures of each page, and a way to retry one that failed. */
export const usePagePictures = (
  jobs: readonly PictureJob[], colours: readonly ScanColour[], picture: PaperPicture, paper: ScanPaper,
): PagePictures => {
  const [shown, setShown] = useState<Record<string, { key: string; view: PictureView }>>({});
  const [again, setAgain] = useState(0);
  const live = useRef(false);
  const wanted = useRef(new Map<string, Want>());
  const drawn = useRef(new Map<string, string>());
  const drawing = useRef(false);
  const pictureRef = useRef(picture);

  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);

  useEffect(() => {
    pictureRef.current = picture;
    const ids = new Set<string>();
    for (const job of jobs) {
      const id = job.page.id;
      ids.add(id);
      for (const colour of colours) {
        const slot = slotOf(id, colour);
        const key = pictureKey(job.edits, colour, paper);
        if (wanted.current.get(slot)?.key !== key) wanted.current.set(slot, { key, id, page: job.page, edits: job.edits, colour, paper });
      }
    }
    for (const [slot, want] of [...wanted.current]) {
      if (!ids.has(want.id) || !colours.includes(want.colour)) wanted.current.delete(slot);
    }
    // The picture of a page that is no longer on the list is let go, and is drawn afresh if the page is put back.
    for (const slot of [...drawn.current.keys()]) {
      const want = wanted.current.get(slot);
      if (!want || !ids.has(want.id)) drawn.current.delete(slot);
    }
    setShown((prev) => {
      const kept = Object.keys(prev).filter((slot) => wanted.current.has(slot));
      if (kept.length === Object.keys(prev).length) return prev;
      const next: typeof prev = {};
      for (const slot of kept) next[slot] = prev[slot]!;
      return next;
    });
    const drain = async (): Promise<void> => {
      if (drawing.current) return;
      drawing.current = true;
      try {
        for (;;) {
          if (!live.current) break;
          let next: [string, Want] | undefined;
          for (const entry of wanted.current) {
            if (drawn.current.get(entry[0]) !== entry[1].key) { next = entry; break; }
          }
          if (!next) break;
          const [slot, want] = next;
          let view: PictureView;
          try {
            const kept = { grey: false };
            const address = await Promise.resolve().then(() => pictureRef.current(want.page, want.edits, want.colour, want.paper, kept));
            view = { status: 'ready', address, ...(kept.grey ? { keptGrey: true } : {}) };
          } catch {
            view = { status: 'failed' };
          }
          if (!live.current) break;
          // Something else is wanted now: the answer is dropped and the loop draws the newest edits.
          if (wanted.current.get(slot)?.key !== want.key) continue;
          drawn.current.set(slot, want.key);
          setShown((prev) => ({ ...prev, [slot]: { key: want.key, view } }));
        }
      } finally {
        drawing.current = false;
      }
    };
    void drain();
  }, [jobs, colours, picture, paper, again]);
  const retry = useCallback((id: string, colour: ScanColour) => {
    const slot = slotOf(id, colour);
    drawn.current.delete(slot);
    setShown((prev) => {
      if (!(slot in prev)) return prev;
      const next = { ...prev };
      delete next[slot];
      return next;
    });
    setAgain((n) => n + 1);
  }, []);

  const views: Record<string, ColourPictures> = {};
  for (const job of jobs) {
    const id = job.page.id;
    const both = {} as ColourPictures;
    for (const colour of colours) {
      const slot = slotOf(id, colour);
      const now = shown[slot];
      both[colour] = now && now.key === pictureKey(job.edits, colour, paper) ? now.view : WAIT;
    }
    views[id] = both;
  }
  return { views, retry };
};
