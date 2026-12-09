// Copied from bng-service-migration
// packages/errors-lib/__tests__/duplicate-application-reference-error-spec.js
// Changes: imports the error directly, not from errors.js; checks a new error
// instead of one thrown and caught, so the test can't pass without checking;
// test names fixed.
import DuplicateApplicationReferenceError from './duplicate-application-reference-error.js'

const applicationReference = 'mock application reference'
const errorMessage = 'mock error message'

describe('DuplicateApplicationReferenceError', () => {
  it('should supplement a standard Error with an application reference', () => {
    const err = new DuplicateApplicationReferenceError(
      applicationReference,
      errorMessage
    )

    expect(err).toBeInstanceOf(Error)
    expect(err.applicationReference).toBe(applicationReference)
    expect(err.message).toBe(errorMessage)
  })
})
