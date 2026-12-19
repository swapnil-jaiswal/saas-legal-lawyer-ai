// Admin page LATER items: the client of the four new admin paths (AL-4). Not built yet (contract AL-0).
import type { AdminClientDeps } from '../contractAdmin';
import type { AdminLaterClient, CreateAdminLaterClient } from '../contractAdminLater';

export const createAdminLaterClient: CreateAdminLaterClient = (d: AdminClientDeps): AdminLaterClient => {
  void d;
  throw new Error('not built yet');
};
