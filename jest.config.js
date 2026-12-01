// Fast tests: no database, no Firebase, no Docker. The *.db.spec.ts files need a real PostgreSQL: see jest.db.config.js.
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/test'],
  testRegex: '.*\\.spec\\.ts$',
  testPathIgnorePatterns: ['/node_modules/', '\\.db\\.spec\\.ts$'],
};
