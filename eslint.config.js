import neostandard from 'neostandard'
import jest from 'eslint-plugin-jest'
import tseslint from 'typescript-eslint'

const testFiles = ['**/*.test.js', 'src/test-helpers/**/*.js']

export default [
  ...neostandard({
    env: ['node', 'jest'],
    ignores: [...neostandard.resolveIgnoresFromGitignore()],
    noJsx: true,
    noStyle: true
  }),
  {
    files: testFiles,
    ...jest.configs['flat/recommended']
  },
  {
    files: testFiles,
    plugins: { '@typescript-eslint': tseslint.plugin },
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname
      }
    },
    rules: {
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      // Not in Jest's recommended rules
      'jest/no-test-return-statement': 'error',
      // Only warnings in Jest's recommended rules, and lint doesn't fail on warnings
      'jest/no-disabled-tests': 'error',
      'jest/no-commented-out-tests': 'error',
      'jest/expect-expect': 'error',
      // Most describe names are route constants, which the rule can't tell are strings
      'jest/valid-title': ['error', { ignoreTypeOfDescribeName: true }]
    }
  }
]
