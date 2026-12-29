// A 403 from Drive means several things. Only missing permission asks the advocate to connect again.
import { describe, expect, it } from 'vitest';
import { DriveAccountError, DrivePermissionError } from '../contract';
import { createDriveApi } from './drive';

const failed = async (body: string): Promise<unknown> => {
  const fetchImpl = (async (input: string) =>
    new URL(input).pathname.endsWith('/about')
      ? Response.json({ user: { emailAddress: 'advocate' + '@' + 'example.com' } })
      : new Response(body, { status: 403 })) as unknown as typeof fetch;
  const drive = createDriveApi({
    getAccessToken: async () => 'fake-token',
    expectedEmail: 'advocate' + '@' + 'example.com',
    fetchImpl,
  });
  return drive.listRemote().then(() => null, (error: unknown) => error);
};

const legacy = (reason: string) => JSON.stringify({ error: { code: 403, message: 'invented', errors: [{ reason }] } });

describe('403 from Drive', () => {
  it.each([
    ['insufficientPermissions', legacy('insufficientPermissions')],
    ['insufficientScopes', legacy('insufficientScopes')],
    ['a detail reason', JSON.stringify({ error: { details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] } })],
    [
      'PERMISSION_DENIED about scopes',
      JSON.stringify({ error: { status: 'PERMISSION_DENIED', message: 'Request had insufficient authentication scopes.' } }),
    ],
  ])('is missing permission: %s', async (_name, body) => {
    const error = await failed(body);
    expect(error).toBeInstanceOf(DrivePermissionError);
    expect((error as DriveAccountError).reason).toBe('unauthorized');
  });

  it.each([
    ['userRateLimitExceeded', legacy('userRateLimitExceeded')],
    ['rateLimitExceeded', legacy('rateLimitExceeded')],
    ['dailyLimitExceeded', legacy('dailyLimitExceeded')],
    ['storageQuotaExceeded', legacy('storageQuotaExceeded')],
    // One file, not the permission: connecting again could not cure it.
    ['appNotAuthorizedToFile', legacy('appNotAuthorizedToFile')],
    ['domainPolicy', legacy('domainPolicy')],
    ['accessNotConfigured', legacy('accessNotConfigured')],
    ['PERMISSION_DENIED about something else', JSON.stringify({ error: { status: 'PERMISSION_DENIED', message: 'invented' } })],
    ['no body', ''],
    ['a body that is not JSON', '<html>'],
    ['an odd shape', JSON.stringify({ error: { errors: 'x', details: [null] } })],
  ])('stays an ordinary failure: %s', async (_name, body) => {
    const error = await failed(body);
    expect(error).not.toBeInstanceOf(DriveAccountError);
    expect((error as Error).message).toContain('HTTP 403');
  });
});
