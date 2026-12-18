// Admin page v1, piece P5: the gate of every /v1/admin/* path. Every failure is 404 not_found. Contract stub (A0):
// throws until P5 builds it, and no route calls it yet.
//
// Order: ADMIN_GOOGLE_CLIENT_ID set; Origin present and listed (as allowedOrigin in routes/auth.ts); POST with a JSON
// body; Bearer only; the token verifies for ADMIN_GOOGLE_CLIENT_ID with email_verified, `nonce` and `iat`; KV
// `admin:<email>` = {"sub":"..."} equal to its sub (a KV error is 404 too). The DO session check follows in every op.
//
// Decision (A0, trust on first use): KV `admin:<email>` may hold {"sub":null}, meaning "pin the sub at the first
// successful fresh admin sign-in". The gate then passes a token that meets every other check with pinSub true, and
// the route writes {"sub":"<that sub>"} over the key only after the DO bound the token's fresh nonce (the first op
// answered ok). From then on only that sub passes. Any other shape is 404. See packages/core/src/apiAdmin.ts.
import type { CheckAdmin } from '../signaturesAdmin'

export const checkAdmin: CheckAdmin = async (_req, _env, _deps, _op) => {
  throw new Error('not built yet')
}
