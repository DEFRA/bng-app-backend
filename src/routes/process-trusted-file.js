/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/ProcessTrustedFile/index.mjs
 * Changes in bng-service-migration: None
 * Changes when moved: Hapi route in place of an Azure function;
 *   request.logger in place of context.log; responses returned as strings;
 *   logs the upload type, not the whole request; picks the processing
 *   function from a fixed list of upload types, in place of importing a file
 *   whose path is built from the request's upload type
 */

import processMetricUpload from './helpers/process-metric-upload.js'
import processDeveloperMetricUpload from './helpers/process-developer-metric-upload.js'
import processCreditsMetricUpload from './helpers/process-credits-metric-upload.js'

// A fixed list, so the caller can only choose one of these. BNG imported
// `./helpers/process-${uploadType}.js`, so an upload type such as
// `../../../../common/process-metric` loaded and ran another file. A Map, not
// an object, so an upload type such as `constructor` doesn't find something
// every object inherits.
const processingFunctions = new Map([
  ['metric-upload', processMetricUpload],
  ['developer-metric-upload', processDeveloperMetricUpload],
  ['credits-metric-upload', processCreditsMetricUpload]
])

export const processTrustedFileRoute = {
  method: 'POST',
  path: '/api/processtrustedfile',
  handler: async (request, h) => {
    request.logger.info(`Processing ${request.payload.uploadType}`)

    let processingFunction
    try {
      processingFunction = processingFunctions.get(request.payload.uploadType)
      if (!processingFunction) {
        throw new Error('Unknown upload type')
      }
      const result = await processingFunction(request.logger, request.payload)
      request.logger.info(`Processed ${request.payload.uploadType}`)

      // Returned as a string labelled as plain text, as Azure does, not as an
      // object, so the webapp's postJson can read it. Hapi labels an object as
      // JSON, Wreck then parses it, and postJson fails when it parses it again.
      return h.response(JSON.stringify(result)).type('text/plain')
    } catch (err) {
      // If the processing function cannot be loaded message replay should not be attempted.
      request.logger.error(
        `Unable to load processing function for upload type ${request.payload.uploadType} - ${err.message}`
      )
      request.logger.error(err)
      return h
        .response(
          JSON.stringify({
            code: 'UNKNOWN-UPLOAD-TYPE',
            uploadType: request.payload.uploadType
          })
        )
        .type('text/plain')
        .code(400)
    }
  }
}
