/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/Shared/__tests__/database.spec.js
 * New file in bng-service-migration: closing testing gap of the functions'
 *   database, which had no tests against a real database
 * Changes when moved: queries through the Postgres plugin's pool, not
 *   getDBConnection; scripts/integration-test.sh applies the schema, not the
 *   test; removed the bng. schema prefix; renamed the describe block;
 *   test.each in place of it.each
 */

import {
  startTestDatabaseServer,
  testDatabaseTimeout
} from '#/test-helpers/test-database.js'

// Runs against the test database started by scripts/integration-test.sh, with
// the changelog and boundary data applied
describe('#postgres with a database', () => {
  let server

  beforeAll(async () => {
    server = await startTestDatabaseServer()
  }, testDatabaseTimeout)

  afterAll(async () => {
    await server.stop()
  })

  test.each([
    { place: 'Westminster', easting: 530000, northing: 179500, expected: true },
    { place: 'Edinburgh', easting: 325900, northing: 673500, expected: false }
  ])(
    'fn_is_point_in_england_27700 gives $expected for $place',
    async ({ easting, northing, expected }) => {
      const result = await server.pg.query(
        'SELECT fn_is_point_in_england_27700($1, $2) AS is_in_england',
        [easting, northing]
      )

      expect(result.rows).toEqual([{ is_in_england: expected }])
    }
  )
})
