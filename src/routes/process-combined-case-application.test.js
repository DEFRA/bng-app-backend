/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/ProcessCombinedCaseApplication/__tests__/index.spec.js
 * Changes in bng-service-migration: tests are async; mocks set with plain
 *   imports, not isolateModulesAsync; each test has its own request, so the
 *   test without a reference no longer blanks the shared one; checks the
 *   queries' arguments, the message and the response body; the test without a
 *   reference uses the real createApplicationReference and checks it fails;
 *   malformed content test sends an empty body; added a test for a failing
 *   query; test data that looked real replaced; test data trimmed
 * Changes when moved: Hapi's server.inject in place of the fake Azure context;
 *   mocks our own send function and checks its queue and message, in place of
 *   the output binding; checks the response is a string labelled as plain text;
 *   checks the queries get the service's pool; the no reference, duplicate,
 *   malformed content and failing query tests check the body the route
 *   returns; added tests for a failed send and the request size limit;
 *   `test` in place of `it`
 */

import { createServer } from '#/server.js'
import {
  createApplicationReference,
  deleteApplicationSession,
  getApplicationStatus,
  insertApplicationStatus
} from '#/db/db-queries.js'
import { sendToQueue } from '#/messaging/service-bus.js'
import { databaseError } from '#/test-helpers/postgres.js'
import applicationStatuses from '#/common/application-statuses.js'

jest.mock('#/db/db-queries.js')
jest.mock('#/messaging/service-bus.js')

const applicationReference = 'BNGREG-TEST1-ATST3'
const queueName = 'ne.bng.combined.inbound'
const megabyte = 1024 * 1024

const buildRequestBody = ({ reference = '' } = {}) => ({
  combinedCase: {
    applicant: {
      id: 'mock contact ID',
      role: 'agent'
    },
    registrationDetails: {
      habitats: {
        baseline: [
          {
            habitatType: 'Cropland - Cereal crops',
            baselineReference: '1',
            module: 'Baseline',
            state: 'Habitat',
            condition: 'Condition Assessment N/A',
            area: {
              beforeEnhancement: 1.324,
              afterEnhancement: 0
            },
            measurementUnits: 'hectares'
          }
        ],
        proposed: [
          {
            habitatType: 'Grassland - Other neutral grassland',
            baselineReference: '',
            module: 'Created',
            state: 'Habitat',
            condition: 'Good',
            strategicSignificance:
              'Area/compensation not in local strategy/ no local strategy',
            advanceCreation: 0,
            delayedCreation: 0,
            area: 1.324,
            measurementUnits: 'hectares'
          }
        ]
      },
      landBoundaryGridReference: 'SE170441',
      landBoundaryHectares: 2,
      legalAgreementType: '759150001',
      enhancementWorkStartDate: '2023-01-01T00:00:00.000Z',
      legalAgreementEndDate: '2057-01-01T00:00:00.000Z',
      habitatPlanIncludedLegalAgreementYesNo: 'Yes',
      landowners: {
        organisation: [],
        individual: [
          {
            firstName: 'test',
            lastName: 'test',
            email: 'test@example.com'
          }
        ]
      },
      conservationCovernantResponsibleBodies: [
        {
          responsibleBodyName: 'test'
        }
      ]
    },
    allocationDetails: {
      gainSite: {
        offsiteUnitChange: {
          habitat: 0,
          hedge: 0,
          watercourse: 0
        }
      },
      habitats: {
        allocated: [
          {
            habitatId: 'HAB-00000000-0',
            area: 1.324,
            module: 'Created',
            state: 'Habitat',
            measurementUnits: 'hectares'
          }
        ]
      },
      development: {
        localPlanningAuthority: {
          code: 'E60000251',
          name: 'Test Valley LPA'
        },
        planningReference: 'test',
        name: 'test'
      }
    },
    files: [
      {
        contentMediaType: 'application/pdf',
        fileType: 'land-ownership',
        fileSize: 13264,
        fileLocation: 'mock-session-id/land-ownership/lopfile1.pdf',
        fileName: 'lopfile1.pdf'
      },
      {
        contentMediaType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        fileType: 'legal-agreement',
        fileSize: 7377,
        fileLocation: 'mock-session-id/legal-agreement/testDoc.docx',
        fileName: 'testDoc.docx'
      }
    ],
    applicationReference: reference,
    submittedOn: '2024-08-09T14:43:44.753Z',
    payment: {
      reference,
      method: 'BACS'
    },
    agent: {
      clientType: 'individual',
      clientAddress: {
        type: 'uk',
        line1: 'Horizon House',
        town: 'Bristol',
        line2: 'Deanery Road',
        postcode: 'BS1 5AH',
        county: ''
      },
      clientNameIndividual: {
        firstName: 'test',
        lastName: 'test'
      },
      clientEmail: 'test@example.com',
      clientPhoneNumber: '07700 900000'
    }
  }
})

