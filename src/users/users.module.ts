import { Module } from '@nestjs/common';
import { PrismaUserRepository } from './prisma-user.repository';
import { USER_REPOSITORY } from './user.repository';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  controllers: [UsersController],
  providers: [UsersService, { provide: USER_REPOSITORY, useClass: PrismaUserRepository }],
  exports: [UsersService],
})
export class UsersModule {}
