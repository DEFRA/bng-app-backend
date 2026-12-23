/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/ProcessApplication/__tests__/index.spec.js
 * Changes in bng-service-migration: tests are async; mocks set with plain
 *   imports, not isolateModulesAsync; each test has its own request; checks the
 *   queries' arguments, the message and the response body; checks the new
 *   reference goes into the payment; checks organisationId isn't sent;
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

const gainSiteReference = 'BNGREG-TEST1-ATST1'
const queueName = 'ne.bng.landowner.inbound'
const megabyte = 1024 * 1024

// What the webapp sends: the application, with the user's organisation ID
// beside it. The reference is blank if the application was never saved.
const buildRequestBody = ({ reference = '' } = {}) => ({
  landownerGainSiteRegistration: {
    applicant: {
      id: 'mock contact ID',
      role: 'landowner'
    },
    gainSiteReference: reference,
    landBoundaryGridReference: 'SE170441',
    landBoundaryHectares: 2,
    submittedOn: '2022-10-03T09:29:14.909Z',
    files: [
      {
        contentMediaType: 'application/msword',
        fileType: 'legal-agreement',
        fileSize: '0.01',
        fileLocation: 'mock-session-id/legal-agreement/legal-agreement.doc',
        fileName: 'legal-agreement.doc'
      }
    ],
    payment: {
      caseType: 'registration',
      fee: 639,
      reference,
      type: 'BACS'
    }
  },
  organisationId: 'mock organisation ID'
})

// The message is the application only, without the organisation ID
const expectedMessage = () => ({
  landownerGainSiteRegistration: buildRequestBody({
    reference: gainSiteReference
  }).landownerGainSiteRegistration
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
      url: '/api/processapplication',
      payload
    })

  const expectSent = (message) => {
    expect(sendToQueue).toHaveBeenCalledTimes(1)
    expect(sendToQueue).toHaveBeenCalledWith(queueName, message)
  }

  test('Should process valid application without a reference successfully', async () => {
    createApplicationReference.mockResolvedValue({
      rows: [{ application_reference: gainSiteReference }]
    })

    const res = await postApplication(buildRequestBody())

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual({ gainSiteReference })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(createApplicationReference).toHaveBeenCalledTimes(1)
    expect(createApplicationReference).toHaveBeenCalledWith(server.pg, [
      'mock contact ID',
      'Registration',
      'mock organisation ID'
    ])
    expect(insertApplicationStatus).toHaveBeenCalledTimes(1)
    expect(insertApplicationStatus).toHaveBeenCalledWith(server.pg, [
      gainSiteReference,
      applicationStatuses.submitted
    ])
    expect(getApplicationStatus).not.toHaveBeenCalled()
    expect(deleteApplicationSession).not.toHaveBeenCalled()
    // The new reference goes into the payment too
    expectSent(expectedMessage())
  })

  test('Should process valid application with a reference successfully', async () => {
    getApplicationStatus.mockResolvedValue({ rows: [] })

    const res = await postApplication(
      buildRequestBody({ reference: gainSiteReference })
    )

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual({ gainSiteReference })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(getApplicationStatus).toHaveBeenCalledTimes(1)
    expect(getApplicationStatus).toHaveBeenCalledWith(server.pg, [
      gainSiteReference
    ])
    expect(deleteApplicationSession).toHaveBeenCalledTimes(1)
    expect(deleteApplicationSession).toHaveBeenCalledWith(server.pg, [
      gainSiteReference
    ])
    expect(insertApplicationStatus).toHaveBeenCalledTimes(1)
    expect(insertApplicationStatus).toHaveBeenCalledWith(server.pg, [
      gainSiteReference,
      applicationStatuses.submitted
    ])
    expect(createApplicationReference).not.toHaveBeenCalled()
    expectSent(expectedMessage())
  })

  // JSON.stringify(err) leaves out the error's message, so the body holds
  // only the reference
  test('Should fail to process an application with a submitted status', async () => {
    getApplicationStatus.mockResolvedValue({
      rows: [{ application_status: applicationStatuses.submitted }]
    })

    const res = await postApplication(
      buildRequestBody({ reference: gainSiteReference })
    )

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({
      applicationReference: gainSiteReference
    })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(getApplicationStatus).toHaveBeenCalledWith(server.pg, [
      gainSiteReference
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
      buildRequestBody({ reference: gainSiteReference })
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
      buildRequestBody({ reference: gainSiteReference })
    )

    expect(res.statusCode).toEqual(500)
    expect(deleteApplicationSession).toHaveBeenCalledWith(server.pg, [
      gainSiteReference
    ])
    expect(insertApplicationStatus).toHaveBeenCalledWith(server.pg, [
      gainSiteReference,
      applicationStatuses.submitted
    ])
    expectSent(expectedMessage())
  })

  // Hapi refuses request bodies over 1 MB by default; the route raises its
  // limit to 10 MB
  test('Should process an application over 1 MB', async () => {
    getApplicationStatus.mockResolvedValue({ rows: [] })
    const body = buildRequestBody({ reference: gainSiteReference })
    body.landownerGainSiteRegistration.largeField = 'x'.repeat(1.5 * megabyte)

    const res = await postApplication(body)

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual({ gainSiteReference })
    expectSent({
      landownerGainSiteRegistration: body.landownerGainSiteRegistration
    })
  })

  test('Should refuse an application over 10 MB, and do no db queries', async () => {
    const body = buildRequestBody({ reference: gainSiteReference })
    body.landownerGainSiteRegistration.largeField = 'x'.repeat(10 * megabyte)

    const res = await postApplication(body)

    expect(res.statusCode).toEqual(413)
    expect(createApplicationReference).not.toHaveBeenCalled()
    expect(getApplicationStatus).not.toHaveBeenCalled()
    expect(deleteApplicationSession).not.toHaveBeenCalled()
    expect(insertApplicationStatus).not.toHaveBeenCalled()
    expect(sendToQueue).not.toHaveBeenCalled()
  })
})
