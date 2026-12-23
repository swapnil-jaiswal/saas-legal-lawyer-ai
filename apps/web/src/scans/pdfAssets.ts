// The files pdfjs asks for beside a PDF: the decoders scanners need (JBIG2 and JPEG 2000), the colour profile library
// and the fonts it draws text with. Each is this site's own file, found by its name in a fixed list, so a PDF can name
// no other address. The addresses below are placeholders: pdfjs joins them to a name, and this class looks at the name only.

/** Placeholder addresses for pdfjs. Only the file name is used, so these are never fetched as they are. */
export const SCAN_ASSET_URLS = {
  cMapUrl: '/scan-assets/cmaps/',
  standardFontDataUrl: '/scan-assets/fonts/',
  wasmUrl: '/scan-assets/wasm/',
}

type AssetLoader = () => Promise<{ default: string }>

const LOADERS: Record<string, AssetLoader> = {
  'jbig2.wasm': () => import('pdfjs-dist/wasm/jbig2.wasm?url'),
  'openjpeg.wasm': () => import('pdfjs-dist/wasm/openjpeg.wasm?url'),
  'qcms_bg.wasm': () => import('pdfjs-dist/wasm/qcms_bg.wasm?url'),
  'FoxitDingbats.pfb': () => import('pdfjs-dist/standard_fonts/FoxitDingbats.pfb?url'),
  'FoxitFixed.pfb': () => import('pdfjs-dist/standard_fonts/FoxitFixed.pfb?url'),
  'FoxitFixedBold.pfb': () => import('pdfjs-dist/standard_fonts/FoxitFixedBold.pfb?url'),
  'FoxitFixedBoldItalic.pfb': () => import('pdfjs-dist/standard_fonts/FoxitFixedBoldItalic.pfb?url'),
  'FoxitFixedItalic.pfb': () => import('pdfjs-dist/standard_fonts/FoxitFixedItalic.pfb?url'),
  'FoxitSerif.pfb': () => import('pdfjs-dist/standard_fonts/FoxitSerif.pfb?url'),
  'FoxitSerifBold.pfb': () => import('pdfjs-dist/standard_fonts/FoxitSerifBold.pfb?url'),
  'FoxitSerifBoldItalic.pfb': () => import('pdfjs-dist/standard_fonts/FoxitSerifBoldItalic.pfb?url'),
  'FoxitSerifItalic.pfb': () => import('pdfjs-dist/standard_fonts/FoxitSerifItalic.pfb?url'),
  'FoxitSymbol.pfb': () => import('pdfjs-dist/standard_fonts/FoxitSymbol.pfb?url'),
  'LiberationSans-Bold.ttf': () => import('pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf?url'),
  'LiberationSans-BoldItalic.ttf': () => import('pdfjs-dist/standard_fonts/LiberationSans-BoldItalic.ttf?url'),
  'LiberationSans-Italic.ttf': () => import('pdfjs-dist/standard_fonts/LiberationSans-Italic.ttf?url'),
  'LiberationSans-Regular.ttf': () => import('pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf?url'),
}

/**
 * The binary data factory pdfjs is given in place of its own. The worker asks for a file by its kind and name, and
 * only a name in the list above is fetched. Any other name throws, and pdfjs then goes without that file.
 */
export class ScanAssetFactory {
  async fetch({ filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const load = Object.prototype.hasOwnProperty.call(LOADERS, filename) ? LOADERS[filename] : undefined
    if (load === undefined) throw new Error(`Not a scan asset: ${filename}`)
    const { default: address } = await load()
    const response = await fetch(address)
    if (!response.ok) throw new Error(`Could not load scan asset: ${filename}`)
    return new Uint8Array(await response.arrayBuffer())
  }
}
