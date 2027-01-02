// The download record of the full final Word check: kept in this page's memory only, no storage, no sync and no
// text, just the time of the download and a digest of the text parts of the file that was made.
import type { PackageParts } from '@arzi/core/wordFull/types';
import { inflateRaw } from '../../app/exportDeps';
import { unzipAll } from './unzipAll';
import type { SinceDownload } from './fullCheckTypes';

/** The text parts whose bytes stand for the draft's words: a change in any other part does not change the check. */
const CHECKED_ENTRY = /^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/;

interface RecordEntry {
  at: string;
  /** The digest is started when the download is made and awaited only when the draft is asked about later. */
  digest: Promise<string | null>;
}

const records = new Map<string, RecordEntry>();

/** The key of a draft's download of one document. */
export const downloadKey = (draftId: string, documentId: string): string => `${draftId}\u0000${documentId}`;

const toHex = (bytes: Uint8Array): string =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** SHA-256 hex over the matching entries in path order, each as its path, a zero byte and its bytes. */
const digestOfParts = async (parts: PackageParts): Promise<string | null> => {
  try {
    const names = [...parts.keys()].filter((name) => CHECKED_ENTRY.test(name)).sort();
    const encoder = new TextEncoder();
    const pieces: Uint8Array[] = [];
    let total = 0;
    for (const name of names) {
      const bytes = parts.get(name);
      if (bytes === null || bytes === undefined) return null;
      const nameBytes = encoder.encode(name);
      const zero = new Uint8Array([0]);
      pieces.push(nameBytes, zero, bytes);
      total += nameBytes.length + 1 + bytes.length;
    }
    const all = new Uint8Array(total);
    let at = 0;
    for (const piece of pieces) { all.set(piece, at); at += piece.length; }
    const hash = await crypto.subtle.digest('SHA-256', all);
    return toHex(new Uint8Array(hash));
  } catch {
    return null;
  }
};

/** Notes that the draft's file was downloaded at this time; the made file's bytes are not kept. */
export const noteDownload = (key: string, zipBytes: Uint8Array, at: string): Promise<void> => {
  const digest = (async () => {
    const parts = await unzipAll(zipBytes, inflateRaw);
    return parts === null ? null : digestOfParts(parts);
  })();
  records.set(key, { at, digest });
  return digest.then(() => undefined);
};

/** Whether the draft's parts now would write the same text parts as the file downloaded last, and when that was. */
export const sinceDownload = async (key: string, parts: PackageParts): Promise<SinceDownload> => {
  const record = records.get(key);
  if (record === undefined) return { kind: 'no_record' };
  const recorded = await record.digest;
  if (recorded === null) return { kind: 'no_record' };
  const current = await digestOfParts(parts);
  if (current === null) return { kind: 'changed', at: record.at };
  return current === recorded ? { kind: 'same', at: record.at } : { kind: 'changed', at: record.at };
};

/** Drops every record: a fresh session, or a test starting from nothing. */
export const forgetDownloads = (): void => {
  records.clear();
};