describe('Processing an application', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
  })

  afterAll(async () => {
    await server.stop()
  })

  const postApplication = (payload) =>
    server.inject({
      method: 'POST',
      url: '/api/processcombinedcaseapplication',
      payload
    })

  const expectSent = (message) => {
    expect(sendToQueue).toHaveBeenCalledTimes(1)
    expect(sendToQueue).toHaveBeenCalledWith(queueName, message)
  }

  // Records today's behaviour: the route creates the reference with no
  // values, so the real createApplicationReference throws a TypeError before
  // it queries the database, and a submission without a reference fails. Left
  // as it is, as the webapp always sends a reference.
  test('should fail to process an application without a reference number', async () => {
    const { createApplicationReference: realCreateApplicationReference } =
      jest.requireActual('#/db/db-queries.js')
    createApplicationReference.mockImplementation(
      realCreateApplicationReference
    )

    const res = await postApplication(buildRequestBody())

    // A TypeError has no properties of its own, so JSON.stringify gives {}
    expect(res.statusCode).toEqual(400)
    expect(res.payload).toEqual('{}')
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(createApplicationReference).toHaveBeenCalledTimes(1)
    expect(createApplicationReference).toHaveBeenCalledWith(server.pg)
    expect(insertApplicationStatus).not.toHaveBeenCalled()
    expect(getApplicationStatus).not.toHaveBeenCalled()
    expect(deleteApplicationSession).not.toHaveBeenCalled()
    expect(sendToQueue).not.toHaveBeenCalled()
  })

  test('should process valid application with a reference number successfully', async () => {
    getApplicationStatus.mockResolvedValue({ rows: [] })

    const res = await postApplication(
      buildRequestBody({ reference: applicationReference })
    )

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual({ applicationReference })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(getApplicationStatus).toHaveBeenCalledTimes(1)
    expect(getApplicationStatus).toHaveBeenCalledWith(server.pg, [
      applicationReference
    ])
    expect(deleteApplicationSession).toHaveBeenCalledTimes(1)
    expect(deleteApplicationSession).toHaveBeenCalledWith(server.pg, [
      applicationReference
    ])
    expect(insertApplicationStatus).toHaveBeenCalledTimes(1)
    expect(insertApplicationStatus).toHaveBeenCalledWith(server.pg, [
      applicationReference,
      applicationStatuses.submitted
    ])
    expect(createApplicationReference).not.toHaveBeenCalled()
    expectSent(buildRequestBody({ reference: applicationReference }))
  })

  // JSON.stringify(err) leaves out the error's message, so the body holds
  // only the reference
  test('should fail to process an application with a submitted status', async () => {
    getApplicationStatus.mockResolvedValue({
      rows: [{ application_status: applicationStatuses.submitted }]
    })

    const res = await postApplication(
      buildRequestBody({ reference: applicationReference })
    )

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({ applicationReference })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(getApplicationStatus).toHaveBeenCalledWith(server.pg, [
      applicationReference
    ])
    expect(createApplicationReference).not.toHaveBeenCalled()
    expect(deleteApplicationSession).not.toHaveBeenCalled()
    expect(insertApplicationStatus).not.toHaveBeenCalled()
    expect(sendToQueue).not.toHaveBeenCalled()
  })

  // Hapi refuses a body that isn't JSON before the route runs, so an empty
  // object is sent, which fails inside the route
  test('Should return 400 response if malformed content', async () => {
    const res = await postApplication({})

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({})
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(createApplicationReference).not.toHaveBeenCalled()
    expect(getApplicationStatus).not.toHaveBeenCalled()
    expect(deleteApplicationSession).not.toHaveBeenCalled()
    expect(insertApplicationStatus).not.toHaveBeenCalled()
    expect(sendToQueue).not.toHaveBeenCalled()
  })

  // Records today's behaviour: a failing query gives a 400 with the database
  // error's details in the body. A database failure isn't the caller's fault,
  // and its details shouldn't leave the service
  test('Should return the database error and send nothing if a query fails', async () => {
    getApplicationStatus.mockResolvedValue({ rows: [] })
    insertApplicationStatus.mockRejectedValue(databaseError())

    const res = await postApplication(
      buildRequestBody({ reference: applicationReference })
    )

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({
      code: 'XX000',
      detail: 'mock database error detail'
    })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(sendToQueue).not.toHaveBeenCalled()
  })

  // Records today's behaviour: the message is sent after the database writes,
  // and they aren't undone if the send fails. The application is left marked
  // as submitted, though Natural England never get it, and submitting it again
  // is refused as a duplicate
  test('Should return 500 after the database writes if the message cannot be sent', async () => {
    getApplicationStatus.mockResolvedValue({ rows: [] })
    sendToQueue.mockRejectedValue(new Error('mock send error'))

    const res = await postApplication(
      buildRequestBody({ reference: applicationReference })
    )

    expect(res.statusCode).toEqual(500)
    expect(deleteApplicationSession).toHaveBeenCalledWith(server.pg, [
      applicationReference
    ])
    expect(insertApplicationStatus).toHaveBeenCalledWith(server.pg, [
      applicationReference,
      applicationStatuses.submitted
    ])
    expectSent(buildRequestBody({ reference: applicationReference }))
  })

  // Hapi refuses request bodies over 1 MB by default; the route raises its
  // limit to 10 MB
  test('Should process an application over 1 MB', async () => {
    getApplicationStatus.mockResolvedValue({ rows: [] })
    const body = buildRequestBody({ reference: applicationReference })
    body.combinedCase.largeField = 'x'.repeat(1.5 * megabyte)

    const res = await postApplication(body)

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual({ applicationReference })
    expectSent(body)
  })

  test('Should refuse an application over 10 MB, and do no db queries', async () => {
    const body = buildRequestBody({ reference: applicationReference })
    body.combinedCase.largeField = 'x'.repeat(10 * megabyte)

    const res = await postApplication(body)

    expect(res.statusCode).toEqual(413)
    expect(createApplicationReference).not.toHaveBeenCalled()
    expect(getApplicationStatus).not.toHaveBeenCalled()
    expect(deleteApplicationSession).not.toHaveBeenCalled()
    expect(insertApplicationStatus).not.toHaveBeenCalled()
    expect(sendToQueue).not.toHaveBeenCalled()
  })
})
