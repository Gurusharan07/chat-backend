import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { CreateUserDto } from './dto';
import { User } from './user.model';
import { UsersService } from './users.service';

/** Not part of the brief: a minimal way to create users so the 6 chat APIs can be exercised. */
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Public() // sign-up stays open when auth is on
  @Post()
  create(@Body() dto: CreateUserDto): Promise<User> {
    return this.users.create(dto.displayName);
  }

  @Get(':userId')
  get(@Param('userId', ParseUUIDPipe) userId: string): Promise<User> {
    return this.users.getOrThrow(userId);
  }
}
