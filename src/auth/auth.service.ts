import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedError, ValidationError } from '../common/domain-errors';
import { UsersService } from '../users/users.service';

interface TokenPayload {
  sub: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly jwt: JwtService,
    private readonly users: UsersService,
    private readonly config: ConfigService,
  ) {}

  /** True when requests must carry a valid bearer token. */
  isEnabled(): boolean {
    return this.config.get<string>('AUTH_MODE', 'off') === 'jwt';
  }

  /**
   * Demo token issuer: there are no passwords in this project, so it only checks that the user exists.
   * In a real system an identity provider would issue the token after a proper login.
   */
  async issueToken(userId: string): Promise<{ accessToken: string }> {
    if (!this.isEnabled()) throw new ValidationError('Auth is disabled (AUTH_MODE=off)');
    await this.users.getOrThrow(userId);
    const payload: TokenPayload = { sub: userId };
    return { accessToken: await this.jwt.signAsync(payload) };
  }

  /** Returns the user id inside a valid token, or throws UnauthorizedError. */
  async verify(token: string): Promise<string> {
    try {
      const payload = await this.jwt.verifyAsync<TokenPayload>(token);
      return payload.sub;
    } catch {
      throw new UnauthorizedError('Invalid or expired token');
    }
  }
}
