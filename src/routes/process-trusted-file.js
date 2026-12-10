// Copied from bng-service-migration
// packages/azure-functions/ProcessTrustedFile/index.mjs
// Changes: DEMO stand-in; Hapi route in place of an Azure function; returns a
// saved result for the upload type in place of reading the uploaded file; logs
// the upload type only; request.logger in place of context.log.
import testMetricResult from '#/routes/demo-metric-results/test-metric.js'
import testDeveloperMetricResult from '#/routes/demo-metric-results/test-developer-metric.js'

// DEMO: the demo always uses the acceptance tests' metric files, so this
// returns BNG's result for those files, whatever was uploaded. Replaced by
// reading the uploaded file (POC plan, PR 9).
const resultsByUploadType = {
  'metric-upload': testMetricResult,
  'developer-metric-upload': testDeveloperMetricResult,
  'credits-metric-upload': testMetricResult
}

export const processTrustedFileRoute = {
  method: 'POST',
  path: '/api/processtrustedfile',
  handler: (request, h) => {
    const { uploadType } = request.payload ?? {}
    request.logger.info(`Processing upload type ${uploadType}`)

    const result = resultsByUploadType[uploadType]
    if (!result) {
      request.logger.error(`Unknown upload type ${uploadType}`)
      return h
        .response(JSON.stringify({ code: 'UNKNOWN-UPLOAD-TYPE', uploadType }))
        .type('text/plain')
        .code(400)
    }

    request.logger.info(`Processed upload type ${uploadType}`)
    return h.response(JSON.stringify(result)).type('text/plain')
  }
}
