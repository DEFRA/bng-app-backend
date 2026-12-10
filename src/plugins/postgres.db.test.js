import Hapi from '@hapi/hapi'
import { config } from '#/config.js'
import { postgres } from './postgres.js'

// Runs against the test database started by scripts/test-with-db.sh, with
// the changelog and boundary data applied
describe('#postgres with a database', () => {
  let server

  // Initialising the server runs the plugin's connection check. The timeout
  // is longer than the plugin's 10 second connection timeout, so a database
  // that can't be reached fails with the connection error, not a Jest timeout
  beforeAll(async () => {
    server = Hapi.server()
    server.decorate('server', 'logger', {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn()
    })
    await server.register({
      plugin: postgres.plugin,
      options: config.get('postgres')
    })
    await server.initialize()
  }, 15000)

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
