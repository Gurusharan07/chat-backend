// Tests against a real PostgreSQL (embedded, or TEST_DATABASE_URL) with the real Prisma migrations.
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  testRegex: '.*\\.db\\.spec\\.ts$',
  testTimeout: 60000,
  maxWorkers: 1,
};
