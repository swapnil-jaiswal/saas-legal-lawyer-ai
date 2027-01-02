import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { NO_EDITS } from '@arzi/core/scans/contract';
import type { GreyPlane, ScanPage, ScanPaper } from '@arzi/core/scans/contract';
import { drawLongSide } from '@arzi/core/scans/layout';
import { buildScanPdf } from '../../scans/buildScanPdf';
import { ScanPageCard } from './ScanPageCard';

const en = (key: string, params?: Record<string, string | number>) => translate('en', key, params);

// A real one-pixel grey JPEG: pdf-lib reads its header, the test reads the plane handed to the encoder.
const JPEG = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', 'base64'));

const KINDS = ['typed', 'pale stamp', 'signature', 'photo'] as const;
type Kind = (typeof KINDS)[number];
const W = 12;
const H = 16;

/** A small page of each kind the advocate looks closely at: typed words, a pale stamp, a signature, a photo. */
const planeOf = (kind: Kind): GreyPlane => {
  const data = new Uint8Array(W * H).fill(255);
  if (kind === 'typed') {
    for (let y = 2; y < H - 2; y += 2) for (let x = 2; x < W - 3; x += 1) data[y * W + x] = 40;
  } else if (kind === 'pale stamp') {
    for (let y = 4; y < 10; y += 1) for (let x = 4; x < 9; x += 1) data[y * W + x] = 205;
  } else if (kind === 'signature') {
    for (let x = 2; x < W - 2; x += 1) data[Math.min(H - 1, 10 + Math.round(Math.sin(x / 2) * 2)) * W + x] = 30;
  } else {
    for (let i = 0; i < data.length; i += 1) data[i] = 60 + ((i * 37) % 180);
  }
  return { width: W, height: H, data };
};

const pageOf = (kind: Kind): ScanPage => {
  const source = planeOf(kind);
  const typed = kind === 'typed';
  return {
    id: kind, fileName: `invented-${kind.replace(' ', '-')}.jpg`, pageNumber: 1, pagesInFile: 1,
    kind: typed ? 'pdf' : 'photo', aspect: W / H, nativeLongSide: H, hasText: typed,
    render: vi.fn(async () => ({ width: W, height: H, data: source.data.slice() })),
  };
};

/** The picture of the page exactly as the PDF takes it, before its JPEG is made. */
const beforeJpeg = async (page: ScanPage, paper: ScanPaper): Promise<GreyPlane> => {
  const kept: { plane: GreyPlane | null } = { plane: null };
  const result = await buildScanPdf(
    [{ page, edits: NO_EDITS, colour: 'grey' }],
    { colour: 'grey', paper, sizeLimitMb: null },
    { onPage: () => undefined, isCancelled: () => false },
    { encodeJpeg: async (plane: GreyPlane) => { kept.plane = { width: plane.width, height: plane.height, data: plane.data.slice() }; return JPEG; } },
  );
  if (!result.ok || kept.plane === null) throw new Error('no PDF');
  return kept.plane;
};

interface Drawn { width: number; height: number; data: number[] }

describe('the large view of a page', () => {
  const drawn: Drawn[] = [];
  let contextSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    drawn.length = 0;
    contextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return {
        createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
        putImageData: (image: { data: Uint8ClampedArray }) => {
          drawn.push({ width: this.width, height: this.height, data: Array.from(image.data) });
        },
      } as unknown as CanvasRenderingContext2D;
    });
  });

  afterEach(() => {
    contextSpy.mockRestore();
    cleanup();
  });

  const show = (page: ScanPage, paper: ScanPaper) => {
    const picture = { status: 'ready' as const, address: 'data:image/png;base64,small' };
    return render(
      <ScanPageCard
        t={en}
        page={page}
        edits={NO_EDITS}
        n={1}
        first
        last
        pictures={{ grey: picture, black_white: picture }}
        colour="grey"
        colourReady
        trimOpen={false}
        disabled={false}
        paper={paper}
        onColour={() => undefined}
        onTurn={() => undefined}
        onMove={() => undefined}
        onRemove={() => undefined}
        onTrim={() => undefined}
        onEdit={() => undefined}
        onReset={() => undefined}
        onRetry={() => undefined}
      />,
    );
  };

  const zoom = (colour: 'grey' | 'black_white') => fireEvent.click(screen.getByRole('button', {
    name: en('scans.enlarge', { n: 1, colour: en(colour === 'grey' ? 'scans.colour_grey' : 'scans.colour_bw') }),
  }));

  it.each(KINDS)('shows the pixels of the PDF’s own page for a %s page, on the chosen paper', async (kind) => {
    const page = pageOf(kind);
    const paper: ScanPaper = kind === 'photo' ? 'a4' : 'legal';
    const target = await beforeJpeg(page, paper);
    vi.mocked(page.render).mockClear();
    show(page, paper);
    zoom('grey');
    await waitFor(() => { expect(drawn).toHaveLength(1); });
    expect(page.render).toHaveBeenCalledExactlyOnceWith(drawLongSide(page.aspect, NO_EDITS, paper));
    expect(drawn[0]!.width).toBe(target.width);
    expect(drawn[0]!.height).toBe(target.height);
    // The drawn pixels are the PDF's page, grey by grey, with full paper and no see-through.
    expect(drawn[0]!.data.filter((_, i) => i % 4 === 0)).toEqual(Array.from(target.data));
    expect(drawn[0]!.data.filter((_, i) => i % 4 === 3).every((alpha) => alpha === 255)).toBe(true);
  });

  it('says the page is being drawn until it is ready, then frees it when closed', async () => {
    let finish: (plane: GreyPlane) => void = () => undefined;
    const page = pageOf('photo');
    page.render = vi.fn(() => new Promise<GreyPlane>((done) => { finish = done; }));
    show(page, 'legal');
    zoom('grey');
    expect(await screen.findByText(en('scans.picture_wait'))).toBeInTheDocument();
    expect(drawn).toHaveLength(0);
    await act(async () => { finish(planeOf('photo')); });
    await waitFor(() => { expect(drawn).toHaveLength(1); });
    expect(screen.queryByText(en('scans.picture_wait'))).toBeNull();
    const canvas = document.querySelector('canvas');
    expect(canvas).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: en('scans.close') }));
    expect(canvas!.width).toBe(0);
    expect(canvas!.height).toBe(0);
  });

  it('fits the page to the width of the screen, with a button for actual size and scrolling', async () => {
    const page = pageOf('photo');
    show(page, 'legal');
    zoom('grey');
    await waitFor(() => { expect(drawn).toHaveLength(1); });
    const canvas = document.querySelector('canvas')!;
    expect(canvas.className).toContain('scans__large-img--fit');
    expect(document.querySelector('.scans__large-scroll')).not.toBeNull();
    const actual = screen.getByRole('button', { name: en('scans.actual_size') });
    expect(actual).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(actual);
    expect(canvas.className).toContain('scans__large-img--actual');
    expect(screen.getByRole('button', { name: en('scans.fit_width') })).toHaveAttribute('aria-pressed', 'true');
  });

  it('says so when the large page could not be drawn', async () => {
    const page = pageOf('typed');
    page.render = vi.fn(async () => { throw new Error('no memory'); });
    show(page, 'legal');
    zoom('grey');
    expect(await screen.findByText(en('scans.picture_failed'))).toBeInTheDocument();
    expect(drawn).toHaveLength(0);
  });
});
