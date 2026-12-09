// Copied from bng-service-migration
// packages/azure-functions/IsPointInEngland/index.mjs
// Changes: Hapi route in place of an Azure function; request.pg in place of
// getDBConnection; request.logger in place of context.log; response returned
// as a string; import path.
import { isPointInEngland } from '#/db/db-queries.js'

export const isPointInEnglandRoute = {
  method: 'POST',
  path: '/api/ispointinengland',
  handler: async (request, h) => {
    request.logger.info(`Processing ${JSON.stringify(request.payload)}`)
    try {
      const point = request.payload.point

      // do some basic validation around the point value
      if (!point || isNaN(point.easting) || isNaN(point.northing)) {
        throw new Error('Point is invalid')
      }

      const { fn_is_point_in_england_27700: isPointInEnglandResponse } = (
        await isPointInEngland(request.pg, [point.easting, point.northing])
      ).rows[0]

      // Returned as a string labelled as plain text, as Azure does, not as an
      // object, so the webapp's postJson can read it. Hapi labels an object as
      // JSON, Wreck then parses it, and postJson fails when it parses it again.
      return h
        .response(
          JSON.stringify({ isPointInEngland: isPointInEnglandResponse })
        )
        .type('text/plain')
    } catch (err) {
      request.logger.error(err)
      return h.response(JSON.stringify(err)).type('text/plain').code(400)
    }
  }
}
