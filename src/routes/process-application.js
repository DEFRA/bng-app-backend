/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/ProcessApplication/index.mjs
 * Changes in bng-service-migration: None
 * Changes when moved: Hapi route in place of an Azure function; request.pg in
 *   place of getDBConnection; request.logger in place of context.log; logs
 *   the reference only, not the application; sends to Service Bus with
 *   sendToQueue in place of the output binding; responses returned as
 *   strings; request size limit
 */

import {
  createApplicationReference,
  deleteApplicationSession,
  getApplicationStatus,
  insertApplicationStatus
} from '#/db/db-queries.js'
import applicationStatuses from '#/common/application-statuses.js'
import DuplicateApplicationReferenceError from '#/common/errors/duplicate-application-reference-error.js'
import { sendToQueue } from '#/messaging/service-bus.js'

// The webapp sends the whole application. Hapi refuses request bodies over
// 1 MB by default, where Azure Functions allowed 100 MB. The application is
// built from the saved session, so the same limit as /saveapplicationsession.
const maxApplicationBytes = 10 * 1024 * 1024

const buildConfig = (body) => {
  return {
    serviceBusConfig: {
      queueName: 'ne.bng.landowner.inbound',
      message: {
        landownerGainSiteRegistration: body.landownerGainSiteRegistration
      }
    },
    res: {
      gainSiteReference: body.landownerGainSiteRegistration.gainSiteReference
    }
  }
}

export const processApplicationRoute = {
  method: 'POST',
  path: '/api/processapplication',
  options: {
    payload: {
      maxBytes: maxApplicationBytes
    }
  },
  handler: async (request, h) => {
    const body = request.payload
    request.logger.info(
      `Processing ${body?.landownerGainSiteRegistration?.gainSiteReference}`
    )
    let config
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
      // Set status of application to submitted
      await insertApplicationStatus(db, [
        body.landownerGainSiteRegistration.gainSiteReference,
        applicationStatuses.submitted
      ])

      config = buildConfig(body)
      request.logger.info(
        `Processed ${body.landownerGainSiteRegistration.gainSiteReference}`
      )
    } catch (err) {
      request.logger.error(err)
      return h.response(JSON.stringify(err)).type('text/plain').code(400)
    }

    // Sent after the try/catch, as the output binding sent after the function
    // returned: a failed send goes up to Hapi as a 500, not the catch's 400,
    // and the database writes stay as they are.
    await sendToQueue(
      config.serviceBusConfig.queueName,
      config.serviceBusConfig.message
    )

    // Returned as a string labelled as plain text, as Azure does, so the
    // webapp's postJson can read it
    return h.response(JSON.stringify(config.res)).type('text/plain')
  }
}
