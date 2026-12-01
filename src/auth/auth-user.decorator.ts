import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthenticatedRequest } from './auth.types';

/** Injects the verified user id from the token, or undefined when auth is off. */
export const AuthUserId = createParamDecorator(
  (_unused: unknown, context: ExecutionContext): string | undefined =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().authUserId,
);
