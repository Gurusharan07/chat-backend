import { Request } from 'express';
import { ForbiddenError } from '../common/domain-errors';

/** Express request after the AuthGuard has verified a token (only set when AUTH_MODE=jwt). */
export interface AuthenticatedRequest extends Request {
  authUserId?: string;
}

/**
 * When a token was verified, the user id sent in the body, query or path must be the token owner.
 * When auth is off (authUserId is undefined) the claimed id is trusted, as the brief describes.
 */
export function assertSameUser(authUserId: string | undefined, claimedUserId: string): void {
  if (authUserId !== undefined && authUserId !== claimedUserId) {
    throw new ForbiddenError('The user id in the request does not match the authenticated user');
  }
}
