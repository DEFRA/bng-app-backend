// Copied from bng-service-migration
// packages/azure-functions/ProcessCreditsPurchaseApplication/index.mjs
// Changes: DEMO stand-in; Hapi route in place of an Azure function; request.pg
// in place of getDBConnection; request.logger in place of context.log; logs
// the reference only, not the application; logs in place of sending to
// Service Bus; responses returned as strings; import paths.
import {
  createCreditsAppReference,
  deleteApplicationSession,
  getApplicationStatus,
  insertApplicationStatus
} from '#/db/db-queries.js'
import applicationStatuses from '#/common/application-statuses.js'
import DuplicateApplicationReferenceError from '#/common/errors/duplicate-application-reference-error.js'
import { logInsteadOfSending } from '#/routes/demo-log-instead-of-sending.js'

const queueName = 'ne.bng.order.inbound'

export const processCreditsPurchaseApplicationRoute = {
  method: 'POST',
  path: '/api/processcreditspurchaseapplication',
  handler: async (request, h) => {
    const body = request.payload
    try {
      const db = request.pg
      // Generate gain site reference if not already present
      if (!body.creditsPurchase.creditReference) {
        const applicationReference = await createCreditsAppReference(db, [
          body.creditsPurchase.applicant?.contactId,
          'CreditsPurchase',
          body.organisationId
        ])
        body.creditsPurchase.creditReference =
          applicationReference.rows[0].fn_create_credits_app_reference
      } else {
        // Check if application has been submitted and throw error if true
        const status = await getApplicationStatus(db, [
          body.creditsPurchase.creditReference
        ])
        if (
          status.rows.length > 0 &&
          status.rows[0].application_status === applicationStatuses.submitted
        ) {
          request.logger.info(
            `Duplicate submission detected ${body.creditsPurchase.creditReference}`
          )
          throw new DuplicateApplicationReferenceError(
            body.creditsPurchase.creditReference,
            'Application reference has already been processed'
          )
        }
        // Clear out saved application (reference was generated from saving)
        await deleteApplicationSession(db, [
          body.creditsPurchase.creditReference
        ])
      }
      const reference = body.creditsPurchase.creditReference
      // Set status of application to submitted
      await insertApplicationStatus(db, [
        reference,
        applicationStatuses.submitted
      ])

      logInsteadOfSending(request.logger, queueName, reference)
      request.logger.info(`Processed ${reference}`)
      return h
        .response(JSON.stringify({ creditReference: reference }))
        .type('text/plain')
    } catch (err) {
      request.logger.error(err)
      return h.response(JSON.stringify(err)).type('text/plain').code(400)
    }
  }
}
