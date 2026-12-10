// Copied from bng-service-migration
// packages/azure-functions/SaveApplicationSession/index.mjs
// Changes: Hapi route in place of an Azure function; request.pg in place of
// getDBConnection; request.logger in place of context.log; left out the
// storage queue notification (ADR-0019); request size limit; import path.
import {
  createApplicationReference,
  createCreditsAppReference,
  saveApplicationSession,
  updateProjectName
} from '#/db/db-queries.js'

// The webapp sends the user's whole session. Hapi refuses request bodies over
// 1 MB by default, where Azure Functions allowed 100 MB. The largest session
// saved in a full journey test run was about 36 KB; production's largest is
// not known yet. Until it is, allow plenty of room over that.
const maxSessionBytes = 10 * 1024 * 1024

export const saveApplicationSessionRoute = {
  method: 'POST',
  path: '/api/saveapplicationsession',
  options: {
    payload: {
      maxBytes: maxSessionBytes
    }
  },
  handler: async (request, h) => {
    try {
      const applicationSession = request.payload
      const redisKeys = {
        contactId: 'contact-id',
        applicationType: 'application-type',
        organisationId: 'organisation-id'
      }
      if (
        !applicationSession[redisKeys.contactId] ||
        !applicationSession[redisKeys.applicationType]
      ) {
        throw new Error(
          `Missing required session data: ${!applicationSession[redisKeys.contactId] ? 'Contact ID' : 'Application type'} missing from request`
        )
      }
      const db = request.pg

      const isCreditsPurchase =
        applicationSession[redisKeys.applicationType].toLowerCase() ===
        'creditspurchase'
      const isRegistration =
        applicationSession[redisKeys.applicationType].toLowerCase() ===
        'registration'
      const params = [
        applicationSession[redisKeys.contactId],
        applicationSession[redisKeys.applicationType],
        applicationSession[redisKeys.organisationId]
      ]
      const createApplicationRefFunction = isCreditsPurchase
        ? createCreditsAppReference
        : createApplicationReference

      const setApplicationReference = (applicationType) => {
        const referenceMap = {
          registration: 'application-reference',
          allocation: 'developer-app-reference',
          creditspurchase: 'credits-purchase-application-reference',
          combinedcase: 'combined-case-application-reference'
        }
        return (
          referenceMap[applicationType.toLowerCase()] ||
          redisKeys.applicationReference
        )
      }
      // Ensure the application reference keys stay up to date with webapp constants file.
      redisKeys.applicationReference = setApplicationReference(
        applicationSession[redisKeys.applicationType]
      )
      request.logger.info(
        `Processing ${JSON.stringify(applicationSession[redisKeys.applicationReference])}`
      )

      // Generate gain site reference if not already present
      if (!applicationSession[redisKeys.applicationReference]) {
        const result = await createApplicationRefFunction(db, params)
        applicationSession[redisKeys.applicationReference] =
          result.rows[0].application_reference

        request.logger.info(
          `Created ${JSON.stringify(applicationSession[redisKeys.applicationReference])}`
        )
      }
      if (!isRegistration) {
        const sessionProjectName = isCreditsPurchase
          ? applicationSession['credits-purchase-planning-development-name']
          : applicationSession['developer-planning-development-name']
        await updateProjectName(db, [
          applicationSession[redisKeys.applicationReference],
          sessionProjectName
        ])
      }

      // Save the applicationSession to database
      await saveApplicationSession(db, [
        applicationSession[redisKeys.applicationReference],
        JSON.stringify(applicationSession)
      ])

      // Return application reference
      return h
        .response(
          JSON.stringify(applicationSession[redisKeys.applicationReference])
        )
        .type('text/plain')
    } catch (err) {
      request.logger.error(err)
      return h.response(JSON.stringify(err)).type('text/plain').code(400)
    }
  }
}
