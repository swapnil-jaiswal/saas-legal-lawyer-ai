// Piece PG4-WEB-SETS: the named page sets, kept in this browser like the other settings (see pageFormat.ts, decision
// 1). Storage is touched inside load() and save() only, so importing this module never reads it. A browser that denies
// storage, or storage that holds damaged text, gives the empty library; a failed save costs nothing but the change for
// the next visit. Nothing here throws.
import type { PageSetLibrary } from '@arzi/core/pageFormat'
import { parsePageSetLibrary } from '@arzi/core/pageSets'
import { PAGE_SETS_STORAGE_KEY } from '../contractPages'
import type { CreatePageSetStore } from '../contractPages'

/** A fresh empty library: the shape EMPTY_PAGE_SET_LIBRARY holds, never the shared object itself. */
const emptyLibrary = (): PageSetLibrary => ({ kind: 'arzi-page-sets', version: 1, sets: [], defaults: {} })

/** The saved text read as data: text that is not JSON is no library at all. */
const readSaved = (saved: string | null): PageSetLibrary => {
  if (saved === null) return emptyLibrary()
  try {
    return parsePageSetLibrary(JSON.parse(saved) as unknown).library
  } catch {
    return emptyLibrary()
  }
}

export const createPageSetStore: CreatePageSetStore = (storage) => ({
  load: () => {
    if (storage === null) return emptyLibrary()
    try {
      return readSaved(storage.getItem(PAGE_SETS_STORAGE_KEY))
    } catch {
      return emptyLibrary()
    }
  },
  save: (lib) => {
    if (storage === null) return false
    try {
      storage.setItem(PAGE_SETS_STORAGE_KEY, JSON.stringify(lib))
      return true
    } catch {
      // Quota, private mode or a browser that refuses storage: the change lasts for this page only.
      return false
    }
  },
})
