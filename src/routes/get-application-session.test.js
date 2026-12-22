/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/GetApplicationSession/__tests__/index.spec.js
 * Changes in bng-service-migration: tests are async; mocks set with plain
 *   imports, not isolateModulesAsync; checks the query's arguments; each test
 *   has its own request; the session found has data in it, so it differs from
 *   "not found"; added tests for no session found and for a failing query
 * Changes when moved: Hapi's server.inject in place of the fake Azure context;
 *   checks the response is a string labelled as plain text, and the pool the
 *   query gets; `test` in place of `it`
 */

import { createServer } from '#/server.js'
import { getApplicationSessionByReferenceContactIdAndApplicationType } from '#/db/db-queries.js'
import { databaseError } from '#/test-helpers/postgres.js'

jest.mock('#/db/db-queries.js')

const validRequest = {
  applicationReference: 'mock application reference',
  contactId: 'mock contact ID',
  applicationType: 'mock application type'
}

describe('Get Application Session', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
  })

  afterAll(async () => {
    await server.stop()
  })

  const postGetApplicationSession = (payload) =>
    server.inject({
      method: 'POST',
      url: '/api/getapplicationsession',
      payload
    })

  test('Should get an application if contact ID application type and reference present', async () => {
    const applicationSession = {
      'application-reference': 'mock application reference',
      'land-boundary-checked': true
    }
    getApplicationSessionByReferenceContactIdAndApplicationType.mockResolvedValue(
      { rows: [{ application_session: applicationSession }] }
    )

    const res = await postGetApplicationSession(validRequest)

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual(applicationSession)
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(
      getApplicationSessionByReferenceContactIdAndApplicationType
    ).toHaveBeenCalledTimes(1)
    expect(
      getApplicationSessionByReferenceContactIdAndApplicationType
    ).toHaveBeenCalledWith(server.pg, [
      'mock application reference',
      'mock contact ID',
      'mock application type'
    ])
  })

  test('Should return an empty object if no application session is found', async () => {
    getApplicationSessionByReferenceContactIdAndApplicationType.mockResolvedValue(
      { rows: [] }
    )

    const res = await postGetApplicationSession(validRequest)

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual({})
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
  })

  test('Should fail if no contact ID', async () => {
    const res = await postGetApplicationSession({
      ...validRequest,
      contactId: ''
    })

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({})
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(
      getApplicationSessionByReferenceContactIdAndApplicationType
    ).not.toHaveBeenCalled()
  })

  test('Should fail if no application type', async () => {
    const res = await postGetApplicationSession({
      ...validRequest,
      applicationType: ''
    })

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({})
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(
      getApplicationSessionByReferenceContactIdAndApplicationType
    ).not.toHaveBeenCalled()
  })

  test('Should fail if no reference', async () => {
    const res = await postGetApplicationSession({
      ...validRequest,
      applicationReference: ''
    })

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({})
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(
      getApplicationSessionByReferenceContactIdAndApplicationType
    ).not.toHaveBeenCalled()
  })

  // Records today's behaviour: a failing query gives a 400 with the database
  // error's details in the body. A database failure isn't the caller's fault,
  // and its details shouldn't leave the service
  test("Should return the database error's details if the query fails", async () => {
    getApplicationSessionByReferenceContactIdAndApplicationType.mockRejectedValue(
      databaseError()
    )

    const res = await postGetApplicationSession(validRequest)

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({
      code: 'XX000',
      detail: 'mock database error detail'
    })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
  })
})
