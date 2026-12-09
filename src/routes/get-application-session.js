// Copied from bng-service-migration
// packages/azure-functions/GetApplicationSession/index.mjs
// Changes: Hapi route in place of an Azure function; request.pg in place of
// getDBConnection; request.logger in place of context.log; import path.
import { getApplicationSessionByReferenceContactIdAndApplicationType } from '#/db/db-queries.js'

export const getApplicationSessionRoute = {
  method: 'POST',
  path: '/api/getapplicationsession',
  handler: async (request, h) => {
    request.logger.info(`Processing ${JSON.stringify(request.payload)}`)
    try {
      const { applicationReference, contactId, applicationType } =
        request.payload
      let body
      if (!applicationReference || !contactId || !applicationType) {
        throw new Error(
          'Contact ID, application type or application reference is missing'
        )
      }

      // Get the application session from database
      const applicationSession =
        await getApplicationSessionByReferenceContactIdAndApplicationType(
          request.pg,
          [applicationReference, contactId, applicationType]
        )

      // Check if we have an application session to return
      if (applicationSession.rows[0]) {
        body = JSON.stringify(applicationSession.rows[0].application_session)
        request.logger.info(
          `Got application session for ${applicationReference}`
        )
      } else {
        body = JSON.stringify({})
        request.logger.info(
          `No application data found for ${applicationReference}`
        )
      }

      return h.response(body).type('text/plain')
    } catch (err) {
      request.logger.error(err)
      return h.response(JSON.stringify(err)).type('text/plain').code(400)
    }
  }
}
