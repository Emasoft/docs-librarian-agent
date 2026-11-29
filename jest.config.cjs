/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/tests'],
  testMatch: [
    '**/__tests__/**/*.ts',
    '**/?(*.)+(spec|test).ts'
  ],
  // WHY 120s (was 10s): a CPU peak (other processes, loaded machine) can stall a test for many
  // seconds; the default only bounds tests that hang outright, and tests that need a tighter or
  // longer bound set their own. A genuinely hung test still fails, just later.
  testTimeout: 120000,
  maxWorkers: 1, // Run tests serially to avoid network conflicts (and CPU oversubscription)
  // WHY no forceExit (TRDD-QTGO9IRI): forceExit: true made Jest exit even when a test left a
  // timer, socket or child process open, and printed "Force exiting Jest" on every run, so a leak
  // could never show. Without it, a leaked handle shows up as "Jest did not exit one second after
  // the test run has completed" and the run does not end; --detectOpenHandles then names it.
  transform: {
    '^.+\\.ts$': ['ts-jest', {
      useESM: false,
      tsconfig: {
        module: 'commonjs',
        experimentalDecorators: true,
        emitDecoratorMetadata: true
      }
    }],
  },
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
    '!src/index.ts',
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
};