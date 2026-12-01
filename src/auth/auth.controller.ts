import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { IsUUID } from 'class-validator';
import { AuthService } from './auth.service';
import { Public } from './public.decorator';

class IssueTokenDto {
  @IsUUID()
  userId!: string;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Demo token issuer, see AuthService.issueToken. */
  @Public()
  @Post('token')
  @HttpCode(200)
  issueToken(@Body() dto: IssueTokenDto): Promise<{ accessToken: string }> {
    return this.auth.issueToken(dto.userId);
  }
}
