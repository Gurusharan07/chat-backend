import { execFileSync, spawn } from 'child_process';
import { join } from 'path';

export interface TestDatabase {
  /** Connection string of the empty-but-migrated database. */
  url: string;
  stop(): Promise<void>;
}

/** Applies the real Prisma migrations (prisma/migrations) to the database at `url`. */
function applyMigrations(url: string): void {
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}

/**
 * Gives tests a real PostgreSQL with the real migrations applied.
 * - TEST_DATABASE_URL set: uses that server (for example the docker-compose Postgres).
 * - otherwise: starts a throwaway PostgreSQL from the `embedded-postgres` package. No Docker needed.
 */
export async function startTestDatabase(): Promise<TestDatabase> {
  const externalUrl = process.env['TEST_DATABASE_URL'];
  if (externalUrl) {
    applyMigrations(externalUrl);
    return { url: externalUrl, stop: async () => undefined };
  }

  // Start the throwaway server in its own process and wait until it says READY.
  const child = spawn(process.execPath, [join(__dirname, 'embedded-postgres-server.mjs')], {
    cwd: join(__dirname, '..', '..'),
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const port = await new Promise<number>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => reject(new Error(`Embedded PostgreSQL exited early (code ${String(code)})`)));
    child.stdout.on('data', (chunk: Buffer) => {
      const match = /READY (\d+)/.exec(chunk.toString());
      if (match?.[1]) resolve(Number(match[1]));
    });
  });

  const url = `postgresql://chat:chat@localhost:${port}/chat?schema=public`;
  applyMigrations(url);
  return {
    url,
    stop: async () => {
      // SIGTERM makes the helper stop PostgreSQL and delete its data folder.
      const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
      child.kill('SIGTERM');
      await exited;
    },
  };
}
