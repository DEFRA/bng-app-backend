// Copied from bng-service-migration
// packages/azure-functions/ProcessApplication/index.mjs
// Changes: DEMO stand-in; Hapi route in place of an Azure function; request.pg
// in place of getDBConnection; request.logger in place of context.log; logs
// the reference only, not the application; logs in place of sending to
// Service Bus; responses returned as strings; import paths.
import {
  createApplicationReference,
  deleteApplicationSession,
  getApplicationStatus,
  insertApplicationStatus
} from '#/db/db-queries.js'
import applicationStatuses from '#/common/application-statuses.js'
import DuplicateApplicationReferenceError from '#/common/errors/duplicate-application-reference-error.js'
import { logInsteadOfSending } from '#/routes/demo-log-instead-of-sending.js'

const queueName = 'ne.bng.landowner.inbound'

export const processApplicationRoute = {
  method: 'POST',
  path: '/api/processapplication',
  handler: async (request, h) => {
    const body = request.payload
    try {
      const db = request.pg
      // Generate gain site reference if not already present
      if (!body.landownerGainSiteRegistration.gainSiteReference) {
        const applicationReference = await createApplicationReference(db, [
          body.landownerGainSiteRegistration.applicant.id,
          'Registration',
          body.organisationId
        ])
        body.landownerGainSiteRegistration.gainSiteReference =
          applicationReference.rows[0].application_reference
        body.landownerGainSiteRegistration.payment.reference =
          applicationReference.rows[0].application_reference
      } else {
        // Check if application has been submitted and throw error if true
        const status = await getApplicationStatus(db, [
          body.landownerGainSiteRegistration.gainSiteReference
        ])
        if (
          status.rows.length > 0 &&
          status.rows[0].application_status === applicationStatuses.submitted
        ) {
          request.logger.info(
            `Duplicate submission detected ${body.landownerGainSiteRegistration.gainSiteReference}`
          )
          throw new DuplicateApplicationReferenceError(
            body.landownerGainSiteRegistration.gainSiteReference,
            'Application reference has already been processed'
          )
        }
        // Clear out saved application (reference was generated from saving)
        await deleteApplicationSession(db, [
          body.landownerGainSiteRegistration.gainSiteReference
        ])
      }
      const reference = body.landownerGainSiteRegistration.gainSiteReference
      // Set status of application to submitted
      await insertApplicationStatus(db, [
        reference,
        applicationStatuses.submitted
      ])

      logInsteadOfSending(request.logger, queueName, reference)
      request.logger.info(`Processed ${reference}`)
      return h
        .response(JSON.stringify({ gainSiteReference: reference }))
        .type('text/plain')
    } catch (err) {
      request.logger.error(err)
      return h.response(JSON.stringify(err)).type('text/plain').code(400)
    }
  }
}
