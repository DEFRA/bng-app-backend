/*
 * CDP Migration
 * New file in bng-app-backend: closes the Service Bus client when the
 *   server stops
 */

import { closeServiceBusClient } from '#/messaging/service-bus.js'

// The client is made on first send (src/messaging/service-bus.js). This closes
// its connection when the server stops, as the Postgres plugin ends its pool.
export const serviceBus = {
  plugin: {
    name: 'service-bus',
    version: '1.0.0',
    register(server) {
      // onPostStop, not the 'stop' event: server.stop() waits for it
      server.ext('onPostStop', closeServiceBusClient)
    }
  }
}
