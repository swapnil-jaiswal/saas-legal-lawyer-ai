// Word choices in Drive: own appProperties key, no caseFile, ignored by older builds, removed with a deleted case.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { caseRecordOf } from '@arzi/core/caseFixtures';
import { emptyNameChoices, withWordChoice } from '@arzi/core/nameChoices';
import {
  clearNameChoicesFiles, createNameChoicesDriveApi, saveNameChoices,
} from './nameChoicesDrive';

const EMAIL = 'advocate@example.com';
const AT = '2031-03-01T10:00:00.000Z';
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
const files = {
  files: [
    { id: 'f1', name: 'name-choices-c1.json', appProperties: { nameChoices: 'c1' } },
    { id: 'f2', name: 'case-c1.json', appProperties: { caseFile: 'c1' } },
    { id: 'f3', name: 'draft-c1.json', appProperties: { draftId: 'c1', revision: '1', updatedAt: AT } },
  ],
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('createNameChoicesDriveApi', () => {
  it('lists only files with the nameChoices property and never a case file', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const { options } = drive(() => json(files));
    expect(await createNameChoicesDriveApi(options).listNameChoices()).toEqual([{ fileId: 'f1', caseId: 'c1' }]);
  });

  it('uploads one file named by case id only, with nameChoices and no caseFile', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const { calls, options } = drive(() => json({ id: 'f9', appProperties: { nameChoices: 'c1' } }));
    const item = withWordChoice(emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', AT);
    expect(await createNameChoicesDriveApi(options).uploadNameChoices(item)).toEqual({ fileId: 'f9', caseId: 'c1' });
    expect(calls[0]?.init.method).toBe('POST');
    const metadata = JSON.parse(String(calls[0]?.init.body).split('\r\n\r\n')[1]!.split('\r\n')[0]!) as {
      appProperties: Record<string, string>; name: string;
    };
    expect(metadata).toEqual({ name: 'name-choices-c1.json', parents: ['appDataFolder'], appProperties: { nameChoices: 'c1' } });
    expect(metadata.appProperties.caseFile).toBeUndefined();
  });

  it('empties the item and the file when the case is deleted', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const removed: string[] = [];
    const { options } = drive((url, init) => {
      if (init.method === 'DELETE') {
        removed.push(url.pathname.split('/').pop() ?? '');
        return new Response(null, { status: 204 });
      }
      if (url.pathname.endsWith('/files')) return json(files);
      return json({ id: 'f9', appProperties: { nameChoices: 'c1' } });
    });
    const api = createNameChoicesDriveApi(options);
    const put = vi.fn(async () => undefined);
    const remove = vi.fn(async () => undefined);
    await saveNameChoices({ put, remove }, api, caseRecordOf({ id: 'c1', deleted: true }), emptyNameChoices('c1'));
    expect(remove).toHaveBeenCalledWith('c1');
    expect(put).not.toHaveBeenCalled();
    expect(removed).toEqual(['f1']);
  });

  it('sends nothing at all with the switch off', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'off');
    const { calls, options } = drive(() => json(files));
    const api = createNameChoicesDriveApi(options);
    expect(await api.listNameChoices()).toEqual([]);
    expect(await api.downloadNameChoices('f1')).toBeNull();
    await api.uploadNameChoices(emptyNameChoices('c1'));
    await api.removeNameChoices('f1');
    await clearNameChoicesFiles(api);
    expect(calls).toEqual([]);
  });

  it('removes every file of the account when its data is deleted', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const removed: string[] = [];
    const { options } = drive((url, init) => {
      if (init.method === 'DELETE') {
        removed.push(url.pathname.split('/').pop() ?? '');
        return new Response(null, { status: 204 });
      }
      return json(files);
    });
    await clearNameChoicesFiles(createNameChoicesDriveApi(options));
    expect(removed).toEqual(['f1']);
  });
});
