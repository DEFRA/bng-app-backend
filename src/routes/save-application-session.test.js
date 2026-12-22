/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/SaveApplicationSession/__tests__/index.spec.js
 * Changes in bng-service-migration: tests are async; mocks set with plain
 *   imports, not isolateModulesAsync; checks the queries' arguments and the
 *   session saved; removed the mocks of getProjectNameByApplicationReference, a
 *   query that doesn't exist; the new reference tests send what the webapp
 *   sends on a first save, one for each application type, in place of an empty
 *   reference; the notification sent is checked in a test of its own; the
 *   project name tests send a project name; added tests for project names of
 *   allocations and combined cases, an application type the database refuses
 *   and a failing query
 * Changes when moved: Hapi's server.inject in place of the fake Azure context;
 *   checks the response is a string labelled as plain text, and the pool the
 *   queries get; left out the storage queue checks (ADR-0019), so the
 *   notification test is left out, and the two tests that differed only in the
 *   queue setting are one; added tests for the request size limit; `test` in
 *   place of `it`
 */

import { randomUUID } from 'crypto'
import { createServer } from '#/server.js'
import {
  createApplicationReference,
  createCreditsAppReference,
  saveApplicationSession,
  updateProjectName
} from '#/db/db-queries.js'
import { databaseError } from '#/test-helpers/postgres.js'

jest.mock('#/db/db-queries.js')

const gainSiteReference = 'BNGREG-JDSJ3-A4LI9'
const creditReference = 'BNGCRD-TEST1-T3ST2'
const megabyte = 1024 * 1024

