// Copied from bng-service-migration
// packages/azure-functions/IsPointInEngland/__tests__/index.spec.js
// Changes: Hapi's server.inject in place of the fake Azure context; checks the
// response is a string labelled as plain text, and the query's arguments; added
// a test for a failing query; import paths.
import { createServer } from '#/server.js'
import { isPointInEngland } from '#/db/db-queries.js'
import { databaseError } from '#/test-helpers/postgres.js'

jest.mock('#/db/db-queries.js')

// The server checks its Postgres connection when it is created; these tests
// mock the queries, so they give it a fake pool instead of a database
jest.mock('pg-pool', () => require('#/test-helpers/postgres.js').mockPgPool)

describe('is Point In England', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
  })

  afterAll(async () => {
    await server.stop()
  })

  const postPoint = (payload) =>
    server.inject({ method: 'POST', url: '/api/ispointinengland', payload })

  test('Should get isPointInEngland response if point is valid', async () => {
    isPointInEngland.mockResolvedValue({
      rows: [{ fn_is_point_in_england_27700: true }]
    })

    const res = await postPoint({ point: { easting: 1000, northing: 2000 } })

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual({ isPointInEngland: true })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(isPointInEngland).toHaveBeenCalledTimes(1)
    expect(isPointInEngland).toHaveBeenCalledWith(server.pg, [1000, 2000])
  })

  test('Should fail if no point', async () => {
    const res = await postPoint({})

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({})
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(isPointInEngland).not.toHaveBeenCalled()
  })

  test('Should fail if no easting', async () => {
    const res = await postPoint({ point: { northing: 1000 } })

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({})
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(isPointInEngland).not.toHaveBeenCalled()
  })

  test('Should fail if no northing', async () => {
    const res = await postPoint({ point: { easting: 1000 } })

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({})
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(isPointInEngland).not.toHaveBeenCalled()
  })

  test("Should return the database error's details if the query fails", async () => {
    isPointInEngland.mockRejectedValue(databaseError())

    const res = await postPoint({ point: { easting: 1000, northing: 2000 } })

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({
      code: 'XX000',
      detail: 'mock database error detail'
    })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
  })
})
