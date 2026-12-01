// Starts a throwaway PostgreSQL (embedded-postgres package) and keeps it running until stopped.
// Run as a separate process because the package is ESM-only. Prints "READY <port>" when usable.
import EmbeddedPostgres from 'embedded-postgres';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDirectory = mkdtempSync(join(tmpdir(), 'chat-pg-'));
const port = 54000 + Math.floor(Math.random() * 1000);
const server = new EmbeddedPostgres({
  databaseDir: dataDirectory,
  user: 'chat',
  password: 'chat',
  port,
  persistent: false,
});

async function shutdown() {
  try {
    await server.stop();
  } finally {
    rmSync(dataDirectory, { recursive: true, force: true });
    process.exit(0);
  }
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

await server.initialise();
await server.start();
await server.createDatabase('chat');
console.log(`READY ${port}`);
