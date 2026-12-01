import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { Firestore, getFirestore } from 'firebase-admin/firestore';

export const FIRESTORE = Symbol('FIRESTORE');

@Global()
@Module({
  providers: [
    {
      provide: FIRESTORE,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Firestore => {
        const projectId = config.getOrThrow<string>('FIREBASE_PROJECT_ID');
        // With FIRESTORE_EMULATOR_HOST set the SDK talks to the emulator and needs no credentials.
        const usingEmulator = Boolean(config.get<string>('FIRESTORE_EMULATOR_HOST'));
        const app =
          getApps()[0] ??
          initializeApp(usingEmulator ? { projectId } : { projectId, credential: applicationDefault() });
        return getFirestore(app);
      },
    },
  ],
  exports: [FIRESTORE],
})
export class FirebaseModule {}
