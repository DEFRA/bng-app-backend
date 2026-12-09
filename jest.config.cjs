module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/**/*.test.js'],
  // Before each test, forget every mock's calls and return values, and put
  // back the real functions jest.spyOn replaced, so no test depends on what
  // an earlier one set up
  clearMocks: true,
  resetMocks: true,
  restoreMocks: true,
  collectCoverage: true,
  collectCoverageFrom: ['<rootDir>/src/**/*.js'],
  coverageDirectory: '<rootDir>/coverage',
  coverageReporters: ['text', 'lcov'],
  moduleNameMapper: {
    '^#/(.*)$': '<rootDir>/src/$1'
  },
  transform: {
    '^.+\\.js$': 'babel-jest'
  },
  // CDP's @defra packages are ES modules only, so Babel must convert them too
  transformIgnorePatterns: ['/node_modules/(?!@defra/)']
}
