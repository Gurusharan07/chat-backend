import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/** Global so the user and chat repositories can inject PrismaService without importing this module. */
@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