describe('Save Application Session', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
  })

  afterAll(async () => {
    await server.stop()
  })

  beforeEach(() => {
    saveApplicationSession.mockResolvedValue({
      rows: [{ application_session_id: randomUUID() }]
    })
  })

  const postSession = (payload) =>
    server.inject({
      method: 'POST',
      url: '/api/saveapplicationsession',
      payload
    })

  // The session the route saved, after checking it was saved once, with the
  // service's pool, under the given reference
  const savedSession = (reference) => {
    expect(saveApplicationSession).toHaveBeenCalledTimes(1)
    expect(saveApplicationSession).toHaveBeenCalledWith(server.pg, [
      reference,
      expect.any(String)
    ])
    return JSON.parse(saveApplicationSession.mock.calls[0][1][1])
  }

  // Each application type keeps its reference under its own key in the
  // session. When that key is missing, the route makes a new reference, stores
  // it under that key, and returns it. Registrations, allocations and combined
  // cases get references from createApplicationReference, credits purchases
  // from createCreditsAppReference.
  //
  // The requests are what the webapp sends on a journey's first save. Starting
  // a journey clears the session and sets only the application type, so the
  // first save has no reference key at all. Before saving, the webapp adds the
  // contact ID, and the organisation ID when the user represents an
  // organisation. It then stores the returned reference under the application
  // type's key. See, in bng-service-migration:
  // packages/webapp/src/utils/new-application.js
  // packages/webapp/src/plugins/on-post-handler.js
  test.each([
    {
      applicationType: 'Registration',
      referenceKey: 'application-reference',
      reference: gainSiteReference,
      createReference: createApplicationReference,
      otherCreateReference: createCreditsAppReference
    },
    {
      applicationType: 'Allocation',
      referenceKey: 'developer-app-reference',
      reference: gainSiteReference,
      createReference: createApplicationReference,
      otherCreateReference: createCreditsAppReference
    },
    {
      applicationType: 'CreditsPurchase',
      referenceKey: 'credits-purchase-application-reference',
      reference: creditReference,
      createReference: createCreditsAppReference,
      otherCreateReference: createApplicationReference
    },
    {
      applicationType: 'CombinedCase',
      referenceKey: 'combined-case-application-reference',
      reference: gainSiteReference,
      createReference: createApplicationReference,
      otherCreateReference: createCreditsAppReference
    }
  ])(
    'Should generate a reference when a valid $applicationType request with no reference is saved',
    async (testCase) => {
      const { reference, referenceKey, createReference, otherCreateReference } =
        testCase
      createReference.mockResolvedValue({
        rows: [{ application_reference: reference }]
      })
      const session = {
        'contact-id': 'mock-contact-id',
        'application-type': testCase.applicationType,
        'organisation-id': 'mock-organisation-id'
      }

      const res = await postSession(session)

      expect(res.statusCode).toEqual(200)
      expect(res.payload).toEqual(`"${reference}"`)
      expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
      expect(createReference).toHaveBeenCalledTimes(1)
      expect(createReference).toHaveBeenCalledWith(server.pg, [
        'mock-contact-id',
        testCase.applicationType,
        'mock-organisation-id'
      ])
      expect(otherCreateReference).not.toHaveBeenCalled()
      expect(savedSession(reference)).toEqual({
        ...session,
        [referenceKey]: reference
      })
    }
  )

  test('Should update a project name when a valid request is saved using a contact ID and application type Allocation', async () => {
    const session = {
      'contact-id': 'mock-contact-id',
      'application-type': 'Allocation',
      'developer-app-reference': gainSiteReference,
      'developer-planning-development-name': 'mock development'
    }

    const res = await postSession(session)

    expect(res.statusCode).toEqual(200)
    expect(res.payload).toEqual(`"${gainSiteReference}"`)
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(createApplicationReference).not.toHaveBeenCalled()
    expect(createCreditsAppReference).not.toHaveBeenCalled()
    expect(updateProjectName).toHaveBeenCalledTimes(1)
    expect(updateProjectName).toHaveBeenCalledWith(server.pg, [
      gainSiteReference,
      'mock development'
    ])
    expect(savedSession(gainSiteReference)).toEqual(session)
  })

  // A combined case keeps its project name under the same key as an
  // allocation. See, in bng-service-migration:
  // packages/webapp/src/utils/combined-case-application.js
  test('Should update a project name when a valid request is saved using a contact ID and application type CombinedCase', async () => {
    const session = {
      'contact-id': 'mock-contact-id',
      'application-type': 'CombinedCase',
      'combined-case-application-reference': gainSiteReference,
      'developer-planning-development-name': 'mock development'
    }

    const res = await postSession(session)

    expect(res.statusCode).toEqual(200)
    expect(res.payload).toEqual(`"${gainSiteReference}"`)
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(createApplicationReference).not.toHaveBeenCalled()
    expect(createCreditsAppReference).not.toHaveBeenCalled()
    expect(updateProjectName).toHaveBeenCalledTimes(1)
    expect(updateProjectName).toHaveBeenCalledWith(server.pg, [
      gainSiteReference,
      'mock development'
    ])
    expect(savedSession(gainSiteReference)).toEqual(session)
  })

  test('Should update a project name when a valid request is saved using a contact ID and application type Credit Purchase', async () => {
    const session = {
      'contact-id': 'mock-contact-id',
      'application-type': 'CreditsPurchase',
      'credits-purchase-application-reference': creditReference,
      'credits-purchase-planning-development-name': 'mock project name'
    }

    const res = await postSession(session)

    expect(res.statusCode).toEqual(200)
    expect(res.payload).toEqual(`"${creditReference}"`)
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(createApplicationReference).not.toHaveBeenCalled()
    expect(createCreditsAppReference).not.toHaveBeenCalled()
    expect(updateProjectName).toHaveBeenCalledTimes(1)
    expect(updateProjectName).toHaveBeenCalledWith(server.pg, [
      creditReference,
      'mock project name'
    ])
    expect(savedSession(creditReference)).toEqual(session)
  })

  test('Should save a valid session with contact ID, application type and reference', async () => {
    const session = {
      'contact-id': 'mock-contact-id',
      'application-type': 'Registration',
      'application-reference': gainSiteReference
    }

    const res = await postSession(session)

    expect(res.statusCode).toEqual(200)
    expect(res.payload).toEqual(`"${gainSiteReference}"`)
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(createApplicationReference).not.toHaveBeenCalled()
    expect(createCreditsAppReference).not.toHaveBeenCalled()
    expect(updateProjectName).not.toHaveBeenCalled()
    expect(savedSession(gainSiteReference)).toEqual(session)
  })

  // Records today's behaviour: the route doesn't check the application type,
  // so for a type it doesn't know it finds no reference and asks the database
  // for a new one of that type. The database refuses it (application_type
  // only allows the four types), and the caller gets a 400 with the database
  // error's details. The mock refuses as the database does;
  // db-queries.db.test.js checks the refusal is real
  test("Should return the database error if the application type isn't one the database knows", async () => {
    createApplicationReference.mockRejectedValue(databaseError())

    const res = await postSession({
      'contact-id': 'mock-contact-id',
      'application-type': 'Unknown'
    })

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({
      code: 'XX000',
      detail: 'mock database error detail'
    })
    expect(createApplicationReference).toHaveBeenCalledWith(server.pg, [
      'mock-contact-id',
      'Unknown',
      undefined
    ])
    expect(updateProjectName).not.toHaveBeenCalled()
    expect(saveApplicationSession).not.toHaveBeenCalled()
  })

  test('Should fail to save a request if a contact ID is missing, and do no db queries', async () => {
    const res = await postSession({
      'application-type': 'Registration',
      'application-reference': ''
    })

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({})
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(createApplicationReference).not.toHaveBeenCalled()
    expect(createCreditsAppReference).not.toHaveBeenCalled()
    expect(updateProjectName).not.toHaveBeenCalled()
    expect(saveApplicationSession).not.toHaveBeenCalled()
  })

  test('Should fail to save a request if an application type is missing, and do no db queries', async () => {
    const res = await postSession({
      'contact-id': 'mock-contact-id',
      'application-reference': ''
    })

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({})
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(createApplicationReference).not.toHaveBeenCalled()
    expect(createCreditsAppReference).not.toHaveBeenCalled()
    expect(updateProjectName).not.toHaveBeenCalled()
    expect(saveApplicationSession).not.toHaveBeenCalled()
  })

  // Hapi refuses request bodies over 1 MB by default; the route raises its
  // limit to 10 MB
  test('Should save a session over 1 MB', async () => {
    const session = {
      'contact-id': 'mock-contact-id',
      'application-type': 'Registration',
      'application-reference': gainSiteReference,
      'large-field': 'x'.repeat(1.5 * megabyte)
    }

    const res = await postSession(session)

    expect(res.statusCode).toEqual(200)
    expect(res.payload).toEqual(`"${gainSiteReference}"`)
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(savedSession(gainSiteReference)).toEqual(session)
  })

  test('Should refuse a session over 10 MB, and do no db queries', async () => {
    const res = await postSession({
      'contact-id': 'mock-contact-id',
      'application-type': 'Registration',
      'application-reference': gainSiteReference,
      'large-field': 'x'.repeat(10 * megabyte)
    })

    expect(res.statusCode).toEqual(413)
    expect(createApplicationReference).not.toHaveBeenCalled()
    expect(saveApplicationSession).not.toHaveBeenCalled()
  })

  // Records today's behaviour: a failing query gives a 400 with the database
  // error's details in the body. A database failure isn't the caller's fault,
  // and its details shouldn't leave the service
  test("Should return the database error's details if a query fails", async () => {
    saveApplicationSession.mockRejectedValue(databaseError())

    const res = await postSession({
      'contact-id': 'mock-contact-id',
      'application-type': 'Registration',
      'application-reference': gainSiteReference
    })

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({
      code: 'XX000',
      detail: 'mock database error detail'
    })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
  })
})
