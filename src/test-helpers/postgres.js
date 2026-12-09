// New file, test helpers shared by the route tests ported from
// bng-service-migration

// A fake pg-pool, for tests that create the server but mock the queries. The
// server checks its Postgres connection when it is created, so without this
// those tests would need a database. Use it in a test file with:
//  jest.mock('pg-pool', () => require('#/test-helpers/postgres.js').mockPgPool)
// Jest moves jest.mock calls above the imports, so the factory has to require
// this file; it can't use an import.
export const mockPgPool = jest.fn().mockImplementation(() => ({
  query: jest.fn().mockResolvedValue({ rows: [] }),
  end: jest.fn().mockResolvedValue(),
  on: jest.fn()
}))

// An error like the ones pg throws when a query fails. Its code and detail are
// its own properties, so JSON.stringify(error) includes them, but not the
// message.
export const databaseError = () =>
  Object.assign(new Error('duplicate key value violates unique constraint'), {
    code: '23505',
    detail: 'Key (application_reference)=(BNGREG-JDSJ3-A4LI9) already exists.'
  })
