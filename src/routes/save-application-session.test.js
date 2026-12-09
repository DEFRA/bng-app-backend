// Copied from bng-service-migration
// packages/azure-functions/SaveApplicationSession/__tests__/index.spec.js
// Changes: Hapi's server.inject in place of the fake Azure context; checks the
// response is a string labelled as plain text, and the queries' arguments; left
// out the storage queue checks (ADR-0019), so the two tests that differed only
// in the queue setting are one; the new reference tests share one set of
// checks, and the allocation one is inside the describe block; added new
// reference tests with the requests the webapp sends, a project name test for
// allocations, and tests for combined cases, the request size limit and a
// failing query; import paths.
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

// The server checks its Postgres connection when it is created; these tests
// mock the queries, so they give it a fake pool instead of a database
jest.mock('pg-pool', () => require('#/test-helpers/postgres.js').mockPgPool)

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
  // session. When that key is empty or missing, the route makes a new
  // reference, stores it under that key, and returns it. Registrations,
  // allocations and combined cases get references from
  // createApplicationReference, credits purchases from
  // createCreditsAppReference.
  const newReferenceCases = [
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
  ]

  // Checks a new reference was made with the right query and arguments,
  // returned, and saved under the application type's key
  const expectNewReference = async (testCase, session, organisationId) => {
    const { reference, referenceKey, createReference, otherCreateReference } =
      testCase
    createReference.mockResolvedValue({
      rows: [{ application_reference: reference }]
    })

    const res = await postSession(session)

    expect(res.statusCode).toEqual(200)
    expect(res.payload).toEqual(`"${reference}"`)
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(createReference).toHaveBeenCalledTimes(1)
    expect(createReference).toHaveBeenCalledWith(server.pg, [
      'mock-contact-id',
      testCase.applicationType,
      organisationId
    ])
    expect(otherCreateReference).not.toHaveBeenCalled()
    expect(savedSession(reference)).toEqual({
      ...session,
      [referenceKey]: reference
    })
  }

  // The requests BNG's tests sent, kept so the tests match BNG's. They send
  // the reference key as an empty string. The allocation request sends
  // application-reference, the registration key, which the route ignores for
  // an allocation; it gets a new reference because developer-app-reference is
  // missing. A real allocation session never has application-reference.
  describe("With the requests BNG's tests send", () => {
    test.each([
      {
        ...newReferenceCases[0],
        bngRequestKey: 'application-reference'
      },
      {
        ...newReferenceCases[1],
        bngRequestKey: 'application-reference'
      },
      {
        ...newReferenceCases[2],
        bngRequestKey: 'credits-purchase-application-reference'
      }
    ])(
      'Should generate a reference when a valid $applicationType request is saved using a contact ID and application type',
      async (testCase) => {
        await expectNewReference(testCase, {
          'contact-id': 'mock-contact-id',
          'application-type': testCase.applicationType,
          [testCase.bngRequestKey]: ''
        })
      }
    )
  })

  // The requests the webapp sends on a journey's first save. Starting a
  // journey clears the session and sets only the application type, so the
  // first save has no reference key at all. Before saving, the webapp adds the
  // contact ID, and the organisation ID when the user represents an
  // organisation. It then stores the returned reference under the application
  // type's key. See, in bng-service-migration:
  // packages/webapp/src/utils/new-application.js
  // packages/webapp/src/plugins/on-post-handler.js
  describe('With the requests the webapp sends on the first save', () => {
    test.each(newReferenceCases)(
      'Should generate a reference when a valid $applicationType request with no reference is saved',
      async (testCase) => {
        await expectNewReference(
          testCase,
          {
            'contact-id': 'mock-contact-id',
            'application-type': testCase.applicationType,
            'organisation-id': 'mock-organisation-id'
          },
          'mock-organisation-id'
        )
      }
    )
  })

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
