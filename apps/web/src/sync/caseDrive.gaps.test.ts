// C2c-1: case files in Drive, when Drive refuses the token, the account check or a page of the listing.
import { describe, expect, it, vi } from 'vitest';
import { DriveAccountError } from '../contract';
import { createCaseDriveApi } from './caseDrive';

const EMAIL = 'advocate@example.com';
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const drive = (answer: (url: URL, init: RequestInit) => Response, email = EMAIL) => {
  const calls: { url: URL; init: RequestInit }[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/about')) return json({ user: { emailAddress: email } });
    calls.push({ url, init });
    return answer(url, init);
  }) as unknown as typeof fetch;
  return { calls, options: { getAccessToken: async () => 'made-up', expectedEmail: EMAIL, fetchImpl } };
};

describe('createCaseDriveApi: a refused token or account check', () => {
  it('a 401 on a listing is an account problem, so the session can revoke the token', async () => {
    const { options } = drive(() => new Response('', { status: 401 }));
    await expect(createCaseDriveApi(options).listCases()).rejects.toBeInstanceOf(DriveAccountError);
  });
});

describe('createCaseDriveApi: the listing over more than one page', () => {
  it('the second page is asked for with its token, and its case files are kept', async () => {
    const { options } = drive((url) => (url.searchParams.get('pageToken') === null
      ? json({ nextPageToken: 'page-2', files: [{ id: 'f1', appProperties: { caseFile: 'd1' } }] })
      : json({ files: [{ id: 'f3', appProperties: { caseFile: 'd2' } }] })));
    expect(await createCaseDriveApi(options).listCases()).toEqual([{ fileId: 'f1', caseId: 'd1' }, { fileId: 'f3', caseId: 'd2' }]);
  });
});
