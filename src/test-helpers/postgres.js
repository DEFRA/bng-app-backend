/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/__test-helpers__/postgres.js
 * New file in bng-service-migration: test helpers shared by the function
 *   tests, for closing testing gaps of the functions' failing queries
 * Changes when moved: None
 */

// An error like the ones pg throws when a query fails. Its code and detail are
// its own properties, so JSON.stringify(error) includes them, but not the
// message.
export const databaseError = () =>
  Object.assign(new Error('mock database error'), {
    code: 'XX000',
    detail: 'mock database error detail'
  })
