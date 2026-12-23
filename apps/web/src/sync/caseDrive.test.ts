// C2c-1: case files in Drive. The last test passes today: an older build ignores a case file.
import { describe, expect, it, vi } from 'vitest';
import { caseRecordOf } from '@arzi/core/caseFixtures';
import { createCaseDriveApi } from './caseDrive';
import { createDriveApi } from './drive';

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
const files = { files: [{ id: 'f1', name: 'case-d1.json', appProperties: { caseFile: 'd1' } }, { id: 'f2', name: 'draft-d1.json', appProperties: { draftId: 'd1', revision: '1', updatedAt: 'x' } }] };

describe('createCaseDriveApi', () => {
  it('lists case files only', async () => {
    const { options } = drive(() => json(files));
    expect(await createCaseDriveApi(options).listCases()).toEqual([{ fileId: 'f1', caseId: 'd1' }]);
  });
  it('always creates a file and names it by id only', async () => {
    const { calls, options } = drive(() => json({ id: 'f9', appProperties: { caseFile: 'd1' } }));
    expect(await createCaseDriveApi(options).uploadCase(caseRecordOf())).toEqual({ fileId: 'f9', caseId: 'd1' });
    expect(calls[0]?.init.method).toBe('POST');
    const metadata = JSON.parse(String(calls[0]?.init.body).split('\r\n\r\n')[1]!.split('\r\n')[0]!) as unknown;
    expect(metadata).toEqual({ name: 'case-d1.json', parents: ['appDataFolder'], appProperties: { caseFile: 'd1' } });
  });
  it('reads a file, a missing file, and refuses one that is no case without quoting it', async () => {
    const at = (response: () => Response) => createCaseDriveApi(drive(response).options).downloadCase('f1');
    expect(await at(() => json(caseRecordOf()))).toEqual(caseRecordOf());
    expect(await at(() => json({}, 404))).toBeNull();
    const error = await at(() => json({ name: 'Orsolin Vantrepp' })).catch((one: unknown) => one);
    expect(String(error)).toMatch(/f1/);
    expect(String(error)).not.toMatch(/Orsolin/);
  });
  it('sends nothing for another account or after a sign-out', async () => {
    const other = drive(() => json(files), ['someone', 'example.com'].join('@'));
    await expect(createCaseDriveApi(other.options).listCases()).rejects.toMatchObject({ reason: 'mismatch' });
    expect(other.calls).toEqual([]);
    const ended = drive(() => json(files));
    await expect(createCaseDriveApi({ ...ended.options, signal: AbortSignal.abort() }).removeCase('f1')).rejects.toMatchObject({ name: 'AbortError' });
    expect(ended.calls).toEqual([]);
  });
});

describe('the drafts listing of an older build', () => {
  it('ignores a case file', async () => {
    const { options } = drive(() => json(files));
    expect((await createDriveApi(options).listRemote()).map((one) => one.fileId)).toEqual(['f2']);
  });
});
