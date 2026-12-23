import { health } from '#/routes/health.js'
import { isPointInEnglandRoute } from '#/routes/is-point-in-england.js'
import { getApplicationsRoute } from '#/routes/get-applications.js'
import { getApplicationSessionRoute } from '#/routes/get-application-session.js'
import { saveApplicationSessionRoute } from '#/routes/save-application-session.js'
import { processTrustedFileRoute } from '#/routes/process-trusted-file.js'
import { processApplicationRoute } from '#/routes/process-application.js'
import { processDeveloperApplicationRoute } from '#/routes/process-developer-application.js'
import { processCreditsPurchaseApplicationRoute } from '#/routes/process-credits-purchase-application.js'
import { processCombinedCaseApplicationRoute } from '#/routes/process-combined-case-application.js'

export const router = {
  plugin: {
    name: 'router',
    register: (server, _options) => {
      server.route([
        health,
        isPointInEnglandRoute,
        getApplicationsRoute,
        getApplicationSessionRoute,
        saveApplicationSessionRoute,
        processTrustedFileRoute,
        processApplicationRoute,
        processDeveloperApplicationRoute,
        processCreditsPurchaseApplicationRoute,
        processCombinedCaseApplicationRoute
      ])
    }
  }
}
