// New file, tests the Postgres plugin against a real database

import {
  startTestDatabaseServer,
  testDatabaseTimeout
} from '#/test-helpers/test-database.js'

// Runs against the test database started by scripts/test-with-db.sh, with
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
