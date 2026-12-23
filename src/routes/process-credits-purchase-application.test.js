/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/ProcessCreditsPurchaseApplication/__tests__/index.spec.js
 * Changes in bng-service-migration: tests are async; mocks set with plain
 *   imports, not isolateModulesAsync; each test has its own request, with the
 *   applicant's id as the webapp sends it; checks the queries' arguments, the
 *   message and the response body; the test without a reference checks the
 *   missing contact ID is refused, as the database does; malformed content test
 *   sends an empty body; added a test for a failing query; test data changed to
 *   match what the webapp sends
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
  createCreditsAppReference,
  deleteApplicationSession,
  getApplicationStatus,
  insertApplicationStatus
} from '#/db/db-queries.js'
import { sendToQueue } from '#/messaging/service-bus.js'
import { databaseError } from '#/test-helpers/postgres.js'
import applicationStatuses from '#/common/application-statuses.js'

jest.mock('#/db/db-queries.js')
jest.mock('#/messaging/service-bus.js')

const creditReference = 'BNGCRD-TEST1-AT3ST'
const queueName = 'ne.bng.order.inbound'
const megabyte = 1024 * 1024

// What the webapp sends. The reference is null if the application was never
// saved.
const buildRequestBody = ({ reference = null } = {}) => ({
  creditsPurchase: {
    applicant: {
      id: 'mock contact ID'
    },
    development: {
      planningReference: '12345',
      name: 'houses',
      localPlanningAuthority: {
        code: 'E60000251',
        name: 'Test Valley LPA'
      }
    },
    products: [{ code: 'A', qty: 1 }],
    purchaseOrderNumber: 'PO123',
    files: [],
    creditReference: reference,
    submittedOn: '2023-12-04T14:58:08.279Z'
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
      url: '/api/processcreditspurchaseapplication',
      payload
    })

  const expectSent = (message) => {
    expect(sendToQueue).toHaveBeenCalledTimes(1)
    expect(sendToQueue).toHaveBeenCalledWith(queueName, message)
  }

  // Records today's behaviour: the route reads applicant.contactId, where
  // the webapp sends applicant.id, so the reference is created with no
  // contact ID, which the database refuses (contact_id is NOT NULL), and a
  // submission without a reference fails. Left as it is, as the webapp always
  // sends a reference.
  test('should fail to process an application without a reference number', async () => {
    const notNullError = Object.assign(
      new Error(
        'null value in column "contact_id" of relation "application_reference" violates not-null constraint'
      ),
      { code: '23502', column: 'contact_id' }
    )
    // Fails as the database does when there's no contact ID
    createCreditsAppReference.mockImplementation(async (db, [contactId]) => {
      if (contactId == null) {
        throw notNullError
      }
      return { rows: [{ application_reference: creditReference }] }
    })

    const res = await postApplication(buildRequestBody())

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({
      code: '23502',
      column: 'contact_id'
    })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(createCreditsAppReference).toHaveBeenCalledTimes(1)
    expect(createCreditsAppReference).toHaveBeenCalledWith(server.pg, [
      undefined,
      'CreditsPurchase',
      undefined
    ])
    expect(insertApplicationStatus).not.toHaveBeenCalled()
    expect(getApplicationStatus).not.toHaveBeenCalled()
    expect(deleteApplicationSession).not.toHaveBeenCalled()
    expect(sendToQueue).not.toHaveBeenCalled()
  })

  test('should process valid application with a reference number successfully', async () => {
    getApplicationStatus.mockResolvedValue({ rows: [] })

    const res = await postApplication(
      buildRequestBody({ reference: creditReference })
    )

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual({ creditReference })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(getApplicationStatus).toHaveBeenCalledTimes(1)
    expect(getApplicationStatus).toHaveBeenCalledWith(server.pg, [
      creditReference
    ])
    expect(deleteApplicationSession).toHaveBeenCalledTimes(1)
    expect(deleteApplicationSession).toHaveBeenCalledWith(server.pg, [
      creditReference
    ])
    expect(insertApplicationStatus).toHaveBeenCalledTimes(1)
    expect(insertApplicationStatus).toHaveBeenCalledWith(server.pg, [
      creditReference,
      applicationStatuses.submitted
    ])
    expect(createCreditsAppReference).not.toHaveBeenCalled()
    expectSent(buildRequestBody({ reference: creditReference }))
  })

  // JSON.stringify(err) leaves out the error's message, so the body holds
  // only the reference
  test('should fail to process an application with a submitted status', async () => {
    getApplicationStatus.mockResolvedValue({
      rows: [{ application_status: applicationStatuses.submitted }]
    })

    const res = await postApplication(
      buildRequestBody({ reference: creditReference })
    )

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({
      applicationReference: creditReference
    })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(getApplicationStatus).toHaveBeenCalledWith(server.pg, [
      creditReference
    ])
    expect(createCreditsAppReference).not.toHaveBeenCalled()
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
    expect(createCreditsAppReference).not.toHaveBeenCalled()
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
      buildRequestBody({ reference: creditReference })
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
      buildRequestBody({ reference: creditReference })
    )

    expect(res.statusCode).toEqual(500)
    expect(deleteApplicationSession).toHaveBeenCalledWith(server.pg, [
      creditReference
    ])
    expect(insertApplicationStatus).toHaveBeenCalledWith(server.pg, [
      creditReference,
      applicationStatuses.submitted
    ])
    expectSent(buildRequestBody({ reference: creditReference }))
  })

  // Hapi refuses request bodies over 1 MB by default; the route raises its
  // limit to 10 MB
  test('Should process an application over 1 MB', async () => {
    getApplicationStatus.mockResolvedValue({ rows: [] })
    const body = buildRequestBody({ reference: creditReference })
    body.creditsPurchase.largeField = 'x'.repeat(1.5 * megabyte)

    const res = await postApplication(body)

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual({ creditReference })
    expectSent(body)
  })

  test('Should refuse an application over 10 MB, and do no db queries', async () => {
    const body = buildRequestBody({ reference: creditReference })
    body.creditsPurchase.largeField = 'x'.repeat(10 * megabyte)

    const res = await postApplication(body)

    expect(res.statusCode).toEqual(413)
    expect(createCreditsAppReference).not.toHaveBeenCalled()
    expect(getApplicationStatus).not.toHaveBeenCalled()
    expect(deleteApplicationSession).not.toHaveBeenCalled()
    expect(insertApplicationStatus).not.toHaveBeenCalled()
    expect(sendToQueue).not.toHaveBeenCalled()
  })
})
