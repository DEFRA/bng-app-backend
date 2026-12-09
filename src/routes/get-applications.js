// Copied from bng-service-migration
// packages/azure-functions/GetApplications/index.mjs
// Changes: Hapi route in place of an Azure function; request.pg in place of
// getDBConnection; request.logger in place of context.log; responses returned
// as strings; import path.
import {
  getApplicationCountByContactIdAndOrganisationId,
  getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType
} from '#/db/db-queries.js'

// Responses are returned as strings labelled as plain text, as Azure does, not
// as objects, so the webapp's postJson can read them. Hapi labels an object as
// JSON, Wreck then parses it, and postJson fails when it parses it again.
export const getApplicationsRoute = {
  method: 'POST',
  path: '/api/getapplications',
  handler: async (request, h) => {
    request.logger.info(`Processing ${JSON.stringify(request.payload)}`)
    try {
      const { contactId, organisationId, applicationType } = request.payload
      if (!contactId || !applicationType) {
        throw new Error('Contact ID or application type is missing')
      }

      const db = request.pg

      // Does the user have any applications regardless of application type?
      const applicationCountResult =
        await getApplicationCountByContactIdAndOrganisationId(db, [
          contactId,
          organisationId
        ])

      if (applicationCountResult?.rows[0]?.application_count) {
        const applicationStatusJson = await getApplicationData(
          db,
          contactId,
          organisationId,
          applicationType
        )
        return h
          .response(JSON.stringify(applicationStatusJson))
          .type('text/plain')
      }

      // The user has not made any applications yet.
      return h.response(JSON.stringify([])).type('text/plain')
    } catch (err) {
      request.logger.error(err)
      return h.response(JSON.stringify(err)).type('text/plain').code(400)
    }
  }
}

const getApplicationData = async (
  db,
  contactId,
  organisationId,
  applicationType
) => {
  const applicationData = []
  const applicationStatusesResult =
    await getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType(
      db,
      [contactId, organisationId, applicationType]
    )
  for (const row of applicationStatusesResult.rows) {
    const applicationReference = row.application_reference
    const projectName = row.project_name
    applicationData.push({
      projectName,
      applicationReference,
      lastUpdated: row.date_modified,
      applicationStatus: row.application_status
    })
  }

  return applicationData
}
