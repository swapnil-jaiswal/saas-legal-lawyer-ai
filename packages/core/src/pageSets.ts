// Piece PG2-CORE-SETS: the named sets of page values and the draft's own copy. Pure: ids and times come in.
// Contract and decisions: pageFormat.ts. Stubs until the piece is built.
import type {
  CopyPageSetFn, CreatePageSetFn, DefaultPageSetForFn, DraftSetLinkFn, DraftSettingsFromSetFn, EffectivePageValuesFn,
  ParsePageSetLibraryFn, ReadDraftPageSettingsFn, RefreshFromSetFn, RemovePageSetFn, SetDefaultPageSetFn,
  SetOwnPageValueFn, UpdatePageSetFn, WithDraftPageSettingsFn,
} from './pageFormat'

export const parsePageSetLibrary: ParsePageSetLibraryFn = () => { throw new Error('not built yet') }
export const createPageSet: CreatePageSetFn = () => { throw new Error('not built yet') }
export const updatePageSet: UpdatePageSetFn = () => { throw new Error('not built yet') }
export const copyPageSet: CopyPageSetFn = () => { throw new Error('not built yet') }
export const removePageSet: RemovePageSetFn = () => { throw new Error('not built yet') }
export const setDefaultPageSet: SetDefaultPageSetFn = () => { throw new Error('not built yet') }
export const defaultPageSetFor: DefaultPageSetForFn = () => { throw new Error('not built yet') }
export const draftSettingsFromSet: DraftSettingsFromSetFn = () => { throw new Error('not built yet') }
export const draftSetLink: DraftSetLinkFn = () => { throw new Error('not built yet') }
export const effectivePageValues: EffectivePageValuesFn = () => { throw new Error('not built yet') }
export const refreshFromSet: RefreshFromSetFn = () => { throw new Error('not built yet') }
export const setOwnPageValue: SetOwnPageValueFn = () => { throw new Error('not built yet') }
export const readDraftPageSettings: ReadDraftPageSettingsFn = () => { throw new Error('not built yet') }
export const withDraftPageSettings: WithDraftPageSettingsFn = () => { throw new Error('not built yet') }
