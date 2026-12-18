/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/errors-lib/__tests__/duplicate-application-reference-error-spec.js
 * Changes in bng-service-migration: checks the error directly instead of in a
 *   catch
 * Changes when moved: imports the error directly, not from errors.js; checks
 *   the error is an Error; renamed the mock reference; not async; test names
 *   fixed
 */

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
