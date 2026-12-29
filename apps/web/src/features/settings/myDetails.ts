// "My details": the advocate's own name, enrolment number, address for service and place, kept in this browser under
// the signed-in account's own key, like the dictation words. They are never synced, backed up or sent, and no request
// carries them: a paper takes them only when they are typed into its own fields. Signing out clears them.
import { safeStorage } from '../../auth/safeStorage';
import type { GuardedStorage } from '../../auth/safeStorage';

export interface MyDetails {
  /** The advocate's name as the paper prints it, with the enrolment number, address for service, place, phone,
   *  usual court and usual bench. */
  name: string;
  enrolment: string;
  address: string;
  place: string;
  phone: string;
  court: string;
  bench: string;
}

export const EMPTY_MY_DETAILS: MyDetails = { name: '', enrolment: '', address: '', place: '', phone: '', court: '', bench: '' };

/** Every account's details live under this prefix followed by the account key. */
export const MY_DETAILS_PREFIX = 'arzi.myDetails.';

/** The localStorage key of one account's details. */
export const myDetailsKey = (accountKey: string): string => `${MY_DETAILS_PREFIX}${encodeURIComponent(accountKey)}`;

const storageOrNull = (): GuardedStorage | null => {
  try {
    return safeStorage('local');
  } catch {
    return null;
  }
};

const textOf = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** One account's saved details; blank details when none are saved or the stored value cannot be read. */
export const loadMyDetails = (accountKey: string | null): MyDetails => {
  if (accountKey === null || accountKey === '') return { ...EMPTY_MY_DETAILS };
  const store = storageOrNull();
  if (store === null) return { ...EMPTY_MY_DETAILS };
  try {
    const raw = store.getItem(myDetailsKey(accountKey));
    if (raw === null) return { ...EMPTY_MY_DETAILS };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { ...EMPTY_MY_DETAILS };
    const held = parsed as Record<string, unknown>;
    return {
      name: textOf(held.name), enrolment: textOf(held.enrolment), address: textOf(held.address), place: textOf(held.place),
      phone: textOf(held.phone), court: textOf(held.court), bench: textOf(held.bench),
    };
  } catch {
    return { ...EMPTY_MY_DETAILS };
  }
};

/** Saves exactly these details for one account in this browser only. A blank value is dropped; all blank: forgone. */
export const saveMyDetails = (accountKey: string | null, details: MyDetails): MyDetails => {
  const cleaned: MyDetails = {
    name: textOf(details.name), enrolment: textOf(details.enrolment), address: textOf(details.address), place: textOf(details.place),
    phone: textOf(details.phone), court: textOf(details.court), bench: textOf(details.bench),
  };
  if (accountKey === null || accountKey === '') return cleaned;
  const store = storageOrNull();
  if (store === null) return cleaned;
  try {
    if (cleaned.name === '' && cleaned.enrolment === '' && cleaned.address === '' && cleaned.place === ''
      && cleaned.phone === '' && cleaned.court === '' && cleaned.bench === '') {
      store.removeItem(myDetailsKey(accountKey));
    } else {
      store.setItem(myDetailsKey(accountKey), JSON.stringify(cleaned));
    }
  } catch {
    // The box keeps working for this session even when the browser refuses storage.
  }
  return cleaned;
};

/** Forgets one account's details. No account means nothing to clear. */
export const clearMyDetails = (accountKey: string | null): void => {
  if (accountKey === null || accountKey === '') return;
  const store = storageOrNull();
  if (store === null) return;
  try {
    store.removeItem(myDetailsKey(accountKey));
  } catch {
    // Nothing was saved that this call could remove.
  }
};

/** True when the details hold something a paper can be filled from. */
export const hasMyDetails = (details: MyDetails): boolean =>
  details.name !== '' || details.enrolment !== '' || details.address !== '' || details.place !== ''
  || details.phone !== '' || details.court !== '' || details.bench !== '';
