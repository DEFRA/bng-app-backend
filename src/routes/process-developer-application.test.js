/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/ProcessDeveloperApplication/__tests__/index.spec.js
 * Changes in bng-service-migration: tests are async; mocks set with plain
 *   imports, not isolateModulesAsync; each test has its own request; checks the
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

const allocationReference = 'BNGREG-TEST1-ATST2'
const queueName = 'ne.bng.developer.inbound'
const megabyte = 1024 * 1024

const buildRequestBody = ({ reference = '' } = {}) => ({
  developerRegistration: {
    applicant: {
      id: '1234567890',
      role: 'individual'
    },
    isLandownerLeaseholder: 'yes',
    gainSite: {
      reference: 'AZ00000000',
      offsiteUnitChange: {
        habitat: 0,
        hedge: 0,
        watercourse: 0
      }
    },
    habitats: {
      allocated: [
        {
          habitatId: '1234ABC',
          area: 0.9,
          module: 'Created',
          state: 'Habitat',
          measurementUnits: 'hectares'
        },
        {
          habitatId: '9876DEF',
          area: 0.3,
          module: 'Created',
          state: 'Hedge',
          measurementUnits: 'kilometres'
        }
      ]
    },
    files: [
      {
        contentMediaType: 'developer-upload-metric',
        fileType: 'developer-upload-metric',
        fileSize: 5131037,
        fileLocation: 'mock/developer-upload-metric/Sample Metric File.xlsm',
        fileName: 'Sample Metric File.xlsm',
        optional: false
      },
      {
        contentMediaType: 'developer-planning-decision-notice-file-type',
        fileType: 'developer-planning-decision-notice',
        fileSize: 123456,
        fileLocation: 'mock/developer-planning-notice/ABC.pdf',
        fileName: 'ABC.pdf',
        optional: false
      }
    ],
    development: {
      localPlanningAuthority: {
        code: '',
        name: 'Secretary of State'
      },
      planningReference: '12345',
      name: 'houses'
    },
    allocationReference: reference,
    payment: {
      reference,
      method: 'BACS'
    },
    submittedOn: '2024-05-23T21:30:51.226Z'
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
      url: '/api/processdeveloperapplication',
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
      buildRequestBody({ reference: allocationReference })
    )

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual({ allocationReference })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(getApplicationStatus).toHaveBeenCalledTimes(1)
    expect(getApplicationStatus).toHaveBeenCalledWith(server.pg, [
      allocationReference
    ])
    expect(deleteApplicationSession).toHaveBeenCalledTimes(1)
    expect(deleteApplicationSession).toHaveBeenCalledWith(server.pg, [
      allocationReference
    ])
    expect(insertApplicationStatus).toHaveBeenCalledTimes(1)
    expect(insertApplicationStatus).toHaveBeenCalledWith(server.pg, [
      allocationReference,
      applicationStatuses.submitted
    ])
    expect(createApplicationReference).not.toHaveBeenCalled()
    expectSent(buildRequestBody({ reference: allocationReference }))
  })

  // JSON.stringify(err) leaves out the error's message, so the body holds
  // only the reference
  test('should fail to process an application with a submitted status', async () => {
    getApplicationStatus.mockResolvedValue({
      rows: [{ application_status: applicationStatuses.submitted }]
    })

    const res = await postApplication(
      buildRequestBody({ reference: allocationReference })
    )

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({
      applicationReference: allocationReference
    })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(getApplicationStatus).toHaveBeenCalledWith(server.pg, [
      allocationReference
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
      buildRequestBody({ reference: allocationReference })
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
      buildRequestBody({ reference: allocationReference })
    )

    expect(res.statusCode).toEqual(500)
    expect(deleteApplicationSession).toHaveBeenCalledWith(server.pg, [
      allocationReference
    ])
    expect(insertApplicationStatus).toHaveBeenCalledWith(server.pg, [
      allocationReference,
      applicationStatuses.submitted
    ])
    expectSent(buildRequestBody({ reference: allocationReference }))
  })

  // Hapi refuses request bodies over 1 MB by default; the route raises its
  // limit to 10 MB
  test('Should process an application over 1 MB', async () => {
    getApplicationStatus.mockResolvedValue({ rows: [] })
    const body = buildRequestBody({ reference: allocationReference })
    body.developerRegistration.largeField = 'x'.repeat(1.5 * megabyte)

    const res = await postApplication(body)

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual({ allocationReference })
    expectSent(body)
  })

  test('Should refuse an application over 10 MB, and do no db queries', async () => {
    const body = buildRequestBody({ reference: allocationReference })
    body.developerRegistration.largeField = 'x'.repeat(10 * megabyte)

    const res = await postApplication(body)

    expect(res.statusCode).toEqual(413)
    expect(createApplicationReference).not.toHaveBeenCalled()
    expect(getApplicationStatus).not.toHaveBeenCalled()
    expect(deleteApplicationSession).not.toHaveBeenCalled()
    expect(insertApplicationStatus).not.toHaveBeenCalled()
    expect(sendToQueue).not.toHaveBeenCalled()
  })
})
