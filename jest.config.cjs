/*
 * CDP Migration
 * New setup file in bng-app-backend: Jest settings, in place of the
 *   template's Vitest ones; based on bng-service-migration's
 *   packages/azure-functions/jest.config.cjs and jest.config.json
 */

// Settings shared by both groups of tests
const project = {
  testEnvironment: 'node',
  // Before each test, forget every mock's calls and return values, and put
  // back the real functions jest.spyOn replaced, so no test depends on what
  // an earlier one set up
  clearMocks: true,
  resetMocks: true,
  restoreMocks: true,
  moduleNameMapper: {
    '^#/(.*)$': '<rootDir>/src/$1'
  },
  transform: {
    '^.+\\.js$': 'babel-jest'
  },
  // CDP's @defra packages are ES modules only, so Babel must convert them too
  transformIgnorePatterns: ['/node_modules/(?!@defra/)']
}

module.exports = {
  collectCoverage: true,
  collectCoverageFrom: [
    '<rootDir>/src/**/*.js',
    '!<rootDir>/src/**/*.test.js',
    '!<rootDir>/src/test-helpers/**'
  ],
  coverageDirectory: '<rootDir>/coverage',
  coverageReporters: ['text', 'lcov'],
  // Two groups, chosen with --selectProjects. "unit" needs nothing else
  // running. "integration" needs the test database and storage that
  // scripts/integration-test.sh starts.
  projects: [
    {
      ...project,
      displayName: 'unit',
      testMatch: ['<rootDir>/src/**/*.test.js'],
      testPathIgnorePatterns: ['/node_modules/', '\\.integration\\.test\\.js$']
    },
    {
      ...project,
      displayName: 'integration',
      testMatch: ['<rootDir>/src/**/*.integration.test.js']
    }
  ]
}
