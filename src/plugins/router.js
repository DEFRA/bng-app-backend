import { health } from '#/routes/health.js'
import { isPointInEnglandRoute } from '#/routes/is-point-in-england.js'
import { getApplicationsRoute } from '#/routes/get-applications.js'
import { getApplicationSessionRoute } from '#/routes/get-application-session.js'
import { saveApplicationSessionRoute } from '#/routes/save-application-session.js'

export const router = {
  plugin: {
    name: 'router',
    register: (server, _options) => {
      server.route([
        health,
        isPointInEnglandRoute,
        getApplicationsRoute,
        getApplicationSessionRoute,
        saveApplicationSessionRoute
      ])
    }
  }
}
