/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/IsPointInEngland/__tests__/index.spec.js
 * Changes in bng-service-migration: tests are async; mocks set with plain
 *   imports, not isolateModulesAsync; checks the query's arguments; added
 *   tests for the query returning false, blank coordinates and a failing query
 * Changes when moved: Hapi's server.inject in place of the fake Azure context;
 *   checks the response is a string labelled as plain text, and the pool the
 *   query gets; `test` in place of `it`
 */

import { createServer } from '#/server.js'
import { isPointInEngland } from '#/db/db-queries.js'
import { databaseError } from '#/test-helpers/postgres.js'

jest.mock('#/db/db-queries.js')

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

  test.each([true, false])(
    "Should return the query's answer, %s, if point is valid",
    async (inEngland) => {
      isPointInEngland.mockResolvedValue({
        rows: [{ fn_is_point_in_england_27700: inEngland }]
      })

      const res = await postPoint({ point: { easting: 1000, northing: 2000 } })

      expect(res.statusCode).toEqual(200)
      expect(JSON.parse(res.payload)).toEqual({ isPointInEngland: inEngland })
      expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
      expect(isPointInEngland).toHaveBeenCalledTimes(1)
      expect(isPointInEngland).toHaveBeenCalledWith(server.pg, [1000, 2000])
    }
  )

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

  // Records today's behaviour: isNaN(null) and isNaN('') are both false, so a
  // blank coordinate passes the check and goes to the database
  test.each([null, ''])(
    'Should send a blank easting of %p to the database',
    async (easting) => {
      isPointInEngland.mockResolvedValue({
        rows: [{ fn_is_point_in_england_27700: false }]
      })

      const res = await postPoint({ point: { easting, northing: 1000 } })

      expect(res.statusCode).toEqual(200)
      expect(isPointInEngland).toHaveBeenCalledWith(server.pg, [easting, 1000])
    }
  )

  // Records today's behaviour: a failing query gives a 400 with the database
  // error's details in the body. A database failure isn't the caller's fault,
  // and its details shouldn't leave the service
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
